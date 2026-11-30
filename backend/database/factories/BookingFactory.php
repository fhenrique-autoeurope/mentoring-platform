<?php

namespace Database\Factories;

use App\Enums\BookingStatus;
use App\Models\AvailabilitySlot;
use App\Models\Booking;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Booking>
 */
class BookingFactory extends Factory
{
    public function definition(): array
    {
        $slot = AvailabilitySlot::factory()->create();

        return [
            'slot_id' => $slot->id,
            'mentee_id' => User::factory(),
            'mentor_id' => $slot->mentor_id,
            'starts_at' => $slot->starts_at,
            'ends_at' => $slot->ends_at,
            'price_cents' => 4500,
            'hourly_price_cents' => 4500,
            'total_price_cents' => 4500,
            'currency' => config('marketplace.currency'),
            'idempotency_key' => fake()->uuid(),
            'payload_hash' => hash('sha256', (string) $slot->id),
            'status' => BookingStatus::Confirmed,
        ];
    }

    public function cancelled(): static
    {
        return $this->state(fn () => [
            'status' => BookingStatus::Cancelled,
            'cancelled_at' => now(),
        ]);
    }
}
