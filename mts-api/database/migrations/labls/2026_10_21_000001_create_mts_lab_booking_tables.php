<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    protected $connection = 'labls';

    public function up(): void
    {
        $schema = Schema::connection('labls');
        $schema->create('mts_lab_locks', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            // Lock identities only; laboratory master data stays in legacy lab.
            $table->unsignedInteger('laboratory_id')->primary();
        });
        $schema->create('mts_lab_operations', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->uuid('id')->primary();
            $table->json('changes');
            $table->string('status', 20)->default('prepared')->index();
            $table->timestamps();
        });
        $schema->create('mts_lab_reservations', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->id();
            $table->uuid('class_reference');
            $table->unsignedBigInteger('class_id');
            $table->uuid('operation_id');
            $table->unsignedInteger('laboratory_id');
            $table->date('reservation_date');
            $table->time('start_time');
            $table->time('end_time');
            $table->string('state', 20)->default('pending');
            $table->timestamps();
            $table->unique(['class_reference', 'operation_id'], 'mts_lab_class_operation_unique');
            $table->index(['laboratory_id', 'reservation_date', 'start_time', 'end_time'], 'mts_lab_slot_index');
            $table->foreign('operation_id')->references('id')->on('mts_lab_operations');
            // No FK to MyISAM legacy tables, or across independent databases.
        });
    }

    public function down(): void
    {
        $schema = Schema::connection('labls');
        $schema->dropIfExists('mts_lab_reservations');
        $schema->dropIfExists('mts_lab_operations');
        $schema->dropIfExists('mts_lab_locks');
    }
};
