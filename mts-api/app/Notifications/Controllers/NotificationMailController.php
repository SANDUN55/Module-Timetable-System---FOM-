<?php

namespace App\Notifications\Controllers;

use App\Http\Controllers\Controller;
use App\Notifications\Models\NotificationEventRecord;
use App\Notifications\Models\NotificationLog;
use App\Notifications\Services\NotificationService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class NotificationMailController extends Controller
{
    public function status()
    {
        $mailer = config('mail.default');
        $transport = config('mail.mailers.'.$mailer.'.transport', $mailer);
        $connection = config('notifications.queue_connection');
        $queueConfig = config('queue.connections.'.$connection, []);
        $queueTable = $queueConfig['table'] ?? 'jobs';
        $queueReady = ($queueConfig['driver'] ?? null) === 'database' && Schema::connection($queueConfig['connection'] ?? null)->hasTable($queueTable);
        $senderReady = (bool) filter_var(config('mail.from.address'), FILTER_VALIDATE_EMAIL);
        $smtpReady = $transport !== 'smtp' || (bool) (config('mail.mailers.'.$mailer.'.host') && config('mail.mailers.'.$mailer.'.port'));

        return response()->json(['data' => [
            'mailer' => $mailer, 'transport' => $transport, 'delivery_mode' => in_array($transport, ['log', 'array'], true) ? 'local_testing' : 'external',
            'from_address' => config('mail.from.address'), 'from_name' => config('mail.from.name'),
            'sender_configured' => $senderReady, 'smtp_configured' => $smtpReady,
            'queue_connection' => $connection, 'queue_name' => config('notifications.queue'), 'queue_ready' => $queueReady,
            'ready' => $queueReady && $senderReady && $smtpReady,
            'queued_jobs' => $queueReady ? DB::connection($queueConfig['connection'] ?? null)->table($queueTable)->where('queue', config('notifications.queue'))->count() : null,
            'waiting_events' => NotificationEventRecord::whereNull('processed_at')->count(),
            'last_worker_activity' => NotificationLog::max('last_attempt_at'),
            'notes' => [
                'Credentials are read from the server environment and are never returned by this API.',
                'A configured mailer is not proof of SMTP connectivity. Send a test email to verify delivery.',
                'Log and array mailers do not deliver to an inbox. Sent means the configured mailer accepted the message.',
            ],
        ]]);
    }

    public function test(Request $request, NotificationService $service)
    {
        $data = $request->validate(['email' => 'required|email|max:255']);
        $log = $service->testEmail($data['email'], $request->user());

        return response()->json(['success' => true, 'message' => 'Test email recorded for queued delivery.', 'data' => $log], 202);
    }
}
