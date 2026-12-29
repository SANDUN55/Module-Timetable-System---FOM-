<?php

namespace Tests\Feature;

use App\Models\ActivityType;
use App\Models\Batch;
use App\Models\BatchModule;
use App\Models\ClassModel;
use App\Models\Department;
use App\Models\Module;
use App\Models\Phase;
use App\Models\Role;
use App\Models\Staff;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class ConvenerDepartmentTest extends TestCase
{
    public function test_public_and_authenticated_calendars_follow_the_selected_conveners_department(): void
    {
        DB::beginTransaction();
        Mail::fake();
        Queue::fake();
        try {
            $departments = collect([
                [4, 'Department of Disability Studies'],
                [1, 'Department of Anatomy'],
            ])->map(fn ($values) => Department::create(['directory_source_id' => $values[0], 'code' => 'CV-'.$values[0], 'name' => $values[1], 'is_active' => true]));
            $chairs = $departments->map(function ($department, $index) {
                $staff = Staff::create(['first_name' => 'Convener', 'last_name' => 'Department'.$index, 'department_id' => $department->id, 'staff_type' => 'temporary', 'is_active' => true]);
                User::create(['username' => 'convener-color-'.$index, 'name' => 'Color Convener '.$index, 'email' => 'convener'.$index.'@example.test', 'password' => 'test-password', 'staff_id' => $staff->id,
                    'role_id' => Role::where('name', 'Module Chair')->value('id'), 'is_active' => true]);

                return $staff;
            });
            $admin = User::create(['username' => 'convener-color-admin', 'name' => 'Color Admin', 'email' => 'color-admin@example.test', 'password' => 'test-password', 'role_id' => Role::where('name', 'System Admin')->value('id'), 'is_active' => true]);
            $batch = Batch::create(['code' => 'CV-COLOR', 'batch_number' => 999, 'academic_year' => '2026', 'current_year' => 1, 'is_active' => true]);
            $phase = Phase::create(['code' => 'CV-P', 'name' => 'Calendar phase']);
            $module = Module::create(['phase_id' => $phase->id, 'code' => 'CV-COLOR', 'name' => 'Convener color module', 'is_active' => true]);
            $assignment = BatchModule::create(['batch_id' => $batch->id, 'module_id' => $module->id, 'chair_id' => $chairs[0]->id, 'status' => 'published', 'is_active' => true]);
            $activity = ActivityType::create(['code' => 'CV-COLOR', 'name' => 'Lecture', 'is_active' => true]);
            $class = ClassModel::create(['batch_module_id' => $assignment->id, 'activity_type_id' => $activity->id, 'topic' => 'Convener color class', 'class_date' => '2098-06-10', 'start_time' => '09:00', 'end_time' => '10:00', 'status' => 'published', 'created_by' => $admin->id]);
            // The lecturer belongs to the other department; the convener remains authoritative.
            $class->staff()->attach($chairs[1]->id);

            $homeModule = collect($this->getJson('/api/public/home')->assertOk()->json('data.batch_modules'))->firstWhere('id', $assignment->id);
            $this->assertSame(['directory_source_id' => 4, 'name' => 'Department of Disability Studies'], $homeModule['convener_department']);
            $this->assertSame($phase->only(['id', 'code', 'name']), $homeModule['module']['phase']);
            $this->assertArrayNotHasKey('email', $homeModule['convener_department']);
            $this->getJson('/api/public/classes?batch_module_id='.$assignment->id)->assertOk()->assertJsonPath('data.0.batch_module.convener_department.directory_source_id', 4)
                ->assertJsonPath('data.0.batch_module.module.phase.name', $phase->name);

            $this->actingAs($admin, 'sanctum');
            $this->getJson('/api/classes?batch_module_id='.$assignment->id)->assertOk()->assertJsonPath('data.0.batch_module.chair.department.directory_source_id', 4);
            $this->getJson('/api/batch-modules?module_id='.$module->id)->assertOk()->assertJsonPath('data.0.chair.department.directory_source_id', 4)
                ->assertJsonPath('data.0.module.phase.name', $phase->name);
            $this->patchJson('/api/batch-modules/'.$assignment->id, ['chair_id' => $chairs[1]->id])->assertOk();
            $this->getJson('/api/public/classes?batch_module_id='.$assignment->id)->assertOk()->assertJsonPath('data.0.batch_module.convener_department.directory_source_id', 1);
            $this->getJson('/api/classes?batch_module_id='.$assignment->id)->assertOk()->assertJsonPath('data.0.batch_module.chair.department.directory_source_id', 1);
            Mail::assertNothingSent();
        } finally {
            DB::rollBack();
        }
    }
}
