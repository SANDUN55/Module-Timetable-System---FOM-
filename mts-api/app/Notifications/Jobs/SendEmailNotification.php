<?php

namespace App\Notifications\Jobs;

use App\Models\User;
use App\Notifications\Mail\MTSNotificationMail;
use App\Notifications\Models\NotificationLog;
use App\Notifications\Services\EmailTemplateService;
use App\Notifications\Services\NotificationService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

class SendEmailNotification implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public int $timeout = 45;

    public bool $failOnTimeout = true;

    public function __construct(public int $logId) {}

    public function backoff(): array
    {
        return [30, 120, 300];
    }

    public function handle(NotificationService $service, EmailTemplateService $templates): void
    {
        $lease = (string) Str::uuid();
        $log = DB::transaction(function () use ($service, $templates, $lease) {
            $record = NotificationLog::whereKey($this->logId)->lockForUpdate()->first();
            if (! $record || in_array($record->status, ['sent', 'skipped', 'failed'], true)) {
                return null;
            }
            if ($record->status === 'sending') {
                if ($record->locked_at?->gt(now()->subSeconds(config('notifications.lease_seconds')))) {
                    $this->release(30);

                    return null;
                }
                $record->update(['status' => 'failed', 'delivery_uncertain' => true,
                    'error_message' => 'Delivery was interrupted after being claimed. Verify its outcome with the mail provider before taking further action.']);

                return null;
            }
            $problem = $service->problem($record);
            if ($problem) {
                $record->update(['status' => 'skipped', 'error_message' => $problem]);

                return null;
            }
            $payload = $record->payload;
            if (! ($payload['is_test'] ?? false)) {
                $user = User::find($record->recipient_user_id);
                $record->recipient_email = $user->email;
                $payload['variables']['recipient_name'] = $user->name;
                $payload['rendered'] = $templates->render($record->event_key, $payload['variables']);
            }
            $payload['attempts'][] = ['attempt' => $record->attempt_count + 1, 'status' => 'sending', 'started_at' => now()->toIso8601String()];
            $record->fill(['status' => 'sending', 'lock_token' => $lease, 'locked_at' => now(),
                'last_attempt_at' => now(), 'attempt_count' => $record->attempt_count + 1,
                'cycle_attempt_count' => $record->cycle_attempt_count + 1, 'payload' => $payload,
                'subject' => $payload['rendered']['subject'], 'error_message' => null])->save();

            return $record;
        });
        if (! $log) {
            return;
        }
        try {
            Mail::to($log->recipient_email)->send(new MTSNotificationMail($log->payload['rendered'], $log->payload['variables'], $log->deduplication_key));
        } catch (\Throwable $e) {
            try {
                $this->settle($log->id, $lease, false);
            } catch (\Throwable) { /* Keep the claim uncertain if the audit database is unavailable. */
            }
            // Do not copy transport exceptions (which may contain credentials) into failed_jobs.
            throw new \RuntimeException('MTS email transport failed. See notification logs and mail configuration.');
        }
        try {
            $this->settle($log->id, $lease, true);
        } catch (\Throwable) {
            // The mailer accepted the email. A database failure must never schedule another send.
            throw new \RuntimeException('MTS email was accepted but its audit update could not be confirmed. Verify delivery before retrying.');
        }
    }

    private function settle(int $id, string $lease, bool $sent): void
    {
        DB::transaction(function () use ($id, $lease, $sent) {
            $log = NotificationLog::whereKey($id)->where('lock_token', $lease)->lockForUpdate()->first();
            if (! $log) {
                return;
            }
            $payload = $log->payload;
            $index = count($payload['attempts'] ?? []) - 1;
            $error = $sent ? null : 'The mail transport could not accept the message. Check mail configuration and connectivity.';
            if ($index >= 0) {
                $payload['attempts'][$index] = [...$payload['attempts'][$index], 'status' => $sent ? 'sent' : 'failed',
                    'finished_at' => now()->toIso8601String(), 'error_message' => $error];
            }
            $log->update(['status' => $sent ? 'sent' : ($log->cycle_attempt_count >= 3 ? 'failed' : 'pending'),
                'sent_at' => $sent ? now() : null, 'locked_at' => null, 'lock_token' => null, 'payload' => $payload,
                'error_message' => $error, 'delivery_uncertain' => false]);
        });
    }

    public function failed(?\Throwable $exception): void
    {
        $log = NotificationLog::find($this->logId);
        if (! $log || in_array($log->status, ['sent', 'skipped'], true)) {
            return;
        }
        $uncertain = $log->status === 'sending';
        $log->update(['status' => 'failed', 'delivery_uncertain' => $uncertain || $log->delivery_uncertain,
            'error_message' => $uncertain ? 'The worker stopped during delivery. Verify the outcome with the mail provider.' : ($log->error_message ?: 'The delivery job exhausted its retries.')]);
    }
}
