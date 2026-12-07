<?php

namespace App\Notifications\Controllers;

use App\Http\Controllers\Controller;
use App\Notifications\Models\NotificationLog;
use App\Notifications\Services\NotificationService;
use App\Notifications\Support\NotificationEventTypes as Types;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class NotificationLogController extends Controller
{
    public function index(Request $request)
    {
        $data = $request->validate(['event_key' => ['nullable', Rule::in([...array_keys(Types::all()), 'test_email'])],
            'status' => ['nullable', Rule::in(['pending', 'sending', 'sent', 'failed', 'skipped'])],
            'user_id' => 'nullable|integer|min:1', 'search' => 'nullable|string|max:100',
            'page' => 'nullable|integer|min:1', 'per_page' => 'nullable|integer|min:5|max:100',
            'from' => 'nullable|date_format:Y-m-d', 'to' => 'nullable|date_format:Y-m-d|after_or_equal:from']);
        $query = NotificationLog::with('recipient:id,name');
        foreach (['event_key', 'status'] as $key) {
            if (! empty($data[$key])) {
                $query->where($key, $data[$key]);
            }
        }
        if (! empty($data['user_id'])) {
            $query->where('recipient_user_id', $data['user_id']);
        }
        if (! empty($data['search'])) {
            $query->where('recipient_email', 'like', '%'.$data['search'].'%');
        }
        if (! empty($data['from'])) {
            $query->whereDate('created_at', '>=', $data['from']);
        }
        if (! empty($data['to'])) {
            $query->whereDate('created_at', '<=', $data['to']);
        }

        return response()->json($query->select(['id', 'event_key', 'type', 'recipient_user_id', 'recipient_email', 'subject',
            'status', 'attempt_count', 'error_message', 'delivery_uncertain', 'sent_at', 'created_at', 'related_type', 'related_id'])
            ->latest('id')->paginate($data['per_page'] ?? 20));
    }

    public function show(int $id)
    {
        $log = NotificationLog::with('recipient:id,name')->findOrFail($id);

        return response()->json(['data' => $log]);
    }

    public function retry(int $id, NotificationService $service)
    {
        $log = $service->retry(NotificationLog::findOrFail($id));

        return response()->json(['success' => true, 'message' => 'Failed delivery queued for retry.', 'data' => $log]);
    }
}
