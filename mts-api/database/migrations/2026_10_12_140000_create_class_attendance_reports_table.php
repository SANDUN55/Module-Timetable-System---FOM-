<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('class_attendance_reports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('classes')->cascadeOnDelete();
            $table->foreignId('representative_id')->constrained('batch_representatives')->cascadeOnDelete();
            $table->foreignId('reported_by')->constrained('users')->cascadeOnDelete();
            $table->boolean('was_held');
            $table->string('note', 1000)->nullable();
            $table->timestamp('reported_at');
            $table->timestamps();
            $table->unique(['class_id', 'representative_id']);
        });
    }
    public function down(): void { Schema::dropIfExists('class_attendance_reports'); }
};
