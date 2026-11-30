<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('profiles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->text('bio')->nullable();
            // junior | mid | senior | lead (App\Enums\ExperienceLevel)
            $table->string('experience_level', 16)->nullable();
            // [{label, url}], max 5
            $table->json('links')->nullable();
            $table->string('avatar_url', 2048)->nullable();
            // Mentors only. Integer minor units (cents) in config('marketplace.currency').
            $table->unsignedInteger('hourly_price_cents')->nullable()->index();
            $table->timestamps();
        });

        Schema::create('profile_skills', function (Blueprint $table) {
            $table->id();
            $table->foreignId('profile_id')->constrained()->cascadeOnDelete();
            // Stored trimmed and lowercase, e.g. "laravel", "vue.js".
            $table->string('name', 50);
            $table->unique(['profile_id', 'name']);
            $table->index('name');
        });

        // Backfill: every existing account gets an (empty) profile. New accounts
        // get one at registration (User::booted).
        DB::statement(
            'INSERT INTO profiles (user_id, created_at, updated_at) '
            .'SELECT id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM users '
            .'WHERE id NOT IN (SELECT user_id FROM profiles)'
        );
    }

    public function down(): void
    {
        Schema::dropIfExists('profile_skills');
        Schema::dropIfExists('profiles');
    }
};
