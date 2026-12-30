<?php

namespace Tests\Feature;

use App\Models\{ActivityType, Batch, BatchModule, ClassModel, Module, Role, Staff, User};
use App\Services\{LabBookingCoordinator, LaboratoryAvailability};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

/** Real MySQL, two disposable databases, no writes to production fixtures. */
class LabBookingTest extends TestCase
{
    private static ?array $sandbox = null;
    private User $admin;
    private array $payload;

    protected function setUp(): void
    {
        parent::setUp();
        $source = config('database.connections.mysql');
        if ($source['driver'] !== 'mysql') $this->markTestSkipped('MySQL is required for database coordination tests.');
        if (!self::$sandbox) {
            $suffix = strtolower(str_replace('-', '', (string) Str::uuid()));
            $primary = [...$source, 'database' => 'mts_booking_test_primary_'.$suffix];
            $lab = [...config('database.connections.labls'), 'database' => 'mts_booking_test_labs_'.$suffix];
            DB::connection('mysql')->statement('CREATE DATABASE `'.$primary['database'].'`');
            DB::connection('mysql')->statement('CREATE DATABASE `'.$lab['database'].'`');
            self::$sandbox = compact('primary', 'lab');
            config(['database.connections.booking_primary' => $primary, 'database.connections.labls' => $lab]);
            DB::purge('labls');
            $testDb = DB::connection('booking_primary');
            $testDb->statement('SET FOREIGN_KEY_CHECKS=0');
            foreach (DB::connection('mysql')->select('SHOW TABLES') as $row) {
                $table = array_values((array) $row)[0];
                $ddl = (array) DB::connection('mysql')->selectOne('SHOW CREATE TABLE `'.$table.'`');
                $testDb->statement(array_values($ddl)[1]);
            }
            $testDb->statement('SET FOREIGN_KEY_CHECKS=1');
            // Only the master and legacy booking table schemas, without records.
            foreach (['lab', 'reserve', 'dep', 'pos'] as $table) {
                $ddl = (array) DB::connection('mysql')->selectOne('SHOW CREATE TABLE `labs`.`'.$table.'`');
                DB::connection('labls')->statement(array_values($ddl)[1]);
            }
            (require database_path('migrations/labls/2026_10_21_000001_create_mts_lab_booking_tables.php'))->up();
            (require database_path('migrations/labls/2026_10_22_000001_link_shared_lab_reservations.php'))->up();
        }
        config(['database.default' => 'booking_primary', 'database.connections.booking_primary' => self::$sandbox['primary'],
            'database.connections.labls' => self::$sandbox['lab'], 'cache.default' => 'array']);
        DB::purge('labls');
        foreach (['booking_primary', 'labls'] as $connection) {
            $db = DB::connection($connection);
            $db->statement('SET FOREIGN_KEY_CHECKS=0');
            foreach ($db->select('SHOW TABLES') as $row) $db->statement('DELETE FROM `'.array_values((array) $row)[0].'`');
            $db->statement('SET FOREIGN_KEY_CHECKS=1');
        }
        foreach (\App\Support\RolePolicy::NAMES as $id => $name) DB::table('roles')->insert(['id' => $id, 'name' => $name, 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now()]);
        \App\Support\AcademicPermissions::sync();
        $this->admin = User::create(['username' => 'lab-admin', 'name' => 'Lab Admin', 'password' => 'test-password', 'role_id' => 2, 'is_active' => true]);
        $this->actingAs($this->admin, 'sanctum');
        $batch = Batch::create(['code' => 'LABTEST', 'batch_number' => 200, 'academic_year' => '2098', 'current_year' => 1]);
        $module = Module::create(['code' => 'LABTEST', 'name' => 'Laboratory module']);
        $bm = BatchModule::create(['batch_id' => $batch->id, 'module_id' => $module->id, 'status' => 'draft']);
        $this->assignTestReps($bm);
        $activity = ActivityType::create(['code' => 'LABTEST', 'name' => 'Practical', 'is_active' => true]);
        $this->payload = ['batch_module_id' => $bm->id, 'activity_type_id' => $activity->id, 'topic' => 'Private teaching topic',
            'class_date' => '2098-06-10', 'start_time' => '09:00', 'end_time' => '10:00', 'laboratory_id' => 2];
        DB::connection('labls')->table('dep')->insert(['dep_code' => 14, 'dep_nm' => 'Lab department', 'dep_acc' => '', 'dep_alerts' => '', 'dep_cat' => 'D']);
        DB::connection('labls')->table('pos')->insert(['pos_code' => 1, 'pos_name' => 'M.B.B.S.', 'pos_status' => 1]);
        foreach ([2, 3] as $id) DB::connection('labls')->table('lab')->insert(['lab_code' => $id, 'lab_nm' => 'Test laboratory '.$id,
            'lab_id' => 'T'.$id, 'lab_dep' => 14, 'lab_seat' => 40 + $id, 'lab_st_tm' => '07:00:00', 'lab_en_tm' => '16:15:00',
            'lab_des' => '', 'lab_alerts' => '', 'lab_status' => '1', 'lab_type' => 'L']);
        DB::connection('labls')->table('lab')->insert(['lab_code' => 62, 'lab_nm' => 'No Venue',
            'lab_id' => 'NONE', 'lab_dep' => 14, 'lab_seat' => 0, 'lab_st_tm' => '06:00:00', 'lab_en_tm' => '19:00:00',
            'lab_des' => '', 'lab_alerts' => '', 'lab_status' => '1', 'lab_type' => 'L']);
    }

