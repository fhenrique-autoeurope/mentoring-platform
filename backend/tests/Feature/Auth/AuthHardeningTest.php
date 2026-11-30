<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Providers\AppServiceProvider;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Fixes from the PR #2 review.
 */
class AuthHardeningTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, mixed> */
    private function registration(array $overrides = []): array
    {
        return array_merge([
            'name' => 'Ana',
            'email' => 'ana@example.com',
            'password' => 'secret-pass-1',
            'password_confirmation' => 'secret-pass-1',
            'role' => 'mentee',
            'timezone' => 'Europe/Lisbon',
        ], $overrides);
    }

    /** @return array<string, array{string}> */
    public static function legacyTimezones(): array
    {
        return [
            'Asia/Calcutta' => ['Asia/Calcutta'],
            'Europe/Kiev' => ['Europe/Kiev'],
            'America/Buenos_Aires' => ['America/Buenos_Aires'],
            'Etc/GMT+3' => ['Etc/GMT+3'],
            'US/Eastern' => ['US/Eastern'],
        ];
    }

    #[DataProvider('legacyTimezones')]
    public function test_legacy_timezone_names_are_accepted_at_registration(string $zone): void
    {
        $this->postJson('/api/register', $this->registration(['timezone' => $zone]))
            ->assertCreated()
            ->assertJsonPath('data.timezone', $zone);
    }

    #[DataProvider('legacyTimezones')]
    public function test_legacy_timezone_names_are_accepted_on_update(string $zone): void
    {
        $this->actingAs(User::factory()->create())
            ->patchJson('/api/user', ['timezone' => $zone])
            ->assertOk()
            ->assertJsonPath('data.timezone', $zone);
    }

    public function test_login_is_throttled_per_ip_across_emails(): void
    {
        // Password spraying: one wrong attempt per email stays under the per-email
        // lockout, so only the per-IP limit can stop it.
        for ($i = 0; $i < AppServiceProvider::LOGIN_PER_IP_PER_MINUTE; $i++) {
            $this->postJson('/api/login', ['email' => "user{$i}@example.com", 'password' => 'guess'])
                ->assertUnprocessable();
        }

        $response = $this->postJson('/api/login', ['email' => 'another@example.com', 'password' => 'guess'])
            ->assertStatus(429)
            ->assertHeader('Retry-After');

        $seconds = (int) $response->headers->get('Retry-After');
        $response->assertJsonPath('message', "Too many attempts. Try again in {$seconds} seconds.");
    }

    public function test_login_throttle_is_per_ip(): void
    {
        for ($i = 0; $i < AppServiceProvider::LOGIN_PER_IP_PER_MINUTE; $i++) {
            $this->postJson('/api/login', ['email' => "user{$i}@example.com", 'password' => 'guess']);
        }

        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.2'])
            ->postJson('/api/login', ['email' => 'user0@example.com', 'password' => 'guess'])
            ->assertUnprocessable();
    }

    public function test_register_is_throttled_per_ip(): void
    {
        for ($i = 0; $i < AppServiceProvider::REGISTER_PER_IP_PER_HOUR; $i++) {
            $this->postJson('/api/register', $this->registration(['email' => "new{$i}@example.com"]))->assertCreated();
            $this->postJson('/api/logout')->assertNoContent();
        }

        $response = $this->postJson('/api/register', $this->registration(['email' => 'one-more@example.com']))
            ->assertStatus(429)
            ->assertHeader('Retry-After');

        $seconds = (int) $response->headers->get('Retry-After');
        $this->assertGreaterThan(60, $seconds); // hourly limit
        $response->assertJsonPath('message', "Too many attempts. Try again in {$seconds} seconds.");

        $this->assertDatabaseMissing('users', ['email' => 'one-more@example.com']);
    }

    /** @return array<string, array{mixed}> */
    public static function roleValues(): array
    {
        return ['null' => [null], 'empty string' => [''], 'mentor' => ['mentor'], 'array' => [[]]];
    }

    #[DataProvider('roleValues')]
    public function test_any_role_key_on_update_is_rejected(mixed $role): void
    {
        $user = User::factory()->mentee()->create();

        $this->actingAs($user)->patchJson('/api/user', ['name' => 'Changed', 'role' => $role])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('role');

        $this->assertTrue($user->fresh()->isMentee());
        $this->assertNotSame('Changed', $user->fresh()->name);
    }

    public function test_password_may_be_72_bytes(): void
    {
        $password = str_repeat('a', 72);

        $this->postJson('/api/register', $this->registration(['password' => $password, 'password_confirmation' => $password]))
            ->assertCreated();
    }

    public function test_password_over_72_bytes_is_rejected(): void
    {
        $password = str_repeat('a', 73);

        $this->postJson('/api/register', $this->registration(['password' => $password, 'password_confirmation' => $password]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('password');
    }

    public function test_password_limit_counts_bytes_not_characters(): void
    {
        $password = str_repeat('€', 25); // 25 characters, 75 bytes

        $this->postJson('/api/register', $this->registration(['password' => $password, 'password_confirmation' => $password]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('password');
    }

    public function test_role_is_not_mass_assignable(): void
    {
        $user = new User(['name' => 'X', 'role' => 'mentor']);

        $this->assertArrayNotHasKey('role', $user->getAttributes());
    }

    public function test_registration_still_sets_the_requested_role(): void
    {
        $this->postJson('/api/register', $this->registration(['role' => 'mentor']))
            ->assertCreated()
            ->assertJsonPath('data.role', 'mentor');

        $this->assertTrue(User::firstWhere('email', 'ana@example.com')->isMentor());
    }

    public function test_lockout_key_does_not_merge_similar_emails(): void
    {
        User::factory()->create(['email' => 'strasse@example.com', 'password' => 'correct-horse']);

        // Five failures for a different address that transliterates to the same string.
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/login', ['email' => 'straße@example.com', 'password' => 'wrong'])
                ->assertJsonPath('errors.email.0', __('auth.failed')); // a credential failure, so it counts
        }
        $this->postJson('/api/login', ['email' => 'straße@example.com', 'password' => 'wrong'])->assertStatus(429);

        $this->postJson('/api/login', ['email' => 'strasse@example.com', 'password' => 'correct-horse'])->assertOk();
    }

    public function test_mutating_requests_without_a_csrf_token_get_419(): void
    {
        // CSRF checks are skipped while running unit tests; behave like a real environment.
        $this->app['env'] = 'local';

        $this->postJson('/api/login', ['email' => 'a@example.com', 'password' => 'x'])
            ->assertStatus(419)
            ->assertJsonPath('message', 'CSRF token mismatch.');

        $this->withSession(['_token' => 'test-token'])
            ->withHeader('X-CSRF-TOKEN', 'test-token')
            ->postJson('/api/login', ['email' => 'a@example.com', 'password' => 'x'])
            ->assertUnprocessable();
    }
}
