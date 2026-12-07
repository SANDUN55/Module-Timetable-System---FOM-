<?php

namespace App\Notifications\Services;

use App\Notifications\Models\NotificationSetting;
use App\Notifications\Models\UserNotificationPreference;
use App\Notifications\Support\NotificationEventTypes as Types;
use Illuminate\Support\Facades\Schema;

class NotificationSettingsService
{
    public function installed(): bool
    {
        return Schema::hasTable('notification_settings') && Schema::hasTable('notification_events');
    }

    public function globalEnabled(): bool
    {
        return (bool) NotificationSetting::where('event_key', Types::GLOBAL)->value('is_enabled');
    }

    public function rules(string $key): array
    {
        return array_replace(Types::rules($key), NotificationSetting::where('event_key', $key)->first()?->recipient_rules ?? []);
    }

    public function problem(string $key, ?int $userId, array $categories): ?string
    {
        if (! $this->globalEnabled()) {
            return 'Automated email is disabled globally.';
        }
        $setting = NotificationSetting::where('event_key', $key)->first();
        if (! $setting || ! $setting->is_enabled) {
            return 'This notification event is disabled.';
        }
        $rules = $this->rules($key);
        if (! collect($categories)->contains(fn ($category) => ($rules[$category] ?? false) === true)) {
            return 'Recipient categories are disabled for this event.';
        }
        if ($userId && UserNotificationPreference::where('user_id', $userId)
            ->whereIn('event_key', ['*', Types::get($key)['group'], $key])->where('is_enabled', false)->exists()) {
            return 'Email is disabled by this user’s notification preferences.';
        }

        return null;
    }

    public function events(): array
    {
        $settings = NotificationSetting::where('event_key', '!=', Types::GLOBAL)->get()->keyBy('event_key');

        return collect(Types::all())->map(fn ($type, $key) => [
            'event_key' => $key, ...$type, 'is_enabled' => (bool) ($settings->get($key)?->is_enabled ?? false),
            'recipient_rules' => $this->rules($key),
        ])->values()->all();
    }
}
