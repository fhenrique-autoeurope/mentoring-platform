<?php

namespace App\Http\Requests\Auth;

use App\Support\TooManyRequests;
use Illuminate\Auth\Events\Lockout;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;

class LoginRequest extends FormRequest
{
    /** Failed attempts allowed per email + IP before a lockout. */
    public const MAX_ATTEMPTS = 5;

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('email'))) {
            $this->merge(['email' => mb_strtolower(trim($this->input('email')))]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'email' => ['required', 'string', 'email'],
            'password' => ['required', 'string'],
        ];
    }

    /**
     * Check the credentials and sign the user in to the session guard.
     *
     * @throws ValidationException 422 on wrong credentials
     */
    public function authenticate(): void
    {
        $key = $this->throttleKey();

        if (RateLimiter::tooManyAttempts($key, self::MAX_ATTEMPTS)) {
            event(new Lockout($this));

            $seconds = RateLimiter::availableIn($key);

            abort(response()->json([
                'message' => TooManyRequests::message($seconds),
            ], 429, ['Retry-After' => $seconds]));
        }

        if (! Auth::guard('web')->attempt($this->only('email', 'password'))) {
            RateLimiter::hit($key, 60);

            throw ValidationException::withMessages([
                'email' => __('auth.failed'),
            ]);
        }

        RateLimiter::clear($key);
    }

    private function throttleKey(): string
    {
        // Hash the exact (lowercased) email: transliteration would make different
        // addresses such as josé@ and jose@ share one lockout.
        return 'login|'.hash('sha256', (string) $this->string('email')).'|'.$this->ip();
    }
}
