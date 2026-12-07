export function dateKey(value) {
  if (!value) return ''
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return ''
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
  }
  return String(value).match(/^\d{4}-\d{2}-\d{2}/)?.[0] || ''
}

export function classTime(value) {
  const match = String(value || '').match(/(\d{1,2}):(\d{2})/)
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return ''
  return `${match[1].padStart(2, '0')}:${match[2]}`
}

export function formatClassDate(value, long = false) {
  const key = dateKey(value)
  const date = new Date(`${key}T12:00:00`)
  if (!key || Number.isNaN(date.getTime())) return 'Date to be announced'
  return date.toLocaleDateString('en-GB', { weekday: long ? 'long' : 'short', day: 'numeric', month: long ? 'long' : 'short', ...(long ? { year: 'numeric' } : {}) })
}

export function batchLabel(batch) {
  return batch?.code || (batch?.batch_number ? `Batch ${batch.batch_number}` : 'Batch')
}

export function lecturerNames(staff) {
  const members = Array.isArray(staff) ? staff : staff ? [staff] : []
  return members.map((member) => [member?.title, member?.first_name, member?.last_name].filter(Boolean).join(' ').trim() || member?.name || '').filter(Boolean)
}
