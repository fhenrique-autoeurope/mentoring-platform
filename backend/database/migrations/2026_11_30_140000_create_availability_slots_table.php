<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('availability_slots', function (Blueprint $table) {
            $table->id();
            $table->foreignId('mentor_id')->constrained('users')->cascadeOnDelete();
            // Always UTC ("Y-m-d H:i:s"). End is exclusive: adjacent slots do not overlap.
            $table->dateTime('starts_at');
            $table->dateTime('ends_at');
            // open | booked (App\Enums\SlotStatus). Booking itself is card 06.
            $table->string('status', 16)->default('open');
            $table->timestamps();

            $table->index(['mentor_id', 'starts_at']);
            $table->index(['status', 'starts_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('availability_slots');
    }
};
