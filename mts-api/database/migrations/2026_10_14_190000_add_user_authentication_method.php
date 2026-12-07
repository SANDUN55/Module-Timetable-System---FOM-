<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('users', 'user_auth')) {
            Schema::table('users', fn (Blueprint $table) => $table->char('user_auth', 1)->default('m'));
        }
    }

    public function down(): void
    {
        // Keep authentication choices on rollback; dropping them could enable local login for external accounts.
    }
};
