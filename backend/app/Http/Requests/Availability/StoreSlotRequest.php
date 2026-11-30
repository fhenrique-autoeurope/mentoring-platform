<?php

namespace App\Http\Requests\Availability;

use App\Rules\IsoDateTimeWithOffset;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;

class StoreSlotRequest extends FormRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'starts_at' => ['required', new IsoDateTimeWithOffset],
            'ends_at' => ['required', new IsoDateTimeWithOffset],
        ];
    }

    public function startsAt(): CarbonImmutable
    {
        return CarbonImmutable::parse($this->validated('starts_at'))->utc();
    }

    public function endsAt(): CarbonImmutable
    {
        return CarbonImmutable::parse($this->validated('ends_at'))->utc();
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
