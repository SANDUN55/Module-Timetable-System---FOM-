export const statuses = ['draft', 'submitted', 'lecturer_verified', 'approved', 'rejected', 'cancelled']
export const label = (value = '') => value.replaceAll('_', ' ').replaceAll('-', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
export const staffName = (staff) => [staff?.title, staff?.first_name, staff?.last_name].filter(Boolean).join(' ')
export const hours = (minutes = 0) => {
  const rounded = Math.round(Number(minutes) * 100 / 60)
  return `${Math.floor(rounded / 100)}.${String(rounded % 100).padStart(2, '0')}`
}
export const dateLabel = (date) => date ? date.slice(0, 10).split('-').map(Number).join('/') : '—'
export const params = (values) => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== '' && value != null))
export function sessionMinutes(start, end) {
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return null
  const parse = (value) => { const [hour, minute] = value.split(':').map(Number); return hour < 24 && minute < 60 ? hour * 60 + minute : NaN }
  const total = parse(end) - parse(start)
  return Number.isInteger(total) && total > 0 ? total : null
}
