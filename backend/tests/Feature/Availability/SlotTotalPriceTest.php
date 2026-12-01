<?php

namespace Tests\Feature\Availability;

use App\Http\Resources\ProfileResource;
use App\Http\Resources\PublicSlotResource;
use App\Models\AvailabilitySlot;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Slots carry the pro rata total (hourly rate x minutes / 60, integer cents, half up)
 * in the public slot list and in search, so a client can show the price before booking.
 */
class SlotTotalPriceTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-07 08:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** @return array<string, array{int, int, int}> minutes, hourly cents, expected total */
    public static function cases(): array
    {
        return [
            '15 min' => [15, 4500, 1125],
            '30 min' => [30, 4500, 2250],
            '60 min' => [60, 4500, 4500],
            '90 min' => [90, 4500, 6750],
            '45 min at 33.33/h rounds half up to 25.00' => [45, 3333, 2500],
            'free mentor' => [60, 0, 0],
        ];
    }

    private function mentorWithSlot(int $minutes, ?int $hourly): User
    {
        $mentor = User::factory()->mentor()->create();
        $mentor->profile->update(['hourly_price_cents' => $hourly]);
        AvailabilitySlot::factory()->for($mentor, 'mentor')->at('2026-12-08 10:00', $minutes)->create();

        return $mentor;
    }

    #[DataProvider('cases')]
    public function test_public_slot_list_has_total_and_currency(int $minutes, int $hourly, int $total): void
    {
        $mentor = $this->mentorWithSlot($minutes, $hourly);

        $this->getJson("/api/mentors/{$mentor->id}/slots")
            ->assertOk()
            ->assertJsonPath('data.0.duration_minutes', $minutes)
            ->assertJsonPath('data.0.total_price_cents', $total)
            ->assertJsonPath('data.0.currency', 'EUR');
    }

    #[DataProvider('cases')]
    public function test_search_slots_have_total_and_currency(int $minutes, int $hourly, int $total): void
    {
        $this->mentorWithSlot($minutes, $hourly);

        $this->getJson('/api/mentors')
            ->assertOk()
            ->assertJsonPath('data.0.slots.0.duration_minutes', $minutes)
            ->assertJsonPath('data.0.slots.0.total_price_cents', $total)
            ->assertJsonPath('data.0.slots.0.currency', 'EUR');
    }

    #[DataProvider('cases')]
    public function test_public_profile_upcoming_slots_have_total_and_currency(int $minutes, int $hourly, int $total): void
    {
        $mentor = $this->mentorWithSlot($minutes, $hourly);

        $this->getJson("/api/users/{$mentor->id}/profile")
            ->assertOk()
            ->assertJsonPath('data.upcoming_slots.0.total_price_cents', $total)
            ->assertJsonPath('data.upcoming_slots.0.currency', 'EUR');
    }

    public function test_public_profile_upcoming_slot_total_is_null_without_a_price(): void
    {
        $mentor = $this->mentorWithSlot(60, null);

        $this->getJson("/api/users/{$mentor->id}/profile")
            ->assertOk()
            ->assertJsonPath('data.upcoming_slots.0.total_price_cents', null);
    }

    public function test_public_slot_resource_loads_a_missing_mentor_relation(): void
    {
        $mentor = $this->mentorWithSlot(45, 3333);
        $slot = AvailabilitySlot::query()->where('mentor_id', $mentor->id)->firstOrFail();

        $data = (new PublicSlotResource($slot))->toArray(request());

        $this->assertSame(2500, $data['total_price_cents']);
    }

    public function test_profile_resource_does_not_mutate_the_user_relations(): void
    {
        $mentor = $this->mentorWithSlot(60, 4500);
        $user = User::query()->with('profile')->findOrFail($mentor->id);
        $profile = $user->profile;
        $profile->setRelation('user', $user);

        (new ProfileResource($profile))->withUpcomingSlots()->toArray(request());

        $this->assertTrue($user->profile->is($profile));
        $this->assertFalse($user->relationLoaded('availabilitySlots'));
    }

    public function test_total_matches_what_the_booking_stores(): void
    {
        $mentor = $this->mentorWithSlot(45, 3333);
        $shown = $this->getJson("/api/mentors/{$mentor->id}/slots")->json('data.0');

        $this->actingAs(User::factory()->mentee()->create())
            ->withHeader('Idempotency-Key', 'k1')
            ->postJson('/api/bookings', ['slot_ids' => [$shown['id']]])
            ->assertCreated()
            ->assertJsonPath('data.0.total_price_cents', $shown['total_price_cents']);
    }

    public function test_total_is_null_when_the_mentor_has_no_price(): void
    {
        $mentor = $this->mentorWithSlot(60, null);

        $this->getJson("/api/mentors/{$mentor->id}/slots")
            ->assertOk()
            ->assertJsonPath('data.0.total_price_cents', null)
            ->assertJsonPath('data.0.currency', 'EUR');
    }

    public function test_the_mentors_own_agenda_is_unchanged(): void
    {
        $mentor = $this->mentorWithSlot(60, 4500);

        $this->actingAs($mentor)->getJson('/api/me/slots')
            ->assertOk()
            ->assertJsonMissingPath('data.0.total_price_cents');
    }

    public function test_public_slot_list_does_not_query_per_slot(): void
    {
        $mentor = $this->mentorWithSlot(60, 4500);
        foreach (range(9, 14) as $day) {
            AvailabilitySlot::factory()->for($mentor, 'mentor')->at("2026-12-{$day} 10:00")->create();
        }

        DB::enableQueryLog();
        $this->getJson("/api/mentors/{$mentor->id}/slots")->assertOk()->assertJsonCount(7, 'data');
        $queries = count(DB::getQueryLog());
        DB::disableQueryLog();

        $this->assertLessThanOrEqual(6, $queries);
    }
}
