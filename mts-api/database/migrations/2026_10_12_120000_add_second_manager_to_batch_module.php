<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        Schema::table('batch_module', function (Blueprint $table) {
            $table->foreignId('second_manager_id')->nullable()->constrained('staff')->nullOnDelete();
        });
    }
    public function down(): void {
        Schema::table('batch_module', fn (Blueprint $table) => $table->dropConstrainedForeignId('second_manager_id'));
    }
};
