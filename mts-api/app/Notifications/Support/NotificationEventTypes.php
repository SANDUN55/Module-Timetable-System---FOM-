<?php

namespace App\Notifications\Support;

final class NotificationEventTypes
{
    public const GLOBAL = '__global__';

    public const CATEGORIES = [
        'lecturers' => 'Assigned lecturers',
        'representatives' => 'Relevant student representatives',
        'module_chair' => 'Relevant module chair',
        'timetable_managers' => 'Relevant timetable managers',
        'system_admins' => 'System admin copy',
    ];

    public static function all(): array
    {
        $assignment = ['module_chair', 'timetable_managers', 'representatives', 'system_admins'];
        $classes = array_keys(self::CATEGORIES);

        return [
            'module_chair_assigned' => self::type('Module chair assigned', 'assignments', ['module_chair'], $assignment, 'You have been appointed module chair (convener). Please oversee the module timetable and its assignments.'),
            'module_chair_removed' => self::type('Module chair removed', 'assignments', ['module_chair'], $assignment, 'Your module chair (convener) responsibility for this module has ended.'),
            'representative_assigned' => self::type('Representative assigned', 'assignments', ['representatives'], $assignment, 'You have been assigned as student representative for this module. Please follow the timetable and confirm whether completed classes were held.'),
            'representative_removed' => self::type('Representative removed', 'assignments', ['representatives'], $assignment, 'Your student representative responsibility for this module has ended.'),
            'timetable_manager_assigned' => self::type('Timetable manager assigned', 'assignments', ['timetable_managers'], $assignment, 'You have been appointed timetable manager for this module. Please coordinate its class timetable.'),
            'timetable_manager_removed' => self::type('Timetable manager removed', 'assignments', ['timetable_managers'], $assignment, 'Your timetable manager responsibility for this module has ended.'),
            'class_drafted' => self::type('Class drafted', 'classes', ['lecturers'], $classes, 'A draft class has been assigned to you. It has not yet been officially published. Please review the proposed schedule.'),
            'class_published' => self::type('Class published', 'classes', ['representatives'], $classes, 'This class has been officially published. Please follow the updated module timetable.'),
            'class_rescheduled' => self::type('Class rescheduled', 'classes', ['lecturers', 'representatives'], $classes, 'The class schedule has changed. Please compare the previous and updated schedule below.'),
            'class_cancelled' => self::type('Class cancelled', 'classes', ['lecturers', 'representatives'], $classes, 'This class has been cancelled. Please update your plans and consult MTS for further arrangements.'),
            'class_confirmed' => self::type('Class attendance confirmed', 'confirmations', ['lecturers'], $classes, 'A student representative has submitted a class attendance confirmation. The report states whether the class was held.'),
            'external_teaching_submitted' => self::type('Programme teaching submitted', 'other_programmes', ['module_chair', 'timetable_managers'], $classes, 'A programme teaching record has been submitted for lecturer verification and programme approval.'),
            'external_teaching_verification_requested' => self::type('Verify your programme teaching', 'other_programmes', ['lecturers'], $classes, 'Please verify your own credited participation after this teaching session has finished.'),
            'external_teaching_verified' => self::type('Programme teaching verified', 'other_programmes', ['module_chair'], $classes, 'Lecturer verification has been recorded. Review all credited allocations before approving the record.'),
            'external_teaching_approved' => self::type('Programme teaching approved', 'other_programmes', ['lecturers', 'timetable_managers'], $classes, 'This programme teaching record is approved and its verified lecturer allocations now contribute to official teaching-hour totals.'),
            'external_teaching_rejected' => self::type('Programme teaching rejected', 'other_programmes', ['lecturers', 'timetable_managers'], $classes, 'This teaching record was rejected. Review the recorded reason in MTS, correct it and resubmit for verification.'),
            'external_teaching_correction_requested' => self::type('Programme teaching correction', 'other_programmes', ['lecturers', 'module_chair', 'timetable_managers'], $classes, 'An approved teaching record has returned to draft for an audited correction. Its hours require renewed lecturer verification and approval.'),
        ];
    }

    private static function type(string $label, string $group, array $defaults, array $supported, string $purpose): array
    {
        return compact('label', 'group', 'defaults', 'supported', 'purpose');
    }

    public static function get(string $key): array
    {
        abort_unless(isset(self::all()[$key]), 404, 'Unknown notification event.');

        return self::all()[$key];
    }

    public static function defaults(string $key): array
    {
        return self::rules($key);
    }

    public static function rules(string $key): array
    {
        $type = self::get($key);

        return array_combine($type['supported'], array_map(fn ($category) => in_array($category, $type['defaults'], true), $type['supported']));
    }

    public static function eventClass(string $key): string
    {
        return 'App\\Notifications\\Events\\'.str_replace(' ', '', ucwords(str_replace('_', ' ', $key)));
    }

    public static function preferenceKeys(): array
    {
        return ['*', 'assignments', 'classes', 'confirmations', 'other_programmes', ...array_keys(self::all())];
    }
}