    public static function tearDownAfterClass(): void
    {
        if (self::$sandbox) {
            $config = self::$sandbox['primary'];
            $pdo = new \PDO('mysql:host='.$config['host'].';port='.$config['port'], $config['username'], $config['password']);
            foreach (['primary', 'lab'] as $key) {
                $name = self::$sandbox[$key]['database'];
                if (!preg_match('/^mts_booking_test_[a-z0-9_]+$/', $name)) throw new \RuntimeException('Unsafe test cleanup.');
                $pdo->exec('DROP DATABASE `'.$name.'`');
            }
            self::$sandbox = null;
        }
        parent::tearDownAfterClass();
    }

    private function reservations() { return DB::connection('labls')->table('mts_lab_reservations'); }
    private function shared() { return DB::connection('labls')->table('reserve'); }
    private function create(array $overrides = []): int
    {
        return $this->postJson('/api/classes', array_replace($this->payload, $overrides))->assertCreated()->json('data.id');
    }
    private function available(string $start = '09:00', string $end = '10:00', ?int $exclude = null): array
    {
        return array_column($this->getJson('/api/laboratories/available?'.http_build_query([
            'class_date' => $this->payload['class_date'], 'start_time' => $start, 'end_time' => $end, 'exclude_class_id' => $exclude,
        ]))->assertOk()->json('data'), 'id');
    }

    public function test_assigned_chair_and_both_managers_can_load_and_keep_their_existing_venue(): void
    {
        $id = $this->create();
        $assignment = BatchModule::findOrFail($this->payload['batch_module_id']);
        $editors = collect([4, 5, 5])->map(function ($role) {
            $staff = Staff::create(['first_name' => 'Venue', 'last_name' => Str::random(8), 'staff_type' => 'permanent', 'is_active' => true]);
            return User::create(['username' => 'venue-editor-'.Str::uuid(), 'name' => 'Venue Editor', 'password' => 'test-password',
                'role_id' => $role, 'staff_id' => $staff->id, 'is_active' => true]);
        });
        $assignment->update(['chair_id' => $editors[0]->staff_id, 'co_chair_id' => $editors[1]->staff_id, 'second_manager_id' => $editors[2]->staff_id]);
        $otherModule = Module::create(['code' => 'LABOTHER', 'name' => 'Other laboratory module']);
        $otherAssignment = BatchModule::create(['batch_id' => $assignment->batch_id, 'module_id' => $otherModule->id, 'status' => 'draft']);
        $this->assignTestReps($otherAssignment);
        $otherId = $this->create(['batch_module_id' => $otherAssignment->id, 'laboratory_id' => 3]);
        $url = '/api/laboratories/available?'.http_build_query([
            'class_date' => $this->payload['class_date'], 'start_time' => '09:00', 'end_time' => '10:00', 'exclude_class_id' => $otherId,
        ]);
        foreach ($editors as $editor) {
            $this->actingAs($editor, 'sanctum');
            $this->assertNotContains(2, $this->available());
            $available = $this->available(exclude: $id);
            $this->assertContains(2, $available, 'The editor must be able to keep the class own venue.');
            $this->assertNotContains(3, $available, 'Other classes must continue to reserve their venues.');
            $this->getJson($url)->assertForbidden();
            $this->putJson('/api/classes/'.$id, ['topic' => 'Venue retained', 'laboratory_id' => 2])->assertOk();
            $this->assertSame(2, (int) ClassModel::find($id)->laboratory_id);
            $this->assertSame(2, $this->reservations()->count());
        }
    }

    public function test_venue_exclusion_follows_the_active_role_and_locks_completed_assignments(): void
    {
        $id = $this->create();
        $staff = Staff::create(['first_name' => 'Multi', 'last_name' => 'Editor', 'staff_type' => 'permanent', 'is_active' => true]);
        $user = User::create(['username' => 'venue-multi', 'name' => 'Multi Editor', 'password' => 'test-password',
            'role_id' => 4, 'staff_id' => $staff->id, 'is_active' => true]);
        $user->syncAccountRoles([4, 5, 6]);
        $assignment = BatchModule::findOrFail($this->payload['batch_module_id']);
        $assignment->update(['chair_id' => $staff->id]);
        $url = '/api/laboratories/available?'.http_build_query([
            'class_date' => $this->payload['class_date'], 'start_time' => '09:00', 'end_time' => '10:00', 'exclude_class_id' => $id,
        ]);
        foreach ([5, 6] as $role) {
            $actor = $user->fresh()->withAccessToken(new \Laravel\Sanctum\PersonalAccessToken(['abilities' => ['active-role:'.$role]]));
            $this->actingAs($actor, 'sanctum');
            $this->getJson($url)->assertForbidden();
        }
        $actor = $user->fresh()->withAccessToken(new \Laravel\Sanctum\PersonalAccessToken(['abilities' => ['active-role:4']]));
        $this->actingAs($actor, 'sanctum');
        $this->getJson($url)->assertOk();
        $assignment->update(['status' => 'completed']);
        $this->getJson($url)->assertForbidden();
        $assignment->update(['status' => 'draft']);
        foreach (['conducted', 'cancelled'] as $status) {
            app(LabBookingCoordinator::class)->run(function () use ($id, $status) {
                ClassModel::findOrFail($id)->update(['status' => $status]);
                return response()->json(['success' => true]);
            });
            $this->getJson($url)->assertForbidden();
        }
    }

