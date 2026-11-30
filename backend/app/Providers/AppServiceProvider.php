<?php

namespace App\Providers;

use App\Support\TooManyRequests;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /** Login requests per IP per minute, across all emails (stops password spraying). */
    public const LOGIN_PER_IP_PER_MINUTE = 20;

    /** Registrations per IP per hour. */
    public const REGISTER_PER_IP_PER_HOUR = 10;

    /** Public read endpoints (profiles, slots, search) per IP per minute. */
    public const PUBLIC_PER_IP_PER_MINUTE = 60;

    /** Booking attempts per signed-in mentee per minute. */
    public const BOOKING_PER_USER_PER_MINUTE = 10;

    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Used as throttle:login / throttle:register in routes/api.php. Exceeding a limit
        // returns 429 JSON with a Retry-After header. The per-email+IP lockout on
        // login is separate (LoginRequest).
        RateLimiter::for('login', fn (Request $request) => Limit::perMinute(self::LOGIN_PER_IP_PER_MINUTE)
            ->by('login-ip|'.$request->ip())
            ->response(fn (Request $request, array $headers) => TooManyRequests::response($headers)));

        RateLimiter::for('public', fn (Request $request) => Limit::perMinute(self::PUBLIC_PER_IP_PER_MINUTE)
            ->by('public-ip|'.$request->ip())
            ->response(fn (Request $request, array $headers) => TooManyRequests::response($headers)));

        RateLimiter::for('register', fn (Request $request) => Limit::perHour(self::REGISTER_PER_IP_PER_HOUR)
            ->by('register-ip|'.$request->ip())
            ->response(fn (Request $request, array $headers) => TooManyRequests::response($headers)));

        RateLimiter::for('booking', fn (Request $request) => Limit::perMinute(self::BOOKING_PER_USER_PER_MINUTE)
            ->by('booking-user|'.($request->user()?->id ?? $request->ip()))
            ->response(fn (Request $request, array $headers) => TooManyRequests::response($headers)));
    }
}
