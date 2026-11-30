<?php

namespace App\Http\Controllers\Api\Profile;

use App\Http\Controllers\Controller;
use App\Http\Resources\ProfileResource;
use App\Models\User;
use Illuminate\Http\Request;

/**
 * Anyone's public profile. Mentor profiles are public (also to guests, for
 * discovery); mentee profiles are only visible to signed-in users.
 */
class PublicProfileController extends Controller
{
    public function show(Request $request, User $user): ProfileResource
    {
        if ($user->isMentee() && auth('sanctum')->guest()) {
            abort(response()->json(['message' => 'Unauthenticated.'], 401));
        }

        return ProfileResource::make($user->profileOrCreate());
    }
}
