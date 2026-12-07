import test from 'node:test'
import assert from 'node:assert/strict'
import { calendarPermissions, calendarMovePayload, calendarPayloadRange, emptyCalendarRange, calendarMoveError, sameCalendarSchedule } from './calendarEditing.js'

test('calendar actions respect existing role permissions', () => {
  for (const role of [1, 2]) assert.deepEqual(calendarPermissions({ role_id: role }), { create: true, manage: true, showDrafts: true })
  assert.deepEqual(calendarPermissions({ role_id: 5 }), { create: true, manage: false, showDrafts: true })
  assert.deepEqual(calendarPermissions({ role_id: 6 }), { create: false, manage: false, showDrafts: true })
  for (const role of [3, 4, 7]) assert.deepEqual(calendarPermissions({ role_id: role }), { create: false, manage: false, showDrafts: false })
})

test('week and month drops preserve class time and reject overnight moves', () => {
  const start = new Date('2026-10-13T12:00:00')
  const end = new Date('2026-10-13T14:00:00')
  const payload = calendarMovePayload({ start, end, allDay: false }, '41')
  assert.deepEqual(payload, { class_date: '2026-10-13', start_time: '12:00', end_time: '14:00', calendar_move: true, calendar_scope_id: 41 })
  assert.equal(calendarPayloadRange(payload).end.getTime() - calendarPayloadRange(payload).start.getTime(), 7200000)
  assert.equal(calendarMovePayload({ start, end: new Date('2026-10-14T01:00:00') }), null)
  const month = calendarMovePayload({ start, allDay: true, extendedProps: { startTime: '08:00', endTime: '10:00' } })
  assert.equal(month.start_time, '08:00')
  assert.equal(month.end_time, '10:00')
})

test('only empty slots permit drops; adjacent slots, self and holidays are allowed', () => {
  const range = calendarPayloadRange({ class_date: '2026-10-13', start_time: '09:00', end_time: '11:00' })
  const event = { id: '1', ...range, extendedProps: {} }
  assert.equal(emptyCalendarRange(range.start, range.end, [event]), false)
  assert.equal(emptyCalendarRange(range.start, range.end, [event], '1'), true)
  assert.equal(emptyCalendarRange(range.end, new Date('2026-10-13T12:00:00'), [event]), true)
  assert.equal(emptyCalendarRange(range.start, range.end, [{ ...event, extendedProps: { isHoliday: true } }]), true)
  assert.equal(emptyCalendarRange(range.end, range.start, []), false)
})

test('moves reject past times and finished classes using timetable time rather than browser time', () => {
  const now = Date.parse('2026-10-29T04:30:00Z')
  const item = { class_date: '2026-10-29', start_time: '10:30', end_time: '12:00', status: 'published' }
  const slot = { class_date: '2026-10-29', start_time: '10:15', end_time: '11:15' }
  assert.equal(calendarMoveError(slot, item, now), '')
  assert.match(calendarMoveError({ ...slot, start_time: '09:45' }, item, now), /future/)
  assert.match(calendarMoveError(slot, { ...item, end_time: '10:00' }, now), /not started/)
  assert.match(calendarMoveError(slot, { ...item, status: 'conducted' }, now), /not started/)
  assert.match(calendarMoveError(slot, { ...item, status: 'cancelled' }, now), /not started/)
  assert.equal(calendarMoveError(slot, { ...item, status: 'draft', class_date: '2000-01-01' }, now), 'Only classes that have not started can be moved.')
  assert.match(calendarMoveError({ ...slot, start_time: '09:45' }, { ...item, status: 'draft', class_date: '2000-01-01' }, now), /not started/)
  assert.match(calendarMoveError(null, item, now), /within one day/)
})

test('dropping a class at its original schedule is a no-op, including serialized local dates', () => {
  const slot = { class_date: '2026-10-29', start_time: '11:00', end_time: '12:00' }
  const item = { class_date: '2026-10-28T18:30:00.000000Z', start_time: '11:00:00', end_time: '12:00:00' }
  assert.equal(sameCalendarSchedule(slot, item), true)
  assert.equal(sameCalendarSchedule({ ...slot, start_time: '11:15' }, item), false)
  assert.equal(sameCalendarSchedule(null, item), false)
})

test('calendar drops include the original schedule and lab so stale clients cannot overwrite newer moves', () => {
  const payload = calendarMovePayload({ start: new Date('2098-06-11T11:00:00'), end: new Date('2098-06-11T12:00:00'), allDay: false,
    extendedProps: { class_date: '2098-06-09T18:30:00.000000Z', start_time: '09:00:00', end_time: '10:00:00', laboratoryId: 2 } })
  assert.deepEqual(payload.calendar_original, { class_date: '2098-06-10', start_time: '09:00', end_time: '10:00', laboratory_id: 2 })
})
