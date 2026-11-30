<?php

namespace App\Http\Requests\Profile;

use App\Enums\ExperienceLevel;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * PATCH /api/profile: partial, only sent fields change.
 * PUT /api/profile: full replacement, omitted fields are cleared.
 * null clears any field; for skills and links null and [] both mean "none".
 */
class UpdateProfileRequest extends FormRequest
{
    public const MAX_SKILLS = 20;

    public const MAX_LINKS = 5;

    /** 10,000.00 in minor units. */
    public const MAX_HOURLY_PRICE_CENTS = 1_000_000;

    /** Every editable field with its "empty" value, used by PUT for omitted fields. */
    public const EMPTY_PROFILE = [
        'bio' => null,
        'experience_level' => null,
        'avatar_url' => null,
        'skills' => [],
        'links' => [],
        'hourly_price_cents' => null,
    ];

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
            // https only: the avatar is loaded by other users' browsers.
            'avatar_url' => ['sometimes', 'nullable', 'string', 'max:2048', 'url:https'],

            'skills' => ['sometimes', 'nullable', 'list', 'max:'.self::MAX_SKILLS],
            'skills.*' => ['required', 'string', 'min:1', 'max:50', 'distinct'],

            'links' => ['sometimes', 'nullable', 'list', 'max:'.self::MAX_LINKS],
            'links.*' => ['array:label,url'],
            'links.*.label' => ['required', 'string', 'max:50'],
            'links.*.url' => ['required', 'string', 'max:255', 'url:http,https'],

            'hourly_price_cents' => $isMentor
                // integer:strict: real JSON integers only (no true, "4500" or 45.0).
                ? ['sometimes', 'nullable', 'integer:strict', 'min:0', 'max:'.self::MAX_HOURLY_PRICE_CENTS]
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
            'skills.list' => 'The skills must be a JSON array (a list), not an object.',
            'links.list' => 'The links must be a JSON array (a list), not an object.',
        ];
    }

    /**
     * Validated fields to write. For PUT, every omitted field is cleared.
     *
     * @return array<string, mixed>
     */
    public function profileData(): array
    {
        $data = $this->validated();

        if ($this->isMethod('PUT')) {
            $data = array_merge(self::EMPTY_PROFILE, $data);
        }

        foreach (['skills', 'links'] as $list) {
            if (array_key_exists($list, $data) && $data[$list] === null) {
                $data[$list] = [];
            }
        }

        if (! $this->user()->isMentor()) {
            unset($data['hourly_price_cents']);
        }

        return $data;
    }
}
