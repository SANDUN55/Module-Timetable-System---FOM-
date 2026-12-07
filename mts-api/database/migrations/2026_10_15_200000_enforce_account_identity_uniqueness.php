<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\{DB, Schema};

return new class extends Migration {
    public function up(): void
    {
        // Preflight every index before any DDL; never merge or delete legacy people.
        foreach (['users' => ['staff_id'], 'batch_representatives' => ['user_id', 'student_id']] as $table => $columns) {
            foreach ($columns as $column) {
                if (DB::table($table)->whereNotNull($column)->select($column)->groupBy($column)->havingRaw('COUNT(*) > 1')->exists()) {
                    throw new RuntimeException("Resolve duplicate {$table}.{$column} values before migrating. Existing records have not been changed.");
                }
            }
        }
        Schema::table('users', fn (Blueprint $table) => $table->unique('staff_id'));
        Schema::table('batch_representatives', function (Blueprint $table) {
            $table->unique('user_id');
            $table->unique('student_id');
        });
    }

    public function down(): void
    {
        Schema::table('batch_representatives', function (Blueprint $table) {
            $table->dropUnique(['user_id']);
            $table->dropUnique(['student_id']);
        });
        Schema::table('users', fn (Blueprint $table) => $table->dropUnique(['staff_id']));
    }
};
