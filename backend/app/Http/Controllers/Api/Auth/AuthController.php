<?php

namespace App\Http\Controllers\Api\Auth;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\RegisterRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;

/**
 * Sanctum SPA cookie authentication (session based, email + password only).
 * The SPA must call GET /sanctum/csrf-cookie first and send X-XSRF-TOKEN.
 */
class AuthController extends Controller
{
    public function register(RegisterRequest $request): JsonResponse
    {
        $this->ensureSession($request);

        // role is not mass assignable: set it explicitly from the validated input.
        $user = new User($request->safe()->only(['name', 'email', 'password', 'timezone']));
        $user->role = Role::from($request->validated('role'));
        $user->save();

        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return UserResource::make($user)->response()->setStatusCode(201);
    }

    public function login(LoginRequest $request): UserResource
    {
        $this->ensureSession($request);

        $request->authenticate();
        $request->session()->regenerate();

        return UserResource::make(Auth::guard('web')->user());
    }

    public function logout(Request $request): Response
    {
        Auth::guard('web')->logout();

        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->noContent();
    }

    /**
     * Session (cookie) auth only works for requests that Sanctum treats as coming
     * from the SPA: their Origin/Referer must be in SANCTUM_STATEFUL_DOMAINS.
     */
    private function ensureSession(Request $request): void
    {
        if (! $request->hasSession()) {
            abort(response()->json([
                'message' => 'Session login is only available to the SPA origin (see SANCTUM_STATEFUL_DOMAINS).',
            ], 400));
        }
    }
}
