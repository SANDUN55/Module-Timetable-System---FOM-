<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Laboratory IDs now identify the external master. Keep the unused local
        // tables intact for historical compatibility, but remove this old FK.
        Schema::table('classes', function (Blueprint $table) {
            $table->dropForeign(['laboratory_id']);
            $table->uuid('lab_class_reference')->nullable()->unique();
            $table->uuid('lab_operation_id')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('classes', function (Blueprint $table) {
            $table->dropColumn(['lab_class_reference', 'lab_operation_id']);
        });
        // Do not recreate the obsolete FK: external IDs need not exist locally.
    }
};
