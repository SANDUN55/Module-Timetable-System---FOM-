import test from 'node:test'
import assert from 'node:assert/strict'
import { hasClassFinished, hasClassStarted, isClassLocked, isPastClassDate } from './classSchedule.js'

const now = Date.parse('2026-10-29T04:30:00Z') // 10:00 in Sri Lanka.
const lesson = (changes = {}) => ({ status: 'published', class_date: '2026-10-29', start_time: '09:00', end_time: '10:00', ...changes })

test('past dates use timetable midnight, including serialized Eloquent dates', () => {
  const midnight = Date.parse('2026-10-28T18:30:00Z')
  assert.equal(isPastClassDate('2026-10-28', midnight), true)
  assert.equal(isPastClassDate('2026-10-29', midnight), false)
  assert.equal(isPastClassDate('2026-10-30', midnight), false)
  assert.equal(isPastClassDate('2026-10-28T18:30:00.000000Z', midnight), false)
  assert.equal(isPastClassDate('', midnight), false)
})

test('classes finish at their end time independently from their editing lock', () => {
  assert.equal(hasClassFinished(lesson(), now - 1), false)
  assert.equal(hasClassFinished(lesson(), now), true)
  assert.equal(hasClassFinished(lesson(), now + 1), true)
  assert.equal(hasClassFinished(lesson({ end_time: '11:00' }), now), false)
  assert.equal(hasClassFinished(lesson({ class_date: '2026-10-30' }), now), false)
  assert.equal(hasClassFinished(lesson({ end_time: '10:00:30' }), now + 29999), false)
  assert.equal(hasClassFinished(lesson({ end_time: '10:00:30' }), now + 30000), true)
})

test('past days and conducted classes are finished even without a complete schedule', () => {
  assert.equal(hasClassFinished(lesson({ class_date: '2026-10-28', end_time: null }), now), true)
  assert.equal(hasClassFinished(lesson({ status: 'conducted', class_date: '2026-10-30' }), now), true)
  assert.equal(hasClassFinished(lesson({ class_date: null, end_time: null }), now), false)
  assert.equal(hasClassFinished(lesson({ end_time: null }), now), false)
  assert.equal(hasClassFinished(null, now), false)
})

test('all classes including drafts lock after their start', () => {
  for (const class_date of ['2026-10-28', '2026-10-29']) {
    const draft = lesson({ class_date, status: 'draft' })
    assert.equal(hasClassFinished(draft, now), true)
    assert.equal(isClassLocked(draft, now), true)
    for (const status of ['scheduled', 'published', 'conducted', 'postponed', 'cancelled']) {
      assert.equal(isClassLocked({ ...draft, status }, now), true)
    }
  }
  assert.equal(isClassLocked(null, now), false)
})

test('editing locks exactly at start time, including seconds and drafts', () => {
  for (const status of ['draft', 'scheduled', 'published']) {
    const item = lesson({ status, start_time: '10:00:30', end_time: '11:00' })
    assert.equal(hasClassStarted(item, now + 29999), false)
    assert.equal(isClassLocked(item, now + 29999), false)
    assert.equal(isClassLocked(item, now + 30000), true)
    assert.equal(isClassLocked(item, now + 30001), true)
    assert.equal(hasClassFinished(item, now + 30001), false)
  }
})
