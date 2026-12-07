<?php

namespace App\Notifications\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Notifications\Models\NotificationEventRecord;
use App\Notifications\Models\NotificationLog;
use App\Notifications\Models\NotificationSetting;
use App\Notifications\Models\UserNotificationPreference;
use App\Notifications\Services\NotificationSettingsService;
use App\Notifications\Support\NotificationEventTypes as Types;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class NotificationSettingsController extends Controller
{
    public function index(NotificationSettingsService $settings)
    {
        return response()->json(['data' => [
            'global_enabled' => $settings->globalEnabled(), 'events' => $settings->events(),
            'recipient_categories' => Types::CATEGORIES,
            'statistics' => NotificationLog::select('status')->selectRaw('COUNT(*) as total')->groupBy('status')->pluck('total', 'status'),
            'pending_events' => NotificationEventRecord::whereNull('processed_at')->count(),
            'last_delivery_at' => NotificationLog::max('sent_at'),
        ]]);
    }

    public function global(Request $request)
    {
        $data = $request->validate(['is_enabled' => 'required|boolean']);
        NotificationSetting::updateOrCreate(['event_key' => Types::GLOBAL], $data);

        return response()->json(['success' => true, 'message' => 'Global email setting saved.', 'data' => $data]);
    }

    public function events(NotificationSettingsService $settings)
    {
        return response()->json(['data' => $settings->events(), 'recipient_categories' => Types::CATEGORIES]);
    }

    public function updateEvent(Request $request, string $key, NotificationSettingsService $settings)
    {
        $type = Types::get($key);
        $data = $request->validate(['is_enabled' => 'required|boolean',
            'recipient_rules' => ['required', 'array:'.implode(',', $type['supported'])],
            'recipient_rules.*' => 'required|boolean']);
        $data['recipient_rules'] = array_replace($settings->rules($key), $data['recipient_rules']);
        $record = NotificationSetting::updateOrCreate(['event_key' => $key], $data);

        return response()->json(['success' => true, 'message' => 'Notification rule saved.', 'data' => $record]);
    }

    public function users(Request $request)
    {
        $data = $request->validate(['search' => 'nullable|string|max:100', 'page' => 'nullable|integer|min:1', 'per_page' => 'nullable|integer|min:5|max:100']);
        $query = User::with(['role', 'roles', 'notificationPreferences'])->withCount('notificationLogs');
        if ($term = trim($data['search'] ?? '')) {
            $query->where(fn ($q) => $q->where('name', 'like', '%'.$term.'%')->orWhere('username', 'like', '%'.$term.'%')->orWhere('email', 'like', '%'.$term.'%'));
        }
        $page = $query->orderBy('name')->paginate($data['per_page'] ?? 20)->through(fn ($user) => [
            'id' => $user->id, 'name' => $user->name, 'username' => $user->username, 'email' => $user->email,
            'is_active' => $user->is_active, 'roles' => $user->assignedRoles()->pluck('name'),
            'preferences' => (object) $user->notificationPreferences->pluck('is_enabled', 'event_key')->all(),
            'notification_count' => $user->notification_logs_count,
        ]);

        return response()->json($page);
    }

    public function updateUser(Request $request, int $id)
    {
        $user = User::findOrFail($id);
        $keys = array_diff(Types::preferenceKeys(), ['*']);
        $data = $request->validate(['is_enabled' => 'sometimes|required|boolean',
            'preferences' => ['sometimes', 'array:'.implode(',', $keys)], 'preferences.*' => 'required|boolean']);
        abort_unless(array_key_exists('is_enabled', $data) || array_key_exists('preferences', $data), 422, 'Provide user notification preferences.');
        DB::transaction(function () use ($user, $data) {
            User::whereKey($user->id)->lockForUpdate()->firstOrFail();
            $values = $data['preferences'] ?? [];
            if (array_key_exists('is_enabled', $data)) {
                $values['*'] = $data['is_enabled'];
            }
            foreach ($values as $key => $enabled) {
                UserNotificationPreference::updateOrCreate(
                    ['user_id' => $user->id, 'event_key' => $key], ['is_enabled' => $enabled]);
            }
        });

        return response()->json(['success' => true, 'message' => 'User email preferences saved.']);
    }
}
