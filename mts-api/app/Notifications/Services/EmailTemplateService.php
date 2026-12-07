<?php

namespace App\Notifications\Services;

use App\Notifications\Models\NotificationTemplate;
use App\Notifications\Support\NotificationEventTypes as Types;
use App\Notifications\Support\NotificationVariables;
use Illuminate\Validation\ValidationException;

class EmailTemplateService
{
    public function defaults(string $key): array
    {
        $type = Types::get($key);
        $body = "Hello {{recipient_name}},\n\n".$type['purpose']."\n\nModule: {{module_code}} — {{module_name}}\nBatch: {{batch_code}}";
        if ($type['group'] !== 'assignments') {
            $body .= "\nClass: {{class_topic}}\nDate: {{class_date}}\nTime: {{start_time}} – {{end_time}}\nLecturers: {{lecturer_names}}\nVenue / laboratory: {{venue}}";
        }
        if ($key === 'class_rescheduled') {
            $body .= "\n\nPrevious: {{old_date}}, {{old_time}}, {{old_venue}}\nUpdated: {{new_date}}, {{new_time}}, {{new_venue}}\nReason: {{reason}}";
        }
        if ($key === 'class_cancelled') {
            $body .= "\n\nCancellation reason: {{reason}}";
        }
        if (in_array($key, ['external_teaching_rejected', 'external_teaching_correction_requested'], true)) {
            $body .= "\n\nRecorded reason: {{reason}}";
        }
        if ($key === 'class_confirmed') {
            $body .= "\n\nConfirmed by: {{confirmed_by}}\nConfirmed at: {{confirmed_at}}\nResult: {{confirmation_result}}\nRepresentative note: {{confirmation_note}}";
        }

        return ['subject' => 'MTS: '.$type['label'].' — {{module_code}}', 'heading' => $type['label'],
            'body' => $body."\n\nOpen MTS to view the details."];
    }

    public function validate(array $data): array
    {
        $validated = validator($data, ['subject' => 'required|string|max:255|not_regex:/[\r\n]/',
            'heading' => 'required|string|max:255|not_regex:/[\r\n]/', 'body' => 'required|string|max:20000'])->validate();
        foreach ($validated as $field => $value) {
            preg_match_all('/\{\{\s*([^{}]+?)\s*\}\}/', $value, $matches);
            foreach ($matches[1] as $placeholder) {
                if (! in_array(trim($placeholder), NotificationVariables::all(), true)) {
                    throw ValidationException::withMessages([$field => 'Unsupported placeholder: '.trim($placeholder)]);
                }
            }
        }

        return $validated;
    }

    public function render(string $key, array $variables, ?array $override = null): array
    {
        $template = $override ?? NotificationTemplate::where('event_key', $key)->first()?->only(['subject', 'heading', 'body']) ?? $this->defaults($key);
        $variables = array_replace(array_fill_keys(NotificationVariables::all(), ''), $variables);
        $rendered = [];
        foreach ($template as $field => $text) {
            $rendered[$field] = preg_replace_callback('/\{\{\s*([a-z_]+)\s*\}\}/',
                fn ($match) => (string) ($variables[$match[1]] ?? ''), $text);
        }
        // Interpolated values can come from class topics or names; keep headers single-line too.
        foreach (['subject', 'heading'] as $field) {
            $rendered[$field] = str_replace(["\r", "\n"], ' ', $rendered[$field]);
        }

        return $rendered;
    }

    public function sample(string $key): array
    {
        return array_replace(array_fill_keys(NotificationVariables::all(), ''), [
            'recipient_name' => 'Dr. Sample Lecturer', 'module_name' => 'Clinical Medicine', 'module_code' => 'MED 101',
            'batch_code' => 'Batch 35', 'class_topic' => 'Clinical assessment', 'class_date' => '2027-01-12',
            'start_time' => '09:00', 'end_time' => '10:00', 'venue' => 'Teaching Laboratory 1',
            'lecturer_names' => 'Dr. Sample Lecturer, Prof. Example Lecturer', 'old_date' => '2027-01-12',
            'new_date' => '2027-01-13', 'old_time' => '09:00 – 10:00', 'new_time' => '11:00 – 12:00',
            'old_venue' => 'Lecture Hall 1', 'new_venue' => 'Teaching Laboratory 1',
            'application_url' => rtrim(config('notifications.application_url'), '/'),
            'action_url' => rtrim(config('notifications.application_url'), '/').'/timetable',
            'notification_purpose' => Types::get($key)['purpose'], 'reason' => 'A teaching timetable change was requested.',
            'confirmed_by' => 'Sample Student Representative', 'confirmed_at' => '12 January 2027, 10:15 (Sri Lanka time)',
            'confirmation_result' => 'Held', 'confirmation_note' => 'The class was held as scheduled.',
        ]);
    }
}
