<?php

namespace App\Models;

use App\Enums\ExperienceLevel;
use Database\Factories\ProfileFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['bio', 'experience_level', 'links', 'avatar_url', 'hourly_price_cents'])]
class Profile extends Model
{
    /** @use HasFactory<ProfileFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return [
            'experience_level' => ExperienceLevel::class,
            'links' => 'array',
            'hourly_price_cents' => 'integer',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return HasMany<ProfileSkill, $this> */
    public function skills(): HasMany
    {
        return $this->hasMany(ProfileSkill::class)->orderBy('id');
    }

    /**
     * Replace the skill list. Names are trimmed, lowercased and de-duplicated.
     *
     * @param  list<string>  $names
     */
    public function syncSkills(array $names): void
    {
        $names = array_values(array_unique(array_filter(array_map(
            fn (string $name) => mb_strtolower(trim($name)),
            $names,
        ))));

        $this->skills()->delete();
        $this->skills()->createMany(array_map(fn ($name) => ['name' => $name], $names));
        $this->unsetRelation('skills');
    }

    /** @return list<string> */
    public function skillNames(): array
    {
        return $this->skills->pluck('name')->all();
    }

    /**
     * Empty profile fields, so the owner can see what is incomplete.
     *
     * @return list<string>
     */
    public function missingFields(): array
    {
        $missing = [];

        if (blank($this->bio)) {
            $missing[] = 'bio';
        }
        if ($this->skills->isEmpty()) {
            $missing[] = 'skills';
        }
        if ($this->experience_level === null) {
            $missing[] = 'experience_level';
        }
        if (empty($this->links)) {
            $missing[] = 'links';
        }
        if (blank($this->avatar_url)) {
            $missing[] = 'avatar_url';
        }
        if ($this->user->isMentor() && $this->hourly_price_cents === null) {
            $missing[] = 'hourly_price_cents';
        }

        return $missing;
    }
}
