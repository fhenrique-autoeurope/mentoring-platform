<?php

namespace App\Http\Resources;

use App\Models\AvailabilitySlot;
use App\Models\Profile;
use App\Support\Iso8601;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Public profile fields (no email). The owner's view adds `missing_fields`
 * via ProfileResource::forOwner().
 *
 * @mixin Profile
 */
class ProfileResource extends JsonResource
{
    /** Number of upcoming open slots shown on a public mentor profile. */
    public const UPCOMING_SLOTS = 10;

    private bool $forOwner = false;

    private bool $withUpcomingSlots = false;

    /**
     * Public mentor view: include the next open slots (card 04).
     */
    public function withUpcomingSlots(): self
    {
        $this->withUpcomingSlots = true;

        return $this;
    }

    public static function forOwner(Profile $profile): self
    {
        $resource = new self($profile);
        $resource->forOwner = true;

        return $resource;
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $user = $this->user;
        $isMentor = $user->isMentor();

        return [
            'user_id' => $user->id,
            'name' => $user->name,
            'role' => $user->role->value,
            'bio' => $this->bio,
            'skills' => $this->skillNames(),
            'experience_level' => $this->experience_level?->value,
            'links' => $this->links ?? [],
            'avatar_url' => $this->avatar_url,
            'hourly_price_cents' => $isMentor ? $this->hourly_price_cents : null,
            'currency' => $isMentor ? config('marketplace.currency') : null,
            'timezone' => $user->timezone,
            'updated_at' => Iso8601::utc($this->updated_at),
            'missing_fields' => $this->when($this->forOwner, fn () => $this->missingFields()),
            'upcoming_slots' => $this->when(
                $this->withUpcomingSlots && $isMentor,
                function () use ($user) {
                    // A copy: the user relation of the request must not be mutated here.
                    $mentor = $user->withoutRelations()->setRelation('profile', $this->resource);

                    return PublicSlotResource::collection(
                        $user->availabilitySlots()->open()->upcoming()->orderBy('starts_at')->limit(self::UPCOMING_SLOTS)->get()
                            ->each(fn (AvailabilitySlot $slot) => $slot->setRelation('mentor', $mentor))
                    );
                },
            ),
        ];
    }
}
