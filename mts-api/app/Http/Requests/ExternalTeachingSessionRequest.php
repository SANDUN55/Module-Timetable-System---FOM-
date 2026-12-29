<?php
namespace App\Http\Requests;

use App\Support\{RolePolicy, UserEligibility};
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ExternalTeachingSessionRequest extends FormRequest
{
    public function authorize(): bool { return $this->user() && RolePolicy::can($this->user(), 'external-teaching.manage'); }
    public function rules(): array
    {
        $program = $this->input('degree_program_id');
        $existing = $this->route('id')
            ? app(\App\Services\ProgramAccess::class)->find($this->user(), (int) $this->route('id'))->allocations()->pluck('staff_id')->all()
            : [];
        return [
            'degree_program_id' => ['required', 'integer', Rule::exists('degree_programs', 'id')->where('is_active', true)->where('is_mbbs', false)],
            'program_module_id' => ['required', 'integer', Rule::exists('program_modules', 'id')->where('degree_program_id', $program)->where('is_active', true)],
            'program_batch_id' => ['required', 'integer', Rule::exists('program_batches', 'id')->where('degree_program_id', $program)->where('is_active', true)],
            'activity_type_id' => ['required', 'integer', Rule::exists('activity_types', 'id')->where('is_active', true)],
            'teaching_date' => ['required', 'date_format:Y-m-d'],
            'start_time' => ['required', 'date_format:H:i'], 'end_time' => ['required', 'date_format:H:i', 'after:start_time'],
            'break_minutes' => ['sometimes', 'integer', 'in:0'],
            'topic' => ['required', 'string', 'max:255'], 'venue' => ['nullable', 'string', 'max:255'],
            'remarks' => ['nullable', 'string', 'max:5000'],
            'allocations' => ['required', 'array', 'min:1', 'max:30'],
            'allocations.*.staff_id' => ['required', 'integer', 'distinct', UserEligibility::staffRule(RolePolicy::LECTURER, $existing)],
            'revision' => ['sometimes', 'integer', 'min:1'],
            'acknowledge_conflicts' => ['sometimes', 'boolean'], 'conflict_reason' => ['nullable', 'string', 'max:2000'],
        ];
    }
    public function messages(): array
    {
        return ['end_time.after' => 'End time must be later than start time. Overnight sessions are not supported.',
            'break_minutes.in' => 'Other programme teaching uses the full session duration, without a break deduction.',
            'program_module_id.exists' => 'Choose an active module from the selected programme.',
            'program_batch_id.exists' => 'Choose an active batch from the selected programme.'];
    }
}
