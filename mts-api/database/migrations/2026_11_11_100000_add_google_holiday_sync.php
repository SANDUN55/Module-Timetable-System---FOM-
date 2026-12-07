<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('holidays', function (Blueprint $table) {
            $table->string('google_calendar_id', 191)->nullable();
            $table->string('google_event_id', 191)->nullable();
            $table->timestamp('google_synced_at')->nullable();
            $table->unique(['google_calendar_id', 'google_event_id', 'holiday_date'], 'holidays_google_event_date_unique');
        });
        Schema::create('holiday_sync_states', function (Blueprint $table) {
            $table->string('calendar_id', 191)->primary();
            $table->timestamp('last_attempt_at')->nullable();
            $table->timestamp('last_success_at')->nullable();
            $table->text('last_error')->nullable();
            $table->json('available_years')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('holiday_sync_states');
        Schema::table('holidays', function (Blueprint $table) {
            $table->dropUnique('holidays_google_event_date_unique');
            $table->dropColumn(['google_calendar_id', 'google_event_id', 'google_synced_at']);
        });
    }
};
