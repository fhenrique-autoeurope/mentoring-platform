<?php

namespace App\Http\Requests\Booking;

use App\Enums\BookingStatus;
use App\Rules\IsoDateTimeWithOffset;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Query string for session lists: ?from=&to=&status=&per_page=&page=
 * A session is in the window when its slot starts at or after `from` and before `to`.
 */
class ListBookingsRequest extends FormRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'from' => ['sometimes', new IsoDateTimeWithOffset],
            'to' => ['sometimes', new IsoDateTimeWithOffset],
            'status' => ['sometimes', Rule::enum(BookingStatus::class)],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator) {
            if ($validator->errors()->isNotEmpty() || ! $this->filled(['from', 'to'])) {
                return;
            }
            if ($this->to()->lte($this->from())) {
                $validator->errors()->add('to', 'The end of the window must be after its start.');
            }
        }];
    }

    public function from(): ?CarbonImmutable
    {
        return $this->filled('from') ? CarbonImmutable::parse($this->input('from'))->utc() : null;
    }

    public function to(): ?CarbonImmutable
    {
        return $this->filled('to') ? CarbonImmutable::parse($this->input('to'))->utc() : null;
    }

    public function perPage(): int
    {
        return (int) $this->input('per_page', 50);
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['from' => 'window start', 'to' => 'window end'];
    }
}
