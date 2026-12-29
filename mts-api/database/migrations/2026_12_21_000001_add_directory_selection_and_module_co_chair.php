<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('staff', function (Blueprint $table) {
            $table->unsignedInteger('directory_category_id')->nullable();
            $table->string('directory_username')->nullable();
        });
        // co_chair_id already stores the first timetable manager.
        Schema::table('batch_module', function (Blueprint $table) {
            $table->foreignId('deputy_chair_id')->nullable()->constrained('staff')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('batch_module', fn (Blueprint $table) => $table->dropConstrainedForeignId('deputy_chair_id'));
        Schema::table('staff', fn (Blueprint $table) => $table->dropColumn(['directory_category_id', 'directory_username']));
    }
};
