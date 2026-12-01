<?php

namespace App\Services;

use App\Enums\BookingStatus;
use App\Enums\SlotStatus;
use App\Models\AvailabilitySlot;
use App\Models\Booking;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Books whole slots and cancels bookings. The guarded UPDATE and the writes run
 * in one IMMEDIATE transaction (config/database.php): two requests cannot both
 * pass the open-slot check and a replayed Idempotency-Key returns the original
 * bookings instead of trying to book the slots twice.
 */
class BookingService
{
    /**
     * @param  list<int>  $slotIds
     * @return Collection<int, Booking>
     */
    public function book(User $mentee, array $slotIds, string $idempotencyKey): Collection
    {
        try {
            return $this->attemptBook($mentee, $slotIds, $idempotencyKey);
        } catch (UniqueConstraintViolationException) {
            // A concurrent request with the same key inserted first and our
            // transaction rolled back: the replay path now returns its bookings.
            return $this->attemptBook($mentee, $slotIds, $idempotencyKey);
        }
    }

    /**
     * @param  list<int>  $slotIds
     * @return Collection<int, Booking>
     */
    private function attemptBook(User $mentee, array $slotIds, string $idempotencyKey): Collection
    {
        // The slot list is a set: ordering it keeps a replay with reordered ids idempotent.
        $canonicalIds = $slotIds;
        sort($canonicalIds);
        $fingerprint = hash('sha256', (string) json_encode($canonicalIds));

        return DB::transaction(function () use ($mentee, $slotIds, $idempotencyKey, $fingerprint) {
            $replay = $this->findReplay($mentee, $idempotencyKey, $fingerprint);
            if ($replay !== null) {
                return $replay;
            }

            $slots = AvailabilitySlot::query()
                ->whereIn('id', $slotIds)
                ->orderBy('starts_at')
                ->get();

            if ($slots->count() !== count($slotIds)) {
                $this->notFound('One of the slots was not found.');
            }

            $rules = config('marketplace.bookings');
            $errors = [];

            if ($slots->pluck('mentor_id')->unique()->count() !== 1) {
                $errors['slot_ids'][] = 'All slots in one booking must belong to the same mentor.';
            }

            $totalMinutes = 0;
            foreach ($slots as $index => $slot) {
                if ($index > 0 && ! $slot->starts_at->equalTo($slots[$index - 1]->ends_at)) {
                    $errors['slot_ids'][] = 'The slots must be contiguous, with no gap between them.';
                    break;
                }
                $totalMinutes += $slot->durationMinutes();
            }

            if ($totalMinutes > $rules['max_contiguous_minutes']) {
                $errors['slot_ids'][] = "A booking can cover at most {$rules['max_contiguous_minutes']} contiguous minutes.";
            }

            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }

            $mentor = User::query()->findOrFail($slots->first()->mentor_id);
            if (! $mentor->isMentor()) {
                $this->notFound('One of the slots was not found.');
            }

            $price = $mentor->profile?->hourly_price_cents;
            if ($price === null) {
                throw ValidationException::withMessages([
                    'slot_ids' => ['This mentor has not set an hourly price yet.'],
                ]);
            }

            $now = CarbonImmutable::now();
            if ($slots->first()->starts_at->lte($now)) {
                $this->conflict('This slot has already started.');
            }

            // The status guard is the race defence: a concurrent booking either
            // updates zero rows here or we updated them first.
            $updated = AvailabilitySlot::query()
                ->whereIn('id', $slotIds)
                ->where('status', SlotStatus::Open->value)
                ->where('starts_at', '>', AvailabilitySlot::toDb($now))
                ->update(['status' => SlotStatus::Booked->value]);

            if ($updated !== count($slotIds)) {
                // A concurrent request with the same key may have booked these slots
                // between our replay check and the guarded update: that is a replay
                // of an in-flight retry, not a conflict.
                $replay = $this->findReplay($mentee, $idempotencyKey, $fingerprint);
                if ($replay !== null) {
                    return $replay;
                }

                $this->conflict('One of these slots is no longer available.');
            }

            $bookings = new Collection;
            foreach ($slots as $slot) {
                $minutes = (int) $slot->starts_at->diffInMinutes($slot->ends_at);
                $bookings->push(Booking::query()->create([
                    'slot_id' => $slot->id,
                    'mentee_id' => $mentee->id,
                    'mentor_id' => $slot->mentor_id,
                    'starts_at' => $slot->starts_at,
                    'ends_at' => $slot->ends_at,
                    'price_cents' => $price,
                    'hourly_price_cents' => $price,
                    'total_price_cents' => self::totalPriceCents($price, $minutes),
                    'currency' => config('marketplace.currency'),
                    'idempotency_key' => $idempotencyKey,
                    'payload_hash' => $fingerprint,
                ]));
            }

            return $bookings->load(['slot', 'mentee.profile', 'mentor']);
        });
    }

    /**
     * The bookings already made under this mentee + key, or null. A key reused for a
     * different request, or whose booking was cancelled, is a 409.
     *
     * @return Collection<int, Booking>|null
     */
    private function findReplay(User $mentee, string $idempotencyKey, string $fingerprint): ?Collection
    {
        $replay = Booking::query()
            ->where('mentee_id', $mentee->id)
            ->where('idempotency_key', $idempotencyKey)
            ->with('slot')
            ->orderBy('id')
            ->get();

        if ($replay->isEmpty()) {
            return null;
        }

        if ($replay->first()->payload_hash !== $fingerprint) {
            $this->conflict('This Idempotency-Key was already used for a different request.');
        }

        // A replay returns the original result only while it is still valid.
        if ($replay->contains(fn (Booking $b) => $b->isCancelled())) {
            $this->conflict('This Idempotency-Key belongs to a booking that was cancelled. Use a new Idempotency-Key to book again.');
        }

        return $replay->load(['mentee.profile', 'mentor']);
    }

    /**
     * Pro rata price of a session: hourly rate x minutes / 60, in integer cents,
     * rounded half up (45 min at 3333 cents/h = 2499.75 -> 2500).
     */
    public static function totalPriceCents(int $hourlyCents, int $minutes): int
    {
        return intdiv($hourlyCents * $minutes + 30, 60);
    }

    public function cancel(Booking $booking, User $actor): Booking
    {
        return DB::transaction(function () use ($booking, $actor) {
            $booking = Booking::query()->lockForUpdate()->findOrFail($booking->getKey());

            if ($booking->isCancelled()) {
                return $booking->load('slot');
            }

            $cutoff = CarbonImmutable::now()->addHours((int) config('marketplace.bookings.cancel_before_hours'));
            if ($booking->starts_at->lte($cutoff)) {
                $this->conflict('A session can only be cancelled at least 24 hours before it starts.');
            }

            $booking->update([
                'status' => BookingStatus::Cancelled->value,
                'cancelled_at' => CarbonImmutable::now(),
                'cancelled_by' => $actor->id,
            ]);

            AvailabilitySlot::query()
                ->whereKey($booking->slot_id)
                ->update(['status' => SlotStatus::Open->value]);

            return $booking->load('slot');
        });
    }

    private function conflict(string $message): never
    {
        throw new HttpResponseException(response()->json(['message' => $message], 409));
    }

    private function notFound(string $message): never
    {
        throw new HttpResponseException(response()->json(['message' => $message], 404));
    }
}
