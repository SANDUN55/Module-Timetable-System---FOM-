<?php

use App\Models\Role;
use App\Models\User;
use App\Notifications\Services\NotificationService;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

require __DIR__.'/../../vendor/autoload.php';
$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

if (! app()->environment('testing')
    || DB::getDriverName() !== 'sqlite'
    || ! str_starts_with(basename(config('database.connections.sqlite.database')), 'notifications-tests-')) {
    throw new RuntimeException('Run this smoke check only on a disposable notifications-tests-*.sqlite database.');
}
config(['mail.default' => 'array', 'notifications.queue_connection' => 'database']);
$admin = User::where('role_id', Role::where('name', 'System Admin')->value('id'))->firstOrFail();
$log = app(NotificationService::class)->testEmail('queue-smoke@example.test', $admin);
Artisan::call('queue:work', ['connection' => 'database', '--queue' => 'notifications', '--stop-when-empty' => true, '--max-jobs' => 20, '--sleep' => 0, '--tries' => 3, '--timeout' => 45]);
$log->refresh();
if ($log->status !== 'sent' || $log->attempt_count !== 1) {
    throw new RuntimeException('Database queue smoke check did not deliver the test message: '.$log->status.', attempts='.$log->attempt_count.'. '.($log->error_message ?? '').' '.Artisan::output());
}
echo "PASS: real database queue job processed once through Laravel's in-memory mail transport; no external email sent.\n";
