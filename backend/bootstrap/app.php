<?php

use App\Http\Middleware\EnsureUserHasRole;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Cookie/session auth for the Vue SPA (Sanctum).
        $middleware->statefulApi();

        // Trust the reverse proxy in front of the API (the Vite dev server, or
        // nginx in a deployment) so generated URLs, such as the pagination
        // links, use the public host the browser used instead of the internal
        // service name. Default: trust no proxy, so a client cannot spoof
        // X-Forwarded-For to dodge the per-IP throttles. Set TRUSTED_PROXIES to
        // the proxy addresses/CIDRs (comma separated) in a deployment; see
        // docs/deployment.md.
        $middleware->trustProxies(
            at: array_values(array_filter(array_map('trim', explode(',', (string) env('TRUSTED_PROXIES', ''))))),
            headers: Request::HEADER_X_FORWARDED_FOR
                | Request::HEADER_X_FORWARDED_HOST
                | Request::HEADER_X_FORWARDED_PORT
                | Request::HEADER_X_FORWARDED_PROTO,
        );

        $middleware->alias(['role' => EnsureUserHasRole::class]);

        // Guests on API routes get a 401 JSON response instead of a redirect.
        // Laravel's default redirect needs a `login` route, which this API-only
        // backend does not have (the login page lives in the Vue app).
        $middleware->redirectGuestsTo(
            fn (Request $request) => $request->is('api/*') || ! Route::has('login')
                ? null
                : route('login'),
        );
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
