<?php

namespace Database\Factories;

use App\Enums\SlotStatus;
use App\Models\AvailabilitySlot;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<AvailabilitySlot>
 */
class AvailabilitySlotFactory extends Factory
{
    public function definition(): array
    {
        $start = now()->utc()->addDays(fake()->numberBetween(1, 30))->setTime(fake()->numberBetween(8, 18), 0);

        return [
            'mentor_id' => User::factory()->mentor(),
            'starts_at' => $start,
            'ends_at' => $start->copy()->addHour(),
            'status' => SlotStatus::Open,
        ];
    }

    /** Place the slot at a given UTC start with a length in minutes. */
    public function at(string $startUtc, int $minutes = 60): static
    {
        return $this->state(fn () => [
            'starts_at' => now()->parse($startUtc, 'UTC'),
            'ends_at' => now()->parse($startUtc, 'UTC')->addMinutes($minutes),
        ]);
    }

    public function booked(): static
    {
        return $this->state(fn () => ['status' => SlotStatus::Booked]);
    }
}
