<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * Limit a string by bytes, not characters. Used for passwords: bcrypt ignores
 * everything after 72 bytes, so longer passwords would be silently truncated.
 */
class MaxBytes implements ValidationRule
{
    public function __construct(private readonly int $max) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (is_string($value) && strlen($value) > $this->max) {
            $fail("The :attribute may not be longer than {$this->max} bytes (accented letters and symbols can use 2–4 bytes each).");
        }
    }
}
