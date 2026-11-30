<?php

namespace App\Policies;

use App\Models\AvailabilitySlot;
use App\Models\User;
use Illuminate\Auth\Access\Response;

class AvailabilitySlotPolicy
{
    public function update(User $user, AvailabilitySlot $slot): Response
    {
        return $this->owns($user, $slot);
    }

    public function delete(User $user, AvailabilitySlot $slot): Response
    {
        return $this->owns($user, $slot);
    }

    private function owns(User $user, AvailabilitySlot $slot): Response
    {
        return $user->id === $slot->mentor_id
            ? Response::allow()
            : Response::deny('Only the mentor who owns this slot can change it.');
    }
}