    public function test_drafts_overlap_boundaries_and_publication_are_reserved_once(): void
    {
        $id = $this->create();
        $this->assertSame('draft', ClassModel::find($id)->status);
        $reservation = $this->reservations()->first();
        $this->assertSame('reserved', $reservation->state);
        $this->assertSame('09:00:00', $reservation->start_time);
        $this->assertNotContains(2, $this->available('09:30', '10:30'));
        $this->assertContains(2, $this->available('10:00', '11:00'));
        $this->assertContains(2, $this->available('08:00', '09:00'));
        $this->assertContains(2, $this->available('09:00', '10:00', $id));
        $this->postJson('/api/classes', $this->payload)->assertUnprocessable()->assertJsonValidationErrors('laboratory_id');
        $this->assertSame(1, ClassModel::count());
        $this->postJson('/api/classes/'.$id.'/confirm')->assertOk();
        $this->postJson('/api/classes/'.$id.'/publish')->assertOk();
        $this->postJson('/api/classes/bulk-publish', ['class_ids' => [$this->create(['laboratory_id' => 3])]])->assertOk();
        $this->assertSame($reservation->id, $this->reservations()->where('class_id', $id)->value('id'));
        $this->assertSame($reservation->updated_at, $this->reservations()->where('class_id', $id)->value('updated_at'));
        $this->assertSame(0, DB::table('lab_reservations')->count());
        $this->assertSame(0, DB::table('laboratories')->count());
    }

    public function test_finished_classes_keep_their_class_and_laboratory_records(): void
    {
        $id = $this->create();
        $reservation = (array) $this->reservations()->where('class_id', $id)->first();
        $legacy = DB::connection('labls')->table('reserve')->get()->map(fn ($row) => (array) $row)->all();
        $this->travelTo(\Carbon\Carbon::parse($this->payload['class_date'].' 10:00:00', config('timetable.timezone')));
        try {
            $this->putJson('/api/classes/'.$id, ['laboratory_id' => 3])->assertUnprocessable();
            $this->postJson('/api/classes/'.$id.'/reschedule', array_replace($this->payload, ['class_date' => '2098-06-11']))->assertUnprocessable();
            $this->deleteJson('/api/classes/'.$id)->assertUnprocessable();
            $this->assertNotSoftDeleted('classes', ['id' => $id]);
            $this->assertSame($reservation, (array) $this->reservations()->where('class_id', $id)->first());
            $this->assertSame($legacy, DB::connection('labls')->table('reserve')->get()->map(fn ($row) => (array) $row)->all());
        } finally {
            $this->travelBack();
        }
    }

    public function test_edits_reschedule_cancellation_restore_and_deletion_preserve_integrity(): void
    {
        $id = $this->create(['group_name' => 'Group A']);
        $this->putJson('/api/classes/'.$id, ['laboratory_id' => 3])->assertOk();
        $this->assertContains(2, $this->available());
        $this->assertSame(3, $this->reservations()->where('class_id', $id)->value('laboratory_id'));
        $other = $this->create(['group_name' => 'Group B', 'laboratory_id' => 3, 'start_time' => '11:00', 'end_time' => '12:00']);
        $this->postJson('/api/classes/'.$id.'/reschedule', ['class_date' => $this->payload['class_date'], 'start_time' => '11:30', 'end_time' => '12:30'])
            ->assertUnprocessable()->assertJsonValidationErrors('laboratory_id');
        $this->assertSame('09:00:00', $this->reservations()->where('class_id', $id)->value('start_time'));
        $this->assertSame('09:00:00', ClassModel::find($id)->start_time);
        $this->postJson('/api/classes/'.$id.'/reschedule', ['class_date' => $this->payload['class_date'], 'start_time' => '10:00', 'end_time' => '11:00'])->assertOk();
        $this->assertSame('10:00:00', $this->reservations()->where('class_id', $id)->value('start_time'));
        $this->postJson('/api/classes/'.$id.'/cancel')->assertOk();
        $this->assertSame(0, $this->reservations()->where('class_id', $id)->count());
        $replacement = $this->create(['laboratory_id' => 3, 'start_time' => '10:00', 'end_time' => '11:00']);
        $this->postJson('/api/classes/'.$id.'/restore')->assertUnprocessable();
        $this->assertSame('cancelled', ClassModel::find($id)->status);
        $this->deleteJson('/api/classes/'.$replacement)->assertOk();
        $this->postJson('/api/classes/'.$id.'/restore')->assertOk();
        $this->assertSame(1, $this->reservations()->where('class_id', $id)->count());
        $this->postJson('/api/classes/'.$id.'/postpone')->assertOk();
        $this->assertSame(0, $this->reservations()->where('class_id', $id)->count());
        $this->postJson('/api/classes/'.$id.'/restore')->assertOk();
        $this->deleteJson('/api/classes/'.$id)->assertOk();
        $this->assertSame(0, $this->reservations()->where('class_id', $id)->count());
        $this->deleteJson('/api/batch-modules/'.$this->payload['batch_module_id'])->assertOk();
        $this->assertSame(0, $this->reservations()->count());
        $this->assertNull(ClassModel::find($other));
    }

    public function test_group_classes_are_atomic_when_two_groups_choose_the_same_slot(): void
    {
        $group = ['group_name' => 'Group A', 'class_date' => $this->payload['class_date'], 'start_time' => '09:00', 'end_time' => '10:00', 'laboratory_id' => 2];
        $this->postJson('/api/classes', [...$this->payload, 'groups' => [$group, [...$group, 'group_name' => 'Group B']]])->assertUnprocessable();
        $this->assertSame(0, ClassModel::count());
        $this->assertSame(0, $this->reservations()->count());
        $this->assertSame(0, $this->shared()->where('res_st', 1)->count());
        $this->postJson('/api/classes', [...$this->payload, 'groups' => [$group, [...$group, 'group_name' => 'Group B', 'laboratory_id' => 3]]])
            ->assertCreated()->assertJsonCount(2, 'data');
        $this->assertSame(2, $this->reservations()->count());
        $this->assertSame(2, $this->shared()->where('res_st', 1)->count());
    }

