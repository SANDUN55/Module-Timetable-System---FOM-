<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        Schema::table('staff', fn (Blueprint $table) => $table->unsignedInteger('directory_source_id')->nullable()->unique());
        Schema::table('departments', fn (Blueprint $table) => $table->unsignedInteger('directory_source_id')->nullable()->unique());
    }
    public function down(): void {
        Schema::table('staff', function (Blueprint $table) { $table->dropUnique(['directory_source_id']); $table->dropColumn('directory_source_id'); });
        Schema::table('departments', function (Blueprint $table) { $table->dropUnique(['directory_source_id']); $table->dropColumn('directory_source_id'); });
    }
};
