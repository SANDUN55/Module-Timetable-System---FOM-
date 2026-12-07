import assert from 'node:assert/strict'
import test from 'node:test'
import { classCountdown, classTiming, timetableClassDate, timetableDate } from './publicClassSchedule.js'

test('today follows Sri Lanka midnight rather than the browser or UTC day', () => {
  assert.equal(timetableDate(Date.parse('2026-10-12T18:29:59Z')), '2026-10-12')
  assert.equal(timetableDate(Date.parse('2026-10-12T18:30:00Z')), '2026-10-13')
})

test('class times are interpreted in the timetable timezone', () => {
  const timing = classTiming({ class_date: '2026-10-13', start_time: '09:00:00', end_time: '10:00:00' })
  assert.equal(timing.start, Date.parse('2026-10-13T03:30:00Z'))
  assert.equal(timing.end, Date.parse('2026-10-13T04:30:00Z'))
})

test('countdown changes from starts-in to ends-in to finished at exact boundaries', () => {
  const timing = classTiming({ class_date: '2026-10-13', start_time: '09:00', end_time: '10:00' })
  assert.deepEqual(classCountdown(timing, timing.start - 90_000), { state: 'scheduled', label: 'Starts in', clock: '00:01:30' })
  assert.deepEqual(classCountdown(timing, timing.start), { state: 'live', label: 'Ends in', clock: '01:00:00' })
  assert.deepEqual(classCountdown(timing, timing.end - 1), { state: 'live', label: 'Ends in', clock: '00:00:01' })
  assert.deepEqual(classCountdown(timing, timing.end), { state: 'finished', label: 'Finished', clock: null })
})

test('completed and missing-time classes show truthful states', () => {
  const timing = classTiming({ class_date: '2026-10-13', start_time: '09:00', end_time: null })
  assert.deepEqual(classCountdown(timing, timing.start, 'conducted'), { state: 'finished', label: 'Completed', clock: null })
  assert.deepEqual(classCountdown(timing, timing.start), { state: 'started', label: 'Started', clock: null })
  const unknown = classTiming({ class_date: '2026-10-13', start_time: null, end_time: null })
  assert.deepEqual(classCountdown(unknown, Date.now()), { state: 'unknown', label: 'Time to be announced', clock: null })
})

test('UTC-serialized class dates retain their Sri Lanka calendar day and local class times', () => {
  assert.equal(timetableClassDate('2026-10-12T18:30:00.000000Z'), '2026-10-13')
  assert.equal(timetableClassDate('2026-10-13'), '2026-10-13')
  assert.equal(timetableClassDate('2026-10-13T00:00:00+05:30'), '2026-10-13')
  const timing = classTiming({ class_date: '2026-10-12T18:30:00.000000Z', start_time: '13:26:00', end_time: '14:26:00' })
  assert.equal(timing.start, Date.parse('2026-10-13T13:26:00+05:30'))
  assert.equal(timing.end, Date.parse('2026-10-13T14:26:00+05:30'))
})
