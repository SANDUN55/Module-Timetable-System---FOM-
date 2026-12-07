<?php

namespace Tests\Feature;

use App\Models\{Department, Staff};
use App\Services\StaffDirectory;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class StaffDirectoryTest extends TestCase
{
    public function test_local_directory_sync_preserves_ids_and_department_relationships(): void
    {
        DB::beginTransaction();
        try {
            $source = DB::connection('staffmed');
            $people = $source->table('staff as s')->leftJoin('designation as d', 'd.des_id', '=', 's.desig_id')->get(['s.st_id', 's.dep_code', 's.st_sts', 's.img', 'd.desig']);
            $divisionCount = $source->table('divisions')->count();
            $service = app(StaffDirectory::class);
            $counts = $service->sync();
            $this->assertSame($people->count(), $counts['staff']);
            $this->assertSame($divisionCount, $counts['departments']);
            $ids = Staff::whereNotNull('directory_source_id')->pluck('id', 'directory_source_id')->all();
            $departments = Department::whereNotNull('directory_source_id')->pluck('id', 'directory_source_id');
            foreach ($people as $person) {
                $staff = Staff::findOrFail($ids[$person->st_id]);
                $this->assertSame((int) $departments[$person->dep_code], (int) $staff->department_id);
                $this->assertSame((string) $person->st_sts === '1', $staff->is_active);
                $this->assertSame(trim($person->desig ?? '') ?: null, $staff->designation);
                $this->assertSame(\App\Support\StaffPhoto::url($person->img), $staff->photo_url);
            }
            $service->sync();
            $this->assertSame($ids, Staff::whereNotNull('directory_source_id')->pluck('id', 'directory_source_id')->all());
            $this->assertSame($people->count(), $source->table('staff')->count());
            $this->assertSame($divisionCount, $source->table('divisions')->count());
        } finally { DB::rollBack(); }
    }
}
