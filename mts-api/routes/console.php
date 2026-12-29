<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('holidays:sync {--force : Refresh even when the last successful sync is recent}', function () {
    try {
        $result = app(\App\Services\GoogleHolidaySync::class)->sync((bool) $this->option('force'));
        $this->info($result['status'] === 'synced'
            ? 'Synchronized '.$result['count'].' Google holidays for '.implode(', ', $result['years']).'.'
            : 'Google holiday sync: '.$result['status'].'.');
        return 0;
    } catch (\Throwable $exception) {
        $this->error('Holiday sync failed. Saved holidays were preserved. '.$exception->getMessage());
        return 1;
    }
})->purpose('Automatically refresh this year and next year from the public Google holiday calendar');

Schedule::command('holidays:sync')->hourly()->timezone(config('timetable.timezone'))->withoutOverlapping(5);

Artisan::command('requests:expire', function () {
    $count = app(\App\Services\RescheduleRequestCleanup::class)->expirePassedRequests();
    $this->info("Expired {$count} reschedule requests.");
})->purpose('Expire pending requests when the original or proposed start time passes');

Schedule::command('requests:expire')->everyMinute()->withoutOverlapping();
Schedule::command('notifications:dispatch')->everyMinute()->withoutOverlapping();

Artisan::command('labs:reconcile', function () {
    $count = app(\App\Services\LabBookingCoordinator::class)->recover();
    $this->info("Recovered {$count} laboratory booking operations.");
})->purpose('Resolve interrupted laboratory bookings using committed class operation markers');
Schedule::command('labs:reconcile')->everyMinute()->withoutOverlapping();
Artisan::command('users:grant-super-admin {username}', function () {
    try {
        $user = \Illuminate\Support\Facades\DB::transaction(function () {
            // Available only to an operator with CLI access; never creates an account or role.
            $role = \App\Models\Role::where('guard_name', 'web')->get()
                ->first(fn ($role) => \App\Support\RolePolicy::idForName($role->name) === \App\Support\RolePolicy::SUPER_ADMIN);
            if (!$role) throw new \RuntimeException('The Super Admin role is not configured. Apply the RBAC migration first.');
            \App\Models\Role::whereIn('id', \App\Services\DeanAssignment::roleIds())->orderBy('id')->lockForUpdate()->get();
            $user = \App\Models\User::where('username', $this->argument('username'))->lockForUpdate()->first();
            if (!$user) throw new \RuntimeException('No existing account has that username.');
            if (!$user->is_active) throw new \RuntimeException('The account is disabled. Enable it before granting Super Admin.');
            if (in_array(\App\Support\RolePolicy::BATCH_REPRESENTATIVE, \App\Support\RolePolicy::roleIds($user), true)
                || $user->batchRepresentative()->exists()) throw new \RuntimeException('Representative accounts cannot receive administrative roles.');
            $user->syncAccountRoles(array_values(array_unique([...$user->assignedRoles()->pluck('id')->all(), (int) $role->id])));
            return $user;
        }, 3);
        $this->info('Super Admin assigned to '.$user->username.'. Existing roles and credentials were preserved. Select Super Admin after signing in.');
        return 0;
    } catch (\RuntimeException $exception) {
        $this->error($exception->getMessage());
        return 1;
    }
})->purpose('Grant Super Admin to a specifically chosen existing active nonrepresentative account');
Artisan::command('labs:sync-legacy', function () {
    app(\App\Services\LabBookingCoordinator::class)->recover();
    $count = app(\App\Services\LabBookingCoordinator::class)->synchronizeLegacy();
    $this->info("Synchronized {$count} MTS bookings into the shared laboratory reservation table.");
})->purpose('Publish existing MTS laboratory bookings for the other lab reservation system');
Artisan::command('users:audit', function () {
    $issues = [];
    foreach (['users' => ['staff_id'], 'batch_representatives' => ['user_id', 'student_id']] as $table => $columns) {
        foreach ($columns as $column) {
            $issues["Duplicate {$table}.{$column} groups"] = \Illuminate\Support\Facades\DB::table($table)
                ->whereNotNull($column)->select($column)->groupBy($column)->havingRaw('COUNT(*) > 1')->get()->count();
        }
    }
    $issues['Invalid representative accounts'] = 0;
    foreach (\App\Models\User::with(['role', 'roles', 'staff', 'batchRepresentative'])->cursor() as $user) {
        $roles = \App\Support\RolePolicy::roleIds($user);
        if (in_array(7, $roles, true) && (count($roles) !== 1 || $user->staff_id || !$user->batchRepresentative)) {
            $issues['Invalid representative accounts']++;
        }
    }
    $issues['Unregistered representative records'] = \App\Models\BatchRepresentative::whereNull('user_id')->count();
    $issues['Unregistered staff records (onboarding only)'] = \App\Models\Staff::whereDoesntHave('user')->count();
    $this->table(['Check', 'Count'], collect($issues)->map(fn ($count, $label) => [$label, $count])->all());
})->purpose('Read-only account identity audit before deploying centralized registration');

if (config('staff_directory.enabled')) {
    Schedule::command('directory:sync')->everyMinute()->withoutOverlapping(5);
}

Artisan::command('directory:sync', function () {
    try {
        $counts = app(\App\Services\StaffDirectory::class)->sync();
    } catch (\Throwable $exception) {
        $this->error('Directory sync failed. Check the StaffMed connection and MTS schema.');
        return 1;
    }
    foreach ($counts['review'] as $id => $reason) $this->warn("MTS staff #{$id}: {$reason}");
    $this->info("Synchronized {$counts['staff']} staff and {$counts['departments']} departments from staffmed.");
})->purpose('Synchronize the existing staffmed directory without changing timetable staff IDs');

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');
