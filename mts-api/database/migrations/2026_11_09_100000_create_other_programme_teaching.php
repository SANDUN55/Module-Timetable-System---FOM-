<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('degree_programs', function (Blueprint $table) {
            $table->id();
            $table->string('code', 30)->unique();
            $table->string('name', 150);
            $table->text('description')->nullable();
            $table->boolean('is_active')->default(true);
            $table->boolean('is_mbbs')->default(false);
            $table->string('allocation_rule', 30)->default('shared');
            $table->timestamps();
        });
        Schema::create('program_modules', function (Blueprint $table) {
            $table->id();
            $table->foreignId('degree_program_id')->constrained()->restrictOnDelete();
            $table->string('module_code', 30);
            $table->string('module_name', 150);
            $table->text('description')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['degree_program_id', 'module_code']);
        });
        Schema::create('program_batches', function (Blueprint $table) {
            $table->id();
            $table->foreignId('degree_program_id')->constrained()->restrictOnDelete();
            $table->string('batch_code', 30);
            $table->string('academic_year', 30);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['degree_program_id', 'batch_code']);
        });
        Schema::create('program_user_assignments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('degree_program_id')->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->foreignId('role_id')->constrained()->restrictOnDelete();
            $table->string('role_type', 30);
            $table->foreignId('assigned_by')->constrained('users')->restrictOnDelete();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['degree_program_id', 'user_id', 'role_type'], 'program_user_responsibility_unique');
            $table->index(['user_id', 'role_id', 'is_active']);
        });
        Schema::create('external_teaching_sessions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('degree_program_id')->constrained()->restrictOnDelete();
            $table->foreignId('program_module_id')->constrained()->restrictOnDelete();
            $table->foreignId('program_batch_id')->constrained()->restrictOnDelete();
            $table->foreignId('activity_type_id')->constrained()->restrictOnDelete();
            $table->string('topic')->nullable();
            $table->date('teaching_date');
            $table->time('start_time');
            $table->time('end_time');
            $table->unsignedSmallInteger('break_minutes')->default(0);
            $table->unsignedSmallInteger('duration_minutes');
            $table->string('venue')->nullable();
            $table->text('remarks')->nullable();
            $table->string('status', 30)->default('draft');
            $table->string('allocation_rule', 30);
            $table->string('duplicate_key', 64)->nullable()->unique();
            $table->text('conflict_reason')->nullable();
            $table->unsignedInteger('revision')->default(1);
            foreach (['created_by', 'updated_by', 'submitted_by', 'approved_by', 'rejected_by'] as $key) {
                $table->foreignId($key)->nullable()->constrained('users')->restrictOnDelete();
            }
            foreach (['submitted_at', 'approved_at', 'rejected_at'] as $key) $table->timestamp($key)->nullable();
            $table->text('rejection_reason')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['degree_program_id', 'teaching_date', 'status'], 'external_program_date_status');
            $table->index(['status', 'teaching_date']);
        });
        Schema::create('external_session_lecturers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('external_teaching_session_id')->constrained()->restrictOnDelete();
            $table->foreignId('staff_id')->constrained('staff')->restrictOnDelete();
            $table->unsignedSmallInteger('credited_minutes');
            $table->string('verification_status', 20)->default('pending');
            $table->foreignId('verified_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('verified_at')->nullable();
            $table->timestamps();
            $table->unique(['external_teaching_session_id', 'staff_id'], 'external_session_lecturer_unique');
            $table->index(['staff_id', 'verification_status']);
        });
        Schema::create('teaching_approval_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('external_teaching_session_id')->constrained()->restrictOnDelete();
            $table->string('action', 40);
            $table->string('previous_status', 30)->nullable();
            $table->string('new_status', 30);
            $table->unsignedInteger('revision');
            $table->foreignId('performed_by')->constrained('users')->restrictOnDelete();
            $table->text('reason')->nullable();
            $table->json('previous_values')->nullable();
            $table->json('updated_values')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['external_teaching_session_id', 'created_at'], 'teaching_session_audit_date');
        });
        app(\Database\Seeders\OtherProgrammesSeeder::class)->run();
    }

    public function down(): void
    {
        // Intentionally retain teaching history. Roll back application code without deleting records.
    }
};
