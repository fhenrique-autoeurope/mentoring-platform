<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bookings', function (Blueprint $table) {
            $table->id();
            // One booking per whole slot: a cancelled booking frees the slot again.
            $table->foreignId('slot_id')->unique()->constrained('availability_slots')->cascadeOnDelete();
            $table->foreignId('mentee_id')->constrained('users')->cascadeOnDelete();
            // Snapshots: booked slots cannot move and the price is fixed at booking time.
            $table->foreignId('mentor_id')->constrained('users')->cascadeOnDelete();
            $table->dateTime('starts_at');
            $table->unsignedInteger('price_cents');
            $table->string('currency', 3);

            // Idempotency: a replay of the same key returns the original bookings.
            $table->string('idempotency_key', 255);
            $table->string('payload_hash', 64);

            $table->string('status', 16)->default('confirmed');
            $table->timestamp('cancelled_at')->nullable();
            $table->timestamps();

            $table->index(['mentee_id', 'starts_at']);
            $table->index(['mentor_id', 'starts_at']);
            $table->index(['mentee_id', 'idempotency_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bookings');
    }
};
