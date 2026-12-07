import LecturerDropdown from './LecturerDropdown'
import { selectedClassLecturers } from '../utils/classLecturers'

const getStaffName = (staff) =>
  [staff.title, staff.first_name, staff.last_name].filter(Boolean).join(' ') || `Staff ${staff.id}`

function LecturerPicker({ staffList, assignedStaff = [], selectedIds, onChange, disabled = false, idPrefix = 'lecturer' }) {
  const selectedStaff = selectedClassLecturers(staffList, assignedStaff, selectedIds)
  const selected = new Set(selectedIds.map(Number))

  return <div className="lecturer-field min-w-0 space-y-1.5">
    <label htmlFor={`${idPrefix}-select`} className="block text-sm font-medium">Lecturers</label>
    <LecturerDropdown id={`${idPrefix}-select`} staffList={staffList.filter((staff) => !selected.has(Number(staff.id)))}
      selectedIds={[]} disabled={disabled}
      onSelect={(id) => { if (id && !selected.has(id)) onChange([...selectedIds, id]) }} />
    <div aria-live="polite">
      {selectedStaff.length > 0 && <ul className="flex flex-wrap gap-2 pt-1">
        {selectedStaff.map((staff) => {
          const name = getStaffName(staff)
          return <li key={staff.id} className="flex min-w-0 max-w-full items-center gap-1 rounded-md border border-[#edb3c2] bg-[#ffe4ec] py-0.5 pl-2.5 pr-0.5 text-xs font-semibold text-[#7A0019]">
            <span className="truncate" title={name}>{name}</span>
            <button type="button" disabled={disabled} aria-label={`Remove ${name}`}
              onClick={() => onChange(selectedIds.filter((id) => Number(id) !== Number(staff.id)))}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[#a13e59] transition-colors hover:bg-[#f8cedc] hover:text-[#7A0019] focus-visible:outline-2 focus-visible:outline-[#7A0019] disabled:opacity-50">
              <svg aria-hidden="true" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m4 4 8 8M12 4l-8 8" strokeLinecap="round" /></svg>
            </button>
          </li>
        })}
      </ul>}
    </div>
  </div>
}

export default LecturerPicker
