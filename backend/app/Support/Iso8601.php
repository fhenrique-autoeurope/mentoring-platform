<?php

namespace App\Support;

use DateTimeInterface;
use Illuminate\Support\Carbon;

/**
 * API datetime format: UTC, ISO 8601, second precision, "Z" suffix.
 * Example: 2026-12-01T09:00:00Z
 */
final class Iso8601
{
    public static function utc(?DateTimeInterface $value): ?string
    {
        return $value === null
            ? null
            : Carbon::instance($value)->utc()->format('Y-m-d\TH:i:s\Z');
    }
}
