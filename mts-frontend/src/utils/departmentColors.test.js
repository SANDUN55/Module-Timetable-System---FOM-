import test from 'node:test'
import assert from 'node:assert/strict'
import { DEPARTMENT_PALETTE, departmentColor, departmentTheme, departmentStyle, calendarDepartmentColors } from './departmentColors.js'

test('all 19 supplied division colors resolve through public and authenticated conveners', () => {
  assert.equal(Object.keys(DEPARTMENT_PALETTE).length, 19)
  for (const [id, entry] of Object.entries(DEPARTMENT_PALETTE)) {
    const department = { directory_source_id: Number(id), name: entry.name }
    assert.equal(departmentColor({ convener_department: department }), entry.color)
    assert.equal(departmentColor({ batch_module: { chair: { department } } }), entry.color)
    const event = calendarDepartmentColors({ batch_module: { chair: { department } } })
    assert.equal(event.backgroundColor, departmentTheme(entry.color).surface)
    assert.equal(event.borderColor, entry.color)
    assert.equal(event.textColor, '#111827')
  }
})

test('colors follow the selected convener rather than batch, lecturer, or local department ID', () => {
  const item = { batch: { id: 4 }, chair: { department: { id: 1, directory_source_id: 4, name: 'Department of Disability Studies' } }, staff: [{ department: { directory_source_id: 1 } }] }
  assert.equal(departmentColor(item), '#673AB7')
  assert.equal(departmentColor({ ...item, chair: { department: { id: 4, name: 'Physiology' } } }), '#72FFFF')
  assert.equal(departmentColor({ convener_department: { directory_source_id: 52, name: 'Department of Anatomy' } }), '#F875AA')
  assert.equal(departmentColor({ convener_department: { name: 'Department of Obstetrics and Gynaecology' } }), '#CDDC39')
  assert.equal(departmentColor({ chair: { department: { name: 'Microbiology' } } }), '#009688')
  assert.equal(departmentColor({ staff: [{ department: { directory_source_id: 1 } }] }), null)
})

test('unknown departments keep the default theme and unsafe colors are rejected', () => {
  assert.equal(departmentColor({ chair: { department: { id: 1, name: 'Unknown division' } } }), null)
  assert.equal(departmentColor({}), null)
  assert.equal(departmentTheme('url(example)'), null)
  assert.equal(departmentStyle('#fff'), undefined)
  assert.equal(calendarDepartmentColors({}), null)
})

test('department cards use light pastel fills and dark text while keeping the original accent', () => {
  assert.equal(departmentTheme('#FFEB3B').text, '#111827')
  assert.equal(departmentTheme('#009688').text, '#111827')
  assert.equal(departmentTheme('#673AB7').text, '#111827')
  assert.equal(departmentTheme('#673AB7').surface, '#D1C4E9')
  assert.equal(departmentTheme('#FFEB3B').surface, '#FFF9C4')
  assert.equal(departmentStyle('#f875aa')['--department-color'], '#F875AA')
})
