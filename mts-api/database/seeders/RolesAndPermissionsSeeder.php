<?php

namespace Database\Seeders;

use App\Models\Role;
use App\Support\AcademicPermissions;
use App\Support\RolePolicy;
use Illuminate\Database\Seeder;

class RolesAndPermissionsSeeder extends Seeder
{
    public function run(): void
    {
        // Preserve actual role IDs and names, including historical aliases.
        foreach (RolePolicy::NAMES as $canonical => $display) {
            $exists = Role::where('guard_name', 'web')->get()->contains(fn ($role) => RolePolicy::idForName($role->name) === $canonical);
            if (!$exists) Role::create(['name' => $canonical === RolePolicy::MANAGER ? 'Role Manager' : $display, 'guard_name' => 'web']);
        }
        AcademicPermissions::sync();
    }
}
