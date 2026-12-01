<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // One request books several slots under one key, so the key is unique per
        // (mentee, key, slot): a concurrent same-key request cannot insert a second row.
        Schema::table('bookings', function (Blueprint $table) {
            $table->unique(['mentee_id', 'idempotency_key', 'slot_id'], 'bookings_mentee_key_slot_unique');
        });
    }

    public function down(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->dropUnique('bookings_mentee_key_slot_unique');
        });
    }
};
