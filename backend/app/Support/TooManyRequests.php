<?php

namespace App\Support;

use Illuminate\Http\JsonResponse;

/**
 * One friendly 429 for every rate limit: login lockout and the per-IP throttles.
 */
final class TooManyRequests
{
    public static function message(int $seconds): string
    {
        $seconds = max(1, $seconds);

        return 'Too many attempts. Try again in '.$seconds.' '.($seconds === 1 ? 'second' : 'seconds').'.';
    }

    /**
     * Response for Limit::response(): keeps the Retry-After and X-RateLimit headers.
     *
     * @param  array<string, string|int>  $headers
     */
    public static function response(array $headers): JsonResponse
    {
        return response()->json(
            ['message' => self::message((int) ($headers['Retry-After'] ?? 60))],
            429,
            $headers,
        );
    }
}
