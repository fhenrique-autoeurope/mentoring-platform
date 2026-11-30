<?php

namespace Tests\Feature\Availability;

use App\Enums\SlotStatus;
use App\Models\AvailabilitySlot;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class MySlotsTest extends TestCase
{
    use RefreshDatabase;

    private User $mentor;

    protected function setUp(): void
    {
        parent::setUp();

        // Fixed "now": Monday 2026-12-07 08:00 UTC.
        Carbon::setTestNow('2026-12-07 08:00:00');
        $this->mentor = User::factory()->mentor()->create(['timezone' => 'Europe/Lisbon']);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function create(string $start, string $end): TestResponse
    {
        return $this->actingAs($this->mentor)->postJson('/api/me/slots', ['starts_at' => $start, 'ends_at' => $end]);
    }

    public function test_mentor_creates_a_slot_and_it_is_stored_in_utc(): void
    {
        // 10:00 in São Paulo (UTC-3) = 13:00 UTC.
        $this->create('2026-12-08T10:00:00-03:00', '2026-12-08T11:30:00-03:00')
            ->assertCreated()
            ->assertExactJson(['data' => [
                'id' => 1,
                'mentor_id' => $this->mentor->id,
                'starts_at' => '2026-12-08T13:00:00Z',
                'ends_at' => '2026-12-08T14:30:00Z',
                'duration_minutes' => 90,
                'status' => 'open',
            ]]);

        $this->assertDatabaseHas('availability_slots', [
            'mentor_id' => $this->mentor->id,
            'starts_at' => '2026-12-08 13:00:00',
            'ends_at' => '2026-12-08 14:30:00',
        ]);
    }

    public function test_accepts_z_and_minute_precision(): void
    {
        $this->create('2026-12-08T09:00Z', '2026-12-08T10:00Z')
            ->assertCreated()
            ->assertJsonPath('data.starts_at', '2026-12-08T09:00:00Z');
    }

    public function test_handles_a_date_boundary_across_time_zones(): void
    {
        // 00:30 on the 9th at UTC+1 is 23:30 on the 8th in UTC: the date changes.
        $this->create('2026-12-09T00:30:00+01:00', '2026-12-09T01:30:00+01:00')
            ->assertCreated()
            ->assertJsonPath('data.starts_at', '2026-12-08T23:30:00Z')
            ->assertJsonPath('data.ends_at', '2026-12-09T00:30:00Z');
    }

    /** @return array<string, array{string, string, string}> */
    public static function invalidWindows(): array
    {
        return [
            'no offset' => ['2026-12-08T09:00:00', '2026-12-08T10:00:00Z', 'starts_at'],
            'date only' => ['2026-12-08', '2026-12-08T10:00:00Z', 'starts_at'],
            'not a date' => ['tomorrow', '2026-12-08T10:00:00Z', 'starts_at'],
            'impossible date' => ['2026-02-30T09:00:00Z', '2026-02-30T10:00:00Z', 'starts_at'],
            'end before start' => ['2026-12-08T10:00:00Z', '2026-12-08T09:00:00Z', 'ends_at'],
            'end equals start' => ['2026-12-08T10:00:00Z', '2026-12-08T10:00:00Z', 'ends_at'],
            'in the past' => ['2026-12-06T10:00:00Z', '2026-12-06T11:00:00Z', 'starts_at'],
            'starting now' => ['2026-12-07T08:00:00Z', '2026-12-07T09:00:00Z', 'starts_at'],
            'too short' => ['2026-12-08T10:00:00Z', '2026-12-08T10:10:00Z', 'ends_at'],
            'too long' => ['2026-12-08T08:00:00Z', '2026-12-08T20:01:00Z', 'ends_at'],
            'seconds' => ['2026-12-08T10:00:30Z', '2026-12-08T11:00:00Z', 'starts_at'],
            'too far ahead' => ['2027-12-09T10:00:00Z', '2027-12-09T11:00:00Z', 'starts_at'],
        ];
    }

    #[DataProvider('invalidWindows')]
    public function test_rejects_invalid_slots(string $start, string $end, string $field): void
    {
        $this->create($start, $end)->assertUnprocessable()->assertJsonValidationErrors($field);
        $this->assertDatabaseCount('availability_slots', 0);
    }

    /** @return array<string, array{string, string}> */
    public static function overlaps(): array
    {
        // Existing slot: 10:00-11:00 UTC on 2026-12-08.
        return [
            'same time' => ['10:00', '11:00'],
            'starts inside' => ['10:30', '11:30'],
            'ends inside' => ['09:30', '10:30'],
            'contains it' => ['09:00', '12:00'],
            'inside it' => ['10:15', '10:45'],
        ];
    }

    #[DataProvider('overlaps')]
    public function test_rejects_overlapping_slots(string $start, string $end): void
    {
        $this->create('2026-12-08T10:00:00Z', '2026-12-08T11:00:00Z')->assertCreated();

        $this->create("2026-12-08T{$start}:00Z", "2026-12-08T{$end}:00Z")
            ->assertUnprocessable()
            ->assertJsonValidationErrors('starts_at');

        $this->assertDatabaseCount('availability_slots', 1);
    }

    public function test_overlap_is_detected_across_offsets(): void
    {
        $this->create('2026-12-08T10:00:00Z', '2026-12-08T11:00:00Z')->assertCreated();

        // 07:30-08:30 in UTC-3 = 10:30-11:30 UTC.
        $this->create('2026-12-08T07:30:00-03:00', '2026-12-08T08:30:00-03:00')->assertUnprocessable();
    }

    public function test_adjacent_slots_are_allowed(): void
    {
        $this->create('2026-12-08T10:00:00Z', '2026-12-08T11:00:00Z')->assertCreated();
        $this->create('2026-12-08T11:00:00Z', '2026-12-08T12:00:00Z')->assertCreated();
        $this->create('2026-12-08T09:00:00Z', '2026-12-08T10:00:00Z')->assertCreated();
    }

    public function test_other_mentors_slots_do_not_count_as_overlap(): void
    {
        AvailabilitySlot::factory()->at('2026-12-08 10:00')->create();

        $this->create('2026-12-08T10:00:00Z', '2026-12-08T11:00:00Z')->assertCreated();
    }

    public function test_lists_own_upcoming_slots_including_booked_ones(): void
    {
        AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-06 10:00')->create(); // past
        $b = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-09 10:00')->booked()->create();
        $a = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 10:00')->create();
        AvailabilitySlot::factory()->at('2026-12-08 12:00')->create(); // someone else's

        $this->actingAs($this->mentor)->getJson('/api/me/slots')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$a->id, $b->id])
            ->assertJsonPath('data.1.status', 'booked')
            ->assertJsonPath('meta.total', 2);
    }

    public function test_list_filters_by_window_and_status(): void
    {
        $past = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-06 10:00')->create();
        $inWindow = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 10:00')->create();
        AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 12:00')->booked()->create();
        AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-20 10:00')->create();

        $this->actingAs($this->mentor)
            ->getJson('/api/me/slots?'.http_build_query(['from' => '2026-12-01T00:00:00Z', 'to' => '2026-12-10T00:00:00Z', 'status' => 'open']))
            ->assertOk()
            // An explicit past `from` includes past slots in the mentor's own agenda.
            ->assertJsonPath('data.*.id', [$past->id, $inWindow->id]);

        $this->getJson('/api/me/slots?'.http_build_query(['from' => '2026-12-01T00:00:00Z']))
            ->assertJsonPath('meta.total', 4);

        $this->getJson('/api/me/slots?'.http_build_query(['from' => '2026-12-10T00:00:00Z', 'to' => '2026-12-01T00:00:00Z']))
            ->assertUnprocessable()->assertJsonValidationErrors('to');
    }

    public function test_moves_a_slot(): void
    {
        $slot = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 10:00')->create();

        $this->actingAs($this->mentor)->patchJson("/api/me/slots/{$slot->id}", ['ends_at' => '2026-12-08T12:00:00Z'])
            ->assertOk()
            ->assertJsonPath('data.starts_at', '2026-12-08T10:00:00Z')
            ->assertJsonPath('data.ends_at', '2026-12-08T12:00:00Z')
            ->assertJsonPath('data.duration_minutes', 120);

        $this->patchJson("/api/me/slots/{$slot->id}", ['starts_at' => '2026-12-09T10:00:00+01:00', 'ends_at' => '2026-12-09T11:00:00+01:00'])
            ->assertOk()
            ->assertJsonPath('data.starts_at', '2026-12-09T09:00:00Z');
    }

    public function test_move_cannot_overlap_another_slot_but_may_overlap_itself(): void
    {
        $slot = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 10:00')->create();
        AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 12:00')->create();

        $this->actingAs($this->mentor)->patchJson("/api/me/slots/{$slot->id}", ['ends_at' => '2026-12-08T10:30:00Z'])->assertOk();
        $this->patchJson("/api/me/slots/{$slot->id}", ['ends_at' => '2026-12-08T12:30:00Z'])
            ->assertUnprocessable()->assertJsonValidationErrors('starts_at');
    }

    public function test_update_needs_a_time_and_cannot_set_status(): void
    {
        $slot = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 10:00')->create();

        $this->actingAs($this->mentor)->patchJson("/api/me/slots/{$slot->id}", [])
            ->assertUnprocessable()->assertJsonValidationErrors(['starts_at', 'ends_at']);
        $this->patchJson("/api/me/slots/{$slot->id}", ['status' => 'booked', 'ends_at' => '2026-12-08T11:30:00Z'])
            ->assertUnprocessable()->assertJsonValidationErrors('status');
    }

    public function test_error_messages_use_readable_field_names(): void
    {
        $this->create('2026-12-08T10:00:00', '2026-12-08T11:00:00Z')
            ->assertJsonPath('errors.starts_at.0', fn (string $m) => str_starts_with($m, 'The start time must be an ISO 8601'));
    }

    public function test_patch_with_only_status_returns_only_the_status_error(): void
    {
        $slot = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 10:00')->create();

        $response = $this->actingAs($this->mentor)->patchJson("/api/me/slots/{$slot->id}", ['status' => 'booked'])
            ->assertUnprocessable();

        $this->assertSame(['status'], array_keys($response->json('errors')));
        $this->assertSame('The status changes only through booking.', $response->json('errors.status.0'));
    }

    public function test_patch_without_times_explains_what_to_send(): void
    {
        $slot = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 10:00')->create();

        $this->actingAs($this->mentor)->patchJson("/api/me/slots/{$slot->id}", [])
            ->assertJsonPath('errors.starts_at.0', 'Send a new start time, end time or both.');
    }

    public function test_deletes_a_slot(): void
    {
        $slot = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 10:00')->create();

        $this->actingAs($this->mentor)->deleteJson("/api/me/slots/{$slot->id}")->assertNoContent();
        $this->assertModelMissing($slot);
    }

    public function test_booked_slots_cannot_be_changed_or_removed(): void
    {
        $slot = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 10:00')->booked()->create();

        $this->actingAs($this->mentor)->patchJson("/api/me/slots/{$slot->id}", ['ends_at' => '2026-12-08T12:00:00Z'])
            ->assertStatus(409)->assertJsonStructure(['message']);
        $this->deleteJson("/api/me/slots/{$slot->id}")->assertStatus(409);

        $this->assertSame(SlotStatus::Booked, $slot->fresh()->status);
        $this->assertSame('2026-12-08 11:00:00', $slot->fresh()->ends_at->format('Y-m-d H:i:s'));
    }

    public function test_started_slots_cannot_be_changed_or_removed(): void
    {
        $slot = AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-07 07:30')->create();

        $this->actingAs($this->mentor)->patchJson("/api/me/slots/{$slot->id}", ['ends_at' => '2026-12-07T10:00:00Z'])->assertStatus(409);
        $this->deleteJson("/api/me/slots/{$slot->id}")->assertStatus(409);
        $this->assertModelExists($slot);
    }

    public function test_only_the_owner_can_change_a_slot(): void
    {
        $slot = AvailabilitySlot::factory()->at('2026-12-08 10:00')->create();

        $this->actingAs($this->mentor)->patchJson("/api/me/slots/{$slot->id}", ['ends_at' => '2026-12-08T12:00:00Z'])->assertForbidden();
        $this->deleteJson("/api/me/slots/{$slot->id}")->assertForbidden();
        $this->assertModelExists($slot);
    }

    public function test_mentees_and_guests_cannot_manage_slots(): void
    {
        $mentee = User::factory()->mentee()->create();

        $this->actingAs($mentee)->getJson('/api/me/slots')->assertForbidden();
        $this->postJson('/api/me/slots', ['starts_at' => '2026-12-08T10:00:00Z', 'ends_at' => '2026-12-08T11:00:00Z'])->assertForbidden();

        $this->app['auth']->forgetGuards();
        $this->getJson('/api/me/slots')->assertUnauthorized();
    }

    public function test_unknown_slot_is_404(): void
    {
        $this->actingAs($this->mentor)->patchJson('/api/me/slots/999', ['ends_at' => '2026-12-08T12:00:00Z'])->assertNotFound();
        $this->deleteJson('/api/me/slots/999')->assertNotFound();
    }
}
