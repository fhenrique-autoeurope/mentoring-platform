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

        // Query strings carry text only, so a strict integer rule would reject every
        // real request. Instead accept only plain digit strings: "4500" is fine;
        // "true", "45.0", "1e3", "+5", "-0" and "04500" are 422.
        $price = ['sometimes', 'nullable', 'string', 'regex:/^(0|[1-9][0-9]*)$/', 'integer', 'min:0', "max:{$maxPrice}"];

        return [
            // Comma-separated, e.g. "laravel,vue". A mentor must have all of them.
            'skill' => ['sometimes', 'nullable', 'string', 'max:255'],
            'min_price_cents' => $price,
            'max_price_cents' => $price,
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
            if ($this->queryFilled('to')) {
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
        $raw = (string) $this->query('skill', '');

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
        $from = $this->queryFilled('from') ? CarbonImmutable::parse($this->query('from'))->utc() : $now;

        return $from->max($now);
    }

    public function to(): ?CarbonImmutable
    {
        return $this->queryFilled('to') ? CarbonImmutable::parse($this->query('to'))->utc() : null;
    }

    public function minPrice(): ?int
    {
        return $this->queryFilled('min_price_cents') ? (int) $this->query('min_price_cents') : null;
    }

    public function maxPrice(): ?int
    {
        return $this->queryFilled('max_price_cents') ? (int) $this->query('max_price_cents') : null;
    }

    public function perPage(): int
    {
        return (int) $this->query('per_page', 20);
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

    /**
     * Search filters come from the query string only. A JSON body on this GET
     * (where `true` or 4500.5 could be real JSON types) is ignored.
     *
     * @return array<string, mixed>
     */
    public function validationData(): array
    {
        return $this->query();
    }

    /**
     * True when any filter narrows the result (skill, price, a future `from`, or `to`).
     */
    public function hasFilters(): bool
    {
        return $this->skills() !== []
            || $this->minPrice() !== null
            || $this->maxPrice() !== null
            || $this->queryFilled('to')
            || $this->from()->gt(CarbonImmutable::now());
    }

    /** @param string|list<string> $keys */
    private function queryFilled(string|array $keys): bool
    {
        foreach ((array) $keys as $key) {
            $value = $this->query($key);
            if ($value === null || (is_string($value) && trim($value) === '')) {
                return false;
            }
        }

        return true;
    }
}
