<?php

namespace Tests\Feature;

use App\Models\Batch;
use App\Models\BatchModule;
use App\Models\Module;
use App\Models\Role;
use App\Models\Staff;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class BatchModuleDatesTest extends TestCase
{
    use DatabaseTransactions;

    private array $payload;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        Queue::fake();

        $admin = User::create(['username' => 'module-date-admin', 'name' => 'Date Admin', 'password' => 'test-password',
            'role_id' => Role::where('name', 'System Admin')->value('id'), 'is_active' => true]);
        $staffIds = [];
        foreach (['Module Chair', 'Timetable Manager'] as $index => $role) {
            $staff = Staff::create(['first_name' => 'Date', 'last_name' => $role, 'staff_type' => 'temporary', 'is_active' => true]);
            User::create(['username' => 'module-date-staff-'.$index, 'name' => $role, 'password' => 'test-password',
                'staff_id' => $staff->id, 'role_id' => Role::where('name', $role)->value('id'), 'is_active' => true]);
            $staffIds[] = $staff->id;
        }
        $batch = Batch::create(['code' => 'DATE-BATCH', 'batch_number' => 999, 'academic_year' => '2098', 'current_year' => 1, 'is_active' => true]);
        $module = Module::create(['code' => 'DATE-MODULE', 'name' => 'Date validation module', 'is_active' => true]);
        $this->payload = ['batch_id' => $batch->id, 'module_id' => $module->id, 'chair_id' => $staffIds[0], 'co_chair_id' => $staffIds[1]];
        $this->actingAs($admin, 'sanctum');
    }

    public static function invalidDates(): array
    {
        return [
            'both missing' => [[], ['start_date', 'end_date']],
            'start missing' => [['end_date' => '2098-06-30'], ['start_date']],
            'end missing' => [['start_date' => '2098-06-01'], ['end_date']],
            'null dates' => [['start_date' => null, 'end_date' => null], ['start_date', 'end_date']],
            'empty dates' => [['start_date' => '', 'end_date' => ''], ['start_date', 'end_date']],
            'invalid start' => [['start_date' => 'not-a-date', 'end_date' => '2098-06-30'], ['start_date']],
            'invalid end' => [['start_date' => '2098-06-01', 'end_date' => '2098-02-30'], ['end_date']],
            'reversed range' => [['start_date' => '2098-06-30', 'end_date' => '2098-06-01'], ['end_date']],
        ];
    }

    #[DataProvider('invalidDates')]
    public function test_creation_rejects_missing_or_invalid_dates(array $dates, array $fields): void
    {
        $this->postJson('/api/batch-modules', [...$this->payload, ...$dates])
            ->assertUnprocessable()->assertJsonValidationErrors($fields);
        $this->assertDatabaseMissing('batch_module', ['batch_id' => $this->payload['batch_id'], 'module_id' => $this->payload['module_id']]);
        Mail::assertNothingSent();
    }

    public static function validDates(): array
    {
        return [
            'date range' => ['2098-06-01', '2098-06-30'],
            'single day' => ['2098-06-01', '2098-06-01'],
        ];
    }

    #[DataProvider('validDates')]
    public function test_creation_stores_both_dates(string $start, string $end): void
    {
        $response = $this->postJson('/api/batch-modules', [...$this->payload, 'start_date' => $start, 'end_date' => $end])->assertCreated();
        $created = BatchModule::findOrFail($response->json('data.id'));
        $this->assertSame($start, $created->start_date->toDateString());
        $this->assertSame($end, $created->end_date->toDateString());
        $this->assertSame($start, $response->json('data.start_date'));
        $this->assertSame($end, $response->json('data.end_date'));
        Mail::assertNothingSent();
    }
}
