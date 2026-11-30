<?php

namespace App\Models;

use App\Enums\SlotStatus;
use Carbon\CarbonImmutable;
use Database\Factories\AvailabilitySlotFactory;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A mentor's free time. Times are UTC; the end is exclusive.
 *
 * @property CarbonImmutable $starts_at
 * @property CarbonImmutable $ends_at
 * @property SlotStatus $status
 */
#[Fillable(['starts_at', 'ends_at', 'status'])]
class AvailabilitySlot extends Model
{
    /** @use HasFactory<AvailabilitySlotFactory> */
    use HasFactory;

    protected $attributes = [
        'status' => 'open',
    ];

    protected function casts(): array
    {
        return [
            'starts_at' => 'immutable_datetime',
            'ends_at' => 'immutable_datetime',
            'status' => SlotStatus::class,
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function mentor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'mentor_id');
    }

    public function isBooked(): bool
    {
        return $this->status === SlotStatus::Booked;
    }

    public function hasStarted(): bool
    {
        return $this->starts_at->lte(now());
    }

    public function durationMinutes(): int
    {
        return (int) $this->starts_at->diffInMinutes($this->ends_at);
    }

    /** @param Builder<self> $query */
    public function scopeOpen(Builder $query): void
    {
        $query->where('status', SlotStatus::Open->value);
    }

    /** @param Builder<self> $query */
    public function scopeUpcoming(Builder $query): void
    {
        $query->where('starts_at', '>', self::toDb(now()));
    }

    /**
     * Slots that share any time with [start, end). Touching slots do not overlap.
     *
     * @param  Builder<self>  $query
     */
    public function scopeOverlapping(Builder $query, DateTimeInterface $start, DateTimeInterface $end): void
    {
        $query->where('starts_at', '<', self::toDb($end))
            ->where('ends_at', '>', self::toDb($start));
    }

    /**
     * Format an instant the way it is stored (UTC), for query bindings.
     */
    public static function toDb(DateTimeInterface $value): string
    {
        return CarbonImmutable::instance($value)->utc()->format('Y-m-d H:i:s');
    }
}
