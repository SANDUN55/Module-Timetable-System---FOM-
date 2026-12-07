<?php

use App\Notifications\Services\EmailTemplateService;
use App\Notifications\Support\NotificationEventTypes;
use App\Notifications\Support\NotificationVariables;
use Illuminate\Contracts\Console\Kernel;

require __DIR__.'/../../vendor/autoload.php';
$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
$service = app(EmailTemplateService::class);
$events = [];
$templates = [];
foreach (NotificationEventTypes::all() as $key => $type) {
    $events[] = ['event_key' => $key, ...$type, 'is_enabled' => true, 'recipient_rules' => NotificationEventTypes::rules($key)];
    $templates[] = ['event_key' => $key, ...$service->defaults($key)];
}
$variables = $service->sample('class_drafted');
$content = $service->render('class_drafted', $variables, $service->defaults('class_drafted'));
echo json_encode(['events' => $events, 'templates' => $templates,
    'categories' => NotificationEventTypes::CATEGORIES,
    'variables' => NotificationVariables::all(),
    'preview' => ['subject' => $content['subject'], 'html' => view('emails.notification', compact('content', 'variables'))->render()]], JSON_THROW_ON_ERROR);
