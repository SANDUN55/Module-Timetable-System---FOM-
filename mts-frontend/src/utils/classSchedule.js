import { classTiming, timetableClassDate, timetableDate } from './publicClassSchedule.js'

export function isPastClassDate(value, now = Date.now()) {
  const day = timetableClassDate(value)
  return Boolean(day && day < timetableDate(now))
}

export function hasClassFinished(item, now = Date.now()) {
  if (!item) return false
  if (item.status === 'conducted' || isPastClassDate(item.class_date, now)) return true
  const { end } = classTiming(item)
  return end !== null && end <= now
}

export function isClassLocked(item, now = Date.now()) {
  return hasClassFinished(item, now) || hasClassStarted(item, now)
}

export function hasClassStarted(item, now = Date.now()) {
  if (!item) return false
  const { start } = classTiming(item)
  return isPastClassDate(item.class_date, now) || (start !== null && start <= now)
}
