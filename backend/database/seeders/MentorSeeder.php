<?php

namespace Database\Seeders;

use App\Models\AvailabilitySlot;
use App\Models\User;
use Illuminate\Database\Seeder;

class MentorSeeder extends Seeder
{
    public function run(): void
    {
        User::where('role', 'mentor')->delete();

        $mentors = [
            ['name' => 'Alice Johnson', 'email' => 'alice@example.com', 'price' => 4500],
            ['name' => 'Bob Smith', 'email' => 'bob@example.com', 'price' => 3000],
            ['name' => 'Carol White', 'email' => 'carol@example.com', 'price' => 6000],
            ['name' => 'David Brown', 'email' => 'david@example.com', 'price' => 2500],
            ['name' => 'Eva Green', 'email' => 'eva@example.com', 'price' => 5500],
        ];

        foreach ($mentors as $m) {
            $user = User::factory()->mentor()->create([
                'name' => $m['name'],
                'email' => $m['email'],
            ]);
            $user->profile->update(['hourly_price_cents' => $m['price']]);
            AvailabilitySlot::factory()->for($user, 'mentor')->at('2026-12-10 10:00', 60)->create();
            AvailabilitySlot::factory()->for($user, 'mentor')->at('2026-12-10 14:00', 30)->create();
        }
    }
}
