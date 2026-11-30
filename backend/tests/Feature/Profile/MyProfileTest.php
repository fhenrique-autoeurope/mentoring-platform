<?php

namespace Tests\Feature\Profile;

use App\Models\Profile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class MyProfileTest extends TestCase
{
    use RefreshDatabase;

    private function fullMentorPayload(): array
    {
        return [
            'bio' => 'Backend developer, 10 years of PHP.',
            'skills' => ['Laravel', ' PHP ', 'sql'],
            'experience_level' => 'senior',
            'links' => [['label' => 'GitHub', 'url' => 'https://github.com/ana']],
            'avatar_url' => 'https://example.com/ana.png',
            'hourly_price_cents' => 4500,
        ];
    }

    public function test_a_profile_exists_right_after_registration(): void
    {
        $this->postJson('/api/register', [
            'name' => 'Ana', 'email' => 'ana@example.com', 'password' => 'secret-pass-1',
            'password_confirmation' => 'secret-pass-1', 'role' => 'mentor', 'timezone' => 'Europe/Lisbon',
        ])->assertCreated();

        $this->getJson('/api/profile')
            ->assertSuccessful()
            ->assertJsonPath('data.name', 'Ana')
            ->assertJsonPath('data.role', 'mentor')
            ->assertJsonPath('data.timezone', 'Europe/Lisbon')
            ->assertJsonPath('data.skills', [])
            ->assertJsonPath('data.links', [])
            ->assertJsonPath('data.missing_fields', ['bio', 'skills', 'experience_level', 'links', 'avatar_url', 'hourly_price_cents']);
    }

    public function test_requires_authentication(): void
    {
        $this->getJson('/api/profile')->assertUnauthorized();
        $this->putJson('/api/profile', ['bio' => 'x'])->assertUnauthorized();
    }

    public function test_mentor_can_fill_the_whole_profile(): void
    {
        $mentor = User::factory()->mentor()->create(['name' => 'Ana', 'timezone' => 'Europe/Lisbon']);

        $response = $this->actingAs($mentor)->putJson('/api/profile', $this->fullMentorPayload());

        $response->assertOk()->assertExactJson(['data' => [
            'user_id' => $mentor->id,
            'name' => 'Ana',
            'role' => 'mentor',
            'bio' => 'Backend developer, 10 years of PHP.',
            'skills' => ['laravel', 'php', 'sql'],
            'experience_level' => 'senior',
            'links' => [['label' => 'GitHub', 'url' => 'https://github.com/ana']],
            'avatar_url' => 'https://example.com/ana.png',
            'hourly_price_cents' => 4500,
            'currency' => 'EUR',
            'timezone' => 'Europe/Lisbon',
            'updated_at' => $mentor->profile->fresh()->updated_at->utc()->format('Y-m-d\TH:i:s\Z'),
            'missing_fields' => [],
        ]]);

        $this->getJson('/api/profile')->assertOk()->assertJsonPath('data.skills', ['laravel', 'php', 'sql']);
    }

    public function test_patch_only_changes_sent_fields_and_null_clears(): void
    {
        $mentor = User::factory()->mentor()->create();
        $this->actingAs($mentor)->putJson('/api/profile', $this->fullMentorPayload())->assertOk();

        $this->patchJson('/api/profile', ['bio' => 'Updated bio', 'avatar_url' => null])
            ->assertOk()
            ->assertJsonPath('data.bio', 'Updated bio')
            ->assertJsonPath('data.avatar_url', null)
            ->assertJsonPath('data.skills', ['laravel', 'php', 'sql'])
            ->assertJsonPath('data.hourly_price_cents', 4500)
            ->assertJsonPath('data.missing_fields', ['avatar_url']);
    }

    public function test_price_sent_as_a_json_float_is_rejected(): void
    {
        $mentor = User::factory()->mentor()->create();

        // Raw body: PHP would encode 4500.0 as 4500.
        $this->actingAs($mentor)
            ->call('PATCH', '/api/profile', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'], '{"hourly_price_cents": 4500.0}')
            ->assertUnprocessable()
            ->assertJsonValidationErrors('hourly_price_cents');
    }

    public function test_put_replaces_the_whole_profile(): void
    {
        $mentor = User::factory()->mentor()->create();
        $this->actingAs($mentor)->putJson('/api/profile', $this->fullMentorPayload())->assertOk();

        $this->putJson('/api/profile', ['bio' => 'Only a bio now'])
            ->assertOk()
            ->assertJsonPath('data.bio', 'Only a bio now')
            ->assertJsonPath('data.skills', [])
            ->assertJsonPath('data.links', [])
            ->assertJsonPath('data.experience_level', null)
            ->assertJsonPath('data.avatar_url', null)
            ->assertJsonPath('data.hourly_price_cents', null);
    }

    public function test_null_clears_lists_like_an_empty_array(): void
    {
        $mentor = User::factory()->mentor()->create();
        $this->actingAs($mentor)->putJson('/api/profile', $this->fullMentorPayload())->assertOk();

        $this->patchJson('/api/profile', ['skills' => null, 'links' => null])
            ->assertOk()
            ->assertJsonPath('data.skills', [])
            ->assertJsonPath('data.links', []);
    }

    public function test_links_are_always_returned_as_a_list(): void
    {
        $mentor = User::factory()->mentor()->create();

        $this->actingAs($mentor)->patchJson('/api/profile', ['links' => [['label' => 'Site', 'url' => 'https://ana.dev']]])->assertOk();

        $this->assertSame('[{"label":"Site","url":"https:\\/\\/ana.dev"}]', json_encode($this->getJson("/api/users/{$mentor->id}/profile")->json('data.links')));
    }

    public function test_mentee_may_send_a_null_price_but_it_stays_null(): void
    {
        $mentee = User::factory()->mentee()->create();

        $this->actingAs($mentee)->putJson('/api/profile', ['bio' => 'Hi', 'hourly_price_cents' => null])
            ->assertOk()
            ->assertJsonPath('data.hourly_price_cents', null);
    }

    public function test_migration_backfills_profiles_for_existing_accounts(): void
    {
        $user = User::factory()->mentor()->create();
        $migration = require database_path('migrations/2026_11_30_130000_create_profiles_table.php');

        $migration->down();
        $migration->up();

        $this->assertDatabaseHas('profiles', ['user_id' => $user->id]);
    }

    public function test_skills_are_replaced_and_can_be_cleared(): void
    {
        $user = User::factory()->mentee()->create();
        $this->actingAs($user)->patchJson('/api/profile', ['skills' => ['vue', 'css']])->assertOk();

        $this->patchJson('/api/profile', ['skills' => ['Go']])->assertOk()->assertJsonPath('data.skills', ['go']);
        $this->patchJson('/api/profile', ['skills' => []])->assertOk()->assertJsonPath('data.skills', []);
    }

    public function test_mentee_profile_has_no_price(): void
    {
        $mentee = User::factory()->mentee()->create();

        $this->actingAs($mentee)->getJson('/api/profile')
            ->assertOk()
            ->assertJsonPath('data.hourly_price_cents', null)
            ->assertJsonPath('data.currency', null)
            ->assertJsonMissingPath('data.missing_fields.5');

        $this->assertNotContains('hourly_price_cents', $this->getJson('/api/profile')->json('data.missing_fields'));

        $this->patchJson('/api/profile', ['hourly_price_cents' => 3000])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('hourly_price_cents');
    }

    /** @return array<string, array{array<string, mixed>, string}> */
    public static function invalidPayloads(): array
    {
        return [
            'bio too long' => [['bio' => str_repeat('a', 2001)], 'bio'],
            'unknown level' => [['experience_level' => 'guru'], 'experience_level'],
            'avatar not a url' => [['avatar_url' => 'not a url'], 'avatar_url'],
            'avatar http' => [['avatar_url' => 'http://example.com/a.png'], 'avatar_url'],
            'skills as object' => [['skills' => ['a' => 'php']], 'skills'],
            'links as object' => [['links' => ['x' => ['label' => 'x', 'url' => 'https://x.dev']]], 'links'],
            'links empty object' => [['links' => ['x' => []]], 'links'],
            'price true' => [['hourly_price_cents' => true], 'hourly_price_cents'],
            'price numeric string' => [['hourly_price_cents' => '4500'], 'hourly_price_cents'],
            'avatar javascript url' => [['avatar_url' => 'javascript:alert(1)'], 'avatar_url'],
            'skills not array' => [['skills' => 'php'], 'skills'],
            'too many skills' => [['skills' => array_map(fn ($i) => "skill{$i}", range(1, 21))], 'skills'],
            'skill too long' => [['skills' => [str_repeat('a', 51)]], 'skills.0'],
            'duplicate skills' => [['skills' => ['PHP', 'php']], 'skills.0'],
            'too many links' => [['links' => array_fill(0, 6, ['label' => 'x', 'url' => 'https://x.dev'])], 'links'],
            'link without url' => [['links' => [['label' => 'x']]], 'links.0.url'],
            'link ftp url' => [['links' => [['label' => 'x', 'url' => 'ftp://x.dev']]], 'links.0.url'],
            'link extra key' => [['links' => [['label' => 'x', 'url' => 'https://x.dev', 'evil' => 1]]], 'links.0'],
            'negative price' => [['hourly_price_cents' => -1], 'hourly_price_cents'],
            'decimal price' => [['hourly_price_cents' => 45.5], 'hourly_price_cents'],
            'price too high' => [['hourly_price_cents' => 1_000_001], 'hourly_price_cents'],
        ];
    }

    #[DataProvider('invalidPayloads')]
    public function test_validation(array $payload, string $field): void
    {
        $mentor = User::factory()->mentor()->create();

        $this->actingAs($mentor)->patchJson('/api/profile', $payload)
            ->assertUnprocessable()
            ->assertJsonValidationErrors($field);
    }

    public function test_cannot_edit_someone_elses_profile(): void
    {
        $owner = User::factory()->mentor()->create();
        $other = User::factory()->mentor()->create();
        $this->actingAs($owner)->patchJson('/api/profile', ['bio' => 'Mine'])->assertOk();

        // There is no endpoint that takes another user's id for editing; /api/profile is always "me".
        $this->actingAs($other)->patchJson('/api/profile', ['bio' => 'Hacked'])->assertOk();

        $this->assertSame('Mine', $owner->profile->fresh()->bio);
        $this->assertSame('Hacked', $other->profile->fresh()->bio);
        $this->putJson("/api/users/{$owner->id}/profile", ['bio' => 'x'])->assertStatus(405);
    }

    public function test_profile_is_created_for_accounts_without_one(): void
    {
        $user = User::factory()->mentor()->create();
        Profile::query()->delete();

        $this->actingAs($user->fresh())->getJson('/api/profile')->assertSuccessful()->assertJsonPath('data.user_id', $user->id);
        $this->assertSame(1, Profile::count());
    }
}
