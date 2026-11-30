<?php

namespace App\Services;

use App\Models\AvailabilitySlot;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Creates and moves availability slots. The overlap check and the write run in
 * one IMMEDIATE transaction (config/database.php), so two concurrent requests
 * cannot both pass the check.
 */
class SlotScheduler
{
    public function create(User $mentor, CarbonImmutable $start, CarbonImmutable $end): AvailabilitySlot
    {
        $this->assertValidWindow($start, $end);

        return DB::transaction(function () use ($mentor, $start, $end) {
            $this->assertNoOverlap($mentor, $start, $end);

            $slot = new AvailabilitySlot(['starts_at' => $start->utc(), 'ends_at' => $end->utc()]);
            $slot->mentor()->associate($mentor);
            $slot->save();

            return $slot;
        });
    }

    public function move(AvailabilitySlot $slot, CarbonImmutable $start, CarbonImmutable $end): AvailabilitySlot
    {
        return DB::transaction(function () use ($slot, $start, $end) {
            $slot = $this->reloadUnlocked($slot);
            $this->assertValidWindow($start, $end);
            $this->assertNoOverlap($slot->mentor, $start, $end, ignoreId: $slot->id);

            $slot->update(['starts_at' => $start->utc(), 'ends_at' => $end->utc()]);

            return $slot;
        });
    }

    public function delete(AvailabilitySlot $slot): void
    {
        DB::transaction(fn () => $this->reloadUnlocked($slot)->delete());
    }

    /**
     * Re-read the slot inside the write transaction and refuse to touch it when it
     * is booked (needs a cancellation/reschedule rule, card 21) or already started.
     *
     * @throws HttpResponseException 409
     */
    private function reloadUnlocked(AvailabilitySlot $slot): AvailabilitySlot
    {
        $slot = AvailabilitySlot::query()->findOrFail($slot->getKey());

        $reason = match (true) {
            $slot->isBooked() => 'This slot is booked and cannot be changed or removed.',
            $slot->hasStarted() => 'This slot has already started and cannot be changed or removed.',
            default => null,
        };

        if ($reason !== null) {
            throw new HttpResponseException(response()->json(['message' => $reason], 409));
        }

        return $slot;
    }

    private function assertValidWindow(CarbonImmutable $start, CarbonImmutable $end): void
    {
        $rules = config('marketplace.slots');
        $errors = [];

        if ($start->second !== 0 || $start->micro !== 0) {
            $errors['starts_at'][] = 'The start must be on a whole minute.';
        }
        if ($end->second !== 0 || $end->micro !== 0) {
            $errors['ends_at'][] = 'The end must be on a whole minute.';
        }
        if ($start->lte(now())) {
            $errors['starts_at'][] = 'The start must be in the future.';
        }
        if ($start->gt(now()->addDays($rules['max_days_ahead']))) {
            $errors['starts_at'][] = "Slots can be published at most {$rules['max_days_ahead']} days ahead.";
        }

        if ($end->lte($start)) {
            $errors['ends_at'][] = 'The end must be after the start.';
        } else {
            $minutes = $start->diffInMinutes($end);
            if ($minutes < $rules['min_minutes']) {
                $errors['ends_at'][] = "A slot must be at least {$rules['min_minutes']} minutes long.";
            }
            if ($minutes > $rules['max_minutes']) {
                $errors['ends_at'][] = "A slot can be at most {$rules['max_minutes']} minutes long.";
            }
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
    }

    private function assertNoOverlap(User $mentor, CarbonImmutable $start, CarbonImmutable $end, ?int $ignoreId = null): void
    {
        $conflict = AvailabilitySlot::query()
            ->where('mentor_id', $mentor->id)
            ->overlapping($start, $end)
            ->when($ignoreId, fn ($query) => $query->whereKeyNot($ignoreId))
            ->orderBy('starts_at')
            ->first();

        if ($conflict !== null) {
            throw ValidationException::withMessages([
                'starts_at' => sprintf(
                    'This overlaps your slot %d (%s to %s UTC).',
                    $conflict->id,
                    $conflict->starts_at->format('Y-m-d H:i'),
                    $conflict->ends_at->format('Y-m-d H:i'),
                ),
            ]);
        }
    }
}
