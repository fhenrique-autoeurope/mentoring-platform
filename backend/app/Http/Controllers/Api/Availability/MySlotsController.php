<?php

namespace App\Http\Controllers\Api\Availability;

use App\Http\Controllers\Controller;
use App\Http\Requests\Availability\ListSlotsRequest;
use App\Http\Requests\Availability\StoreSlotRequest;
use App\Http\Requests\Availability\UpdateSlotRequest;
use App\Http\Resources\SlotResource;
use App\Models\AvailabilitySlot;
use App\Services\SlotScheduler;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/**
 * The signed-in mentor's own agenda (route group: auth:sanctum + role:mentor).
 */
class MySlotsController extends Controller
{
    public function __construct(private readonly SlotScheduler $scheduler) {}

    /**
     * All of the mentor's slots (open and booked). Without `from`, lists upcoming slots.
     */
    public function index(ListSlotsRequest $request): AnonymousResourceCollection
    {
        $slots = $request->user()->availabilitySlots()
            ->where('starts_at', '>=', AvailabilitySlot::toDb($request->from() ?? now()))
            ->when($request->to(), fn ($q, $to) => $q->where('starts_at', '<', AvailabilitySlot::toDb($to)))
            ->when($request->validated('status'), fn ($q, $status) => $q->where('status', $status))
            ->orderBy('starts_at')
            ->paginate($request->perPage())
            ->withQueryString();

        return SlotResource::collection($slots);
    }

    public function store(StoreSlotRequest $request): JsonResponse
    {
        $slot = $this->scheduler->create($request->user(), $request->startsAt(), $request->endsAt());

        return SlotResource::make($slot)->response()->setStatusCode(201);
    }

    public function update(UpdateSlotRequest $request, AvailabilitySlot $slot): SlotResource
    {
        Gate::authorize('update', $slot);

        $start = $request->filled('starts_at') ? CarbonImmutable::parse($request->validated('starts_at')) : $slot->starts_at;
        $end = $request->filled('ends_at') ? CarbonImmutable::parse($request->validated('ends_at')) : $slot->ends_at;

        return SlotResource::make($this->scheduler->move($slot, $start->utc(), $end->utc()));
    }

    public function destroy(AvailabilitySlot $slot): Response
    {
        Gate::authorize('delete', $slot);

        $this->scheduler->delete($slot);

        return response()->noContent();
    }
}
