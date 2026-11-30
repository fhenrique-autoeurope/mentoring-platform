<?php

namespace App\Http\Resources;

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
    private bool $forOwner = false;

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
        ];
    }
}
