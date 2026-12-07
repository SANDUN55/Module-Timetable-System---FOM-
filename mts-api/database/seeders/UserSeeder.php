<?php

namespace Database\Seeders;

use App\Models\User;
use App\Support\CanonicalRoleSynchronizer;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Spatie\Permission\Models\Role;

class UserSeeder extends Seeder
{
    public function run(): void
    {
        CanonicalRoleSynchronizer::sync();

        // Create a System Admin user
        $admin = User::firstOrCreate(
            ['username' => 'admin'],
            [
                'name' => 'System Administrator',
                'email' => 'admin@mts.local',
                'password' => Hash::make('password123'),
                'is_active' => true,
            ]
        );

        if (!$admin->role_id) {
            $admin->update(['role_id' => 2]);
        }
    }
}
