<?php

namespace Tests\Feature\Profile;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PublicProfileTest extends TestCase
{
    use RefreshDatabase;

    private function mentor(): User
    {
        $mentor = User::factory()->mentor()->create(['name' => 'Ana', 'timezone' => 'Europe/Lisbon']);
        $mentor->profile->update(['bio' => 'Hi', 'experience_level' => 'lead', 'hourly_price_cents' => 6000]);
        $mentor->profile->syncSkills(['laravel']);

        return $mentor;
    }

    public function test_guest_can_view_a_mentor_profile_without_private_data(): void
    {
        $mentor = $this->mentor();

        $response = $this->getJson("/api/users/{$mentor->id}/profile")->assertOk()
            ->assertJsonPath('data.name', 'Ana')
            ->assertJsonPath('data.role', 'mentor')
            ->assertJsonPath('data.skills', ['laravel'])
            ->assertJsonPath('data.bio', 'Hi')
            ->assertJsonPath('data.hourly_price_cents', 6000)
            ->assertJsonPath('data.currency', 'EUR');

        $this->assertArrayNotHasKey('email', $response->json('data'));
        $this->assertArrayNotHasKey('missing_fields', $response->json('data'));
    }

    public function test_guest_cannot_view_a_mentee_profile(): void
    {
        $mentee = User::factory()->mentee()->create();

        $this->getJson("/api/users/{$mentee->id}/profile")->assertUnauthorized();
    }

    public function test_signed_in_user_can_view_a_mentee_profile(): void
    {
        $mentee = User::factory()->mentee()->create(['name' => 'João']);

        $this->actingAs($this->mentor())->getJson("/api/users/{$mentee->id}/profile")
            ->assertOk()
            ->assertJsonPath('data.name', 'João')
            ->assertJsonPath('data.role', 'mentee')
            ->assertJsonPath('data.hourly_price_cents', null);
    }

    public function test_incomplete_profile_is_still_viewable(): void
    {
        $mentor = User::factory()->mentor()->create();

        $this->getJson("/api/users/{$mentor->id}/profile")
            ->assertOk()
            ->assertJsonPath('data.bio', null)
            ->assertJsonPath('data.skills', [])
            ->assertJsonPath('data.hourly_price_cents', null);
    }

    public function test_edits_are_reflected_in_the_public_view(): void
    {
        $mentor = $this->mentor();
        $this->actingAs($mentor)->patchJson('/api/profile', ['bio' => 'New bio', 'hourly_price_cents' => 7000])->assertOk();

        $this->getJson("/api/users/{$mentor->id}/profile")
            ->assertJsonPath('data.bio', 'New bio')
            ->assertJsonPath('data.hourly_price_cents', 7000);
    }

    public function test_unknown_user_is_404(): void
    {
        $this->getJson('/api/users/999/profile')->assertNotFound();
        $this->getJson('/api/users/abc/profile')->assertNotFound();
    }
}
