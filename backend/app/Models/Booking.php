<?php

namespace App\Models;

use App\Enums\BookingStatus;
use Carbon\CarbonImmutable;
use Database\Factories\BookingFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A mentee's booking of one whole availability slot. Times are UTC.
 *
 * @property CarbonImmutable $starts_at
 * @property BookingStatus $status
 */
#[Fillable([
    'slot_id',
    'mentee_id',
    'mentor_id',
    'starts_at',
    'ends_at',
    'price_cents',
    'hourly_price_cents',
    'total_price_cents',
    'currency',
    'idempotency_key',
    'payload_hash',
    'status',
    'cancelled_at',
    'cancelled_by',
])]
class Booking extends Model
{
    /** @use HasFactory<BookingFactory> */
    use HasFactory;

    protected $attributes = [
        'status' => 'confirmed',
    ];

    protected function casts(): array
    {
        return [
            'starts_at' => 'immutable_datetime',
            'ends_at' => 'immutable_datetime',
            'cancelled_at' => 'immutable_datetime',
            'price_cents' => 'integer',
            'hourly_price_cents' => 'integer',
            'total_price_cents' => 'integer',
            'status' => BookingStatus::class,
        ];
    }

    /** @return BelongsTo<AvailabilitySlot, $this> */
    public function slot(): BelongsTo
    {
        return $this->belongsTo(AvailabilitySlot::class);
    }

    /** @return BelongsTo<User, $this> */
    public function mentee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'mentee_id');
    }

    /** @return BelongsTo<User, $this> */
    public function mentor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'mentor_id');
    }

    public function isCancelled(): bool
    {
        return $this->status === BookingStatus::Cancelled;
    }

    /** @param Builder<self> $query */
    public function scopeConfirmed(Builder $query): void
    {
        $query->where('status', BookingStatus::Confirmed->value);
    }

    /** @param Builder<self> $query */
    public function scopeUpcoming(Builder $query): void
    {
        $query->where('starts_at', '>', AvailabilitySlot::toDb(now()));
    }
}
