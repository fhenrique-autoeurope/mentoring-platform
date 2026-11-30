<?php

namespace Tests\Feature\Booking;

use App\Enums\BookingStatus;
use App\Models\Booking;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class SessionListTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow('2026-12-07 08:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_mentee_lists_only_their_own_sessions_with_the_mentor_name(): void
    {
        $mentor = User::factory()->mentor()->create(['name' => 'Ana Mentor']);
        $mentor->profile()->update(['hourly_price_cents' => 4500, 'bio' => 'Backend coach']);
        $mentee = User::factory()->mentee()->create(['name' => 'Booker']);
        $other = User::factory()->mentee()->create();

        $mine = Booking::factory()->create([
            'mentee_id' => $mentee->id,
            'mentor_id' => $mentor->id,
            'starts_at' => '2026-12-08 10:00:00',
        ]);
        Booking::factory()->create(['mentee_id' => $other->id, 'mentor_id' => $mentor->id]);

        $this->actingAs($mentee)->getJson('/api/bookings')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$mine->id])
            ->assertJsonPath('data.0.mentor.name', 'Ana Mentor')
            ->assertJsonMissingPath('data.0.mentee');
    }

    public function test_mentor_lists_bookings_on_their_slots_with_the_mentee_name_and_bio(): void
    {
        $mentor = User::factory()->mentor()->create();
        $mentee = User::factory()->mentee()->create(['name' => 'Booker']);
        $mentee->profile()->update(['bio' => 'Learning Laravel']);
        $booking = Booking::factory()->create([
            'mentor_id' => $mentor->id,
            'mentee_id' => $mentee->id,
            'starts_at' => '2026-12-08 10:00:00',
        ]);
        Booking::factory()->create(); // another mentor's booking

        $response = $this->actingAs($mentor)->getJson('/api/me/bookings')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$booking->id])
            ->assertJsonPath('data.0.mentee.name', 'Booker')
            ->assertJsonPath('data.0.mentee.bio', 'Learning Laravel')
            ->assertJsonMissingPath('data.0.mentor');

        $this->assertStringNotContainsString($mentee->email, $response->getContent());
    }

    public function test_session_lists_filter_by_window_and_status(): void
    {
        $mentor = User::factory()->mentor()->create();
        $mentee = User::factory()->mentee()->create();
        $soon = Booking::factory()->create([
            'mentee_id' => $mentee->id,
            'mentor_id' => $mentor->id,
            'starts_at' => '2026-12-08 10:00:00',
        ]);
        $later = Booking::factory()->create([
            'mentee_id' => $mentee->id,
            'mentor_id' => $mentor->id,
            'starts_at' => '2026-12-20 10:00:00',
        ]);
        $later->update(['status' => BookingStatus::Cancelled]);

        $query = http_build_query([
            'from' => '2026-12-01T00:00:00Z',
            'to' => '2026-12-10T00:00:00Z',
            'status' => BookingStatus::Confirmed->value,
        ]);

        $this->actingAs($mentee)->getJson("/api/bookings?{$query}")
            ->assertOk()
            ->assertJsonPath('data.*.id', [$soon->id])
            ->assertJsonPath('meta.total', 1);

        $this->actingAs($mentor)->getJson("/api/me/bookings?{$query}")
            ->assertOk()
            ->assertJsonPath('data.*.id', [$soon->id]);
    }

    public function test_roles_are_enforced_on_session_lists(): void
    {
        $mentee = User::factory()->mentee()->create();
        $mentor = User::factory()->mentor()->create();

        $this->actingAs($mentor)->getJson('/api/bookings')->assertForbidden();
        $this->actingAs($mentee)->getJson('/api/me/bookings')->assertForbidden();

        $this->app['auth']->forgetGuards();
        $this->getJson('/api/bookings')->assertUnauthorized();
        $this->getJson('/api/me/bookings')->assertUnauthorized();
    }
}
