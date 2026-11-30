<?php

namespace App\Http\Requests\Availability;

use App\Rules\IsoDateTimeWithOffset;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Move or resize a slot. Send starts_at, ends_at or both.
 */
class UpdateSlotRequest extends FormRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'starts_at' => ['required_without:ends_at', new IsoDateTimeWithOffset],
            'ends_at' => ['required_without:starts_at', new IsoDateTimeWithOffset],
            'status' => ['prohibited'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return ['status.prohibited' => 'The status changes only through booking.'];
    }
}
