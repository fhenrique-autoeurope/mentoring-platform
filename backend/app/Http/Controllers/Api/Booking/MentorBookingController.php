<?php

namespace App\Http\Controllers\Api\Booking;

use App\Http\Controllers\Controller;
use App\Http\Requests\Booking\ListBookingsRequest;
use App\Http\Resources\BookingResource;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Bookings on the signed-in mentor's slots, with the mentee's name and bio
 * (route group: auth:sanctum + role:mentor).
 */
class MentorBookingController extends Controller
{
    public function index(ListBookingsRequest $request): AnonymousResourceCollection
    {
        $bookings = $request->user()->bookingsAsMentor()
            ->with(['slot', 'mentee.profile', 'mentor'])
            ->when($request->from(), fn ($q, $from) => $q->where('starts_at', '>=', $from))
            ->when($request->to(), fn ($q, $to) => $q->where('starts_at', '<', $to))
            ->when($request->validated('status'), fn ($q, $status) => $q->where('status', $status))
            ->orderBy('starts_at')
            ->paginate($request->perPage())
            ->withQueryString();

        return BookingResource::collection($bookings);
    }
}
