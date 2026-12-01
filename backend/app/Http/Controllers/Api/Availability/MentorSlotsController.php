<?php

namespace App\Http\Controllers\Api\Availability;

use App\Http\Controllers\Controller;
use App\Http\Requests\Availability\ListSlotsRequest;
use App\Http\Resources\PublicSlotResource;
use App\Models\AvailabilitySlot;
use App\Models\User;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * A mentor's bookable slots, public: only open slots that have not started.
 * Rate limited per IP (throttle:public).
 */
class MentorSlotsController extends Controller
{
    public function index(ListSlotsRequest $request, int $mentor): AnonymousResourceCollection
    {
        // Same 404 for unknown ids and non-mentors, so ids cannot be probed.
        $mentor = User::query()->find($mentor);
        if ($mentor === null || ! $mentor->isMentor()) {
            abort(404, 'Mentor not found.');
        }

        $from = $request->from();

        $slots = $mentor->availabilitySlots()
            ->open()
            ->upcoming()
            ->when($from, fn ($q) => $q->where('starts_at', '>=', AvailabilitySlot::toDb($from)))
            ->when($request->to(), fn ($q, $to) => $q->where('starts_at', '<', AvailabilitySlot::toDb($to)))
            ->orderBy('starts_at')
            ->paginate($request->perPage())
            ->withQueryString();

        $mentor->loadMissing('profile');
        $slots->getCollection()->each(fn (AvailabilitySlot $slot) => $slot->setRelation('mentor', $mentor));

        return PublicSlotResource::collection($slots);
    }
}
