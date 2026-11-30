<?php

namespace App\Services;

use App\Enums\Role;
use App\Models\AvailabilitySlot;
use App\Models\Profile;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;

/**
 * Finds bookable mentors: role mentor, hourly price set, and at least one open
 * slot that starts inside the window (and in the future).
 */
class MentorSearch
{
    /** Matching slots returned with each mentor. */
    public const SLOTS_PER_MENTOR = 5;

    /**
     * @param  list<string>  $skills  all must match
     * @return LengthAwarePaginator<int, User>
     */
    public function search(
        array $skills,
        ?int $minPrice,
        ?int $maxPrice,
        CarbonImmutable $from,
        ?CarbonImmutable $to,
        int $perPage,
    ): LengthAwarePaginator {
        $slotsInWindow = $this->slotsInWindow($from, $to);

        $priceOrder = Profile::query()
            ->select('hourly_price_cents')
            ->whereColumn('profiles.user_id', 'users.id')
            ->limit(1);

        $mentors = $this->bookableMentors($slotsInWindow)
            ->whereHas('profile', function (Builder $profile) use ($skills, $minPrice, $maxPrice) {
                $profile
                    ->when($minPrice !== null, fn ($q) => $q->where('hourly_price_cents', '>=', $minPrice))
                    ->when($maxPrice !== null, fn ($q) => $q->where('hourly_price_cents', '<=', $maxPrice));

                foreach ($skills as $skill) {
                    $profile->whereHas('skills', fn ($q) => $q->where('name', $skill));
                }
            })
            ->withMin(['availabilitySlots as next_slot_at' => $slotsInWindow], 'starts_at')
            ->withCount(['availabilitySlots as matching_slots_count' => $slotsInWindow])
            ->with('profile.skills')
            ->orderBy('next_slot_at')
            ->orderBy($priceOrder)
            ->orderBy('users.id')
            ->paginate($perPage)
            ->withQueryString();

        $this->attachMatchingSlots($mentors->getCollection(), $slotsInWindow);

        return $mentors;
    }

    /**
     * Mentors with at least one bookable slot from now on, ignoring all filters.
     * Lets the UI tell "nobody is available" apart from "nothing matches".
     */
    public function countAvailableMentors(): int
    {
        return $this->bookableMentors($this->slotsInWindow(CarbonImmutable::now(), null))->count();
    }

    /**
     * @param  \Closure(Builder<AvailabilitySlot>|HasMany<AvailabilitySlot, User>): mixed  $slotsInWindow
     * @return Builder<User>
     */
    private function bookableMentors(\Closure $slotsInWindow): Builder
    {
        return User::query()
            ->where('role', Role::Mentor->value)
            ->whereHas('profile', fn ($q) => $q->whereNotNull('hourly_price_cents'))
            ->whereHas('availabilitySlots', $slotsInWindow);
    }

    private function slotsInWindow(CarbonImmutable $from, ?CarbonImmutable $to): \Closure
    {
        $now = CarbonImmutable::now();

        return function ($query) use ($from, $to, $now) {
            $query->where('status', 'open')
                ->where('starts_at', '>', AvailabilitySlot::toDb($now))
                ->where('starts_at', '>=', AvailabilitySlot::toDb($from))
                ->when($to, fn ($q) => $q->where('starts_at', '<', AvailabilitySlot::toDb($to)));
        };
    }

    /**
     * One query for the whole page, then the first few slots per mentor.
     *
     * @param  Collection<int, User>  $mentors
     */
    private function attachMatchingSlots(Collection $mentors, \Closure $slotsInWindow): void
    {
        $slots = AvailabilitySlot::query()
            ->whereIn('mentor_id', $mentors->modelKeys())
            ->where($slotsInWindow)
            ->orderBy('starts_at')
            ->get()
            ->groupBy('mentor_id');

        // Each slot knows its mentor (profile already loaded) so the response can
        // carry the pro rata total without extra queries.
        $mentors->each(fn (User $mentor) => $mentor->setRelation(
            'matchingSlots',
            ($slots->get($mentor->id) ?? collect())
                ->take(self::SLOTS_PER_MENTOR)
                ->each(fn (AvailabilitySlot $slot) => $slot->setRelation('mentor', $mentor))
                ->values(),
        ));
    }
}
