<?php

namespace App\Services;

use App\Models\{Department, Staff};
use Illuminate\Support\Facades\{Cache, DB};

class StaffDirectory
{
    public function designatedStaffIds(): array
    {
        return DB::connection('staffmed')->table('staff as s')
            ->join('designation as d', 'd.des_id', '=', 's.desig_id')
            ->whereRaw("TRIM(d.desig) <> ''")
            ->pluck('s.st_id')->all();
    }

    public function refresh(): void
    {
        if (!config('staff_directory.enabled') || app()->environment('testing')) return;
        Cache::lock('staff-directory-sync', 60)->block(10, function () {
            Cache::remember('staff-directory-refreshed', config('staff_directory.refresh_seconds'), function () {
                $this->sync();
                return true;
            });
        });
    }

    public function sync(): array
    {
        $source = DB::connection('staffmed');
        $divisions = $source->table('divisions')->get(['div_id', 'div_nm']);
        $people = $source->table('staff as s')->leftJoin('title as t', 't.t_id', '=', 's.title_id')
            ->leftJoin('designation as d', 'd.des_id', '=', 's.desig_id')
            ->get(['s.st_id', 's.firstname', 's.surname', 's.st_em', 's.staffcode', 's.dep_code', 's.st_sts', 's.st_cat', 's.img', 't.t_nm', 'd.desig']);
        return DB::transaction(function () use ($divisions, $people) {
            $departmentIds = [];
            foreach ($divisions as $division) {
                $department = Department::firstOrNew(['directory_source_id' => $division->div_id]);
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
            $codeCounts = $people->countBy(fn ($person) => trim($person->staffcode));
            foreach ($people as $person) {
                $code = trim($person->staffcode);
                $staff = Staff::firstOrNew(['directory_source_id' => $person->st_id]);
                if (!$staff->exists && $code !== '' && $codeCounts[$code] === 1) {
                    $staff = Staff::where('staff_code', $code)->whereNull('directory_source_id')->first() ?? $staff;
                }
                $staff->directory_source_id = $person->st_id;
                $staff->title = trim($person->t_nm ?? '') ?: null;
                $staff->designation = trim($person->desig ?? '') ?: null;
                $staff->photo_url = \App\Support\StaffPhoto::url($person->img);
                $staff->first_name = trim($person->firstname);
                $staff->last_name = trim($person->surname);
                $staff->email = trim($person->st_em) ?: null;
                $staff->department_id = $departmentIds[$person->dep_code] ?? null;
                $staff->is_active = (string) $person->st_sts === '1';
                if ($code !== '' && $codeCounts[$code] === 1 && !Staff::where('staff_code', $code)->where('id', '!=', $staff->id ?? 0)->exists()) {
                    $staff->staff_code = $code;
                }
                $staff->staff_type = match ((int) $person->st_cat) { 4 => 'visiting', 7, 8 => 'temporary', default => 'permanent' };
                $staff->save();
            }
            Staff::whereNotNull('directory_source_id')->whereNotIn('directory_source_id', $people->pluck('st_id'))->update(['is_active' => false]);
            Department::whereNotNull('directory_source_id')->whereNotIn('directory_source_id', $divisions->pluck('div_id'))->update(['is_active' => false]);
            return ['departments' => $divisions->count(), 'staff' => $people->count()];
        });
    }
}
