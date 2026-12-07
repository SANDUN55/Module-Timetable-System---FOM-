<?php

use App\Support\AcademicPermissions;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration {
    public function up(): void { AcademicPermissions::sync(); }
    // Access restrictions cannot safely be undone by restoring obsolete broad grants.
    public function down(): void {}
};
