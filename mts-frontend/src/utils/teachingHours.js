export const emptyHoursFilters = Object.freeze({ period: 'month', lecturer_id: '', department_id: '', batch_id: '', phase_id: '', strand_id: '', module_id: '', academic_year: '', programme: '', from: '', to: '', search: '' })
export function teachingHoursParams(filters, extra = {}) {
  return Object.fromEntries(Object.entries({ ...filters, ...extra }).filter(([,value]) => value !== '' && value != null))
}
export function teachingHoursExportParams(filters, format, report) {
  if (!['pdf','xlsx'].includes(format)) throw new Error('Unsupported report format.')
  if (report === 'individual' && !filters.lecturer_id) throw new Error('Select a lecturer for an individual report.')
  return teachingHoursParams(filters, { format, report, view: 'faculty' })
}
export const teachingHours = (minutes = 0) => (Number(minutes) / 60).toLocaleString('en-GB', { maximumFractionDigits: 2 })
