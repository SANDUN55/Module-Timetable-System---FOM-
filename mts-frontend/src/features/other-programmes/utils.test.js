import test from 'node:test'
import assert from 'node:assert/strict'
import { dateLabel, hours, sessionMinutes } from './utils.js'

test('duration preview uses the full session and rejects overnight or non-positive teaching', () => {
  assert.equal(sessionMinutes('09:00', '11:00'), 120)
  assert.equal(sessionMinutes('09:00', '11:30'), 150)
  assert.equal(sessionMinutes('23:30', '00:30'), null)
  assert.equal(sessionMinutes('09:00', '24:00'), null)
  assert.equal(sessionMinutes('10:00', '10:00'), null)
  assert.equal(sessionMinutes('11:00', '10:00'), null)
  assert.equal(sessionMinutes('', '10:00'), null)
  assert.equal(sessionMinutes('09:60', '11:00'), null)
})
test('credited minutes retain two decimal display precision without changing stored minutes', () => {
  assert.equal(hours(0), '0.00')
  assert.equal(hours(1), '0.02')
  assert.equal(hours(2), '0.03')
  assert.equal(hours(75), '1.25')
  assert.equal(hours(150), '2.50')
  assert.equal(dateLabel('2026-11-02T00:00:00.000000Z'), '2026/11/2')
})
