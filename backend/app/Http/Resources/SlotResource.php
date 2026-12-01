<?php

namespace App\Http\Resources;

use App\Models\AvailabilitySlot;
use App\Support\Iso8601;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * A slot as its owner sees it (own agenda). Public listings use PublicSlotResource.
 *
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
        ];
    }
}
