<?php

namespace App\Http\Resources;

use App\Models\User;
use App\Support\Iso8601;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * The signed-in user's own account. Contains the email, so only return it to its owner.
 *
 * @mixin User
 */
class UserResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'role' => $this->role->value,
            'timezone' => $this->timezone,
            'created_at' => Iso8601::utc($this->created_at),
        ];
    }
}
