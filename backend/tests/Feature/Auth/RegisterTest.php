<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class RegisterTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, mixed> */
    private function payload(array $overrides = []): array
    {
        return array_merge([
            'name' => 'Ana Mentor',
            'email' => 'ana@example.com',
            'password' => 'secret-pass-1',
            'password_confirmation' => 'secret-pass-1',
            'role' => 'mentor',
            'timezone' => 'Europe/Lisbon',
        ], $overrides);
    }

    public function test_registers_a_user_and_signs_them_in(): void
    {
        $response = $this->postJson('/api/register', $this->payload());

        $response->assertCreated()
            ->assertExactJsonStructure(['data' => ['id', 'name', 'email', 'role', 'timezone', 'created_at']])
            ->assertJsonPath('data.email', 'ana@example.com')
            ->assertJsonPath('data.role', 'mentor')
            ->assertJsonPath('data.timezone', 'Europe/Lisbon');

        $this->assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/', $response->json('data.created_at'));
        $this->assertAuthenticatedAs(User::firstWhere('email', 'ana@example.com'), 'web');
        // Same PHP process: the guard still holds the just-created model, so only check the body.
        $this->getJson('/api/user')->assertSuccessful()->assertJsonPath('data.email', 'ana@example.com');
    }

    public function test_password_is_hashed(): void
    {
        $this->postJson('/api/register', $this->payload())->assertCreated();

        $this->assertNotSame('secret-pass-1', User::first()->password);
        $this->assertArrayNotHasKey('password', $this->getJson('/api/user')->json('data'));
    }

    public function test_mentee_role_is_supported(): void
    {
        $this->postJson('/api/register', $this->payload(['role' => 'mentee']))
            ->assertCreated()
            ->assertJsonPath('data.role', 'mentee');
    }

    public function test_email_is_normalised_and_unique_case_insensitively(): void
    {
        $this->postJson('/api/register', $this->payload(['email' => '  Ana@Example.COM ']))
            ->assertCreated()
            ->assertJsonPath('data.email', 'ana@example.com');

        $this->postJson('/api/logout')->assertNoContent();

        $this->postJson('/api/register', $this->payload(['email' => 'ANA@example.com']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('email');
    }

    /** @return array<string, array{array<string, mixed>, string}> */
    public static function invalidPayloads(): array
    {
        return [
            'missing name' => [['name' => ''], 'name'],
            'bad email' => [['email' => 'not-an-email'], 'email'],
            'short password' => [['password' => 'short', 'password_confirmation' => 'short'], 'password'],
            'unconfirmed password' => [['password_confirmation' => 'different-pass'], 'password'],
            'missing role' => [['role' => null], 'role'],
            'unknown role' => [['role' => 'admin'], 'role'],
            'missing timezone' => [['timezone' => null], 'timezone'],
            'invalid timezone' => [['timezone' => 'Mars/Olympus'], 'timezone'],
        ];
    }

    #[DataProvider('invalidPayloads')]
    public function test_validation(array $overrides, string $field): void
    {
        $this->postJson('/api/register', $this->payload($overrides))
            ->assertUnprocessable()
            ->assertJsonValidationErrors($field);

        $this->assertGuest('web');
        $this->assertDatabaseCount('users', 0);
    }

    public function test_requires_the_spa_origin_for_session_login(): void
    {
        $this->withHeaders(['Origin' => 'http://evil.example', 'Referer' => 'http://evil.example/'])
            ->postJson('/api/register', $this->payload())
            ->assertStatus(400);

        $this->assertDatabaseCount('users', 0);
    }
}
