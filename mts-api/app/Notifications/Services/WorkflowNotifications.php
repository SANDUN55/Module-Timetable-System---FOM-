<?php

namespace App\Notifications\Services;

use App\Models\ClassModel;
use Illuminate\Http\Request;

class WorkflowNotifications
{
    public function __construct(private NotificationService $service, private WorkflowSnapshot $snapshots) {}

    public function changed(array $context, array $before, array $after, Request $request): void
    {
        foreach ($after + $before as $id => $value) {
            $old = $before[$id] ?? null;
            $new = $after[$id] ?? null;
            if ($context['kind'] === 'module') {
                $this->module($old, $new);
            } elseif ($context['kind'] === 'class') {
                $this->classRecord($old, $new, $request);
            } else {
                $oldReport = $old['report'] ?? null;
                $newReport = $new['report'] ?? null;
                if ($newReport && (! $oldReport || $oldReport['was_held'] !== $newReport['was_held'] || $oldReport['note'] !== $newReport['note'])) {
                    $new['variables'] = [...$new['variables'], 'confirmed_by' => $request->user()->name,
                        'confirmed_at' => $newReport['reported_at'], 'confirmation_result' => $newReport['was_held'] ? 'Held' : 'Not held',
                        'confirmation_note' => $newReport['note'] ?? ''];
                    $this->service->record('class_confirmed', $new);
                }
            }
        }
    }

    private function module(?array $old, ?array $new): void
    {
        foreach (['chair_ids' => ['module_chair', 'module_chair'], 'manager_ids' => ['timetable_manager', 'timetable_managers'],
            'representative_ids' => ['representative', 'representatives']] as $field => [$event, $category]) {
            $oldIds = $old[$field] ?? [];
            $newIds = $new[$field] ?? [];
            foreach (['removed' => array_diff($oldIds, $newIds), 'assigned' => array_diff($newIds, $oldIds)] as $action => $ids) {
                if (! $ids) {
                    continue;
                }
                $snapshot = $action === 'removed' ? $old : $new;
                $contacts = $snapshot['recipients'][$category];
                // Preserve removed recipients from the old snapshot; never resolve them from the replacement.
                $remaining = $action === 'removed' ? ($new['recipients'][$category] ?? []) : ($old['recipients'][$category] ?? []);
                $remainingUsers = array_column($remaining, 'user_id');
                $snapshot['recipients'][$category] = array_values(array_filter($contacts,
                    fn ($contact) => ! $contact['user_id'] || ! in_array($contact['user_id'], $remainingUsers, true)));
                $this->service->record($event.'_'.$action, $snapshot);
            }
        }
    }

    private function classRecord(?array $old, ?array $new, Request $request): void
    {
        if (! $new) {
            return;
        }
        if ($new['status'] === 'draft' && (! $old || $old['status'] !== 'draft')) {
            $this->service->record('class_drafted', $new);
        } elseif ($new['status'] === 'draft' && array_diff($new['staff_ids'], $old['staff_ids'] ?? [])) {
            $draft = $new;
            $previousUsers = array_column($old['recipients']['lecturers'] ?? [], 'user_id');
            $draft['recipients']['lecturers'] = array_values(array_filter($draft['recipients']['lecturers'],
                fn ($contact) => ! $contact['user_id'] || ! in_array($contact['user_id'], $previousUsers, true)));
            $this->service->record('class_drafted', $draft);
        }
        if ($new['status'] === 'published' && ($old['status'] ?? null) !== 'published') {
            $this->service->record('class_published', $new);
        }
        if (! $old) {
            return;
        }
        $history = ClassModel::find($new['id'])?->histories()->where('id', '>', $old['last_history_id'])->latest('id')->first();
        $reason = $history?->reason ?? $request->input('reason', '');
        if ($new['status'] === 'cancelled' && $old['status'] !== 'cancelled') {
            $new['variables']['reason'] = $reason;
            $this->service->record('class_cancelled', $new);
        }
        if ($old['schedule'] != $new['schedule'] && ! in_array($new['status'], ['cancelled', 'postponed'], true)) {
            $new['variables'] = [...$new['variables'], 'old_date' => $old['schedule']['class_date'], 'new_date' => $new['schedule']['class_date'],
                'old_time' => $old['schedule']['start_time'].' – '.$old['schedule']['end_time'],
                'new_time' => $new['schedule']['start_time'].' – '.$new['schedule']['end_time'],
                'old_venue' => $old['schedule']['venue'], 'new_venue' => $new['schedule']['venue'], 'reason' => $reason];
            $this->service->record('class_rescheduled', $new);
        }
    }
}
