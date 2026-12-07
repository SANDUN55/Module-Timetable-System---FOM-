import assert from 'node:assert/strict'
import test from 'node:test'
import { dashboardClassLabel, dashboardProfile, dashboardRequests, dashboardSummary } from './dashboard.js'

const now = Date.parse('2026-10-12T19:00:00Z') // 00:30 in Sri Lanka on 13 October.
const assignment = { id: 11, batch: { batch_number: 33 }, module: { name: 'Anatomy', code: 'AN' } }
const item = (id, fields) => ({ id, class_date: '2026-10-13', start_time: '09:00', end_time: '10:00', status: 'published', batch_module: assignment, ...fields })
const data = { timezone: 'Asia/Colombo',
  batches: [{ is_active: true }, { is_active: false }], modules: [assignment],
  classes: [
    item(1, { start_time: '00:10', end_time: '00:20', can_report_attendance: true, attendance_report: null }),
    item(2, { can_report_attendance: true, attendance_report: { was_held: false } }),
    item(3, { status: 'draft' }), item(4, { status: 'scheduled' }),
    item(5, { class_date: '2026-10-14' }), item(6, { status: 'postponed' }),
  ],
}

test('each role uses only the endpoints currently allowed by the server', () => {
  for (const role of [null]) assert.deepEqual(dashboardRequests(role), [['public', '/public/home']])
  for (const role of [1, 2, 3, 4, 5, 6, 7]) assert.deepEqual(dashboardRequests(role).map(([, path]) => path), ['/classes', '/batch-modules', '/batches'])
})

test('role shortcuts do not expose unauthorized workflows', () => {
  for (const role of [1]) assert.ok(dashboardProfile(role).actions.some((action) => action.path === '/staff/create'))
  for (const role of [2, 3, 4, 5, 6, 7]) assert.ok(dashboardProfile(role).actions.every((action) => action.path !== '/staff/create'))
  assert.equal(dashboardProfile(3).kind, 'dean')
  assert.ok(dashboardProfile(3).actions.some((action) => action.path === '/lecture-hours'))
  assert.ok(dashboardProfile(3).actions.every((action) => !['/users','/staff/create','/classes/create'].includes(action.path)))
  assert.equal(dashboardProfile(5).primary.path, '/classes/create')
  assert.equal(dashboardProfile(6).primary.path, '/timetable')
  assert.equal(dashboardProfile(7).primary.path, '/my-classes')
  assert.ok(dashboardProfile(7).actions.every((action) => !['/classes', '/classes/create', '/users'].includes(action.path)))
})

test('lecturer summaries include assigned drafts and scheduled classes using Sri Lanka time', () => {
  const lecturer = dashboardSummary(data, 6, now)
  assert.equal(lecturer.today, '2026-10-13')
  assert.deepEqual(lecturer.todayClasses.map((entry) => entry.id), [1, 2, 3, 4])
  assert.deepEqual(lecturer.upcoming.map((entry) => entry.id), [2, 3, 4, 5])
  assert.equal(lecturer.week[0].count, 4)
  assert.equal(lecturer.week[1].count, 1)
  assert.equal(lecturer.next.id, 2)
  const admin = dashboardSummary(data, 1, now)
  assert.equal(admin.todayClasses.length, 3)
  assert.equal(admin.metrics[0].value, 1)
  assert.equal(admin.drafts.length, 1)
  for (const role of [3, 4, 7]) {
    const summary = dashboardSummary(data, role, now)
    assert.deepEqual(summary.todayClasses.map((entry) => entry.id), [1, 2])
    assert.deepEqual(summary.upcoming.map((entry) => entry.id), [2, 5])
  }
})

test('representative queue uses server eligibility and does not mistake a not-held report for an unconfirmed class', () => {
  const summary = dashboardSummary(data, 7, now)
  assert.deepEqual(summary.pendingReports.map((entry) => entry.id), [1])
  assert.equal(summary.metrics.find((metric) => metric.label === 'Confirmed classes').value, 1)
})

test('failed data is displayed as unavailable rather than a false zero', () => {
  const missing = dashboardSummary({ classes: null, modules: null, batches: null }, 5, now)
  assert.ok(missing.metrics.every((metric) => metric.value === null))
})

test('class labels support both public and authenticated relationship shapes', () => {
  assert.equal(dashboardClassLabel(item(1, {})).module, 'Anatomy')
  const camelCase = { start_time: '09:30:00', batchModule: assignment }
  assert.deepEqual(dashboardClassLabel(camelCase), { title: 'Anatomy', module: 'Anatomy', batch: 'Batch 33', time: '09:30' })
})

test('representative classes serialized at UTC midnight resolve to today in Sri Lanka', () => {
  const localNow = Date.parse('2026-10-13T11:36:00+05:30')
  const assigned = {
    ...data,
    classes: [
      item(149, { class_date: '2026-10-12T18:30:00.000000Z', start_time: '13:26:00', end_time: '14:26:00' }),
      item(150, { class_date: '2026-10-12T18:30:00.000000Z', start_time: '11:32:00', end_time: '12:00:00' }),
    ],
  }
  const summary = dashboardSummary(assigned, 7, localNow)
  assert.equal(summary.todayClasses.length, 2)
  assert.equal(summary.metrics.find((metric) => metric.label === "Today's classes").value, 2)
  assert.equal(summary.next.id, 150)
  assert.equal(summary.next.class_date, '2026-10-13')
  assert.deepEqual(summary.upcoming.map((entry) => entry.id), [149])
  assert.equal(summary.week[0].count, 2)
  assert.equal(assigned.classes[0].class_date, '2026-10-12T18:30:00.000000Z')
})
