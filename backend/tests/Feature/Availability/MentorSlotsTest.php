<?php

namespace Tests\Feature\Availability;

use App\Models\AvailabilitySlot;
use App\Models\User;
use App\Providers\AppServiceProvider;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class MentorSlotsTest extends TestCase
{
    use RefreshDatabase;

    private User $mentor;

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow('2026-12-07 08:00:00');
        $this->mentor = User::factory()->mentor()->create();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_guest_sees_only_open_upcoming_slots_in_order(): void
    {
        AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-06 10:00')->create(); // past
        AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-07 07:30')->create(); // started
        AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 09:00')->booked()->create();
        $later = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-09 10:00')->create();
        $sooner = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 10:00')->create();
        AvailabilitySlot::factory()->at('2026-12-08 10:00')->create(); // another mentor

        $this->getJson("/api/mentors/{$this->mentor->id}/slots")
            ->assertOk()
            ->assertJsonPath('data.*.id', [$sooner->id, $later->id])
            ->assertJsonPath('data.0.starts_at', '2026-12-08T10:00:00Z')
            ->assertJsonPath('data.0.status', 'open')
            ->assertJsonStructure(['data', 'links', 'meta' => ['current_page', 'per_page', 'total']]);
    }

    public function test_filters_by_window_and_paginates(): void
    {
        foreach (range(8, 12) as $day) {
            AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at("2026-12-{$day} 10:00")->create();
        }

        $this->getJson("/api/mentors/{$this->mentor->id}/slots?".http_build_query([
            'from' => '2026-12-09T00:00:00+00:00', 'to' => '2026-12-11T23:59:00Z', 'per_page' => 2,
        ]))
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('meta.total', 3)
            ->assertJsonPath('data.0.starts_at', '2026-12-09T10:00:00Z');
    }

    public function test_validates_the_query(): void
    {
        $this->getJson("/api/mentors/{$this->mentor->id}/slots?from=yesterday")->assertUnprocessable()->assertJsonValidationErrors('from');
        $this->getJson("/api/mentors/{$this->mentor->id}/slots?per_page=500")->assertUnprocessable()->assertJsonValidationErrors('per_page');
    }

    public function test_mentees_and_unknown_ids_are_404(): void
    {
        $mentee = User::factory()->mentee()->create();

        config(['app.debug' => false]);

        $forMentee = $this->getJson("/api/mentors/{$mentee->id}/slots")->assertNotFound();
        $forUnknown = $this->getJson('/api/mentors/999/slots')->assertNotFound();
        $this->assertSame(['message' => 'Mentor not found.'], $forMentee->json());
        $this->assertSame($forUnknown->json(), $forMentee->json());
    }

    public function test_is_rate_limited_per_ip(): void
    {
        for ($i = 0; $i < AppServiceProvider::PUBLIC_PER_IP_PER_MINUTE; $i++) {
            $this->getJson("/api/mentors/{$this->mentor->id}/slots")->assertOk();
        }

        $this->getJson("/api/mentors/{$this->mentor->id}/slots")->assertStatus(429);
    }

    public function test_public_mentor_profile_includes_upcoming_open_slots(): void
    {
        AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 09:00')->booked()->create();
        $open = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 10:00')->create();

        $this->getJson("/api/users/{$this->mentor->id}/profile")
            ->assertOk()
            ->assertJsonPath('data.upcoming_slots.*.id', [$open->id])
            ->assertJsonPath('data.upcoming_slots.0.starts_at', '2026-12-08T10:00:00Z');
    }

    public function test_mentee_profile_and_own_profile_have_no_upcoming_slots(): void
    {
        $mentee = User::factory()->mentee()->create();

        $this->actingAs($this->mentor)->getJson("/api/users/{$mentee->id}/profile")->assertJsonMissingPath('data.upcoming_slots');
        $this->getJson('/api/profile')->assertJsonMissingPath('data.upcoming_slots');
    }
}
