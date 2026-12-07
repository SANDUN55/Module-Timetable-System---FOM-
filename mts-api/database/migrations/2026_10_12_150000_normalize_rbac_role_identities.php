<?php

use App\Support\CanonicalRoleSynchronizer;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        CanonicalRoleSynchronizer::sync();
    }

    public function down(): void
    {
        // Keep account identities and their references intact when rolling back code.
    }
};
