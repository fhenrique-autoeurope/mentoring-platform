<?php

namespace App\Http\Requests\Profile;

use App\Enums\ExperienceLevel;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * PUT and PATCH /api/profile. Both are partial: only sent fields change.
 * Send null (or [] for lists) to clear a field.
 */
class UpdateProfileRequest extends FormRequest
{
    public const MAX_SKILLS = 20;

    public const MAX_LINKS = 5;

    /** 10,000.00 in minor units. */
    public const MAX_HOURLY_PRICE_CENTS = 1_000_000;

    protected function prepareForValidation(): void
    {
        if (is_array($this->input('skills'))) {
            $this->merge(['skills' => array_map(
                fn ($skill) => is_string($skill) ? mb_strtolower(trim($skill)) : $skill,
                $this->input('skills'),
            )]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $isMentor = $this->user()->isMentor();

        return [
            'bio' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'experience_level' => ['sometimes', 'nullable', Rule::enum(ExperienceLevel::class)],
            'avatar_url' => ['sometimes', 'nullable', 'string', 'max:2048', 'url:http,https'],

            'skills' => ['sometimes', 'array', 'max:'.self::MAX_SKILLS],
            'skills.*' => ['required', 'string', 'min:1', 'max:50', 'distinct'],

            'links' => ['sometimes', 'nullable', 'array', 'max:'.self::MAX_LINKS],
            'links.*' => ['array:label,url'],
            'links.*.label' => ['required', 'string', 'max:50'],
            'links.*.url' => ['required', 'string', 'max:255', 'url:http,https'],

            'hourly_price_cents' => $isMentor
                ? ['sometimes', 'nullable', 'integer', 'min:0', 'max:'.self::MAX_HOURLY_PRICE_CENTS]
                : ['prohibited'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'hourly_price_cents.prohibited' => 'Only mentors have an hourly price.',
        ];
    }
}