    public function test_laboratory_requires_a_complete_valid_schedule_and_existing_master(): void
    {
        foreach (['class_date', 'start_time', 'end_time'] as $field) {
            $payload = $this->payload;
            unset($payload[$field]);
            $this->postJson('/api/classes', $payload)->assertUnprocessable();
        }
        $this->postJson('/api/classes', [...$this->payload, 'laboratory_id' => 99999])->assertUnprocessable()->assertJsonValidationErrors('laboratory_id');
        $this->assertSame(0, ClassModel::count());
        $this->assertSame(0, $this->reservations()->count());
    }

    public function test_calendar_merges_intervals_and_redacts_private_classes(): void
    {
        $id = $this->create();
        // Adjacent legacy booking, followed by an overlapping legacy booking.
        foreach ([['10:00', '11:00'], ['10:30', '12:00']] as [$start, $end]) $this->legacy($start, $end);
        $calendar = $this->getJson('/api/laboratories/2/availability?date='.$this->payload['class_date'].'&view=week')->assertOk();
        $this->assertCount(7, $calendar->json('data.days'));
        $day = collect($calendar->json('data.days'))->firstWhere('date', $this->payload['class_date']);
        $this->assertSame([
            ['start_time' => '07:00:00', 'end_time' => '09:00:00', 'available' => true],
            ['start_time' => '09:00:00', 'end_time' => '12:00:00', 'available' => false],
            ['start_time' => '12:00:00', 'end_time' => '16:15:00', 'available' => true],
        ], $day['periods']);
        $this->assertSame($id, $day['bookings'][0]['class']['id']);
        $this->assertCount(3, $day['bookings'], 'Shared MTS copies must not appear twice in the calendar.');
        $viewer = User::create(['username' => 'reader', 'name' => 'Reader', 'password' => 'test-password', 'role_id' => 6, 'is_active' => true]);
        $this->actingAs($viewer, 'sanctum');
        $this->getJson('/api/laboratories/2/availability?date='.$this->payload['class_date'])->assertOk()->assertJsonMissing(['topic' => 'Private teaching topic'])->assertJsonMissingPath('data.days.0.bookings.0.class');
        $this->getJson('/api/laboratories/available?class_date='.$this->payload['class_date'].'&start_time=09:00&end_time=10:00&exclude_class_id='.$id)->assertForbidden();
        $this->getJson('/api/laboratories')->assertOk()->assertJsonPath('data.0.capacity', 42);
        $this->getJson('/api/laboratories/available?class_date=2098-06-10&start_time=10:00&end_time=09:00')->assertUnprocessable();
        $this->assertNotContains(2, $this->available('15:30', '17:00'));
    }

    private function legacy(string $start, string $end, ?string $date = null): void
    {
        DB::connection('labls')->table('reserve')->insert(['lab_code' => 2, 'res_dep' => 0, 'res_date' => $date ?? $this->payload['class_date'],
            'st_tm' => $start, 'en_time' => $end, 'pos' => 1, 'batch' => 0, 'bgroup' => '', 'reason' => 'Legacy private reason',
            'remarks' => '', 'res_source' => 'D', 'res_by' => 'legacy', 'res_on' => '2098-06-01 09:00:00', 'res_ip' => '', 'res_st' => 1,
            'st_change_by' => '', 'st_change_on' => '2098-06-01 09:00:00', 'st_change_ip' => '', 'res_edit' => '',
            'res_edit_date' => '2098-06-01', 'res_edit_by' => '', 'res_edit_ip' => '']);
    }

    public function test_database_outage_rolls_back_class_changes_and_keeps_existing_reservations(): void
    {
        $id = $this->create();
        config(['database.connections.labls.database' => 'mts_booking_test_missing_'.Str::random(8)]);
        DB::purge('labls');
        $this->putJson('/api/classes/'.$id, ['class_date' => '2098-06-11', 'start_time' => '10:00', 'end_time' => '11:00'])->assertStatus(503)->assertJsonPath('code', 'LAB_SERVICE_UNAVAILABLE');
        $this->assertSame('2098-06-10', ClassModel::find($id)->class_date->format('Y-m-d'));
        $this->postJson('/api/classes', $this->payload)->assertStatus(503);
        $this->assertSame(1, ClassModel::count());
        config(['database.connections.labls' => self::$sandbox['lab']]);
        DB::purge('labls');
        $this->assertSame(1, $this->reservations()->count());
    }

    public function test_primary_failure_during_preparation_preserves_the_previous_slot(): void
    {
        $id = $this->create();
        $armed = true;
        DB::listen(function ($query) use (&$armed) {
            if ($armed && $query->connectionName === 'booking_primary' && str_starts_with($query->sql, 'update') && str_contains($query->sql, 'lab_operation_id')) {
                $armed = false;
                throw new \RuntimeException('Simulated primary database write failure');
            }
        });
        $this->postJson('/api/classes/'.$id.'/reschedule', ['class_date' => '2098-06-11', 'start_time' => '11:00', 'end_time' => '12:00'])->assertStatus(500);
        $this->assertFalse($armed, 'The fault must run after the new reservation is prepared.');
        $this->assertSame('2098-06-10', ClassModel::find($id)->class_date->format('Y-m-d'));
        $this->assertSame(1, $this->reservations()->count());
        $this->assertSame('2098-06-10', $this->reservations()->first()->reservation_date);
        $this->assertSame(0, DB::connection('labls')->table('mts_lab_operations')->where('status', 'prepared')->count());
    }

