<?php

namespace App\Notifications\Services;

use App\Models\User;
use App\Notifications\Jobs\SendEmailNotification;
use App\Notifications\Models\NotificationEventRecord;
use App\Notifications\Models\NotificationLog;
use App\Notifications\Support\NotificationEventTypes as Types;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class NotificationService
{
    public function record(string $key, array $snapshot): NotificationEventRecord
    {
        Types::get($key);
        $event = NotificationEventRecord::create(['id' => (string) Str::uuid(), 'event_key' => $key,
            'related_type' => $snapshot['type'], 'related_id' => $snapshot['id'], 'payload' => $snapshot]);
        DB::afterCommit(function () use ($key, $event) {
            try {
                $class = Types::eventClass($key);
                Event::dispatch(new $class($event->id));
            } catch (\Throwable $e) {
                Log::error('MTS notification event awaits recovery.', ['event_id' => $event->id, 'exception_type' => get_class($e)]);
            }
        });

        return $event;
    }

    public function process(string $eventId): void
    {
        DB::transaction(function () use ($eventId) {
            $event = NotificationEventRecord::whereKey($eventId)->lockForUpdate()->first();
            if (! $event || $event->processed_at) {
                return;
            }
            $type = Types::get($event->event_key);
            $settings = app(NotificationSettingsService::class);
            $rules = $settings->rules($event->event_key);
            $categories = array_unique([...$type['defaults'], ...array_keys(array_filter($rules))]);
            $recipients = [];
            foreach ($categories as $category) {
                foreach ($event->payload['recipients'][$category] ?? [] as $contact) {
                    $identity = $contact['user_id'] ? 'user:'.$contact['user_id'] : 'unregistered:'.hash('sha256', $contact['email'].'|'.$contact['name']);
                    if (! isset($recipients[$identity])) {
                        $recipients[$identity] = ['contact' => $contact, 'categories' => [], 'contacts' => []];
                    }
                    $recipients[$identity]['categories'][] = $category;
                    $recipients[$identity]['contacts'][$category] = $contact;
                }
            }
            if (! $recipients) {
                $recipients['none'] = ['contact' => ['user_id' => null, 'name' => '', 'email' => '', 'required_role' => 0], 'categories' => [], 'contacts' => []];
            }
            foreach ($recipients as $identity => $recipient) {
                $contact = $recipient['contact'];
                $problem = $settings->problem($event->event_key, $contact['user_id'], $recipient['categories'])
                    ?? $this->contactProblem($event->event_key, $recipient['contacts']);
                if ($identity === 'none') {
                    $problem = 'No eligible recipients are assigned to this event.';
                }
                $dedup = hash('sha256', $event->id.'|'.$identity);
                $log = NotificationLog::firstOrCreate(['deduplication_key' => $dedup], [
                    'type' => $event->event_key, 'event_key' => $event->event_key, 'notification_event_id' => $event->id,
                    'related_type' => $event->related_type, 'related_id' => $event->related_id,
                    'recipient_user_id' => $contact['user_id'] && User::whereKey($contact['user_id'])->exists() ? $contact['user_id'] : null, 'recipient_email' => $contact['email'],
                    'status' => $problem ? 'skipped' : 'pending', 'error_message' => $problem,
                    'payload' => ['variables' => [...$event->payload['variables'], 'recipient_name' => $contact['name'],
                        'notification_purpose' => $type['purpose']], 'recipient' => $contact, 'contacts' => $recipient['contacts'], 'categories' => $recipient['categories']],
                ]);
                if ($log->wasRecentlyCreated && $log->status === 'pending') {
                    DB::afterCommit(fn () => $this->enqueue($log->id));
                }
            }
            $event->update(['processed_at' => now()]);
        });
    }

    public function enqueue(int $id): bool
    {
        $log = NotificationLog::find($id);
        if (! $log || $log->status !== 'pending') {
            return false;
        }
        try {
            $connection = config('notifications.queue_connection', 'database');
            if (config('queue.connections.'.$connection.'.driver') !== 'database') {
                throw new \RuntimeException('MTS notifications require a database queue connection.');
            }
            Bus::dispatch((new SendEmailNotification($id))->onConnection($connection)->onQueue(config('notifications.queue')));
            NotificationLog::whereKey($id)->where('status', 'pending')->update(['queued_at' => now(), 'error_message' => null]);

            return true;
        } catch (\Throwable $e) {
            $log->update(['queued_at' => null, 'error_message' => 'Delivery is waiting for the database queue. Check queue configuration and run notifications:dispatch.']);
            Log::warning('MTS email queue unavailable.', ['notification_log_id' => $id, 'exception_type' => get_class($e)]);

            return false;
        }
    }

    public function retry(NotificationLog $log): NotificationLog
    {
        $id = DB::transaction(function () use ($log) {
            $locked = NotificationLog::whereKey($log->id)->lockForUpdate()->firstOrFail();
            abort_unless($locked->status === 'failed' && ! $locked->delivery_uncertain, 422, 'Only known failed deliveries can be retried. An uncertain delivery must be checked with the mail provider.');
            $problem = $this->problem($locked);
            abort_if($problem !== null, 422, $problem ?? '');
            $locked->update(['status' => 'pending', 'cycle_attempt_count' => 0, 'error_message' => null,
                'queued_at' => null, 'locked_at' => null, 'lock_token' => null]);
            DB::afterCommit(fn () => $this->enqueue($locked->id));

            return $locked->id;
        });

        return NotificationLog::findOrFail($id);
    }

    public function problem(NotificationLog $log): ?string
    {
        if ($log->payload['is_test'] ?? false) {
            return filter_var($log->recipient_email, FILTER_VALIDATE_EMAIL) ? null : 'A valid test address is required.';
        }

        return app(NotificationSettingsService::class)->problem($log->event_key, $log->recipient_user_id, $log->payload['categories'] ?? [])
            ?? $this->contactProblem($log->event_key, $log->payload['contacts'] ?? array_fill_keys($log->payload['categories'] ?? [], $log->payload['recipient'] ?? []));
    }

    private function contactProblem(string $key, array $contacts): ?string
    {
        $rules = app(NotificationSettingsService::class)->rules($key);
        $problem = 'No eligible recipient category is enabled.';
        foreach ($contacts as $category => $contact) {
            if (! ($rules[$category] ?? false)) {
                continue;
            }
            $problem = app(RecipientResolver::class)->currentProblem($contact);
            if ($problem === null) {
                return null;
            }
        }

        return $problem;
    }

    public function testEmail(string $email, User $admin): NotificationLog
    {
        $log = NotificationLog::create([
            'type' => 'test_email', 'event_key' => 'test_email', 'related_type' => 'test', 'related_id' => $admin->id,
            'recipient_user_id' => User::where('email', $email)->value('id'), 'recipient_email' => $email, 'status' => 'pending',
            'deduplication_key' => hash('sha256', (string) Str::uuid()),
            'payload' => ['is_test' => true, 'variables' => ['recipient_name' => $admin->name,
                'action_url' => rtrim(config('notifications.application_url'), '/').'/notifications'],
                'rendered' => ['subject' => 'MTS email configuration test', 'heading' => 'Your MTS email test',
                    'body' => 'This is a test requested by '.$admin->name.".\n\nYour MTS queue and mail configuration are being tested. Automated email settings have not been changed."]],
        ]);
        $this->enqueue($log->id);

        return $log->fresh();
    }
}
