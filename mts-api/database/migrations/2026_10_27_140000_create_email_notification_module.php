<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('notification_settings', function (Blueprint $table) {
            $table->id();
            $table->string('event_key', 80)->unique();
            $table->boolean('is_enabled')->default(true);
            $table->json('recipient_rules')->nullable();
            $table->timestamps();
        });
        Schema::create('notification_templates', function (Blueprint $table) {
            $table->id();
            $table->string('event_key', 80)->unique();
            $table->string('subject');
            $table->string('heading');
            $table->text('body');
            $table->timestamps();
        });
        Schema::create('user_notification_preferences', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('event_key', 80);
            $table->boolean('is_enabled')->default(true);
            $table->timestamps();
            $table->unique(['user_id', 'event_key'], 'user_notification_preference_unique');
        });
        Schema::create('notification_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('event_key', 80)->index();
            $table->string('related_type', 40);
            $table->unsignedBigInteger('related_id')->nullable();
            $table->json('payload');
            $table->timestamp('processed_at')->nullable()->index();
            $table->timestamps();
            $table->index(['related_type', 'related_id']);
        });

        // Extend the existing audit table and preserve all its historical rows.
        if (DB::getDriverName() === 'mysql') {
            DB::statement("ALTER TABLE notification_logs MODIFY status VARCHAR(20) NOT NULL DEFAULT 'pending'");
        } else {
            Schema::table('notification_logs', fn (Blueprint $table) => $table->string('status', 20)->default('pending')->change());
        }
        Schema::table('notification_logs', function (Blueprint $table) {
            $table->string('event_key', 80)->nullable()->index();
            $table->uuid('notification_event_id')->nullable()->index();
            $table->string('related_type', 40)->nullable();
            $table->unsignedBigInteger('related_id')->nullable();
            $table->foreignId('recipient_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('deduplication_key', 64)->nullable()->unique();
            $table->json('payload')->nullable();
            $table->unsignedInteger('attempt_count')->default(0);
            $table->unsignedInteger('cycle_attempt_count')->default(0);
            $table->timestamp('queued_at')->nullable();
            $table->timestamp('last_attempt_at')->nullable();
            $table->timestamp('locked_at')->nullable();
            $table->uuid('lock_token')->nullable();
            $table->boolean('delivery_uncertain')->default(false);
            $table->index(['status', 'created_at']);
            $table->index(['related_type', 'related_id']);
        });
        if (! Schema::hasTable('jobs')) {
            Schema::create('jobs', function (Blueprint $table) {
                $table->bigIncrements('id');
                $table->string('queue')->index();
                $table->longText('payload');
                $table->unsignedTinyInteger('attempts');
                $table->unsignedInteger('reserved_at')->nullable();
                $table->unsignedInteger('available_at');
                $table->unsignedInteger('created_at');
            });
        }
        if (! Schema::hasTable('failed_jobs')) {
            Schema::create('failed_jobs', function (Blueprint $table) {
                $table->id();
                $table->string('uuid')->unique();
                $table->text('connection');
                $table->text('queue');
                $table->longText('payload');
                $table->longText('exception');
                $table->timestamp('failed_at')->useCurrent();
            });
        }
    }

    public function down(): void
    {
        Schema::table('notification_logs', function (Blueprint $table) {
            $table->dropForeign(['recipient_user_id']);
            $table->dropUnique(['deduplication_key']);
            $table->dropIndex(['event_key']);
            $table->dropIndex(['notification_event_id']);
            $table->dropIndex(['status', 'created_at']);
            $table->dropIndex(['related_type', 'related_id']);
            $table->dropColumn(['event_key', 'notification_event_id', 'related_type', 'related_id', 'recipient_user_id',
                'deduplication_key', 'payload', 'attempt_count', 'cycle_attempt_count', 'queued_at',
                'last_attempt_at', 'locked_at', 'lock_token', 'delivery_uncertain']);
        });
        Schema::dropIfExists('notification_events');
        Schema::dropIfExists('user_notification_preferences');
        Schema::dropIfExists('notification_templates');
        Schema::dropIfExists('notification_settings');
        // Queue infrastructure may be shared by other features; never delete it here.
    }
};
