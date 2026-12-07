<?php

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;

/** Run the application suite against disposable schema copies, never operational rows. */
require dirname(__DIR__).'/vendor/autoload.php';
$app = require dirname(__DIR__).'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

$source = DB::connection('mysql');
$database = 'mts_project_check_'.bin2hex(random_bytes(12));
$sourceDatabase = $source->getDatabaseName();
if (! preg_match('/^mts_project_check_[a-f0-9]{24}$/', $database) || $database === $sourceDatabase) {
    throw new RuntimeException('Invalid test database name.');
}

$source->statement('CREATE DATABASE `'.$database.'`');
$exitCode = 1;
try {
    config(['database.connections.project_check' => [...config('database.connections.mysql'), 'database' => $database]]);
    $sandbox = DB::connection('project_check');
    $sandbox->statement('SET FOREIGN_KEY_CHECKS=0');
    foreach ($source->select('SHOW TABLES') as $row) {
        $table = array_values((array) $row)[0];
        $ddl = array_values((array) $source->selectOne('SHOW CREATE TABLE `'.$table.'`'))[1];
        $sandbox->statement($ddl);
    }
    // Only access-control definitions are needed by the fixtures.
    foreach (['roles', 'permissions', 'role_has_permissions', 'migrations'] as $table) {
        $sandbox->statement('INSERT INTO `'.$table.'` SELECT * FROM `'.$sourceDatabase.'`.`'.$table.'`');
    }
    $sandbox->statement('SET FOREIGN_KEY_CHECKS=1');

    echo "Running against an isolated database: schema and role definitions only.\n";
    $environment = [
            'DB_CONNECTION' => 'mysql', 'DB_DATABASE' => $database, 'APP_ENV' => 'testing',
            'MAIL_MAILER' => 'array', 'CACHE_STORE' => 'array', 'SESSION_DRIVER' => 'array',
            'QUEUE_CONNECTION' => 'sync',
            // Do not let a cached development configuration override test isolation.
            'APP_CONFIG_CACHE' => base_path('bootstrap/cache/'.$database.'-config.php'),
            'APP_ROUTES_CACHE' => base_path('bootstrap/cache/'.$database.'-routes.php'),
        ];
    // Exercise pending changes against the copied schema before running tests.
    // The migration ledger is metadata only; no operational records are copied.
    $migrate = new Process([PHP_BINARY, base_path('artisan'), 'migrate', '--force'], base_path(), $environment);
    $migrate->setTimeout(180);
    $migrate->mustRun(fn ($type, $buffer) => print ($buffer));
    $process = new Process([PHP_BINARY, base_path('artisan'), 'test', ...array_slice($argv, 1)], base_path(), $environment);
    $process->setTimeout(1800);
    $process->run(fn ($type, $buffer) => print ($buffer));
    $exitCode = $process->getExitCode() ?? 1;
} finally {
    DB::purge('project_check');
    $source->statement('DROP DATABASE `'.$database.'`');
    echo "Removed the isolated test database.\n";
}

exit($exitCode);
