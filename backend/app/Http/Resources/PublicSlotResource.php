<?php

namespace App\Http\Resources;

use App\Models\AvailabilitySlot;
use App\Services\BookingService;
use Illuminate\Http\Request;

/**
 * A bookable slot as shown publicly (mentor slot list, search, public profile):
 * the slot plus its pro rata total, so a client can show the price before booking.
 * The slot must have `mentor.profile` loaded, which the callers do without extra queries.
 *
 * @mixin AvailabilitySlot
 */
class PublicSlotResource extends SlotResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        // Callers preload mentor.profile; this keeps a missing relation from failing.
        $this->resource->loadMissing('mentor.profile');
        $hourly = $this->mentor?->profile?->hourly_price_cents;

        return parent::toArray($request) + [
            // `null` while the mentor has no hourly price.
            'total_price_cents' => $hourly === null ? null : BookingService::totalPriceCents($hourly, $this->durationMinutes()),
            'currency' => config('marketplace.currency'),
        ];
    }
}
