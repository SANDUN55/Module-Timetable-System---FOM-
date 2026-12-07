import StaffSelect from './StaffSelect'

export default function LecturerDropdown({ staffList, selectedIds, onSelect, disabled, id }) {
  return <StaffSelect staffList={staffList} id={id} disabled={disabled} value={selectedIds[0] ?? ''}
    aria-label="Lecturer" placeholder="Select lecturer"
    onValueChange={(value) => onSelect(value === '' ? null : Number(value))} />
}
