<?php
namespace App\Services;

use App\Models\{ExternalTeachingSession, ProgramUserAssignment};
use App\Notifications\Services\{NotificationService, NotificationSettingsService, RecipientResolver};
use App\Support\RolePolicy;
use Illuminate\Support\Facades\{DB, Log};

class ExternalTeachingNotifications
{
    public function changed(ExternalTeachingSession $session, string $action, string $reason): void
    {
        $keys = match ($action) {
            'submit' => ['external_teaching_submitted', 'external_teaching_verification_requested'],
            'verify' => ['external_teaching_verified'], 'approve' => ['external_teaching_approved'],
            'reject' => ['external_teaching_rejected'], 'correct' => ['external_teaching_correction_requested'], default => [],
        };
        if (! $keys || ! app(NotificationSettingsService::class)->installed()) return;
        try {
            DB::transaction(function () use ($session, $keys, $reason) {
                $session->load(['program', 'module', 'batch', 'allocations.staff.user.role', 'allocations.staff.user.roles']);
                $resolver = app(RecipientResolver::class);
                $recipients = ['lecturers' => [], 'module_chair' => [], 'timetable_managers' => []];
                foreach ($session->allocations as $allocation) {
                    $staff = $allocation->staff;
                    $recipients['lecturers'][] = $resolver->contact($staff->user, $staff->full_name, $staff->email, 6, $staff->is_active);
                }
                foreach (ProgramUserAssignment::with(['user.role', 'user.roles', 'role'])->where('degree_program_id', $session->degree_program_id)->where('is_active', true)->get() as $assignment) {
                    $category = $assignment->role_type === 'manager' ? 'timetable_managers' : 'module_chair';
                    $recipients[$category][] = $resolver->contact($assignment->user, $assignment->user->name, $assignment->user->email, RolePolicy::idForName($assignment->role->name) ?? 0);
                }
                foreach ($keys as $key) app(NotificationService::class)->record($key, [
                    'type' => 'external_teaching_session', 'id' => $session->id, 'recipients' => $recipients,
                    'variables' => ['module_name' => $session->program->code.' / '.$session->module->module_name,
                        'module_code' => $session->module->module_code, 'batch_code' => $session->batch->batch_code,
                        'class_topic' => $session->topic ?? 'Teaching session', 'class_date' => $session->teaching_date->format('Y-m-d'),
                        'start_time' => substr($session->start_time, 0, 5), 'end_time' => substr($session->end_time, 0, 5),
                        'venue' => $session->venue ?? '', 'lecturer_names' => $session->allocations->map(fn ($a) => $a->staff->full_name)->implode(', '),
                        'reason' => $reason, 'application_url' => rtrim(config('notifications.application_url'), '/'),
                        'action_url' => rtrim(config('notifications.application_url'), '/').'/other-programmes/sessions/'.$session->id],
                ]);
            });
        } catch (\Throwable $e) {
            Log::error('Programme teaching notification capture failed; teaching record preserved.', ['session_id' => $session->id, 'exception_type' => get_class($e)]);
        }
    }
}
