<?php

namespace App\Http\Resources;

use App\Models\AvailabilitySlot;
use App\Services\BookingService;
use App\Support\Iso8601;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin AvailabilitySlot
 */
class SlotResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'mentor_id' => $this->mentor_id,
            'starts_at' => Iso8601::utc($this->starts_at),
            'ends_at' => Iso8601::utc($this->ends_at),
            'duration_minutes' => $this->durationMinutes(),
            'status' => $this->status->value,
            // Shown only where the mentor (with profile) is loaded: public slot lists and
            // search. Same pro rata rule as a booking; `null` while the mentor has no price.
            $this->mergeWhen($this->relationLoaded('mentor') && $this->mentor->relationLoaded('profile'), fn () => [
                'total_price_cents' => ($hourly = $this->mentor->profile?->hourly_price_cents) === null
                    ? null
                    : BookingService::totalPriceCents($hourly, $this->durationMinutes()),
                'currency' => config('marketplace.currency'),
            ]),
        ];
    }
}
