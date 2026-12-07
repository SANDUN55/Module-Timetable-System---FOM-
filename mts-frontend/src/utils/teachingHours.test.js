import test from 'node:test'
import assert from 'node:assert/strict'
import { teachingHoursParams, teachingHoursExportParams, teachingHours } from './teachingHours.js'

test('dashboard and exports preserve exactly the same applied filters', () => {
  const filters = { lecturer_id:'21', department_id:'5', programme:'DDES', from:'2026-01-01', to:'2026-10-31', academic_year:'2026', search:'Anatomy', module_id:'' }
  const dashboard = teachingHoursParams(filters,{view:'faculty'})
  const exported = teachingHoursExportParams(filters,'xlsx','individual')
  const {format,report,...actual} = exported
  assert.equal(format,'xlsx'); assert.equal(report,'individual'); assert.deepEqual(actual,dashboard)
  assert.equal(Object.hasOwn(actual,'module_id'),false)
})
test('individual exports require an explicitly selected lecturer', () => {
  assert.throws(() => teachingHoursExportParams({},'pdf','individual'), /Select a lecturer/)
  assert.throws(() => teachingHoursExportParams({},'csv','summary'), /Unsupported/)
})
test('integer minutes display consistently without changing stored precision', () => {
  assert.equal(teachingHours(90),'1.5')
  assert.equal(teachingHours(121),'2.02')
  assert.equal(teachingHours(),'0')
})
