export function selectedClassLecturers(eligibleStaff, assignedStaff, selectedIds) {
  const people = new Map()
  for (const person of [...assignedStaff, ...eligibleStaff]) people.set(String(person.id), person)
  return [...new Set(selectedIds.map(String))].map((id) => people.get(id)).filter(Boolean)
}
