<?php

namespace App\Policies;

use App\Models\Booking;
use App\Models\User;
use Illuminate\Auth\Access\Response;

class BookingPolicy
{
    public function cancel(User $user, Booking $booking): Response
    {
        return $user->id === $booking->mentee_id || $user->id === $booking->mentor_id
            ? Response::allow()
            : Response::deny('Only the mentee or the mentor in this session can cancel it.');
    }
}
