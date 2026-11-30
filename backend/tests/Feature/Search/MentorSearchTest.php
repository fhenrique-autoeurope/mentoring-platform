<?php

namespace Tests\Feature\Search;

use App\Models\AvailabilitySlot;
use App\Models\User;
use App\Providers\AppServiceProvider;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class MentorSearchTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        // Fixed "now": Monday 2026-12-07 08:00 UTC.
        Carbon::setTestNow('2026-12-07 08:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /**
     * @param  list<string>  $skills
     * @param  list<string>  $slotStartsUtc
     */
    private function mentor(string $name, ?int $price, array $skills, array $slotStartsUtc): User
    {
        $mentor = User::factory()->mentor()->create(['name' => $name, 'timezone' => 'Europe/Lisbon']);
        $mentor->profile->update(['bio' => "{$name} bio", 'experience_level' => 'senior', 'hourly_price_cents' => $price]);
        $mentor->profile->syncSkills($skills);

        foreach ($slotStartsUtc as $start) {
            AvailabilitySlot::factory()->for($mentor, 'mentor')->at($start)->create();
        }

        return $mentor;
    }

    private function search(array $query = []): TestResponse
    {
        return $this->getJson('/api/mentors?'.http_build_query($query));
    }

    public function test_lists_only_bookable_mentors_sorted_by_next_slot(): void
    {
        $later = $this->mentor('Later', 5000, ['php'], ['2026-12-10 10:00']);
        $sooner = $this->mentor('Sooner', 6000, ['vue'], ['2026-12-08 10:00', '2026-12-09 10:00']);
        $this->mentor('Only past', 5000, ['php'], ['2026-12-06 10:00']);
        $this->mentor('No price', null, ['php'], ['2026-12-08 10:00']);
        $this->mentor('No slots', 5000, ['php'], []);
        $booked = $this->mentor('Only booked', 5000, ['php'], []);
        AvailabilitySlot::factory()->for($booked, 'mentor')->at('2026-12-08 10:00')->booked()->create();
        $mentee = User::factory()->mentee()->create();
        AvailabilitySlot::factory()->for($mentee, 'mentor')->at('2026-12-08 10:00')->create(); // not a mentor

        $this->search()
            ->assertOk()
            ->assertJsonPath('data.*.user_id', [$sooner->id, $later->id])
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('available_mentors_total', 2);
    }

    public function test_result_shape(): void
    {
        $mentor = $this->mentor('Ana', 4500, ['laravel', 'php'], ['2026-12-08 10:00', '2026-12-09 10:00']);
        $mentor->profile->update(['bio' => str_repeat('a', 250), 'avatar_url' => 'https://example.com/a.png']);

        $result = $this->search()->assertOk()->json('data.0');

        $this->assertSame([
            'user_id' => $mentor->id,
            'name' => 'Ana',
            'bio_excerpt' => str_repeat('a', 200).'...',
            'skills' => ['laravel', 'php'],
            'experience_level' => 'senior',
            'avatar_url' => 'https://example.com/a.png',
            'hourly_price_cents' => 4500,
            'currency' => 'EUR',
            'timezone' => 'Europe/Lisbon',
            'next_slot_at' => '2026-12-08T10:00:00Z',
            'matching_slots_count' => 2,
        ], array_diff_key($result, ['slots' => true]));

        $this->assertSame(['id', 'mentor_id', 'starts_at', 'ends_at', 'duration_minutes', 'status', 'total_price_cents', 'currency'], array_keys($result['slots'][0]));
        $this->assertSame('2026-12-08T10:00:00Z', $result['slots'][0]['starts_at']);
        $this->assertArrayNotHasKey('email', $result);
    }

    public function test_filters_by_skill_case_insensitively_requiring_all(): void
    {
        $both = $this->mentor('Both', 5000, ['laravel', 'vue'], ['2026-12-08 10:00']);
        $laravel = $this->mentor('Laravel', 5000, ['laravel'], ['2026-12-08 11:00']);
        $this->mentor('Go', 5000, ['go'], ['2026-12-08 12:00']);

        $this->search(['skill' => 'Laravel'])->assertJsonPath('data.*.user_id', [$both->id, $laravel->id]);
        $this->search(['skill' => ' laravel , VUE '])->assertJsonPath('data.*.user_id', [$both->id]);
        $this->search(['skill' => 'rust'])->assertJsonPath('data', [])->assertJsonPath('available_mentors_total', 3);
    }

    public function test_filters_by_price_range(): void
    {
        $cheap = $this->mentor('Cheap', 2000, [], ['2026-12-08 10:00']);
        $mid = $this->mentor('Mid', 5000, [], ['2026-12-08 11:00']);
        $this->mentor('Pricey', 9000, [], ['2026-12-08 12:00']);

        $this->search(['max_price_cents' => 5000])->assertJsonPath('data.*.user_id', [$cheap->id, $mid->id]);
        $this->search(['min_price_cents' => 3000, 'max_price_cents' => 6000])->assertJsonPath('data.*.user_id', [$mid->id]);
        $this->search(['min_price_cents' => 5000, 'max_price_cents' => 5000])->assertJsonPath('data.*.user_id', [$mid->id]);
    }

    public function test_filters_by_date_window_and_only_returns_matching_slots(): void
    {
        $mentor = $this->mentor('Ana', 5000, [], ['2026-12-08 10:00', '2026-12-15 10:00', '2026-12-16 10:00']);
        $this->mentor('Only next week', 5000, [], ['2026-12-20 10:00']);

        // 15 Dec 00:00 in Lisbon (UTC+0) to 17 Dec, local window.
        $this->search(['from' => '2026-12-15T00:00:00+00:00', 'to' => '2026-12-17T00:00:00+00:00'])
            ->assertOk()
            ->assertJsonPath('data.*.user_id', [$mentor->id])
            ->assertJsonPath('data.0.next_slot_at', '2026-12-15T10:00:00Z')
            ->assertJsonPath('data.0.matching_slots_count', 2)
            ->assertJsonPath('data.0.slots.*.starts_at', ['2026-12-15T10:00:00Z', '2026-12-16T10:00:00Z'])
            ->assertJsonPath('filters.from', '2026-12-15T00:00:00Z')
            ->assertJsonPath('filters.to', '2026-12-17T00:00:00Z');
    }

    public function test_window_respects_time_zone_offsets(): void
    {
        // 23:30 UTC on the 8th is 08:30 on the 9th in Tokyo (UTC+9).
        $mentor = $this->mentor('Ana', 5000, [], ['2026-12-08 23:30']);

        // "The 9th" for a Tokyo user = 2026-12-08T15:00Z .. 2026-12-09T15:00Z: included.
        $this->search(['from' => '2026-12-09T00:00:00+09:00', 'to' => '2026-12-10T00:00:00+09:00'])
            ->assertJsonPath('data.*.user_id', [$mentor->id]);
        // "The 9th" for a UTC user starts after the slot: excluded.
        $this->search(['from' => '2026-12-09T00:00:00+00:00', 'to' => '2026-12-10T00:00:00+00:00'])
            ->assertJsonPath('data.*.user_id', []);
        // "The 8th" for a São Paulo user (UTC-3) = 03:00Z on the 8th .. 03:00Z on the 9th: included.
        $this->search(['from' => '2026-12-08T00:00:00-03:00', 'to' => '2026-12-09T00:00:00-03:00'])
            ->assertJsonPath('data.*.user_id', [$mentor->id]);
    }

    public function test_from_in_the_past_is_clamped_to_now(): void
    {
        $this->mentor('Ana', 5000, [], ['2026-12-06 10:00', '2026-12-08 10:00']);

        $this->search(['from' => '2026-12-01T00:00:00Z'])
            ->assertJsonPath('data.0.slots.*.starts_at', ['2026-12-08T10:00:00Z'])
            ->assertJsonPath('filters.from', '2026-12-07T08:00:00Z');
    }

    public function test_limits_slots_per_mentor_but_counts_all(): void
    {
        $starts = array_map(fn ($d) => '2026-12-'.str_pad((string) $d, 2, '0', STR_PAD_LEFT).' 10:00', range(8, 14));
        $this->mentor('Busy', 5000, [], $starts);

        $this->search()
            ->assertJsonCount(5, 'data.0.slots')
            ->assertJsonPath('data.0.matching_slots_count', 7);
    }

    public function test_paginates_and_ties_sort_by_price(): void
    {
        $a = $this->mentor('A', 7000, [], ['2026-12-08 10:00']);
        $b = $this->mentor('B', 3000, [], ['2026-12-08 10:00']);
        $c = $this->mentor('C', 5000, [], ['2026-12-09 10:00']);

        $this->search(['per_page' => 2])
            ->assertJsonPath('data.*.user_id', [$b->id, $a->id])
            ->assertJsonPath('meta.total', 3)
            ->assertJsonPath('meta.last_page', 2);
        $this->search(['per_page' => 2, 'page' => 2])->assertJsonPath('data.*.user_id', [$c->id]);
    }

    public function test_empty_marketplace_reports_zero_available(): void
    {
        $this->search()
            ->assertOk()
            ->assertJsonPath('data', [])
            ->assertJsonPath('meta.total', 0)
            ->assertJsonPath('available_mentors_total', 0)
            ->assertJsonPath('filters.skills', []);
    }

    /** @return array<string, array{array<string, mixed>, string}> */
    public static function invalidQueries(): array
    {
        return [
            'from without offset' => [['from' => '2026-12-08T10:00:00'], 'from'],
            'to before from' => [['from' => '2026-12-10T00:00:00Z', 'to' => '2026-12-09T00:00:00Z'], 'to'],
            'to in the past' => [['to' => '2026-12-01T00:00:00Z'], 'to'],
            'window too long' => [['to' => '2028-01-01T00:00:00Z'], 'to'],
            'negative price' => [['min_price_cents' => -1], 'min_price_cents'],
            'price not a number' => [['max_price_cents' => 'cheap'], 'max_price_cents'],
            'max below min' => [['min_price_cents' => 5000, 'max_price_cents' => 1000], 'max_price_cents'],
            'too many skills' => [['skill' => 'a,b,c,d,e,f'], 'skill'],
            'per_page too big' => [['per_page' => 51], 'per_page'],
        ];
    }

    #[DataProvider('invalidQueries')]
    public function test_validates_the_query(array $query, string $field): void
    {
        $this->search($query)->assertUnprocessable()->assertJsonValidationErrors($field);
    }

    /** @return array<string, array{string}> */
    public static function nonIntegerPrices(): array
    {
        return [
            'true' => ['true'], 'decimal' => ['45.5'], 'float zero' => ['4500.0'], 'exponent' => ['1e3'],
            'plus sign' => ['+4500'], 'negative zero' => ['-0'], 'leading zero' => ['04500'], 'hex' => ['0x10'],
            'words' => ['cheap'], 'too high' => ['1000001'],
        ];
    }

    #[DataProvider('nonIntegerPrices')]
    public function test_price_filters_accept_only_plain_integers(string $value): void
    {
        $this->search(['min_price_cents' => $value])->assertUnprocessable()->assertJsonValidationErrors('min_price_cents');
        $this->search(['max_price_cents' => $value])->assertUnprocessable()->assertJsonValidationErrors('max_price_cents');
    }

    public function test_price_filter_as_array_is_rejected(): void
    {
        $this->getJson('/api/mentors?min_price_cents[]=1')->assertUnprocessable()->assertJsonValidationErrors('min_price_cents');
    }

    public function test_plain_digit_prices_still_work(): void
    {
        $mentor = $this->mentor('Ana', 4500, [], ['2026-12-08 10:00']);

        $this->search(['min_price_cents' => '0', 'max_price_cents' => '4500'])
            ->assertOk()
            ->assertJsonPath('data.*.user_id', [$mentor->id])
            ->assertJsonPath('filters.min_price_cents', 0)
            ->assertJsonPath('filters.max_price_cents', 4500);
    }

    public function test_json_body_on_the_get_is_ignored(): void
    {
        $cheap = $this->mentor('Cheap', 1000, [], ['2026-12-08 10:00']);
        $this->mentor('Pricey', 9000, [], ['2026-12-08 11:00']);

        // A boolean or float in a JSON body must neither validate nor filter.
        $this->call('GET', '/api/mentors?max_price_cents=2000', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'], '{"max_price_cents": true, "min_price_cents": 4500.5}')
            ->assertOk()
            ->assertJsonPath('data.*.user_id', [$cheap->id])
            ->assertJsonPath('filters.min_price_cents', null);
    }

    public function test_without_filters_the_available_total_needs_no_extra_query(): void
    {
        $this->mentor('A', 5000, [], ['2026-12-08 10:00']);
        $this->mentor('B', 5000, [], ['2026-12-09 10:00']);

        DB::enableQueryLog();
        $unfiltered = $this->search()->assertJsonPath('available_mentors_total', 2)->assertJsonPath('meta.total', 2);
        $unfilteredQueries = count(DB::getQueryLog());
        DB::flushQueryLog();
        $this->search(['max_price_cents' => '9000'])->assertJsonPath('available_mentors_total', 2);
        $filteredQueries = count(DB::getQueryLog());

        $this->assertSame($filteredQueries - 1, $unfilteredQueries);
    }

    public function test_available_total_still_counts_everyone_when_filters_match_nothing(): void
    {
        $this->mentor('A', 5000, ['php'], ['2026-12-08 10:00']);

        $this->search(['skill' => 'rust'])->assertJsonPath('data', [])->assertJsonPath('available_mentors_total', 1);
        $this->search(['from' => '2026-12-20T00:00:00Z'])->assertJsonPath('data', [])->assertJsonPath('available_mentors_total', 1);
    }

    public function test_is_public_and_rate_limited(): void
    {
        for ($i = 0; $i < AppServiceProvider::PUBLIC_PER_IP_PER_MINUTE; $i++) {
            $this->search()->assertOk();
        }

        $this->search()->assertStatus(429);
    }

    public function test_query_count_does_not_grow_with_results(): void
    {
        foreach (range(1, 10) as $i) {
            $this->mentor("M{$i}", 5000, ['php', 'sql'], ['2026-12-08 10:00', '2026-12-09 10:00']);
        }

        DB::enableQueryLog();
        $this->search()->assertOk()->assertJsonCount(10, 'data');
        $queries = count(DB::getQueryLog());

        $this->assertLessThan(15, $queries, "Search ran {$queries} queries for 10 mentors.");
    }
}
