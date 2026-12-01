<?php

namespace Tests\Feature\Booking;

use App\Enums\BookingStatus;
use App\Enums\SlotStatus;
use App\Models\AvailabilitySlot;
use App\Models\Booking;
use App\Models\User;
use App\Services\BookingService;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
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
            ->assertJsonPath('data.0.hourly_price_cents', 4500)
            ->assertJsonPath('data.0.total_price_cents', 4500)
            ->assertJsonPath('data.0.currency', 'EUR')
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
            'hourly_price_cents' => 4500,
            'total_price_cents' => 4500,
            'currency' => 'EUR',
            'idempotency_key' => 'book-1',
            'status' => BookingStatus::Confirmed->value,
        ]);
        $this->assertDatabaseMissing('bookings', ['idempotency_key' => 'book-1', 'status' => BookingStatus::Cancelled->value]);
    }

    /** @return array<string, array{int, int, int}> minutes, hourly cents, expected total cents */
    public static function proRataCases(): array
    {
        return [
            '15 min' => [15, 4500, 1125],
            '30 min' => [30, 4500, 2250],
            '60 min' => [60, 4500, 4500],
            '90 min' => [90, 4500, 6750],
            '45 min at 33.33/h rounds half up to 25.00' => [45, 3333, 2500],
            '20 min at 10.01/h rounds down' => [20, 1001, 334],
            '15 min at 0.10/h rounds half up' => [15, 10, 3],
            'free mentor' => [60, 0, 0],
        ];
    }

    #[DataProvider('proRataCases')]
    public function test_total_price_is_pro_rata_in_integer_cents(int $minutes, int $hourly, int $total): void
    {
        $mentor = $this->mentor($hourly);
        $mentee = User::factory()->mentee()->create();
        $slot = $this->slot($mentor, '2026-12-08 10:00', $minutes);

        $this->book($mentee, [$slot->id])
            ->assertCreated()
            ->assertJsonPath('data.0.duration_minutes', $minutes)
            ->assertJsonPath('data.0.hourly_price_cents', $hourly)
            ->assertJsonPath('data.0.price_cents', $hourly)
            ->assertJsonPath('data.0.total_price_cents', $total)
            ->assertJsonPath('data.0.currency', 'EUR');

        $this->assertDatabaseHas('bookings', ['slot_id' => $slot->id, 'hourly_price_cents' => $hourly, 'total_price_cents' => $total, 'currency' => 'EUR']);
    }

    public function test_total_price_formula_for_a_12_hour_slot(): void
    {
        // A 12 h slot is a valid slot length but exceeds the 3 h booking cap, so it
        // cannot be booked end to end; the formula itself is still covered here.
        $this->assertSame(54000, BookingService::totalPriceCents(4500, 720));
        $this->assertSame(54000, BookingService::totalPriceCents(4500, 12 * 60));
    }

    public function test_each_slot_of_a_multi_slot_booking_has_its_own_total(): void
    {
        $mentor = $this->mentor(3333);
        $mentee = User::factory()->mentee()->create();
        $first = $this->slot($mentor, '2026-12-08 10:00', 45);
        $second = $this->slot($mentor, '2026-12-08 10:45', 45);

        $this->book($mentee, [$first->id, $second->id])
            ->assertCreated()
            ->assertJsonPath('data.*.total_price_cents', [2500, 2500]);
    }

    public function test_snapshots_do_not_change_when_the_mentor_changes_the_price_or_currency_config(): void
    {
        $mentor = $this->mentor(4500);
        $mentee = User::factory()->mentee()->create();
        $slot = $this->slot($mentor, '2026-12-08 10:00', 30);
        $this->book($mentee, [$slot->id])->assertCreated();

        $mentor->profile()->update(['hourly_price_cents' => 9000]);
        config(['marketplace.currency' => 'USD']);

        $this->actingAs($mentee)->getJson('/api/bookings')
            ->assertOk()
            ->assertJsonPath('data.0.hourly_price_cents', 4500)
            ->assertJsonPath('data.0.total_price_cents', 2250)
            ->assertJsonPath('data.0.currency', 'EUR');
    }

    public function test_booking_uses_the_single_configured_currency(): void
    {
        config(['marketplace.currency' => 'GBP']);
        $mentor = $this->mentor();
        $slot = $this->slot($mentor, '2026-12-08 10:00');

        $this->book(User::factory()->mentee()->create(), [$slot->id])
            ->assertCreated()
            ->assertJsonPath('data.0.currency', 'GBP');
    }

    public function test_migration_backfills_existing_bookings(): void
    {
        $booking = Booking::factory()->create([
            'starts_at' => '2026-12-08 10:00:00',
            'ends_at' => '2026-12-08 10:45:00',
            'price_cents' => 3333,
            'hourly_price_cents' => 0,
            'total_price_cents' => 0,
            'currency' => 'BRL',
        ]);

        (require database_path('migrations/2026_12_01_100000_add_prorata_prices_to_bookings_table.php'))->backfill();

        $this->assertDatabaseHas('bookings', ['id' => $booking->id, 'hourly_price_cents' => 3333, 'total_price_cents' => 2500, 'currency' => 'EUR']);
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

    public function test_duplicate_slot_ids_return_422_and_book_nothing(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');

        $this->book(User::factory()->mentee()->create(), [$slot->id, $slot->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('slot_ids.0');

        $this->assertDatabaseCount('bookings', 0);
        $this->assertDatabaseHas('availability_slots', ['id' => $slot->id, 'status' => SlotStatus::Open->value]);
    }

    public function test_replaying_a_key_after_the_booking_was_cancelled_returns_409_not_a_new_201(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-20 10:00');
        $mentee = User::factory()->mentee()->create();

        $this->book($mentee, [$slot->id], 'cancelled-key')->assertCreated();
        $id = Booking::query()->firstOrFail()->id;
        $this->actingAs($mentee)->deleteJson("/api/bookings/{$id}")->assertNoContent();

        $this->book($mentee, [$slot->id], 'cancelled-key')
            ->assertStatus(409)
            ->assertJsonPath('message', 'This Idempotency-Key belongs to a booking that was cancelled. Use a new Idempotency-Key to book again.');

        // A new key books the reopened slot.
        $this->book($mentee, [$slot->id], 'fresh-key')->assertCreated();
    }

    public function test_the_same_key_cannot_hold_two_bookings_for_one_slot(): void
    {
        $booking = Booking::factory()->create(['idempotency_key' => 'dup', 'mentee_id' => User::factory()->mentee()->create()->id]);

        $this->expectException(UniqueConstraintViolationException::class);
        Booking::factory()->create([
            'slot_id' => $booking->slot_id,
            'mentee_id' => $booking->mentee_id,
            'idempotency_key' => 'dup',
        ]);
    }

    public function test_a_concurrent_same_key_insert_returns_the_original_booking(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');
        $mentee = User::factory()->mentee()->create();

        // Simulate the race: another request commits its booking for this key right
        // after our replay check found nothing (the unique index then rejects ours).
        $raced = false;
        Booking::creating(function (Booking $booking) use (&$raced, $slot) {
            if (! $raced) {
                $raced = true;
                DB::table('bookings')->insert([
                    'slot_id' => $slot->id, 'mentee_id' => $booking->mentee_id, 'mentor_id' => $booking->mentor_id,
                    'starts_at' => $booking->starts_at, 'ends_at' => $booking->ends_at,
                    'price_cents' => 4500, 'hourly_price_cents' => 4500, 'total_price_cents' => 4500, 'currency' => 'EUR',
                    'idempotency_key' => $booking->idempotency_key, 'payload_hash' => $booking->payload_hash,
                    'status' => 'confirmed', 'created_at' => now(), 'updated_at' => now(),
                ]);
            }
        });

        $this->book($mentee, [$slot->id], 'race')->assertCreated()->assertJsonCount(1, 'data');
        $this->assertDatabaseCount('bookings', 1);
    }

    public function test_an_in_flight_retry_with_the_same_key_gets_the_original_booking_not_409(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');
        $mentee = User::factory()->mentee()->create();
        $payloadHash = hash('sha256', json_encode([$slot->id]));

        // Real path: the replay check finds nothing, then a parallel request with the
        // same key books the slot before our guarded update runs (0 rows updated).
        $raced = false;
        AvailabilitySlot::retrieved(function (AvailabilitySlot $s) use (&$raced, $mentee, $payloadHash) {
            if ($raced) {
                return;
            }
            $raced = true;
            DB::table('availability_slots')->where('id', $s->id)->update(['status' => SlotStatus::Booked->value]);
            DB::table('bookings')->insert([
                'slot_id' => $s->id, 'mentee_id' => $mentee->id, 'mentor_id' => $s->mentor_id,
                'starts_at' => $s->starts_at, 'ends_at' => $s->ends_at,
                'price_cents' => 4500, 'hourly_price_cents' => 4500, 'total_price_cents' => 4500, 'currency' => 'EUR',
                'idempotency_key' => 'inflight', 'payload_hash' => $payloadHash,
                'status' => 'confirmed', 'created_at' => now(), 'updated_at' => now(),
            ]);
        });

        $this->book($mentee, [$slot->id], 'inflight')->assertCreated()->assertJsonCount(1, 'data');
        $this->assertDatabaseCount('bookings', 1);
    }

    public function test_a_different_user_hitting_the_lost_race_still_gets_409(): void
    {
        $slot = $this->slot($this->mentor(), '2026-12-08 10:00');
        $this->book(User::factory()->mentee()->create(), [$slot->id], 'winner')->assertCreated();

        $this->book(User::factory()->mentee()->create(), [$slot->id], 'winner')->assertStatus(409);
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
