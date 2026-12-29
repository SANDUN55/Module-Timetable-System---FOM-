<?php

namespace App\Services;

use App\Models\{Department, Staff, User};
use App\Support\{RolePolicy, UserEligibility};
use Illuminate\Support\Facades\{Cache, DB, Log};
use Illuminate\Validation\ValidationException;

class StaffDirectory
{
    public function refresh(): bool
    {
        if (!config('staff_directory.enabled') || app()->environment('testing')) return true;
        try {
            if (!Cache::has('staff-directory-refreshed')) $this->sync(false);
            return true;
        } catch (\Throwable $exception) {
            Log::warning('Staff directory refresh failed. Keeping the last snapshot.', ['type' => $exception::class]);
            return false;
        }
    }

    public function sync(bool $force = true): array
    {
        return Cache::lock('staff-directory-sync', 300)->block(15, function () use ($force) {
            if (!$force && Cache::has('staff-directory-refreshed')) return [];
            $result = $this->import();
            Cache::put('staff-directory-refreshed', true, config('staff_directory.refresh_seconds'));
            return $result;
        });
    }

    private function import(): array
    {
        $source = DB::connection('staffmed');
        $divisions = $source->table('divisions')->get(['div_id', 'div_nm']);
        $people = $source->table('staff as s')->leftJoin('title as t', 't.t_id', '=', 's.title_id')
            ->leftJoin('designation as d', 'd.des_id', '=', 's.desig_id')
            ->orderBy('s.st_id')
            ->get(['s.username', 's.st_id', 's.firstname', 's.surname', 's.st_em', 's.staffcode', 's.dep_code', 's.st_sts', 's.st_cat', 's.img', 't.t_nm', 'd.desig']);
        return DB::transaction(function () use ($divisions, $people) {
            $review = [];
            $provisioning = app(StaffProvisioning::class);
            $logins = $people->filter(fn ($person) => (string) $person->st_sts === '1')
                ->countBy(fn ($person) => strtolower(trim((string) $person->username)));
            $departments = Department::whereNotNull('directory_source_id')->get()->keyBy('directory_source_id');
            $departmentIds = [];
            foreach ($divisions as $division) {
                $department = $departments->get($division->div_id) ?? new Department();
                if (!$department->exists) {
                    $department = Department::where('name', trim($division->div_nm))->whereNull('directory_source_id')->first() ?? $department;
                }
                $department->directory_source_id = $division->div_id;
                if (!$department->exists) $department->code = 'STFM-' . $division->div_id;
                $department->name = trim($division->div_nm);
                $department->is_active = true;
                $department->save();
                $departmentIds[$division->div_id] = $department->id;
            }
            // Load the existing snapshot once. Only accounts needing a grant take a user row lock.
            $existing = Staff::whereNotNull('directory_source_id')->orderBy('id')->lockForUpdate()->get()->keyBy('directory_source_id');
            $lecturers = UserEligibility::accounts(User::query(), RolePolicy::LECTURER)
                ->whereNotNull('staff_id')->get(['staff_id', 'username', 'user_auth'])->keyBy('staff_id');
            $codeCounts = $people->countBy(fn ($person) => trim((string) $person->staffcode));
            foreach ($people as $person) {
                $code = trim((string) $person->staffcode);
                $staff = $existing->get($person->st_id) ?? new Staff();
                if (!$staff->exists && $code !== '' && $codeCounts[$code] === 1) {
                    $staff = Staff::where('staff_code', $code)->whereNull('directory_source_id')->whereDoesntHave('user')->lockForUpdate()->first() ?? $staff;
                }
                $previousName = $staff->full_name;
                $previousEmail = $staff->email;
                $staff->directory_source_id = $person->st_id;
                $staff->directory_category_id = (int) $person->st_cat;
                $username = trim((string) $person->username);
                $staff->directory_username = (string) $person->st_sts === '1'
                    && preg_match('/^[a-zA-Z0-9._-]{1,255}$/D', $username)
                    && $logins[strtolower($username)] === 1 ? $username : null;
                $staff->title = trim($person->t_nm ?? '') ?: null;
                $staff->designation = trim($person->desig ?? '') ?: null;
                $staff->photo_url = \App\Support\StaffPhoto::url($person->img);
                $staff->first_name = trim($person->firstname);
                $staff->last_name = trim($person->surname);
                $staff->email = trim((string) $person->st_em) ?: null;
                $staff->department_id = $departmentIds[$person->dep_code] ?? null;
                $staff->is_active = (string) $person->st_sts === '1';
                if ($staff->staff_code !== $code && $code !== '' && $codeCounts[$code] === 1 && !Staff::where('staff_code', $code)->where('id', '!=', $staff->id ?? 0)->exists()) {
                    $staff->staff_code = $code;
                }
                $staff->staff_type = match ((int) $person->st_cat) { 4 => 'visiting', 7, 8 => 'temporary', default => 'permanent' };
                $staff->save();
                if ($staff->wasChanged(['title', 'first_name', 'last_name', 'email'])) {
                    $account = $staff->user()->where('user_auth', 'l')->lockForUpdate()->first();
                    if ($account) {
                        // Preserve details explicitly customized through user management.
                        if ($account->name === $previousName) $account->name = \Illuminate\Support\Str::limit($staff->full_name, 255, '');
                        if ($account->email === $previousEmail) $account->email = $staff->email;
                        if ($account->isDirty()) $account->save();
                    }
                }
                if ($staff->is_active && in_array($staff->directory_category_id, StaffProvisioning::AUTOMATIC_CATEGORIES, true)) {
                    $lecturer = $lecturers->get($staff->id);
                    if ($lecturer && ($lecturer->user_auth === 'm'
                        || strcasecmp($lecturer->username, (string) $staff->directory_username) === 0)) continue;
                    try {
                        $provisioning->grant($staff, RolePolicy::LECTURER, 'staff_id');
                    } catch (ValidationException $exception) {
                        $review[$staff->id] = $exception->getMessage();
                    }
                }
            }
            Staff::whereNotNull('directory_source_id')->where('is_active', true)->whereNotIn('directory_source_id', $people->pluck('st_id'))->update(['is_active' => false]);
            Department::whereNotNull('directory_source_id')->where('is_active', true)->whereNotIn('directory_source_id', $divisions->pluck('div_id'))->update(['is_active' => false]);
            return ['departments' => $divisions->count(), 'staff' => $people->count(), 'review' => $review];
        });
    }
}