    public function test_approved_lecturer_requests_and_module_cascades_update_reservations(): void
    {
        $staff = Staff::create(['first_name' => 'Lab', 'last_name' => 'Lecturer', 'staff_type' => 'permanent', 'is_active' => true]);
        $lecturer = User::create(['username' => 'lab-lecturer', 'name' => 'Lab Lecturer', 'password' => 'test-password', 'role_id' => 6, 'staff_id' => $staff->id, 'is_active' => true]);
        $id = $this->create(['staff_ids' => [$staff->id]]);
        $this->postJson('/api/classes/'.$id.'/publish')->assertOk();
        $this->actingAs($lecturer, 'sanctum');
        $this->postJson('/api/classes/'.$id.'/reschedule-requests', [
            'class_date' => '2098-06-11', 'start_time' => '10:00', 'end_time' => '11:00',
            'venue' => 'Unreserved free-text room', 'reason' => 'Change venue',
        ])->assertUnprocessable()->assertJsonValidationErrors('venue');
        $requestId = $this->postJson('/api/classes/'.$id.'/reschedule-requests', [
            'class_date' => '2098-06-11', 'start_time' => '10:00', 'end_time' => '11:00',
            'venue' => 'Test laboratory 2', 'reason' => 'Teaching schedule change',
        ])->assertCreated()->json('data.id');
        $chairStaff = Staff::create(['first_name' => 'Lab', 'last_name' => 'Chair', 'staff_type' => 'permanent', 'is_active' => true]);
        $chair = User::create(['username' => 'lab-chair', 'name' => 'Lab Chair', 'password' => 'test-password',
            'role_id' => 4, 'staff_id' => $chairStaff->id, 'is_active' => true]);
        BatchModule::findOrFail($this->payload['batch_module_id'])->update(['chair_id' => $chairStaff->id]);
        $this->actingAs($chair, 'sanctum');
        $this->postJson('/api/reschedule-requests/'.$requestId.'/review', ['decision' => 'approved'])->assertOk();
        $this->actingAs($this->admin, 'sanctum');
        $active = fn () => $this->shared()->where('res_source', 'T')->where('res_st', 1);
        $this->assertSame('2098-06-11', $active()->sole()->res_date);
        $this->assertSame('10:00:00', $active()->sole()->st_tm);
        $this->assertContains(2, $this->available());
        // A separate module without reschedule history can be hard-deleted.
        // The original module retains its historical request and reservation.
        $module = Module::create(['code' => 'CASCADE', 'name' => 'Cascade test module']);
        $bm = BatchModule::create(['module_id' => $module->id,
            'batch_id' => BatchModule::find($this->payload['batch_module_id'])->batch_id, 'status' => 'draft']);
        $this->assignTestReps($bm);
        $other = $this->create(['batch_module_id' => $bm->id, 'laboratory_id' => 3]);
        $moduleId = $module->id;
        $this->deleteJson('/api/modules/'.$moduleId)->assertOk();
        $reference = ClassModel::findOrFail($id)->lab_class_reference;
        $this->assertStringContainsString('[MTS:'.$reference.':', $active()->sole()->remarks);
        $this->assertNull(ClassModel::find($other));
    }

    public function test_prepared_holds_recover_after_commit_and_after_rollback(): void
    {
        $this->app->instance(LabBookingCoordinator::class, new class extends LabBookingCoordinator {
            public function finish(string $operation, bool $committed): void { throw new \RuntimeException('Simulated secondary failure after primary commit'); }
        });
        $response = $this->postJson('/api/classes', $this->payload)->assertCreated()->assertJsonPath('lab_sync_pending', true);
        $id = $response->json('data.id');
        $this->assertSame('pending', $this->reservations()->first()->state);
        $sharedId = $this->reservations()->first()->legacy_reservation_id;
        $this->assertSame(1, $this->shared()->where('res_id', $sharedId)->value('res_st'), 'Even an interrupted finalization must block the other system.');
        // Simulate losing the link after the nontransactional insert succeeded.
        $this->reservations()->update(['legacy_reservation_id' => null]);
        $this->app->instance(LabBookingCoordinator::class, new LabBookingCoordinator);
        $this->assertSame(1, app(LabBookingCoordinator::class)->recover());
        $this->assertSame('reserved', $this->reservations()->first()->state);
        $this->assertSame($sharedId, $this->reservations()->first()->legacy_reservation_id);
        $this->assertSame(1, $this->shared()->count());
        $this->assertSame(0, app(LabBookingCoordinator::class)->recover());
        $reference = ClassModel::find($id)->lab_class_reference;
        $op = (string) Str::uuid();
        $target = ['laboratory_id' => 3, 'reservation_date' => '2098-06-11', 'start_time' => '09:00:00', 'end_time' => '10:00:00'];
        DB::connection('labls')->table('mts_lab_operations')->insert(['id' => $op, 'changes' => json_encode([
            ['class_id' => $id, 'reference' => $reference, 'target' => $target],
        ]), 'status' => 'prepared', 'created_at' => now(), 'updated_at' => now()]);
        $this->reservations()->insert([...$target, 'class_id' => $id, 'class_reference' => $reference, 'operation_id' => $op,
            'state' => 'pending', 'created_at' => now(), 'updated_at' => now()]);
        // The primary marker still points to the last successful operation.
        $this->assertSame(1, app(LabBookingCoordinator::class)->recover());
        $this->assertSame(1, $this->reservations()->count());
        $this->assertSame(2, $this->reservations()->first()->laboratory_id);
        $this->assertSame('rolled_back', DB::connection('labls')->table('mts_lab_operations')->where('id', $op)->value('status'));
    }

