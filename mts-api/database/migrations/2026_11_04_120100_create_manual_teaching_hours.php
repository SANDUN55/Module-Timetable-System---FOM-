<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('manual_teaching_hours')) return;
        Schema::create('manual_teaching_hours', function (Blueprint $table) {
            $table->id();
            $table->foreignId('staff_id')->constrained('staff')->restrictOnDelete();
            $table->string('programme', 100);
            $table->string('topic');
            $table->date('class_date')->index();
            $table->time('start_time');
            $table->time('end_time');
            $table->unsignedSmallInteger('minutes');
            $table->foreignId('module_id')->nullable()->constrained('modules')->restrictOnDelete();
            $table->foreignId('batch_id')->nullable()->constrained('batches')->restrictOnDelete();
            $table->foreignId('confirmed_by')->constrained('users')->restrictOnDelete();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->foreignId('updated_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['staff_id', 'class_date']);
        });
    }

    public function down(): void
    {
        // Teaching records are retained to protect completed reporting history.
    }
};
