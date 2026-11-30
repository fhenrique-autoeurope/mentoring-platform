<?php

namespace App\Http\Requests\Booking;

use Illuminate\Foundation\Http\FormRequest;

/**
 * A booking request names whole slots of one mentor. The Idempotency-Key header
 * is folded into the validated data so it has the same 422 contract as the body.
 */
class StoreBookingRequest extends FormRequest
{
    protected function prepareForValidation(): void
    {
        $this->merge(['idempotency_key' => $this->header('Idempotency-Key')]);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'idempotency_key' => ['required', 'string', 'max:255'],
            'slot_ids' => ['required', 'array', 'min:1', 'distinct'],
            'slot_ids.*' => ['required', 'integer', 'min:1'],
        ];
    }

    /**
     * @return list<int>
     */
    public function slotIds(): array
    {
        return array_values(array_map('intval', $this->validated('slot_ids')));
    }

    public function idempotencyKey(): string
    {
        return (string) $this->validated('idempotency_key');
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['idempotency_key' => 'Idempotency-Key', 'slot_ids' => 'slots'];
    }
}
