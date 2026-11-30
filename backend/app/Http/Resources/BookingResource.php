<?php

namespace App\Http\Resources;

use App\Models\Booking;
use App\Support\Iso8601;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Booking
 */
class BookingResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $viewer = $request->user();

        return [
            'id' => $this->id,
            'slot_id' => $this->slot_id,
            'mentor_id' => $this->mentor_id,
            'mentee_id' => $this->mentee_id,
            'starts_at' => Iso8601::utc($this->starts_at),
            // Both times are snapshots: they survive a change or deletion of the slot.
            'ends_at' => Iso8601::utc($this->ends_at),
            'duration_minutes' => $this->starts_at->diffInMinutes($this->ends_at),
            // Pro rata total for this session; display it as is, do not recompute.
            'total_price_cents' => $this->total_price_cents,
            // Mentor's hourly rate when the booking was made. `price_cents` is the same
            // value, kept for clients written before the total existed.
            'hourly_price_cents' => $this->hourly_price_cents,
            'price_cents' => $this->price_cents,
            'currency' => $this->currency,
            'status' => $this->status->value,
            'cancelled_at' => Iso8601::utc($this->cancelled_at),
            'cancelled_by' => $this->cancelled_by,
            // Names and bios are visible to signed-in users; no email or contact details.
            'mentor' => $this->when($viewer?->isMentee(), fn () => [
                'id' => $this->mentor_id,
                'name' => $this->mentor?->name,
            ]),
            'mentee' => $this->when($viewer?->isMentor(), fn () => [
                'id' => $this->mentee_id,
                'name' => $this->mentee?->name,
                'bio' => $this->mentee?->profile?->bio,
            ]),
        ];
    }
}
