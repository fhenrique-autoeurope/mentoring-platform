<?php

namespace App\Http\Requests\Availability;

use App\Enums\SlotStatus;
use App\Rules\IsoDateTimeWithOffset;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Query string for slot lists: ?from=&to=&status=&per_page=&page=
 * A slot is in the window when it starts at or after `from` and before `to`.
 */
class ListSlotsRequest extends FormRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'from' => ['sometimes', new IsoDateTimeWithOffset],
            'to' => ['sometimes', new IsoDateTimeWithOffset],
            'status' => ['sometimes', Rule::enum(SlotStatus::class)],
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
     * Field names as they appear in error messages.
     *
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['from' => 'window start', 'to' => 'window end'];
    }
}
