<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Carbon;
use Throwable;

/**
 * An ISO 8601 date-time with an explicit offset or Z, so the instant is
 * unambiguous: 2026-12-01T10:00:00+01:00, 2026-12-01T09:00Z.
 */
class IsoDateTimeWithOffset implements ValidationRule
{
    private const PATTERN = '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/';

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_string($value) || ! preg_match(self::PATTERN, $value)) {
            $fail('The :attribute must be an ISO 8601 date-time with a time zone offset or Z, e.g. 2026-12-01T10:00:00+01:00.');

            return;
        }

        try {
            $parsed = Carbon::parse($value);
        } catch (Throwable) {
            $fail('The :attribute is not a valid date-time.');

            return;
        }

        // Reject overflowing dates such as 2026-02-31 that PHP would silently roll over.
        if ($parsed->format('Y-m-d') !== substr($value, 0, 10)) {
            $fail('The :attribute is not a valid date-time.');
        }
    }

    public static function toUtc(string $value): Carbon
    {
        return Carbon::parse($value)->utc();
    }
}