    public function test_shared_table_tracks_changes_without_touching_other_system_bookings(): void
    {
        $this->legacy('13:00', '14:00');
        // Other timetable applications also use T; it does not identify ownership.
        $this->shared()->update(['res_source' => 'T']);
        $foreign = $this->shared()->first();
        $id = $this->create();
        $original = $this->reservations()->where('class_id', $id)->first();
        $shared = $this->shared()->where('res_id', $original->legacy_reservation_id)->first();
        $this->assertSame('T', $shared->res_source);
        $this->assertSame(1, $shared->res_st);
        $this->assertSame(1, $shared->pos);
        $this->assertSame(14, $shared->res_dep);
        $this->assertSame(200, $shared->batch);
        $this->assertSame('lab-admin', $shared->res_by);
        $this->assertSame('09:00:00', $shared->st_tm);
        $this->assertSame(1, $this->shared()->join('dep', 'res_dep', '=', 'dep_code')
            ->join('pos', 'reserve.pos', '=', 'pos_code')->where('res_id', $shared->res_id)->count(), 'The legacy calendar must be able to display the booking.');

        $this->postJson('/api/classes/'.$id.'/reschedule', ['class_date' => $this->payload['class_date'], 'start_time' => '10:00', 'end_time' => '11:00'])->assertOk();
        $this->assertSame(0, $this->shared()->where('res_id', $shared->res_id)->value('res_st'));
        $this->assertSame(2, $this->shared()->where('res_st', 1)->count());
        $this->putJson('/api/classes/'.$id, ['laboratory_id' => 3])->assertOk();
        $this->assertSame(3, $this->shared()->where('res_st', 1)->where('res_id', '!=', $foreign->res_id)->value('lab_code'));
        $this->postJson('/api/classes/'.$id.'/cancel')->assertOk();
        $this->assertSame(1, $this->shared()->where('res_st', 1)->count());
        $this->postJson('/api/classes/'.$id.'/restore')->assertOk();
        $this->assertSame(2, $this->shared()->where('res_st', 1)->count());
        $this->deleteJson('/api/classes/'.$id)->assertOk();
        $this->assertEquals((array) $foreign, (array) $this->shared()->where('res_id', $foreign->res_id)->first());
        $this->assertSame(1, $this->shared()->where('res_st', 1)->count());
    }

    public function test_other_system_bookings_block_mts_even_when_the_source_is_timetable(): void
    {
        $this->legacy('09:30', '10:30');
        $this->shared()->update(['res_source' => 'T']);
        $this->postJson('/api/classes', $this->payload)->assertUnprocessable()->assertJsonValidationErrors('laboratory_id');
        $this->assertSame(0, ClassModel::count());
        $this->assertSame(0, $this->reservations()->count());
        $this->assertSame(1, $this->shared()->where('res_st', 1)->count());
    }

    public function test_no_venue_catalogue_entry_never_creates_a_reservation(): void
    {
        $id = $this->create(['laboratory_id' => 62, 'venue' => 'No Venue']);
        $this->assertNull(ClassModel::find($id)->laboratory_id);
        $this->assertNull(ClassModel::find($id)->venue);
        $this->assertNull(ClassModel::find($id)->lab_class_reference);
        $group = ['group_name' => 'Group A', 'class_date' => $this->payload['class_date'],
            'start_time' => '09:00', 'end_time' => '10:00', 'laboratory_id' => 62];
        $this->postJson('/api/classes', [...$this->payload, 'groups' => [$group, [...$group, 'group_name' => 'Group B']]])
            ->assertCreated()->assertJsonCount(2, 'data')->assertJsonPath('data.0.laboratory_id', null);
        $this->assertSame(0, $this->reservations()->count());
        $this->assertSame(0, $this->shared()->count());
        $this->assertSame(0, DB::connection('labls')->table('mts_lab_operations')->count());
        $this->assertNotContains(62, $this->available());
        $this->assertNotContains(62, array_column($this->getJson('/api/laboratories')->assertOk()->json('data'), 'id'));
    }

    public function test_availability_explains_the_booking_hours_for_an_evening_end_time(): void
    {
        $this->getJson('/api/laboratories/available?class_date=2027-07-21&start_time=09:30&end_time=20:31')
            ->assertOk()->assertJsonPath('data', [])->assertJsonPath('meta.booking_hours.start', '07:00')
            ->assertJsonPath('meta.booking_hours.end', '18:00');
        $this->assertSame(0, $this->reservations()->count());
        $this->assertSame(0, $this->shared()->count());
    }

    public function test_changing_a_reserved_class_to_no_venue_releases_its_shared_booking(): void
    {
        $id = $this->create();
        $this->putJson('/api/classes/'.$id, ['laboratory_id' => 62, 'venue' => 'No Venue'])->assertOk();
        $this->assertNull(ClassModel::find($id)->laboratory_id);
        $this->assertNull(ClassModel::find($id)->venue);
        $this->assertSame(0, $this->reservations()->count());
        $this->assertSame(0, $this->shared()->where('res_st', 1)->count());
        $this->assertContains(2, $this->available());
        $this->putJson('/api/classes/'.$id, ['laboratory_id' => 2])->assertOk();
        $this->putJson('/api/classes/'.$id, ['laboratory_id' => null])->assertOk();
        $this->assertNull(ClassModel::find($id)->venue);
        $this->assertSame(0, $this->shared()->where('res_st', 1)->count());
    }

    public function test_shared_table_outage_rolls_back_even_when_the_mts_journal_is_available(): void
    {
        $id = $this->create();
        config(['laboratories.legacy_reservations_table' => 'missing_shared_reservations']);
        $this->postJson('/api/classes/'.$id.'/reschedule', ['class_date' => '2098-06-11', 'start_time' => '11:00', 'end_time' => '12:00'])
            ->assertStatus(503)->assertJsonPath('code', 'LAB_SERVICE_UNAVAILABLE');
        $this->assertSame('2098-06-10', ClassModel::find($id)->class_date->format('Y-m-d'));
        $this->assertSame('2098-06-10', $this->reservations()->value('reservation_date'));
        $this->assertSame(1, $this->shared()->where('res_st', 1)->count());
        $this->assertSame(0, DB::connection('labls')->table('mts_lab_operations')->where('status', 'prepared')->count());
    }

