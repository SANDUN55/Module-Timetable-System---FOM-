<?php

require dirname(__DIR__, 2).'/vendor/autoload.php';
$app = require dirname(__DIR__, 2).'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if (!app()->environment('testing') || !preg_match('/^mts_project_check_[a-f0-9]{24}$/', config('database.connections.mysql.database'))) {
    throw new RuntimeException('Concurrency worker requires the disposable project-check database.');
}
echo "READY\n";
flush();
try {
    $actor = App\Models\User::findOrFail((int) $argv[1]);
    $service = app(App\Services\DeanAssignment::class);
    if (($argv[3] ?? '') === 'roles') {
        $service->syncRoles($actor, App\Models\User::findOrFail((int) $argv[2]), App\Services\DeanAssignment::roleIds());
    } else {
        $service->change($actor, (int) $argv[2], null, false);
    }
    echo "ASSIGNED\n";
} catch (Illuminate\Validation\ValidationException $exception) {
    echo "REJECTED\n";
}
