<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Usage: ->middleware('role:mentor') or 'role:mentor,mentee'.
 * Run it after auth:sanctum. Responds 403 JSON when the role does not match.
 */
class EnsureUserHasRole
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user();

        if ($user === null || ! in_array($user->role->value, $roles, true)) {
            return response()->json([
                'message' => 'This action is only available to: '.implode(', ', $roles).'.',
            ], 403);
        }

        return $next($request);
    }
}
