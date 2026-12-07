<?php

namespace Database\Seeders;

use App\Models\{Batch, BatchRepresentative, Department, Role, Staff, User};
use App\Support\{RolePolicy, UserEligibility};
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\{DB, Hash};

/** Explicitly invoked demo data; never part of the normal database seeder. */
class DemoUserSeeder extends Seeder
{
    public const PASSWORD = '12345678';

    private const DEPARTMENTS = [
        1 => 'anatomy', 2 => 'biochemistry', 3 => 'data_science', 4 => 'disability',
        5 => 'family_medicine', 6 => 'forensic', 7 => 'microbiology', 8 => 'medicine',
        9 => 'obgyn', 10 => 'paediatrics', 11 => 'parasitology', 12 => 'pathology',
        13 => 'pharmacology', 14 => 'physiology', 15 => 'psychiatry', 16 => 'public_health',
        17 => 'surgery', 18 => 'medical_education', 19 => 'molecular_medicine',
    ];

    public function run(): void
    {
        $rows = DB::transaction(function () {
            // Use faculty division identities, avoiding duplicate legacy
            // department names and directory entries for committees.
            $departments = Department::where('is_active', true)->whereIn('directory_source_id', array_keys(self::DEPARTMENTS))
                ->orderBy('directory_source_id')->get();
            if ($departments->isEmpty()) throw new \RuntimeException('Import active faculty departments before creating demo accounts.');
            $roles = Role::where('guard_name', 'web')->whereIn('name', ['Module Chair', 'Lecturer', 'Timetable Manager', 'Batch Representative'])->get()->keyBy('name');
            if ($roles->count() !== 4) throw new \RuntimeException('The four operational account roles must already be configured.');
            $rows = [];
            foreach ($departments as $department) {
                $key = self::DEPARTMENTS[$department->directory_source_id];
                $label = preg_replace('/^Department of\s+/i', '', $department->name);
                foreach (['chair' => 'Module Chair', 'lecturer' => 'Lecturer'] as $kind => $roleName) {
                    $rows[] = $this->staffAccount('demo.'.$kind.'.'.$key, 'DEMO-'.strtoupper($kind).'-'.$department->directory_source_id,
                        $department, $label.' '.($kind === 'chair' ? 'Chair' : 'Lecturer'), $roles[$roleName]);
                }
            }
            $batches = Batch::where('is_active', true)->where('is_completed', false)->orderBy('batch_number')->orderBy('id')->get();
            foreach ($batches as $index => $batch) {
                $label = (string) ($batch->batch_number ?: $batch->id);
                $rows[] = $this->staffAccount('demo.timetable.b'.$label, 'DEMO-TM-B'.$label,
                    $departments[$index % $departments->count()], 'Batch '.$label.' Timetable Manager', $roles['Timetable Manager']);
                foreach ([1, 2] as $slot) {
                    $username = 'demo.rep.b'.$label.'.'.$slot;
                    [$user, $created] = $this->account($username, 'Demo Batch '.$label.' Representative '.$slot, $roles['Batch Representative']);
                    $studentId = 'DEMO-B'.$label.'-R'.$slot;
                    $representative = BatchRepresentative::where('student_id', $studentId)->first();
                    if ($representative && ((int) $representative->user_id !== $user->id || (int) $representative->batch_id !== $batch->id
                        || $representative->email !== $user->email)) {
                        throw new \RuntimeException('Demo student identity collision: '.$studentId);
                    }
                    if (!$representative) {
                        if ($user->batchRepresentative()->exists()) throw new \RuntimeException('Demo account already has a different student record: '.$username);
                        $representative = BatchRepresentative::create(['batch_id' => $batch->id, 'user_id' => $user->id, 'name' => $user->name,
                            'email' => $user->email, 'student_id' => $studentId, 'is_active' => true]);
                    }
                    if (!UserEligibility::representatives(BatchRepresentative::query())->whereKey($representative->id)->exists()) {
                        throw new \RuntimeException('Representative verification failed: '.$username);
                    }
                    $rows[] = ['role' => 'Batch Representative', 'created' => $created];
                }
            }

            return collect($rows);
        });
        $this->command?->table(['Role', 'Created', 'Existing'], $rows->groupBy('role')->map(fn ($accounts, $role) => [
            $role, $accounts->where('created', true)->count(), $accounts->where('created', false)->count(),
        ])->values()->all());
        $this->command?->info($rows->where('created', true)->count().' demo accounts created. Existing accounts and timetable assignments were preserved.');
    }

    private function staffAccount(string $username, string $code, Department $department, string $lastName, Role $role): array
    {
        $staff = Staff::firstOrCreate(['staff_code' => $code], [
            'title' => 'Dr.', 'first_name' => 'Demo', 'last_name' => $lastName, 'email' => $username.'@example.test',
            'department_id' => $department->id, 'designation' => $role->name.' (Demo)', 'staff_type' => 'permanent', 'is_active' => true,
        ]);
        if ($staff->directory_source_id !== null || $staff->email !== $username.'@example.test' || (int) $staff->department_id !== $department->id) {
            throw new \RuntimeException('Demo staff identity collision: '.$code);
        }
        [$user, $created] = $this->account($username, $staff->full_name, $role, $staff);
        if (!UserEligibility::staff(Staff::query(), RolePolicy::idForName($role->name))->whereKey($staff->id)->exists()) {
            throw new \RuntimeException('Staff account verification failed: '.$username);
        }

        return ['role' => $role->name, 'created' => $created];
    }

    private function account(string $username, string $name, Role $role, ?Staff $staff = null): array
    {
        $user = User::where('username', $username)->first();
        if ($user) {
            if ($user->email !== $username.'@example.test' || $user->user_auth !== 'm' || $user->staff_id !== $staff?->id
                || !$user->is_active || $user->assignedRoles()->pluck('id')->sort()->values()->all() !== [$role->id]) {
                throw new \RuntimeException('Demo username or account identity collision: '.$username);
            }
            if (!Hash::check(self::PASSWORD, $user->password)) {
                throw new \RuntimeException('The existing demo password was changed; it was not reset: '.$username);
            }

            return [$user, false];
        }
        if ($staff && $staff->user()->exists()) throw new \RuntimeException('Demo staff is linked to another account: '.$username);
        $user = User::create(['username' => $username, 'name' => $name, 'email' => $username.'@example.test',
            'password' => self::PASSWORD, 'user_auth' => 'm', 'staff_id' => $staff?->id, 'role_id' => $role->id, 'is_active' => true]);
        $user->syncAccountRoles([$role->id]);
        if (!Hash::check(self::PASSWORD, $user->fresh()->password)) throw new \RuntimeException('Password verification failed: '.$username);

        return [$user, true];
    }
}
