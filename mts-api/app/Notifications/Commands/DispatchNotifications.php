<?php

namespace App\Notifications\Commands;

use App\Notifications\Models\NotificationEventRecord;
use App\Notifications\Models\NotificationLog;
use App\Notifications\Services\NotificationService;
use App\Notifications\Services\NotificationSettingsService;
use Illuminate\Console\Command;

class DispatchNotifications extends Command
{
    protected $signature = 'notifications:dispatch {--limit=200}';

    protected $description = 'Recover committed notification events and pending deliveries when the queue was unavailable.';

    public function handle(NotificationService $service, NotificationSettingsService $settings): int
    {
        if (! $settings->installed()) {
            $this->warn('Install the notification migrations first.');

            return self::SUCCESS;
        }
        $limit = max(1, min(1000, (int) $this->option('limit')));
        $events = NotificationEventRecord::whereNull('processed_at')->oldest()->limit($limit)->pluck('id');
        foreach ($events as $id) {
            $service->process($id);
        }
        $waiting = NotificationLog::where('status', 'pending')->whereNull('queued_at')->oldest()->limit($limit)->pluck('id');
        foreach ($waiting as $id) {
            $service->enqueue($id);
        }
        NotificationLog::where('status', 'sending')->where('locked_at', '<', now()->subSeconds(config('notifications.lease_seconds')))
            ->update(['status' => 'failed', 'delivery_uncertain' => true, 'error_message' => 'Delivery was interrupted. Verify its outcome with the mail provider before taking further action.']);
        $this->info('Recovered '.$events->count().' notification events and checked '.$waiting->count().' waiting deliveries.');

        return self::SUCCESS;
    }
}
