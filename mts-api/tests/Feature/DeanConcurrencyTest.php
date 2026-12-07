<?php

namespace Tests\Feature;

use App\Models\{Role, Staff, User};
use App\Services\DeanAssignment;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class DeanConcurrencyTest extends TestCase
{
    public function test_competing_assignments_are_serialized_by_the_dean_role_lock(): void
    {
        $this->assertMatchesRegularExpression('/^mts_project_check_[a-f0-9]{24}$/', DB::connection()->getDatabaseName());
        $users = collect(); $staff = collect(); $workers = [];
        try {
            foreach (['Super Admin', 'Lecturer', 'Lecturer'] as $role) {
                $person = Staff::create(['first_name' => 'Concurrent', 'last_name' => Str::random(8), 'staff_type' => 'temporary', 'is_active' => true]);
                $staff->push($person);
                $users->push(User::create(['username' => 'dean-race-'.Str::random(12), 'name' => 'Concurrent Dean test', 'email' => 'race@example.test',
                    'password' => 'test-password', 'staff_id' => $person->id, 'role_id' => Role::where('name', $role)->value('id'), 'is_active' => true]));
            }
            $this->assertSame(0, DeanAssignment::current()->count());
            DB::beginTransaction();
            Role::whereIn('id', DeanAssignment::roleIds())->lockForUpdate()->get();
            foreach ([$users[1], $users[2]] as $index => $candidate) {
                $worker = new Process([PHP_BINARY, base_path('tests/support/dean-assignment-worker.php'), (string) $users[0]->id, (string) $candidate->id,
                    $index === 0 ? 'roles' : 'direct'], base_path());
                $worker->setTimeout(20)->start();
                $workers[] = $worker;
            }
            $deadline = microtime(true) + 10;
            while ((!str_contains($workers[0]->getOutput(), 'READY') || !str_contains($workers[1]->getOutput(), 'READY')) && microtime(true) < $deadline) usleep(10000);
            foreach ($workers as $worker) $this->assertStringContainsString('READY', $worker->getOutput().$worker->getErrorOutput());
            // Both independent database connections are waiting for the same lock.
            DB::commit();
            foreach ($workers as $worker) {
                $worker->wait();
                $this->assertTrue($worker->isSuccessful(), $worker->getOutput().$worker->getErrorOutput());
            }
            $output = implode('', array_map(fn ($worker) => $worker->getOutput(), $workers));
            $this->assertSame(1, substr_count($output, 'ASSIGNED'));
            $this->assertSame(1, substr_count($output, 'REJECTED'));
            $this->assertSame(1, DeanAssignment::current()->count());
        } finally {
            if (DB::transactionLevel()) DB::rollBack();
            foreach ($workers as $worker) if ($worker->isRunning()) $worker->stop();
            $ids = $users->pluck('id');
            DB::table('model_has_roles')->where('model_type', User::class)->whereIn('model_id', $ids)->delete();
            DB::table('users')->whereIn('id', $ids)->delete();
            DB::table('staff')->whereIn('id', $staff->pluck('id'))->delete();
        }
    }
}
