<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    protected $connection = 'labls';

    public function up(): void
    {
        Schema::connection('labls')->table('mts_lab_reservations', function (Blueprint $table) {
            $table->unsignedInteger('legacy_reservation_id')->nullable()->index();
            $table->json('legacy_payload')->nullable();
        });
    }

    public function down(): void
    {
        Schema::connection('labls')->table('mts_lab_reservations', function (Blueprint $table) {
            $table->dropIndex(['legacy_reservation_id']);
            $table->dropColumn(['legacy_reservation_id', 'legacy_payload']);
        });
    }
};
