<?php

namespace Database\Factories;

use App\Enums\ExperienceLevel;
use App\Models\Profile;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * Profiles are created automatically with each user (see User::booted),
 * so tests usually update `$user->profile` instead of using this factory.
 *
 * @extends Factory<Profile>
 */
class ProfileFactory extends Factory
{
    public function definition(): array
    {
        return [
            'bio' => fake()->paragraph(),
            'experience_level' => fake()->randomElement(ExperienceLevel::cases()),
            'links' => [['label' => 'GitHub', 'url' => 'https://github.com/example']],
            'avatar_url' => null,
            'hourly_price_cents' => null,
        ];
    }
}
