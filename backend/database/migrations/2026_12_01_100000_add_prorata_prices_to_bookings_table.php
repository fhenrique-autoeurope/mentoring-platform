<?php

use Carbon\CarbonImmutable;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->unsignedInteger('hourly_price_cents')->default(0)->after('price_cents');
            $table->unsignedInteger('total_price_cents')->default(0)->after('hourly_price_cents');
        });

        $this->backfill();
    }

    public function backfill(): void
    {
        // Backfill: existing rows stored the hourly rate in price_cents. Compute the
        // pro rata total (integer cents, half up) from the snapshotted times and move
        // all rows to the single configured currency (BRL was a provisional placeholder).
        $currency = (string) config('marketplace.currency');
        DB::table('bookings')->orderBy('id')->chunkById(500, function ($rows) use ($currency) {
            foreach ($rows as $row) {
                $minutes = (int) CarbonImmutable::parse($row->starts_at, 'UTC')
                    ->diffInMinutes(CarbonImmutable::parse($row->ends_at, 'UTC'));
                DB::table('bookings')->where('id', $row->id)->update([
                    'hourly_price_cents' => $row->price_cents,
                    'total_price_cents' => intdiv($row->price_cents * $minutes + 30, 60),
                    'currency' => $currency,
                ]);
            }
        });
    }

    public function down(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->dropColumn(['hourly_price_cents', 'total_price_cents']);
        });
    }
};
