import { getRoleId } from './auth.js'
import { classTime, dateKey } from './timetable.js'
import { classTiming, timetableClassDate } from './publicClassSchedule.js'
import { isClassLocked } from './classSchedule.js'

export function calendarPermissions(user) {
  const role = getRoleId(user)
  return { create: [1, 2, 5].includes(role), manage: [1, 2].includes(role), showDrafts: [1, 2, 5, 6].includes(role) }
}

const localTime = (date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`

export function calendarMovePayload(event, scopeId = '') {
  if (!(event.start instanceof Date) || !Number.isFinite(event.start.getTime())) return null
  const day = dateKey(event.start)
  let start = localTime(event.start)
  let end
  if (event.allDay) {
    start = classTime(event.extendedProps?.startTime)
    end = classTime(event.extendedProps?.endTime)
  } else {
    if (!(event.end instanceof Date) || dateKey(event.end) !== day) return null
    end = localTime(event.end)
  }
  if (!start || !end || end <= start) return null
  const original = event.extendedProps || {}
  const originalDay = timetableClassDate(original.class_date)
  const originalStart = classTime(original.start_time ?? original.startTime)
  const originalEnd = classTime(original.end_time ?? original.endTime)
  return { class_date: day, start_time: start, end_time: end, calendar_move: true, calendar_scope_id: scopeId ? Number(scopeId) : null,
    ...(originalDay && originalStart && originalEnd ? { calendar_original: {
      class_date: originalDay, start_time: originalStart, end_time: originalEnd,
      laboratory_id: original.laboratoryId ? Number(original.laboratoryId) : null,
    } } : {}),
  }
}

export function emptyCalendarRange(start, end, events, ignoreId) {
  if (!start || !end || Number(end) <= Number(start)) return false
  return !events.some((event) => {
    if (event.extendedProps?.isHoliday || String(event.id) === String(ignoreId)) return false
    if (!event.start || !event.end) return false
    return Number(start) < Number(event.end) && Number(end) > Number(event.start)
  })
}

export function calendarPayloadRange(payload) {
  if (!payload) return null
  return { start: new Date(`${payload.class_date}T${payload.start_time}:00`), end: new Date(`${payload.class_date}T${payload.end_time}:00`) }
}

export function calendarMoveError(payload, item, now = Date.now()) {
  if (isClassLocked(item, now) || ['cancelled', 'postponed'].includes(item?.status)) return 'Only classes that have not started can be moved.'
  if (!payload) return 'Choose a time slot within one day.'
  const { start, end } = classTiming(payload)
  if (start === null || end === null || end <= start) return 'Choose a valid time slot within one day.'
  if (start < now) return 'Choose a future time for this class.'
  return ''
}

export function sameCalendarSchedule(payload, item) {
  return Boolean(payload && timetableClassDate(item.class_date) === payload.class_date
    && classTime(item.start_time ?? item.startTime) === payload.start_time
    && classTime(item.end_time ?? item.endTime) === payload.end_time)
}