    public function test_nontransactional_shared_insert_is_compensated_when_primary_save_fails(): void
    {
        $id = $this->create();
        $original = $this->reservations()->first();
        $armed = true;
        DB::listen(function ($query) use (&$armed) {
            if ($armed && $query->connectionName === 'lab_legacy' && str_starts_with($query->sql, 'insert into `reserve`')) {
                $armed = false;
                throw new \RuntimeException('Simulated failure after MyISAM insert, before recording its ID');
            }
        });
        $this->postJson('/api/classes/'.$id.'/reschedule', ['class_date' => '2098-06-11', 'start_time' => '11:00', 'end_time' => '12:00'])->assertStatus(500);
        $this->assertFalse($armed);
        $this->assertSame('2098-06-10', ClassModel::find($id)->class_date->format('Y-m-d'));
        $this->assertSame($original->id, $this->reservations()->first()->id);
        $this->assertSame(1, $this->shared()->where('res_st', 1)->count());
        $this->assertSame(1, $this->shared()->where('res_id', $original->legacy_reservation_id)->value('res_st'));
        $this->assertSame(1, $this->shared()->where('res_st', 0)->count());
        $this->assertSame(0, DB::connection('labls')->table('mts_lab_operations')->where('status', 'prepared')->count());
    }

    public function test_existing_bookings_can_be_backfilled_idempotently(): void
    {
        $id = $this->create();
        $this->shared()->delete(); // Simulate an installation before this integration.
        $this->reservations()->update(['legacy_reservation_id' => null, 'legacy_payload' => null]);
        $this->assertSame(1, app(LabBookingCoordinator::class)->synchronizeLegacy());
        $sharedId = $this->reservations()->first()->legacy_reservation_id;
        $this->assertSame(1, app(LabBookingCoordinator::class)->synchronizeLegacy());
        $this->assertSame(1, $this->shared()->where('res_st', 1)->count());
        $this->assertSame($sharedId, $this->reservations()->first()->legacy_reservation_id);
        $this->assertContains(2, $this->available(exclude: $id));
    }

    public function test_backfill_reports_a_conflict_instead_of_overwriting_the_other_system(): void
    {
        $this->create();
        $this->shared()->delete();
        $this->reservations()->update(['legacy_reservation_id' => null, 'legacy_payload' => null]);
        $this->legacy('09:30', '10:30');
        try {
            app(LabBookingCoordinator::class)->synchronizeLegacy();
            $this->fail('A conflicting booking from the other system must be reported.');
        } catch (\Illuminate\Validation\ValidationException $e) {
            $this->assertArrayHasKey('laboratory_id', $e->errors());
        }
        $this->assertSame(1, $this->shared()->count());
        $this->assertSame('legacy', $this->shared()->value('res_by'));
        $this->assertNull($this->reservations()->value('legacy_reservation_id'));
    }

    public function test_two_simultaneous_requests_cannot_double_book(): void
    {
        $token = $this->admin->createToken('parallel-test', ['active-role:2'])->plainTextToken;
        $settings = [...self::$sandbox, 'token' => $token, 'payload' => $this->payload, 'start_at' => microtime(true) + 1.5];
        $workers = [];
        for ($i = 0; $i < 2; $i++) {
            $worker = new Process([PHP_BINARY, base_path('tests/Support/lab_booking_worker.php')], base_path(),
                ['LAB_BOOKING_TEST_SETTINGS' => json_encode($settings), 'APP_ENV' => 'testing']);
            $worker->setTimeout(25);
            $worker->start();
            $workers[] = $worker;
        }
        $statuses = [];
        foreach ($workers as $worker) {
            $worker->wait();
            $this->assertTrue($worker->isSuccessful(), $worker->getErrorOutput());
            $result = json_decode($worker->getOutput(), true);
            $this->assertIsArray($result, $worker->getOutput());
            $statuses[] = $result['status'];
        }
        sort($statuses);
        $this->assertSame([201, 422], $statuses);
        $this->assertSame(1, ClassModel::count());
        $this->assertSame(1, $this->reservations()->count());
        $this->assertSame(1, $this->shared()->where('res_st', 1)->count());
        $this->assertSame(0, DB::connection('labls')->table('mts_lab_operations')->where('status', 'prepared')->count());
    }

    public function test_calendar_move_checks_external_reservations_and_rolls_back_history_and_bookings(): void
    {
        $id = $this->create();
        $original = (array) $this->reservations()->where('class_id', $id)->first();
        $this->legacy('11:00:00', '12:00:00', '2098-06-11');
        $external = (array) $this->shared()->where('res_by', 'legacy')->first();
        $legacyId = $external['res_id'];
        $this->postJson('/api/classes/'.$id.'/reschedule', ['class_date' => '2098-06-11', 'start_time' => '11:00',
            'end_time' => '12:00', 'calendar_move' => true, 'calendar_scope_id' => $this->payload['batch_module_id']])
            ->assertUnprocessable()->assertJsonValidationErrors('laboratory_id');
        $this->assertSame('2098-06-10', ClassModel::findOrFail($id)->class_date->format('Y-m-d'));
        $this->assertSame(0, ClassModel::findOrFail($id)->histories()->count());
        $this->assertSame($original, (array) $this->reservations()->where('class_id', $id)->first());
        $this->assertSame($external, (array) $this->shared()->where('res_id', $legacyId)->first());
    }

