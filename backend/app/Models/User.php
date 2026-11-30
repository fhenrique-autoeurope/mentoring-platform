<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use App\Enums\Role;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

// `role` is deliberately not fillable: set it explicitly so mass assignment cannot change it.
#[Fillable(['name', 'email', 'password', 'timezone'])]
#[Hidden(['password', 'remember_token'])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    protected static function booted(): void
    {
        // Every account has a profile from the start (empty until edited).
        static::created(fn (User $user) => $user->profile()->create());
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'role' => Role::class,
        ];
    }

    /**
     * Emails are stored trimmed and lowercase so uniqueness is case-insensitive.
     */
    protected function email(): Attribute
    {
        return Attribute::make(
            set: fn (string $value) => mb_strtolower(trim($value)),
        );
    }

    public function isMentor(): bool
    {
        return $this->role === Role::Mentor;
    }

    public function isMentee(): bool
    {
        return $this->role === Role::Mentee;
    }

    /** @return HasOne<Profile, $this> */
    public function profile(): HasOne
    {
        return $this->hasOne(Profile::class);
    }

    /**
     * The user's own profile, created if missing. Only for the owner's endpoints;
     * public endpoints are read-only (the migration backfills every account).
     */
    public function profileOrCreate(): Profile
    {
        // createOrFirst: if a concurrent request created it first, use that row.
        $profile = $this->profile ?? $this->profile()->createOrFirst();
        $profile->setRelation('user', $this);

        return $profile;
    }

    /** @return HasMany<AvailabilitySlot, $this> */
    public function availabilitySlots(): HasMany
    {
        return $this->hasMany(AvailabilitySlot::class, 'mentor_id');
    }

    /** @return HasMany<Booking, $this> */
    public function bookingsAsMentee(): HasMany
    {
        return $this->hasMany(Booking::class, 'mentee_id');
    }

    /** @return HasMany<Booking, $this> */
    public function bookingsAsMentor(): HasMany
    {
        return $this->hasMany(Booking::class, 'mentor_id');
    }
}
