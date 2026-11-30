<?php

namespace App\Http\Controllers\Api\Booking;

use App\Http\Controllers\Controller;
use App\Http\Requests\Booking\ListBookingsRequest;
use App\Http\Requests\Booking\StoreBookingRequest;
use App\Http\Resources\BookingResource;
use App\Models\Booking;
use App\Services\BookingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/**
 * The signed-in mentee's bookings (route group: auth:sanctum + role:mentee).
 */
class BookingController extends Controller
{
    public function __construct(private readonly BookingService $bookings) {}

    public function index(ListBookingsRequest $request): AnonymousResourceCollection
    {
        $bookings = $request->user()->bookingsAsMentee()
            ->with(['slot', 'mentee.profile', 'mentor'])
            ->when($request->from(), fn ($q, $from) => $q->where('starts_at', '>=', $from))
            ->when($request->to(), fn ($q, $to) => $q->where('starts_at', '<', $to))
            ->when($request->validated('status'), fn ($q, $status) => $q->where('status', $status))
            ->orderBy('starts_at')
            ->paginate($request->perPage())
            ->withQueryString();

        return BookingResource::collection($bookings);
    }

    public function store(StoreBookingRequest $request): JsonResponse
    {
        $bookings = $this->bookings->book(
            $request->user(),
            $request->slotIds(),
            $request->idempotencyKey(),
        );

        return BookingResource::collection($bookings)->response()->setStatusCode(201);
    }

    public function destroy(Request $request, Booking $booking): Response
    {
        Gate::authorize('cancel', $booking);

        $this->bookings->cancel($booking, $request->user());

        return response()->noContent();
    }
}
