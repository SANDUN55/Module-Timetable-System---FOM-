import StaffSelect from './StaffSelect'

export default function LecturerDropdown({ staffList, selectedIds, onSelect, disabled, loading = false, id }) {
  return <StaffSelect staffList={staffList} id={id} loading={loading} disabled={disabled || loading} value={selectedIds[0] ?? ''}
    aria-label="Lecturer" placeholder={loading ? 'Loading lecturers...' : 'Select lecturer'}
    onValueChange={(value) => onSelect(value === '' ? null : Number(value))} />
}
