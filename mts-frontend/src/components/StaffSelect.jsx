import Select from './ui/Select'

export default function StaffSelect({ staffList, placeholder = 'Select staff member', retainedStaff = null, isOptionDisabled = () => false, optionSuffix = () => '', ...props }) {
  const historical = retainedStaff && !staffList.some((person) => Number(person.id) === Number(retainedStaff.id)) ? retainedStaff : null
  const groups = new Map()
  const sorted = [...staffList].sort((a, b) =>
    (a.department?.name || 'Unassigned department').localeCompare(b.department?.name || 'Unassigned department')
    || [a.last_name, a.first_name].filter(Boolean).join(' ').localeCompare([b.last_name, b.first_name].filter(Boolean).join(' ')))
  for (const staff of sorted) {
    const department = staff.department?.name || 'Unassigned department'
    if (!groups.has(department)) groups.set(department, [])
    groups.get(department).push(staff)
  }
  return <Select {...props} pageSize={25} searchPlaceholder="Search name, designation or department...">
    <option value="">{placeholder}</option>
    {historical && <option value={historical.id} disabled>{[historical.title, historical.first_name, historical.last_name].filter(Boolean).join(' ')} (historical assignment)</option>}
    {[...groups].map(([department, people]) => <optgroup key={department} label={department}>
      {people.map((staff) => <option key={staff.id} value={staff.id} disabled={isOptionDisabled(staff)}>
        {[staff.title, staff.first_name, staff.last_name].filter(Boolean).join(' ')}{staff.designation ? ` - ${staff.designation}` : ''}{optionSuffix(staff)}
      </option>)}
    </optgroup>)}
  </Select>
}
