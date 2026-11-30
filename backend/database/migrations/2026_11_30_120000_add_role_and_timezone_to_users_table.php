<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            // mentor | mentee (App\Enums\Role). Set at registration, not changeable.
            $table->string('role', 16)->default('mentee')->index();
            // IANA time zone name used to display times to this user, e.g. Europe/Lisbon.
            $table->string('timezone', 64)->default('UTC');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropIndex(['role']);
            $table->dropColumn(['role', 'timezone']);
        });
    }
};