    public function test_calendar_move_checks_lab_hours_and_inactive_status_and_accepts_adjacent_bookings(): void
    {
        $id = $this->create();
        $url = '/api/classes/'.$id.'/reschedule';
        $payload = ['class_date' => '2098-06-11', 'start_time' => '16:00', 'end_time' => '17:00',
            'calendar_move' => true, 'calendar_scope_id' => $this->payload['batch_module_id']];
        $this->postJson($url, $payload)->assertUnprocessable()->assertJsonValidationErrors('laboratory_id');
        DB::connection('labls')->table('lab')->where('lab_code', 2)->update(['lab_status' => '0']);
        $this->postJson($url, [...$payload, 'start_time' => '11:00', 'end_time' => '12:00'])
            ->assertUnprocessable()->assertJsonValidationErrors('laboratory_id');
        DB::connection('labls')->table('lab')->where('lab_code', 2)->update(['lab_status' => '1']);
        $this->legacy('10:00:00', '11:00:00', '2098-06-11');
        $this->postJson($url, [...$payload, 'start_time' => '11:00', 'end_time' => '12:00'])->assertOk();
        $this->assertSame('2098-06-11', $this->reservations()->where('class_id', $id)->value('reservation_date'));
        $this->assertSame('11:00:00', $this->reservations()->where('class_id', $id)->value('start_time'));
        $this->assertSame(1, ClassModel::findOrFail($id)->histories()->count());
        $noVenue = $this->create(['laboratory_id' => null]);
        $this->postJson('/api/classes/'.$noVenue.'/reschedule', [...$payload, 'start_time' => '19:00', 'end_time' => '20:00'])
            ->assertOk()->assertJsonPath('data.laboratory_id', null);
        $this->assertSame(0, $this->reservations()->where('class_id', $noVenue)->count());
    }

    public function test_calendar_move_cannot_take_a_lab_reserved_by_another_module(): void
    {
        $id = $this->create();
        $batch = Batch::create(['code' => Str::random(8), 'academic_year' => '2098', 'current_year' => 1]);
        $module = BatchModule::create(['batch_id' => $batch->id,
            'module_id' => BatchModule::findOrFail($this->payload['batch_module_id'])->module_id, 'status' => 'draft']);
        $this->assignTestReps($module);
        $other = $this->create(['batch_module_id' => $module->id, 'class_date' => '2098-06-11', 'start_time' => '11:00', 'end_time' => '12:00']);
        $reservations = $this->reservations()->orderBy('id')->get()->map(fn ($row) => (array) $row)->all();
        $this->postJson('/api/classes/'.$id.'/reschedule', ['class_date' => '2098-06-11', 'start_time' => '11:00',
            'end_time' => '12:00', 'calendar_move' => true, 'calendar_scope_id' => $this->payload['batch_module_id']])
            ->assertUnprocessable()->assertJsonValidationErrors('laboratory_id');
        $this->assertSame($reservations, $this->reservations()->orderBy('id')->get()->map(fn ($row) => (array) $row)->all());
        $this->assertSame(0, ClassModel::findOrFail($id)->histories()->count());
        $this->assertSame('11:00:00', ClassModel::findOrFail($other)->start_time);
    }

    public function test_concurrent_calendar_moves_cannot_double_book_a_batch_or_lecturer(): void
    {
        foreach (['batch', 'lecturer'] as $resource) {
            $first = $this->create(['laboratory_id' => null, 'class_date' => '2098-06-10']);
            $assignmentId = $this->payload['batch_module_id'];
            if ($resource === 'lecturer') {
                $batch = Batch::create(['code' => Str::random(8), 'academic_year' => '2098', 'current_year' => 1]);
                $assignmentId = BatchModule::create(['batch_id' => $batch->id,
                    'module_id' => BatchModule::findOrFail($assignmentId)->module_id, 'status' => 'draft'])->id;
                $this->assignTestReps(BatchModule::findOrFail($assignmentId));
            }
            $second = $this->create(['laboratory_id' => null, 'batch_module_id' => $assignmentId, 'class_date' => '2098-06-12']);
            if ($resource === 'lecturer') {
                $staff = Staff::create(['first_name' => 'Concurrent', 'last_name' => 'Lecturer', 'staff_type' => 'permanent', 'is_active' => true]);
                ClassModel::findOrFail($first)->staff()->attach($staff->id);
                ClassModel::findOrFail($second)->staff()->attach($staff->id);
            }
            $token = $this->admin->createToken('parallel-move', ['active-role:2'])->plainTextToken;
            $startAt = microtime(true) + 1.5;
            $workers = [];
            foreach ([$first, $second] as $id) {
                $settings = [...self::$sandbox, 'token' => $token, 'path' => '/api/classes/'.$id.'/reschedule', 'start_at' => $startAt,
                    'payload' => ['class_date' => $resource === 'batch' ? '2098-06-13' : '2098-06-14', 'start_time' => '13:00',
                        'end_time' => '14:00', 'calendar_move' => true, 'calendar_scope_id' => ClassModel::findOrFail($id)->batch_module_id]];
                $worker = new Process([PHP_BINARY, base_path('tests/Support/lab_booking_worker.php')], base_path(),
                    ['LAB_BOOKING_TEST_SETTINGS' => json_encode($settings), 'APP_ENV' => 'testing']);
                $worker->setTimeout(30);
                $worker->start();
                $workers[] = $worker;
            }
            $statuses = [];
            foreach ($workers as $worker) {
                $worker->wait();
                $this->assertTrue($worker->isSuccessful(), $worker->getErrorOutput());
                $result = json_decode($worker->getOutput(), true);
                $this->assertIsArray($result, $worker->getOutput());
                $statuses[] = $result['status'];
            }
            sort($statuses);
            $this->assertSame([200, 422], $statuses, $resource.' was double booked or returned a server error.');
            $this->assertSame(1, DB::table('class_histories')->whereIn('class_id', [$first, $second])->count());
        }
        $this->assertSame(0, $this->reservations()->count());
    }
}
