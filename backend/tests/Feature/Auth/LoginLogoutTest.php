<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LoginLogoutTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->mentee()->create([
            'email' => 'joao@example.com',
            'password' => 'correct-horse',
            'timezone' => 'America/Sao_Paulo',
        ]);
    }

    public function test_logs_in_with_valid_credentials(): void
    {
        $this->postJson('/api/login', ['email' => 'joao@example.com', 'password' => 'correct-horse'])
            ->assertOk()
            ->assertJsonPath('data.id', $this->user->id)
            ->assertJsonPath('data.role', 'mentee')
            ->assertJsonPath('data.timezone', 'America/Sao_Paulo');

        $this->assertAuthenticatedAs($this->user, 'web');
    }

    public function test_email_is_case_insensitive(): void
    {
        $this->postJson('/api/login', ['email' => ' JOAO@example.com', 'password' => 'correct-horse'])
            ->assertOk();
    }

    public function test_rejects_wrong_password_on_the_email_field(): void
    {
        $this->postJson('/api/login', ['email' => 'joao@example.com', 'password' => 'wrong'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('email');

        $this->assertGuest('web');
    }

    public function test_rejects_unknown_email_with_the_same_error(): void
    {
        $wrongPassword = $this->postJson('/api/login', ['email' => 'joao@example.com', 'password' => 'wrong'])->json();
        $unknownEmail = $this->postJson('/api/login', ['email' => 'nobody@example.com', 'password' => 'wrong'])->json();

        $this->assertSame($wrongPassword, $unknownEmail);
    }

    public function test_requires_email_and_password(): void
    {
        $this->postJson('/api/login', [])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['email', 'password']);
    }

    public function test_locks_out_after_too_many_failed_attempts(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/login', ['email' => 'joao@example.com', 'password' => 'wrong'])->assertUnprocessable();
        }

        $response = $this->postJson('/api/login', ['email' => 'joao@example.com', 'password' => 'correct-horse'])
            ->assertStatus(429)
            ->assertHeader('Retry-After');

        $seconds = (int) $response->headers->get('Retry-After');
        $this->assertGreaterThan(0, $seconds);
        $this->assertLessThanOrEqual(60, $seconds);
        $response->assertJsonPath('message', "Too many attempts. Try again in {$seconds} seconds.");

        $this->assertGuest('web');
    }

    public function test_logout_ends_the_session(): void
    {
        $this->postJson('/api/login', ['email' => 'joao@example.com', 'password' => 'correct-horse'])->assertOk();

        $this->postJson('/api/logout')->assertNoContent();

        $this->assertGuest('web');
    }

    public function test_logout_requires_authentication(): void
    {
        $this->postJson('/api/logout')->assertUnauthorized();
    }
}
