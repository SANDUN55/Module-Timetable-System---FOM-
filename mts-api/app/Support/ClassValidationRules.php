<?php

namespace App\Support;

final class ClassValidationRules
{
    public static function date(string $presence = 'nullable'): array
    {
        return [$presence, 'date_format:Y-m-d', 'after_or_equal:'.now(config('timetable.timezone'))->toDateString()];
    }

    private static function details(string $activityPresence, array $existingStaffIds = []): array
    {
        return [
            'activity_type_id' => [$activityPresence, 'integer', 'exists:activity_types,id'],
            'topic' => ['required', 'string', 'max:255'],
            'group_name' => ['nullable', 'string', 'max:255'],
            'class_date' => self::date(),
            'start_time' => ['nullable', 'date_format:H:i'],
            'end_time' => ['nullable', 'date_format:H:i', 'after:start_time'],
            'laboratory_id' => ['nullable', 'integer'],
            'venue' => ['nullable', 'string', 'max:255'],
            'remarks' => ['nullable', 'string'],
            'staff_ids' => ['sometimes', 'array'],
            'staff_ids.*' => ['integer', 'exists:staff,id', UserEligibility::staffRule(6, $existingStaffIds)],
        ];
    }

    public static function create(): array
    {
        return [
            'batch_module_id' => ['required', 'integer', 'exists:batch_module,id'],
            ...self::details('required'),
            'groups' => ['sometimes', 'array', 'min:1', 'max:10'],
            'groups.*' => ['required', 'array:group_name,class_date,start_time,end_time,venue,laboratory_id,staff_ids'],
            'groups.*.group_name' => ['required', 'string', 'max:255', 'distinct:ignore_case'],
            'groups.*.class_date' => self::date('required'),
            'groups.*.start_time' => ['required', 'date_format:H:i'],
            'groups.*.end_time' => ['required', 'date_format:H:i', 'after:groups.*.start_time'],
            'groups.*.venue' => ['nullable', 'string', 'max:255'],
            'groups.*.laboratory_id' => ['nullable', 'integer', 'min:1'],
            'groups.*.staff_ids' => ['sometimes', 'array', 'max:1'],
            'groups.*.staff_ids.*' => ['integer', 'distinct', 'exists:staff,id', UserEligibility::staffRule(6)],
        ];
    }

    public static function update(array $existingStaffIds): array
    {
        return self::details('sometimes', $existingStaffIds);
    }

    public static function createMessages(array $groups = []): array
    {
        $messages = [
            'groups.*.staff_ids.*.distinct' => 'Group :position: Choose a different lecturer.',
            'groups.*.staff_ids.max' => 'Group :position: Select only one lecturer.',
            'groups.*.staff_ids.*.exists' => 'Group :position: The selected lecturer is no longer available. Select another lecturer.',
            'groups.*.group_name.distinct' => 'Group :position: This group name is already used. Enter a different group name.',
            'groups.*.end_time.after' => 'Group :position: The end time must be later than the start time.',
        ];
        $specific = [];
        $assignments = [];
        foreach (array_values($groups) as $index => $group) {
            foreach (is_array($group['staff_ids'] ?? null) ? $group['staff_ids'] : [] as $staffIndex => $id) {
                if (is_int($id) || is_string($id)) $assignments[$id][] = [$index, $staffIndex];
            }
        }
        foreach ($assignments as $entries) {
            if (count($entries) < 2) continue;
            $numbers = array_values(array_unique(array_map(fn ($entry) => $entry[0] + 1, $entries)));
            $last = array_pop($numbers);
            $label = $numbers ? 'Groups '.implode(', ', $numbers).' and '.$last : 'Group '.$last;
            foreach ($entries as [$index, $staffIndex]) {
                $specific["groups.{$index}.staff_ids.{$staffIndex}.distinct"] = $label.': Choose different lecturers.';
            }
        }
        return $specific + $messages;
    }
}
