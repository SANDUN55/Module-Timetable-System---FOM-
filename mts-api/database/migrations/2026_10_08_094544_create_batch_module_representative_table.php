<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('batch_module_representative', function (Blueprint $table) {
            $table->id();
            $table->foreignId('batch_module_id')
                ->constrained('batch_module')
                ->cascadeOnDelete();
            $table->foreignId('batch_representative_id')
                ->constrained('batch_representatives')
                ->cascadeOnDelete();
            $table->timestamps();

            $table->unique(
                ['batch_module_id', 'batch_representative_id'],
                'bm_rep_unique'
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('batch_module_representative');
    }
};