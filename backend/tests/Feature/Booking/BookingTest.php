<?php

namespace Tests\Feature\Booking;

use App\Enums\BookingStatus;
use App\Enums\SlotStatus;
use App\Models\AvailabilitySlot;
use App\Models\Booking;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class BookingTest extends TestCase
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

    private function mentor(int $priceCents = 4500): User
    {
        $mentor = User::factory()->mentor()->create();
        $mentor->profile()->update(['hourly_price_cents' => $priceCents]);

        return $mentor;
    }

    private function slot(User $mentor, string $startUtc, int $minutes = 60): AvailabilitySlot
    {
        return AvailabilitySlot::factory()->for($mentor, 'mentor')->at($startUtc, $minutes)->create();
    }

    private function book(User $mentee, array $slotIds, ?string $key = null): TestResponse
    {
        return $this->actingAs($mentee)
            ->withHeader('Idempotency-Key', $key ?? 'key-'.fake()->uuid())
            ->postJson('/api/bookings', ['slot_ids' => $slotIds]);
    }

    public function test_mentee_books_a_whole_slot_and_the_price_is_snapshotted(): void
    {
        $mentor = $this->mentor();
        $mentee = User::factory()->mentee()->create(['name' => 'Booker']);
        $slot = $this->slot($mentor, '2026-12-08 10:00');

        $this->book($mentee, [$slot->id], 'book-1')
            ->assertCreated()
            ->assertJsonPath('data.0.slot_id', $slot->id)
            ->assertJsonPath('data.0.mentee_id', $mentee->id)
            ->assertJsonPath('data.0.starts_at', '2026-12-08T10:00:00Z')
            ->assertJsonPath('data.0.ends_at', '2026-12-08T11:00:00Z')
            ->assertJsonPath('data.0.duration_minutes', 60)
            ->assertJsonPath('data.0.price_cents', 4500)
            ->assertJsonPath('data.0.currency', 'BRL')
            ->assertJsonPath('data.0.status', 'confirmed')
            ->assertJsonPath('data.0.cancelled_at', null)
            ->assertJsonPath('data.0.mentor.name', $mentor->name)
            ->assertJsonMissingPath('data.0.mentee');

        $this->assertDatabaseHas('availability_slots', ['id' => $slot->id, 'status' => SlotStatus::Booked->value]);
        $this->assertDatabaseHas('bookings', [
            'slot_id' => $slot->id,
            'mentee_id' => $mentee->id,
            'mentor_id' => $mentor->id,
            'price_cents' => 4500,
            'currency' => 'BRL',
            'idempotency_key' => 'book-1',
            'status' => BookingStatus::Confirmed->value,
        ]);
        $this->assertDatabaseMissing('bookings', ['idempotency_key' => 'book-1', 'status' => BookingStatus::Cancelled->value]);
    }

    public function test_booking_two_contiguous_slots_creates_one_booking_per_slot(): void
    {
        $mentor = $this->mentor();
        $mentee = User::factory()->mentee()->create();
        $first = $this->slot($mentor, '2026-12-08 10:00');
        $second = $this->slot($mentor, '2026-12-08 11:00');

        $this->book($mentee, [$second->id, $first->id], 'contiguous')
            ->assertCreated()
            ->assertJsonPath('data.*.id', function (array $ids) {
                $this->assertCount(2, $ids);

                return true;
            });

        $this->assertDatabaseCount('bookings', 2);
        $this->assertSame(
            [SlotStatus::Booked, SlotStatus::Booked],
            AvailabilitySlot::query()->whereKey([$first->id, $second->id])->orderBy('id')->pluck('status')->all(),
        );
    }

    public function test_rejects_slots_with_a_gap(): void
    {
        $mentor = $this->mentor();
        $mentee = User::factory()->mentee()->create();
        $first = $this->slot($mentor, '2026-12-08 10:00');
        $second = $this->slot($mentor, '2026-12-08 11:30');

        $this->book($mentee, [$first->id, $second->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('slot_ids');

        $this->assertDatabaseCount('bookings', 0);
        $this->assertSame(SlotStatus::Open, $first->fresh()->status);
    }

    public function test_rejects_more_than_three_contiguous_hours(): void
    {
        $mentor = $this->mentor();
        $mentee = User::factory()->mentee()->create();
        $ids = [];
        foreach (range(10, 13) as $hour) {
            $ids[] = $this->slot($mentor, "2026-12-08 {$hour}:00")->id;
        }

        $this->book($mentee, $ids)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('slot_ids');

        $this->assertDatabaseCount('bookings', 0);
    }

    public function test_rejects_slots_of_different_mentors(): void
    {
        $mentee = User::factory()->mentee()->create();
        $ids = [
            $this->slot($this->mentor(), '2026-12-08 10:00')->id,
            $this->slot($this->mentor(), '2026-12-08 11:00')->id,
        ];

        $this->book($mentee, $ids)->assertUnprocessable()->assertJsonValidationErrors('slot_ids');
        $this->assertDatabaseCount('bookings', 0);
    }

    public function test_unknown_slot_returns_404(): void
    {
        $this->book(User::factory()->mentee()->create(), [999])
            ->assertNotFound()
            ->assertJsonPath('message', 'One of the slots was not found.');
    }

    public function test_second_booking_of_the_same_slot_returns_409(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');
        $first = User::factory()->mentee()->create();
        $second = User::factory()->mentee()->create();

        $this->book($first, [$slot->id], 'first')->assertCreated();
        $this->book($second, [$slot->id], 'second')
            ->assertStatus(409)
            ->assertJsonPath('message', 'One of these slots is no longer available.');

        $this->assertDatabaseCount('bookings', 1);
    }

    public function test_started_slot_returns_409(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-07 07:30');

        $this->book(User::factory()->mentee()->create(), [$slot->id])
            ->assertStatus(409)
            ->assertJsonPath('message', 'This slot has already started.');
    }

    public function test_idempotency_key_is_required(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');

        $this->actingAs(User::factory()->mentee()->create())
            ->postJson('/api/bookings', ['slot_ids' => [$slot->id]])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('idempotency_key');
    }

    public function test_replaying_an_idempotency_key_returns_the_original_bookings(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');
        $mentee = User::factory()->mentee()->create();

        $original = $this->book($mentee, [$slot->id], 'replay')->assertCreated()->json('data');
        $replay = $this->book($mentee, [$slot->id], 'replay')->assertCreated()->json('data');

        $this->assertSame($original, $replay);
        $this->assertDatabaseCount('bookings', 1);
    }

    public function test_replay_with_reordered_slot_ids_is_idempotent(): void
    {
        $mentor = $this->mentor();
        $mentee = User::factory()->mentee()->create();
        $first = $this->slot($mentor, '2026-12-08 10:00');
        $second = $this->slot($mentor, '2026-12-08 11:00');

        $this->book($mentee, [$first->id, $second->id], 'reorder')->assertCreated();
        $this->book($mentee, [$second->id, $first->id], 'reorder')->assertCreated();

        $this->assertDatabaseCount('bookings', 2);
    }

    public function test_reusing_an_idempotency_key_for_another_request_returns_409(): void
    {
        $mentor = $this->mentor();
        $mentee = User::factory()->mentee()->create();
        $first = $this->slot($mentor, '2026-12-08 10:00');
        $second = $this->slot($mentor, '2026-12-08 11:00');

        $this->book($mentee, [$first->id], 'same-key')->assertCreated();
        $this->book($mentee, [$second->id], 'same-key')
            ->assertStatus(409)
            ->assertJsonPath('message', 'This Idempotency-Key was already used for a different request.');

        $this->assertDatabaseCount('bookings', 1);
    }

    public function test_a_free_mentor_can_be_booked(): void
    {
        $slot = $this->slot($this->mentor(0), '2026-12-08 10:00');

        $this->book(User::factory()->mentee()->create(), [$slot->id])
            ->assertCreated()
            ->assertJsonPath('data.0.price_cents', 0);
    }

    public function test_a_mentor_without_a_price_cannot_be_booked(): void
    {
        $mentor = $this->mentor();
        $mentor->profile()->update(['hourly_price_cents' => null]);
        $slot = $this->slot($mentor, '2026-12-08 10:00');

        $this->book(User::factory()->mentee()->create(), [$slot->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('slot_ids');
    }

    public function test_mentors_and_guests_cannot_book(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');
        $payload = ['slot_ids' => [$slot->id]];

        $this->actingAs(User::factory()->mentor()->create())
            ->withHeader('Idempotency-Key', 'mentor-key')
            ->postJson('/api/bookings', $payload)
            ->assertForbidden();

        $this->app['auth']->forgetGuards();
        $this->withHeader('Idempotency-Key', 'guest-key')
            ->postJson('/api/bookings', $payload)
            ->assertUnauthorized();

        $this->assertDatabaseCount('bookings', 0);
    }

    public function test_booking_times_are_snapshots_of_the_slot(): void
    {
        $mentee = User::factory()->mentee()->create();
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');
        $this->book($mentee, [$slot->id], 'time-snapshot')->assertCreated();

        // Direct update: the slot API refuses to move a booked slot, but a
        // snapshot must not depend on the slot row at all.
        AvailabilitySlot::query()->whereKey($slot->id)->update([
            'starts_at' => '2026-12-08 12:00:00',
            'ends_at' => '2026-12-08 13:00:00',
        ]);

        $this->actingAs($mentee)->getJson('/api/bookings')
            ->assertOk()
            ->assertJsonPath('data.0.starts_at', '2026-12-08T10:00:00Z')
            ->assertJsonPath('data.0.ends_at', '2026-12-08T11:00:00Z')
            ->assertJsonPath('data.0.duration_minutes', 60);
    }

    public function test_a_cancelled_slot_can_be_booked_again(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');
        $first = User::factory()->mentee()->create();
        $bookingId = $this->book($first, [$slot->id], 'first-booking')->assertCreated()->json('data.0.id');

        $this->actingAs($first)->deleteJson("/api/bookings/{$bookingId}")->assertNoContent();

        $second = User::factory()->mentee()->create();
        $this->book($second, [$slot->id], 'second-booking')
            ->assertCreated()
            ->assertJsonPath('data.0.slot_id', $slot->id);

        $this->assertDatabaseCount('bookings', 2);
        $this->assertSame(SlotStatus::Booked, $slot->fresh()->status);
    }

    public function test_cancel_records_who_cancelled(): void
    {
        $mentor = $this->mentor();
        $slot = $this->slot($mentor, '2026-12-08 10:00');
        $mentee = User::factory()->mentee()->create();
        $bookingId = $this->book($mentee, [$slot->id], 'who-cancelled')->assertCreated()->json('data.0.id');

        $this->actingAs($mentor)->deleteJson("/api/bookings/{$bookingId}")->assertNoContent();

        $this->assertDatabaseHas('bookings', ['id' => $bookingId, 'cancelled_by' => $mentor->id]);
        $this->actingAs($mentee)->getJson('/api/bookings')
            ->assertOk()
            ->assertJsonPath('data.0.cancelled_by', $mentor->id);
    }

    public function test_mentee_can_cancel_and_the_slot_reopens(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');
        $mentee = User::factory()->mentee()->create();
        $bookingId = $this->book($mentee, [$slot->id], 'cancel')->assertCreated()->json('data.0.id');

        $this->actingAs($mentee)->deleteJson("/api/bookings/{$bookingId}")->assertNoContent();

        $this->assertDatabaseHas('bookings', ['id' => $bookingId, 'status' => BookingStatus::Cancelled->value]);
        $this->assertNotNull(Booking::findOrFail($bookingId)->cancelled_at);
        $this->assertSame(SlotStatus::Open, $slot->fresh()->status);
    }

    public function test_mentor_can_cancel_and_cancelling_twice_is_idempotent(): void
    {
        $mentor = $this->mentor();
        $slot = $this->slot($mentor, '2026-12-08 10:00');
        $bookingId = $this->book(User::factory()->mentee()->create(), [$slot->id], 'mentor-cancel')
            ->assertCreated()->json('data.0.id');

        $this->actingAs($mentor)->deleteJson("/api/bookings/{$bookingId}")->assertNoContent();
        $this->actingAs($mentor)->deleteJson("/api/bookings/{$bookingId}")->assertNoContent();

        $this->assertDatabaseHas('bookings', ['id' => $bookingId, 'status' => BookingStatus::Cancelled->value]);
        $this->assertSame(SlotStatus::Open, $slot->fresh()->status);
    }

    public function test_third_party_cannot_cancel(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');
        $bookingId = $this->book(User::factory()->mentee()->create(), [$slot->id], 'third-party')
            ->assertCreated()->json('data.0.id');

        $this->actingAs(User::factory()->mentee()->create())
            ->deleteJson("/api/bookings/{$bookingId}")
            ->assertForbidden()
            ->assertJsonPath('message', 'Only the mentee or the mentor in this session can cancel it.');

        $this->assertDatabaseHas('bookings', ['id' => $bookingId, 'status' => BookingStatus::Confirmed->value]);
    }

    public function test_cancelling_with_less_than_24_hours_notice_returns_409(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 07:00'); // 23 hours away
        $mentee = User::factory()->mentee()->create();
        $bookingId = $this->book($mentee, [$slot->id], 'late-cancel')->assertCreated()->json('data.0.id');

        $this->actingAs($mentee)->deleteJson("/api/bookings/{$bookingId}")
            ->assertStatus(409)
            ->assertJsonPath('message', 'A session can only be cancelled at least 24 hours before it starts.');

        $this->assertDatabaseHas('bookings', ['id' => $bookingId, 'status' => BookingStatus::Confirmed->value]);
    }

    public function test_unknown_booking_returns_404(): void
    {
        $this->actingAs(User::factory()->mentee()->create())
            ->deleteJson('/api/bookings/999')
            ->assertNotFound();
    }

    public function test_booking_is_rate_limited_per_mentee(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');
        $mentee = User::factory()->mentee()->create();

        for ($attempt = 0; $attempt < 10; $attempt++) {
            $this->book($mentee, [$slot->id], 'throttle')->assertCreated();
        }

        $this->book($mentee, [$slot->id], 'throttle')->assertStatus(429)->assertHeader('Retry-After');
    }
}
