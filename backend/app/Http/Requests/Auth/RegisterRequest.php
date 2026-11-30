<?php

namespace App\Http\Requests\Auth;

use App\Enums\Role;
use App\Rules\MaxBytes;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class RegisterRequest extends FormRequest
{
    /** bcrypt only uses the first 72 bytes of a password. */
    public const PASSWORD_MAX_BYTES = 72;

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
            'name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'string', 'email', 'max:255', Rule::unique('users', 'email')],
            'password' => ['required', 'string', 'confirmed', Password::min(8), new MaxBytes(self::PASSWORD_MAX_BYTES)],
            'role' => ['required', Rule::enum(Role::class)],
            // all_with_bc also accepts legacy names browsers still report (Asia/Calcutta, Europe/Kiev).
            'timezone' => ['required', 'string', 'timezone:all_with_bc'],
        ];
    }
}
