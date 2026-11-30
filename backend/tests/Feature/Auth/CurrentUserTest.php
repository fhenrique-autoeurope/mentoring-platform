<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class CurrentUserTest extends TestCase
{
    use RefreshDatabase;

    public function test_guest_gets_401_json_whatever_the_accept_header(): void
    {
        $this->withHeaders(['Accept' => '*/*'])->get('/api/user')
            ->assertUnauthorized()
            ->assertExactJson(['message' => 'Unauthenticated.']);

        $this->getJson('/api/user')->assertUnauthorized();
    }

    public function test_returns_the_signed_in_user(): void
    {
        $user = User::factory()->mentor()->create(['timezone' => 'Asia/Tokyo']);

        $this->actingAs($user)->getJson('/api/user')
            ->assertOk()
            ->assertExactJson(['data' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => 'mentor',
                'timezone' => 'Asia/Tokyo',
                'created_at' => $user->created_at->utc()->format('Y-m-d\TH:i:s\Z'),
            ]]);
    }

    public function test_updates_name_and_timezone(): void
    {
        $user = User::factory()->create(['timezone' => 'UTC']);

        $this->actingAs($user)->patchJson('/api/user', ['name' => 'New Name', 'timezone' => 'Europe/Berlin'])
            ->assertOk()
            ->assertJsonPath('data.name', 'New Name')
            ->assertJsonPath('data.timezone', 'Europe/Berlin');

        $this->assertSame('Europe/Berlin', $user->fresh()->timezone);
    }

    public function test_rejects_invalid_timezone_and_role_change(): void
    {
        $user = User::factory()->mentee()->create();

        $this->actingAs($user)->patchJson('/api/user', ['timezone' => 'Nowhere/City', 'role' => 'mentor'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['timezone', 'role']);

        $this->assertTrue($user->fresh()->isMentee());
    }

    public function test_update_requires_authentication(): void
    {
        $this->patchJson('/api/user', ['name' => 'X'])->assertUnauthorized();
    }

    public function test_role_middleware_allows_only_the_given_role(): void
    {
        Route::middleware(['api', 'auth:sanctum', 'role:mentor'])
            ->get('/api/_test/mentor-only', fn () => response()->json(['ok' => true]));

        $this->actingAs(User::factory()->mentor()->create())
            ->getJson('/api/_test/mentor-only')->assertOk();

        $this->actingAs(User::factory()->mentee()->create())
            ->getJson('/api/_test/mentor-only')->assertForbidden()->assertJsonStructure(['message']);
    }
}
