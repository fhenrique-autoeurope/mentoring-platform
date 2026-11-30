<?php

namespace App\Http\Requests\Search;

use App\Http\Requests\Profile\UpdateProfileRequest;
use App\Rules\IsoDateTimeWithOffset;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/**
 * GET /api/mentors?skill=&min_price_cents=&max_price_cents=&from=&to=&per_page=&page=
 */
class SearchMentorsRequest extends FormRequest
{
    public const MAX_SKILLS = 5;

    public const MAX_WINDOW_DAYS = 366;

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $maxPrice = UpdateProfileRequest::MAX_HOURLY_PRICE_CENTS;

        return [
            // Comma-separated, e.g. "laravel,vue". A mentor must have all of them.
            'skill' => ['sometimes', 'nullable', 'string', 'max:255'],
            'min_price_cents' => ['sometimes', 'nullable', 'integer', 'min:0', "max:{$maxPrice}"],
            'max_price_cents' => ['sometimes', 'nullable', 'integer', 'min:0', "max:{$maxPrice}"],
            'from' => ['sometimes', 'nullable', new IsoDateTimeWithOffset],
            'to' => ['sometimes', 'nullable', new IsoDateTimeWithOffset],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:50'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator) {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }
            if ($this->minPrice() !== null && $this->maxPrice() !== null && $this->maxPrice() < $this->minPrice()) {
                $validator->errors()->add('max_price_cents', 'The maximum price must be at least the minimum price.');
            }
            if (count($this->skills()) > self::MAX_SKILLS) {
                $validator->errors()->add('skill', 'Search for at most '.self::MAX_SKILLS.' skills at once.');
            }
            if ($this->filled('to')) {
                if ($this->to()->lte($this->from())) {
                    $validator->errors()->add('to', 'The end of the window must be after its start (and after now).');
                } elseif ($this->from()->diffInDays($this->to()) > self::MAX_WINDOW_DAYS) {
                    $validator->errors()->add('to', 'The window can be at most '.self::MAX_WINDOW_DAYS.' days long.');
                }
            }
        }];
    }

    /**
     * Lowercased, trimmed, unique skill names.
     *
     * @return list<string>
     */
    public function skills(): array
    {
        $raw = (string) $this->input('skill', '');

        return array_values(array_unique(array_filter(array_map(
            fn (string $skill) => mb_strtolower(trim($skill)),
            explode(',', $raw),
        ), fn (string $skill) => $skill !== '')));
    }

    /**
     * Start of the window, never earlier than now (only upcoming slots are bookable).
     */
    public function from(): CarbonImmutable
    {
        $now = CarbonImmutable::now()->utc();
        $from = $this->filled('from') ? CarbonImmutable::parse($this->input('from'))->utc() : $now;

        return $from->max($now);
    }

    public function to(): ?CarbonImmutable
    {
        return $this->filled('to') ? CarbonImmutable::parse($this->input('to'))->utc() : null;
    }

    public function minPrice(): ?int
    {
        return $this->filled('min_price_cents') ? (int) $this->input('min_price_cents') : null;
    }

    public function maxPrice(): ?int
    {
        return $this->filled('max_price_cents') ? (int) $this->input('max_price_cents') : null;
    }

    public function perPage(): int
    {
        return (int) $this->input('per_page', 20);
    }

    /**
     * Field names as they appear in error messages.
     *
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['from' => 'window start', 'to' => 'window end', 'min_price_cents' => 'minimum price', 'max_price_cents' => 'maximum price'];
    }
}
