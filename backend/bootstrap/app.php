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
