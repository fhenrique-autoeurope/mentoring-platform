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
            // A body with only `status` gets just the status error, not "start time required".
            'starts_at' => ['required_without_all:ends_at,status', new IsoDateTimeWithOffset],
            'ends_at' => ['required_without_all:starts_at,status', new IsoDateTimeWithOffset],
            'status' => ['prohibited'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'status.prohibited' => 'The status changes only through booking.',
            'starts_at.required_without_all' => 'Send a new start time, end time or both.',
            'ends_at.required_without_all' => 'Send a new start time, end time or both.',
        ];
    }

    /**
     * Field names as they appear in error messages.
     *
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['starts_at' => 'start time', 'ends_at' => 'end time'];
    }
}
