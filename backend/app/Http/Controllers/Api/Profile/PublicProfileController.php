<?php

namespace App\Http\Controllers\Api\Profile;

use App\Http\Controllers\Controller;
use App\Http\Resources\ProfileResource;
use App\Models\User;
use Illuminate\Http\Request;

/**
 * Anyone's public profile. Mentor profiles are public (also to guests, for
 * discovery); mentee profiles are only visible to signed-in users.
 * Rate limited per IP (throttle:public).
 */
class PublicProfileController extends Controller
{
    public function show(Request $request, int $id): ProfileResource
    {
        $user = User::query()->with('profile')->find($id);

        // Unknown ids, mentees (for guests) and accounts without a profile all get
        // the same 404, so guests cannot probe ids for mentee accounts.
        // Read-only: never create rows on a public request.
        $profile = $user?->profile;
        if ($profile === null || ($user->isMentee() && auth('sanctum')->guest())) {
            abort(404, 'Profile not found.');
        }
        $profile->setRelation('user', $user);

        return ProfileResource::make($profile)->withUpcomingSlots();
    }
}
