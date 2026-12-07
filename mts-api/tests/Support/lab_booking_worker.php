<?php

// A separate PHP process is essential: an in-process HTTP test cannot exercise
// real InnoDB contention. Only the disposable test databases are accepted.
require dirname(__DIR__, 2).'/vendor/autoload.php';
$app = require dirname(__DIR__, 2).'/bootstrap/app.php';
$app->make(\Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$settings = json_decode(getenv('LAB_BOOKING_TEST_SETTINGS'), true, flags: JSON_THROW_ON_ERROR);
foreach (['primary', 'lab'] as $name) {
    if (!preg_match('/^mts_booking_test_[a-z0-9_]+$/', $settings[$name]['database'])) throw new RuntimeException('Not a sandbox database.');
}
config(['database.default' => 'booking_primary', 'database.connections.booking_primary' => $settings['primary'],
    'database.connections.labls' => $settings['lab'], 'cache.default' => 'array', 'session.driver' => 'array']);
while (microtime(true) < $settings['start_at']) usleep(1000);
$path = $settings['path'] ?? '/api/classes';
if ($path !== '/api/classes' && !preg_match('#^/api/classes/[1-9][0-9]*/reschedule$#', $path)) throw new RuntimeException('Invalid test action.');
$request = \Illuminate\Http\Request::create($path, 'POST', server: [
    'HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json',
    'HTTP_AUTHORIZATION' => 'Bearer '.$settings['token'],
], content: json_encode($settings['payload']));
$response = $app->make(\Illuminate\Contracts\Http\Kernel::class)->handle($request);
$body = json_decode($response->getContent(), true);
echo json_encode(['status' => $response->getStatusCode(), 'id' => $body['data']['id'] ?? null,
    'message' => $body['message'] ?? null]);
