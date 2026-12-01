<?php

namespace App\Http\Resources;

use App\Models\User;
use App\Support\Iso8601;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * One mentor in search results: a profile summary plus the next matching slots.
 *
 * @mixin User
 */
class MentorSearchResultResource extends JsonResource
{
    public const BIO_EXCERPT_LENGTH = 200;

    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $profile = $this->profile;

        return [
            'user_id' => $this->id,
            'name' => $this->name,
            'bio_excerpt' => $profile->bio === null ? null : Str::limit($profile->bio, self::BIO_EXCERPT_LENGTH),
            'skills' => $profile->skillNames(),
            'experience_level' => $profile->experience_level?->value,
            'avatar_url' => $profile->avatar_url,
            'hourly_price_cents' => $profile->hourly_price_cents,
            'currency' => config('marketplace.currency'),
            'timezone' => $this->timezone,
            'next_slot_at' => Iso8601::utc(Carbon::parse($this->next_slot_at, 'UTC')),
            'matching_slots_count' => (int) $this->matching_slots_count,
            'slots' => PublicSlotResource::collection($this->matchingSlots),
        ];
    }
}
