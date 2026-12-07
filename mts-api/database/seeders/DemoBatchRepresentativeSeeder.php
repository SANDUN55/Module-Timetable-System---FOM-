<?php

namespace Database\Seeders;

use App\Models\{Batch, BatchRepresentative, Role, User};
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\{DB, Hash};

class DemoBatchRepresentativeSeeder extends Seeder
{
    public function run(): void
    {
        $people = [
            ['nimal', 'Nimal Perera'], ['kasun', 'Kasun Silva'], ['amal', 'Amal Fernando'],
            ['saman', 'Saman Jayasinghe'], ['kamal', 'Kamal Ratnayake'],
            ['chamari', 'Chamari Dissanayake'], ['dilani', 'Dilani Perera'], ['isuru', 'Isuru Bandara'],
            ['nuwan', 'Nuwan Wijesinghe'], ['tharushi', 'Tharushi Gunasekara'],
            ['kavindu', 'Kavindu Ratnayake'], ['sachini', 'Sachini Silva'], ['pasindu', 'Pasindu Jayawardena'],
            ['hiruni', 'Hiruni Fernando'], ['lahiru', 'Lahiru Dissanayake'],
            ['dinuka', 'Dinuka Perera'], ['nadeesha', 'Nadeesha Wickramasinghe'], ['chathura', 'Chathura Bandara'],
            ['pavithra', 'Pavithra Jayasinghe'], ['supun', 'Supun Gunawardena'],
            ['oshadi', 'Oshadi Ratnayake'], ['dinesh', 'Dinesh Silva'], ['sanduni', 'Sanduni Perera'],
            ['ravindu', 'Ravindu Fernando'], ['imesha', 'Imesha Bandara'],
        ];
        $created = DB::transaction(function () use ($people) {
            $role = Role::where('name', 'Batch Representative')->where('guard_name', 'web')->firstOrFail();
            $created = [];
            foreach (Batch::orderBy('batch_number')->get() as $index => $batch) {
                for ($slot = 0; $slot < 5; $slot++) {
                    [$base, $name] = $people[($index * 5 + $slot) % count($people)];
                    $username = $base.($batch->batch_number ?: $batch->id);
                    $studentId = 'DEMO-B'.$batch->id.'-'.($slot + 1);
                    $existing = BatchRepresentative::where('student_id', $studentId)->first();
                    if ($existing) {
                        if (!$existing->user || $existing->user->username !== $username) {
                            throw new \RuntimeException('Demo identity collision for '.$studentId);
                        }
                        continue;
                    }
                    if (User::where('username', $username)->exists()) {
                        throw new \RuntimeException('Username already exists: '.$username);
                    }
                    $user = User::create(['username' => $username, 'name' => $name,
                        'password' => '12345678', 'user_auth' => 'm', 'role_id' => $role->id, 'is_active' => true]);
                    $user->syncAccountRoles([$role->id]);
                    BatchRepresentative::create(['batch_id' => $batch->id, 'user_id' => $user->id,
                        'name' => $name, 'student_id' => $studentId, 'is_active' => true]);
                    if (!Hash::check('12345678', $user->fresh()->password)
                        || !\App\Support\UserEligibility::representatives(BatchRepresentative::query())->where('user_id', $user->id)->exists()) {
                        throw new \RuntimeException('Account verification failed for '.$username);
                    }
                    $created[] = ['batch' => $batch->batch_number, 'username' => $username];
                }
            }
            return $created;
        });
        $this->command?->table(['Batch', 'Username'], $created);
        $this->command?->info(count($created).' representative accounts created.');
    }
}
