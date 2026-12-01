<?php

namespace Tests\Feature\Journey;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/**
 * The two MVP journeys from docs/journeys.md, walked only through the public API.
 *
 * These are acceptance tests for cards 18 (mentor) and 19 (mentee): they do not
 * assert internal state, so they fail only when a user can no longer complete the
 * journey.
 */
class JourneyTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        // Fixed "now": Monday 2026-12-07 08:00 UTC.
        Carbon::setTestNow('2026-12-07 08:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function register(string $role, string $name, string $email): int
    {
        return $this->postJson('/api/register', [
            'name' => $name,
            'email' => $email,
            'password' => 'secret-pass-1',
            'password_confirmation' => 'secret-pass-1',
            'role' => $role,
            'timezone' => 'Europe/Lisbon',
        ])->assertCreated()->json('data.id');
    }

    public function test_mentor_journey_from_signup_to_managing_a_booking(): void
    {
        // 1. Sign up as a mentor. The journey starts with an empty profile.
        $mentorId = $this->register('mentor', 'Ana Mentor', 'ana@example.com');

        $this->getJson('/api/profile')
            ->assertSuccessful()
            ->assertJsonPath('data.role', 'mentor')
            ->assertJsonPath('data.hourly_price_cents', null)
            ->assertJsonPath('data.missing_fields', ['bio', 'skills', 'experience_level', 'links', 'avatar_url', 'hourly_price_cents']);

        // 2. Complete the profile and publish an hourly price (optional step:
        //    bio, skills, links and avatar; required to be bookable: price).
        $this->patchJson('/api/profile', [
            'bio' => 'Backend developer, 10 years of PHP.',
            'skills' => ['Laravel', 'PHP'],
            'experience_level' => 'senior',
            'links' => [['label' => 'GitHub', 'url' => 'https://github.com/ana']],
            'avatar_url' => 'https://example.com/ana.png',
            'hourly_price_cents' => 3333,
        ])->assertSuccessful()->assertJsonPath('data.missing_fields', []);

        // 3. Recovery path: a priced mentor with no open slots is not bookable yet.
        $this->getJson('/api/mentors')
            ->assertSuccessful()
            ->assertJsonCount(0, 'data')
            ->assertJsonPath('available_mentors_total', 0);

        // 4. Publish two contiguous slots (optional: more slots; required: one).
        $first = $this->postJson('/api/me/slots', [
            'starts_at' => '2026-12-08T10:00:00Z',
            'ends_at' => '2026-12-08T11:00:00Z',
        ])->assertCreated()->json('data.id');

        $this->postJson('/api/me/slots', [
            'starts_at' => '2026-12-08T11:00:00Z',
            'ends_at' => '2026-12-08T12:00:00Z',
        ])->assertCreated();

        // 5. Completion point: the mentor is now public and bookable, and the
        //    public profile and search show the pro-rata total the mentee will pay.
        $this->getJson("/api/users/{$mentorId}/profile")
            ->assertSuccessful()
            ->assertJsonPath('data.name', 'Ana Mentor')
            ->assertJsonPath('data.hourly_price_cents', 3333)
            ->assertJsonPath('data.currency', 'EUR')
            ->assertJsonCount(2, 'data.upcoming_slots')
            ->assertJsonPath('data.upcoming_slots.0.total_price_cents', 3333);

        $this->getJson('/api/mentors?skill=laravel')
            ->assertSuccessful()
            ->assertJsonPath('data.0.user_id', $mentorId)
            ->assertJsonPath('data.0.slots.0.total_price_cents', 3333)
            ->assertJsonPath('available_mentors_total', 1);

        $this->getJson("/api/mentors/{$mentorId}/slots")
            ->assertSuccessful()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.total_price_cents', 3333)
            ->assertJsonPath('data.0.currency', 'EUR');

        // 6. A mentee books the first slot; the mentor sees it on their sessions
        //    page with the mentee's name, and can cancel it.
        $mentee = User::factory()->mentee()->create(['name' => 'Bruno Mentee']);

        $bookingId = $this->actingAs($mentee)
            ->withHeader('Idempotency-Key', 'journey-mentor-1')
            ->postJson('/api/bookings', ['slot_ids' => [$first]])
            ->assertCreated()
            ->json('data.0.id');

        $this->actingAs(User::findOrFail($mentorId))
            ->getJson('/api/me/bookings')
            ->assertSuccessful()
            ->assertJsonPath('data.0.id', $bookingId)
            ->assertJsonPath('data.0.mentee.name', 'Bruno Mentee')
            ->assertJsonPath('data.0.status', 'confirmed');

        $this->actingAs(User::findOrFail($mentorId))
            ->deleteJson("/api/bookings/{$bookingId}")
            ->assertNoContent();

        $this->actingAs($mentee)
            ->getJson('/api/bookings')
            ->assertSuccessful()
            ->assertJsonPath('data.0.status', 'cancelled');

        // The cancelled session frees the slot, so it is bookable again.
        $this->getJson("/api/mentors/{$mentorId}/slots")
            ->assertSuccessful()
            ->assertJsonCount(2, 'data');
    }

    public function test_mentee_journey_from_signup_to_a_cancelled_session(): void
    {
        // A bookable mentor already exists (the mentor journey above).
        $mentor = User::factory()->mentor()->create(['name' => 'Ana Mentor']);
        $mentor->profile()->update(['hourly_price_cents' => 3333, 'bio' => 'Backend developer.']);
        $mentor->profile->syncSkills(['laravel']);
        $slotId = $mentor->availabilitySlots()->create([
            'starts_at' => '2026-12-08 10:00:00',
            'ends_at' => '2026-12-08 11:00:00',
            'status' => 'open',
        ])->id;

        // 1. Sign up as a mentee.
        $menteeId = $this->register('mentee', 'Bruno Mentee', 'bruno@example.com');

        $this->getJson('/api/profile')
            ->assertSuccessful()
            ->assertJsonPath('data.role', 'mentee')
            ->assertJsonPath('data.hourly_price_cents', null);

        // 2. Recovery path: no sessions yet, with an empty list rather than an error.
        $this->getJson('/api/bookings')
            ->assertSuccessful()
            ->assertJsonCount(0, 'data')
            ->assertJsonPath('meta.total', 0);

        // 3. Discovery: search, then the public profile and the full slot list.
        $this->getJson('/api/mentors?skill=laravel&max_price_cents=5000')
            ->assertSuccessful()
            ->assertJsonPath('data.0.user_id', $mentor->id)
            ->assertJsonPath('data.0.slots.0.total_price_cents', 3333);

        $this->getJson("/api/users/{$mentor->id}/profile")
            ->assertSuccessful()
            ->assertJsonPath('data.name', 'Ana Mentor')
            ->assertJsonPath('data.upcoming_slots.0.id', $slotId);

        $this->getJson("/api/mentors/{$mentor->id}/slots")
            ->assertSuccessful()
            ->assertJsonPath('data.0.total_price_cents', 3333)
            ->assertJsonPath('data.0.currency', 'EUR');

        // 4. Book the whole slot. The total is the pro-rata price, not recomputed by the client.
        $bookingId = $this->actingAs(User::findOrFail($menteeId))
            ->withHeader('Idempotency-Key', 'journey-mentee-1')
            ->postJson('/api/bookings', ['slot_ids' => [$slotId]])
            ->assertCreated()
            ->assertJsonPath('data.0.total_price_cents', 3333)
            ->assertJsonPath('data.0.duration_minutes', 60)
            ->assertJsonPath('data.0.currency', 'EUR')
            ->json('data.0.id');

        // 5. The session is on the mentee's list.
        $this->actingAs(User::findOrFail($menteeId))
            ->getJson('/api/bookings')
            ->assertSuccessful()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $bookingId)
            ->assertJsonPath('data.0.status', 'confirmed');

        // 6. The slot is no longer offered while it is booked.
        $this->getJson("/api/mentors/{$mentor->id}/slots")
            ->assertSuccessful()
            ->assertJsonCount(0, 'data');

        // 7. Cancel more than 24 hours before the start; the slot is offered again.
        $this->actingAs(User::findOrFail($menteeId))
            ->deleteJson("/api/bookings/{$bookingId}")
            ->assertNoContent();

        $this->actingAs(User::findOrFail($menteeId))
            ->getJson('/api/bookings')
            ->assertSuccessful()
            ->assertJsonPath('data.0.status', 'cancelled');

        $this->getJson("/api/mentors/{$mentor->id}/slots")
            ->assertSuccessful()
            ->assertJsonCount(1, 'data');
    }
}
