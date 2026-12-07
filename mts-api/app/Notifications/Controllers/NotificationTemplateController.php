<?php

namespace App\Notifications\Controllers;

use App\Http\Controllers\Controller;
use App\Notifications\Models\NotificationTemplate;
use App\Notifications\Services\EmailTemplateService;
use App\Notifications\Support\NotificationEventTypes as Types;
use App\Notifications\Support\NotificationVariables;
use Illuminate\Http\Request;

class NotificationTemplateController extends Controller
{
    public function index()
    {
        return response()->json(['data' => NotificationTemplate::orderBy('event_key')->get(),
            'variables' => NotificationVariables::all()]);
    }

    public function show(string $key, EmailTemplateService $templates)
    {
        Types::get($key);

        return response()->json(['data' => NotificationTemplate::where('event_key', $key)->first()?->only(['event_key', 'subject', 'heading', 'body'])
            ?? ['event_key' => $key, ...$templates->defaults($key)], 'variables' => NotificationVariables::all()]);
    }

    public function update(Request $request, string $key, EmailTemplateService $templates)
    {
        Types::get($key);
        $data = $templates->validate($request->only(['subject', 'heading', 'body']));
        $record = NotificationTemplate::updateOrCreate(['event_key' => $key], $data);

        return response()->json(['success' => true, 'message' => 'Email template saved.', 'data' => $record]);
    }

    public function preview(Request $request, string $key, EmailTemplateService $templates)
    {
        Types::get($key);
        $override = $request->hasAny(['subject', 'heading', 'body']) ? $templates->validate($request->only(['subject', 'heading', 'body'])) : null;
        $variables = $templates->sample($key);
        $content = $templates->render($key, $variables, $override);

        return response()->json(['data' => ['subject' => $content['subject'],
            'html' => view('emails.notification', compact('content', 'variables'))->render()]]);
    }

    public function restore(string $key, EmailTemplateService $templates)
    {
        Types::get($key);
        $record = NotificationTemplate::updateOrCreate(['event_key' => $key], $templates->defaults($key));

        return response()->json(['success' => true, 'message' => 'Default email template restored.', 'data' => $record]);
    }
}
