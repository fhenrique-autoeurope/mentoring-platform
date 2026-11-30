<?php

namespace App\Http\Controllers\Api\Profile;

use App\Http\Controllers\Controller;
use App\Http\Requests\Profile\UpdateProfileRequest;
use App\Http\Resources\ProfileResource;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;

/**
 * The signed-in user's own profile.
 */
class MyProfileController extends Controller
{
    public function show(Request $request): ProfileResource
    {
        return ProfileResource::forOwner($request->user()->profileOrCreate());
    }

    public function update(UpdateProfileRequest $request): ProfileResource
    {
        $profile = $request->user()->profileOrCreate();
        $data = $request->profileData();

        DB::transaction(function () use ($profile, $data) {
            $profile->fill(Arr::except($data, ['skills']));

            if (array_key_exists('skills', $data)) {
                $profile->syncSkills($data['skills']);
                $profile->touch();
            }

            $profile->save();
        });

        return ProfileResource::forOwner($profile->refresh());
    }
}
