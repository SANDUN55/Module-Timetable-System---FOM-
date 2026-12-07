import { classTime, dateKey } from './timetable.js'

const formatters = new Map()
const formatter = (timeZone) => {
  if (!formatters.has(timeZone)) formatters.set(timeZone, new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }))
  return formatters.get(timeZone)
}

const partsAt = (timestamp, timeZone) => Object.fromEntries(formatter(timeZone).formatToParts(timestamp).map(({ type, value }) => [type, value]))

export function timetableDate(timestamp, timeZone = 'Asia/Colombo') {
  const parts = partsAt(timestamp, timeZone)
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function timetableClassDate(value, timeZone = 'Asia/Colombo') {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? timetableDate(value.getTime(), timeZone) : ''
  // Eloquent serializes local midnight as a UTC instant, which may be the previous date.
  if (typeof value === 'string' && /T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    const timestamp = Date.parse(value)
    return Number.isFinite(timestamp) ? timetableDate(timestamp, timeZone) : ''
  }
  return dateKey(value)
}

function classTimestamp(date, time, timeZone) {
  const key = timetableClassDate(date, timeZone)
  const normalized = classTime(time)
  if (!key || !normalized) return null
  const [year, month, day] = key.split('-').map(Number)
  const [hour, minute] = normalized.split(':').map(Number)
  const second = Number(String(time).match(/^\d{1,2}:\d{2}:(\d{2})/)?.[1] || 0)
  if (second > 59) return null
  const localTimestamp = Date.UTC(year, month - 1, day, hour, minute, second)
  let timestamp = localTimestamp
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parts = partsAt(timestamp, timeZone)
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second))
    timestamp = localTimestamp - (represented - timestamp)
  }
  return timestamp
}

export function classTiming(item, timeZone = 'Asia/Colombo') {
  return { start: classTimestamp(item.class_date, item.start_time, timeZone), end: classTimestamp(item.class_date, item.end_time, timeZone) }
}

export function classCountdown(timing, now, status) {
  if (status === 'conducted') return { state: 'finished', label: 'Completed', clock: null }
  if (timing.start === null) return { state: 'unknown', label: 'Time to be announced', clock: null }
  if (timing.end !== null && timing.end > timing.start && now >= timing.end) return { state: 'finished', label: 'Finished', clock: null }
  const started = now >= timing.start
  const endKnown = timing.end !== null && timing.end > timing.start
  if (started && !endKnown) return { state: 'started', label: 'Started', clock: null }
  const seconds = Math.max(0, Math.ceil(((started ? timing.end : timing.start) - now) / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60
  return {
    state: started ? 'live' : 'scheduled', label: started ? 'Ends in' : 'Starts in',
    clock: [hours, minutes, remainder].map((value) => String(value).padStart(2, '0')).join(':'),
  }
}
