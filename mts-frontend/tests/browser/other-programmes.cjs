const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createBrowser, artifactDirectory, pause } = require('./support/browser.cjs')

const programmes = [{ id: 1, code: 'MBBS', name: 'MBBS', is_mbbs: true, is_active: true, allocation_rule: 'shared' }, { id: 2, code: 'DDES', name: 'DDES', is_mbbs: false, is_active: true, allocation_rule: 'shared' }, { id: 3, code: 'FUTURE', name: 'Future degree', is_mbbs: false, is_active: true, allocation_rule: 'shared' }]
const modules = [{ id: 1, degree_program_id: 2, module_code: 'DD101', module_name: 'Foundations of clinical care', is_active: true }, { id: 2, degree_program_id: 3, module_code: 'FT101', module_name: 'Future degree module', is_active: true }]
const batches = [{ id: 1, degree_program_id: 2, batch_code: 'DD26', academic_year: '2026/2027', is_active: true }, { id: 2, degree_program_id: 3, batch_code: 'FT26', academic_year: '2026/2027', is_active: true }]
const staff = [{ id: 11, title: 'Dr.', first_name: 'Amina', last_name: 'Perera', staff_code: 'STAFF11', department_id: 1, department: { id: 1, name: 'Clinical Medicine' } }, { id: 12, title: 'Dr.', first_name: 'Bimal', last_name: 'Silva', staff_code: 'STAFF12', department_id: 1, department: { id: 1, name: 'Clinical Medicine' } }]
const activities = [{ id: 1, name: 'Lecture' }, { id: 2, name: 'Practical' }]
let roleId = 1, ownStaff = 11
const caps = () => ({ view: true, catalog_manage: roleId === 1, assign: roleId === 1, create: [1, 5].includes(roleId), approve: [1, 4].includes(roleId), verify: roleId === 6, manager_program_ids: roleId === 5 ? [2] : [], coordinator_program_ids: roleId === 4 ? [2] : [] })
const user = () => { const role = { id: roleId, canonical_id: roleId, name: ({ 1: 'Super Admin', 4: 'Module Chair', 5: 'Timetable Manager', 6: 'Lecturer' })[roleId] }; return { id: roleId === 6 ? ownStaff : roleId, name: 'Programme Preview', role, roles: [role], active_role: role, staff: roleId === 6 ? staff.find(s => s.id === ownStaff) : null, permissions: [], other_programmes: caps() } }
let records = [], history = [], mutations = []
function resource(record) {
  const canManage = [1, 5].includes(roleId), canApprove = [1, 4].includes(roleId)
  return { ...record, program: programmes.find(p => p.id === Number(record.degree_program_id)), module: modules.find(m => m.id === Number(record.program_module_id)), batch: batches.find(b => b.id === Number(record.program_batch_id)), activity_type: activities.find(a => a.id === Number(record.activity_type_id)),
    allocations: record.allocations.map((a, i) => { const person = staff.find(s => s.id === Number(a.staff_id)); return { ...a, id: i + 1, staff: person, lecturer_name: [person.title, person.first_name, person.last_name].join(' '), department: person.department.name, verification_status: a.verification_status || 'pending' } }),
    actions: { edit: canManage && record.status === 'draft', submit: canManage && record.status === 'draft', verify: roleId === 6 && record.status === 'submitted' && record.allocations.some(a => a.staff_id === ownStaff && a.verification_status !== 'verified'), approve: canApprove && record.status === 'lecturer_verified', reject: canApprove && ['submitted', 'lecturer_verified'].includes(record.status), correct: canManage && record.status === 'approved', cancel: canManage || canApprove, return_to_draft: canManage && record.status === 'submitted', delete: canManage && record.status === 'draft' } }
}
function report() {
  const total = records.filter(r => r.status === 'approved').reduce((sum, r) => sum + r.allocations.filter(a => roleId !== 6 || a.staff_id === ownStaff).reduce((s, a) => s + a.credited_minutes, 0), 0)
  const lecturers = staff.filter(s => roleId !== 6 || s.id === ownStaff).map(s => ({ id: s.id, name: `${s.title} ${s.first_name} ${s.last_name}`, department: s.department.name, department_id: 1, held_minutes: total / (roleId === 6 ? 1 : 2), total_minutes: total / (roleId === 6 ? 1 : 2), programme_minutes: { MBBS: 0, DDES: total / (roleId === 6 ? 1 : 2), FUTURE: 0 } }))
  return { from: '2026-11-01', to: '2026-11-30', summary: { held_minutes: total, mbbs_minutes: 0, external_minutes: total }, total_lecturers: lecturers.length, programme_columns: ['MBBS', 'DDES', 'FUTURE'], programme_totals: { MBBS: 0, DDES: total, FUTURE: 0 }, lecturers, lecturer_options: lecturers, departments: [{ id: 1, name: 'Clinical Medicine', minutes: total }], months: [{ month: '2026-11', held_minutes: total }], status_counts: { approved: records.filter(r => r.status === 'approved').length }, pagination: { current_page: 1, last_page: 1, total: lecturers.length } }
}
async function run() {
  const browser = await createBrowser({ port: 4213, debugPort: 9313 })
  const { socket, send, evaluate, until } = browser
  const errors = []
  socket.addEventListener('message', async ({ data }) => {
    const event = JSON.parse(data)
    if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text)
    if (event.method !== 'Fetch.requestPaused') return
    const { request, requestId } = event.params
    try {
      const url = new URL(request.url), route = url.pathname.replace('/api', '')
      let response = { success: true, data: [] }, code = request.method === 'OPTIONS' ? 204 : 200
      if (request.method !== 'GET' && request.method !== 'OPTIONS') mutations.push({ route, method: request.method, payload: request.postData ? JSON.parse(request.postData) : {} })
      if (route === '/auth/me') response.data = user()
      else if (route === '/other-programmes/options') response.data = { programmes, modules, batches, activity_types: activities, lecturers: staff, departments: [{ id: 1, name: 'Clinical Medicine' }], capabilities: caps() }
      else if (route === '/staff-options') { response.data = staff; response.has_more = false }
      else if (route === '/program-assignments/options') response = { data: [{ id: 5, name: 'Programme manager', username: 'manager', roles: [{ id: 5, name: 'Timetable Manager', canonical_id: 5 }] }], current_page: 1, last_page: 1, total: 1 }
      else if (route === '/program-assignments') response = { data: [], current_page: 1, last_page: 1, total: 0 }
      else if (route === '/other-programmes/overview') response.data = { total_programmes: 2, total_sessions: records.length, approved_minutes: report().summary.held_minutes, status_counts: report().status_counts, recent_activity: [], capabilities: caps() }
      else if (['/degree-programs', '/program-modules', '/program-batches'].includes(route)) {
        const rows = route === '/degree-programs' ? programmes : route === '/program-modules' ? modules.map(m => ({ ...m, program: programmes.find(p => p.id === m.degree_program_id) })) : batches.map(b => ({ ...b, program: programmes.find(p => p.id === b.degree_program_id) }))
        response = { data: rows, current_page: 1, last_page: 1, total: rows.length }
      } else if (route === '/external-teaching-sessions' && request.method === 'POST') {
        const payload = JSON.parse(request.postData)
        const record = { ...payload, allocations: payload.allocations.map(a => ({ ...a, credited_minutes: 150 })), id: 99, break_minutes: 0, duration_minutes: 150, revision: 1, status: 'draft', allocation_rule: 'full_per_lecturer', created_at: '2026-11-09T09:00:00Z' }
        records.push(record); response.data = resource(record); code = 201
      } else if (route === '/external-teaching-sessions') {
        let rows = records
        if (url.searchParams.get('queue') === 'verification') rows = rows.filter(r => r.status === 'submitted')
        if (url.searchParams.get('queue') === 'approval') rows = rows.filter(r => ['submitted', 'lecturer_verified'].includes(r.status))
        response = { data: rows.map(resource), meta: { current_page: 1, last_page: 1, total: rows.length } }
      } else if (route.startsWith('/external-teaching-sessions/')) {
        const [, , id, action] = route.split('/'), record = records.find(r => r.id === Number(id))
        assert(record, 'Unknown session')
        if (request.method === 'POST') {
          if (action === 'submit') record.status = 'submitted'
          if (action === 'verify') { record.allocations.find(a => a.staff_id === ownStaff).verification_status = 'verified'; if (record.allocations.every(a => a.verification_status === 'verified')) record.status = 'lecturer_verified' }
          if (action === 'approve') record.status = 'approved'
          history.unshift({ id: history.length + 1, action, new_status: record.status, revision: 1, actor: { name: user().name }, created_at: '2026-11-09T09:00:00Z' })
        }
        response = { data: resource(record), history }
      } else if (route === '/teaching-hours/combined') response.data = report()
      else if (route === '/lecturer-hours') {
        const combined = report()
        response.data = { ...combined, summary: Object.fromEntries(['held', 'not_held', 'pending', 'disputed', 'upcoming'].flatMap(state => [[`${state}_minutes`, state === 'held' ? 90 + combined.summary.external_minutes : 0], [`${state}_classes`, state === 'held' ? 2 : 0]])),
          programme_totals: { MBBS: 90, DDES: combined.summary.external_minutes }, modules: [], sessions: [], session_count: 0, months: [{ month: '2026-11', label: 'Nov', held_minutes: 90 + combined.summary.external_minutes }] }
      }
      else if (route === '/reschedule-request-notifications') response.data = { count: 0, unread_count: 0, latest_id: 0, requests: [] }
      await send('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }], body: code === 204 ? undefined : Buffer.from(JSON.stringify(response)).toString('base64') })
    } catch (error) { errors.push(error.stack || error.message); await send('Fetch.failRequest', { requestId, errorReason: 'Failed' }) }
  })
  const navigate = async (route) => { await send('Page.navigate', { url: 'http://127.0.0.1:4213' + route }); await until('Boolean(document.querySelector(".programme-page-heading"))') }
  const field = async (text, value) => {
    await evaluate(`(() => { const labels=[...document.querySelectorAll('.programme-field > label')]; const label=labels.find(el=>[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim()===${JSON.stringify(text)}); const el=label?.querySelector('input,textarea,select'); if(!el)throw Error('Missing field '+${JSON.stringify(text)}); Object.getOwnPropertyDescriptor(el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`)
    await pause(60)
  }
  const click = async (text, scope = 'main') => {
    await evaluate(`(() => { const button=[...document.querySelectorAll(${JSON.stringify(scope + ' button')})].find(b=>b.getClientRects().length&&b.textContent.trim()===${JSON.stringify(text)});if(!button)throw Error('Missing button '+${JSON.stringify(text)});button.click()})()`)
    await pause(70)
  }
  const screenshot = async (name) => { await pause(150); const image = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(artifactDirectory, name), Buffer.from(image.data, 'base64')) }
  try {
    await send('Runtime.enable'); await send('Page.enable')
    await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.clear();localStorage.setItem('token','other-programmes-test')" })
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
    await navigate('/other-programmes'); await until('Boolean(document.querySelector(".programme-overview-stats"))')
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".other-programmes .ui-control-primary")).backgroundColor'), 'rgb(122, 0, 25)')
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".ui-sidebar")).backgroundColor'), 'rgb(226, 232, 240)')
    await screenshot('other-programmes-overview.png')
    await navigate('/other-programmes/sessions/create')
    await field('Degree programme *', '2'); await field('Module *', '1'); await field('Batch *', '1')
    await field('Degree programme *', '3')
    assert.equal(await evaluate(`document.querySelector('select[aria-label="Module *"]').value`), '')
    assert.equal(await evaluate(`document.querySelector('select[aria-label="Batch *"]').value`), '')
    await field('Degree programme *', '2'); await field('Module *', '1'); await field('Batch *', '1')
    await field('Activity type *', '1'); await field('Teaching date *', '2026-11-02'); await field('Start time *', '09:00'); await field('End time *', '11:30')
    await field('Session topic / title *', '   ')
    assert.equal(await evaluate(`document.querySelector('.programme-session-form input[pattern]').checkValidity()`), false)
    await evaluate(`document.querySelector('.programme-session-form').dispatchEvent(new Event('submit', {bubbles:true,cancelable:true}))`)
    assert.equal(mutations.filter(m => m.route === '/external-teaching-sessions').length, 0, 'Programme sessions require a topic even when native validation is bypassed')
    await field('Session topic / title *', 'Clinical assessment workshop')
    await until('document.querySelector(".programme-duration strong").textContent==="2.50 h"')
    assert.equal(await evaluate('document.querySelector(".programme-session-form").textContent.includes("Break (minutes)")'), false)
    for (const person of staff) {
      await evaluate(`document.querySelector('button[role=combobox][aria-label="Add lecturer"]').click()`)
      await until('Boolean(document.querySelector(".shared-select-options [role=option]"))')
      await evaluate(`[...document.querySelectorAll('.shared-select-options [role=option]')].find(el=>el.textContent.includes(${JSON.stringify(person.first_name + ' ' + person.last_name)})).click()`)
      await pause(90)
    }
    assert.equal(await evaluate('document.querySelectorAll(".programme-allocated-lecturers > div").length'), 2)
    await field('End time *', '11:00')
    await until('document.querySelector(".programme-duration strong").textContent==="2.00 h"')
    await field('End time *', '11:30')
    await until('document.querySelector(".programme-duration strong").textContent==="2.50 h"')
    await pause(100); await screenshot('other-programmes-session-form.png')
    await click('Save & submit'); await until('location.pathname==="/other-programmes/sessions/99" && Boolean(document.querySelector(".programme-session-facts"))')
    assert.equal(mutations.filter(m => m.route === '/external-teaching-sessions').length, 1)
    assert.equal(mutations.filter(m => m.route.endsWith('/submit')).length, 1)
    assert.equal(records[0].status, 'submitted')
    assert.deepEqual(records[0].allocations.map(a => a.credited_minutes), [150, 150])
    assert.equal(mutations.find(m => m.route === '/external-teaching-sessions').payload.break_minutes, 0)
    assert.deepEqual(mutations.find(m => m.route === '/external-teaching-sessions').payload.allocations, staff.map(person => ({ staff_id: person.id })))
    for (const person of staff) {
      roleId = 6; ownStaff = person.id
      await navigate('/other-programmes/sessions/99'); await until('Boolean(document.querySelector(".programme-session-facts"))')
      assert.equal(await evaluate('[...document.querySelectorAll(".ui-sidebar a")].some(a=>a.textContent.includes("Teaching Approvals"))'), false)
      await click('Verify participation'); await until('Boolean(document.querySelector("[role=dialog]"))'); await click('Verify', '[role=dialog]')
      await until('!document.querySelector("[role=dialog]") && Boolean(document.querySelector(".programme-session-facts"))')
    }
    assert.equal(records[0].status, 'lecturer_verified')
    roleId = 4
    await navigate('/other-programmes/approvals'); await until('Boolean(document.querySelector("tbody tr .programme-text-link"))')
    assert.equal(await evaluate('[...document.querySelectorAll(".ui-sidebar a")].some(a=>a.textContent.includes("Add Teaching Session"))'), false)
    await click('Approve'); await until('Boolean(document.querySelector("[role=dialog]"))'); await click('Approve', '[role=dialog]'); await until('!document.querySelector("[role=dialog]")')
    assert.equal(records[0].status, 'approved')
    roleId = 6; ownStaff = staff[0].id
    await navigate('/other-programmes'); await until('Boolean(document.querySelector(".programme-quick-links"))')
    assert.equal(await evaluate('document.querySelector(".programme-quick-links a:last-child").getAttribute("href")'), '/lecture-hours')
    for (const width of [1440, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 640 })
      await send('Page.navigate', { url: 'http://127.0.0.1:4213/other-programmes/reports' })
      await until('location.pathname==="/lecture-hours" && Boolean(document.querySelector("#hours-programmes-title"))')
      assert.equal(await evaluate('document.querySelector("#teaching-hours-title").textContent'), 'My teaching hours')
      assert.equal(await evaluate('document.querySelector(".hours-metric[data-state=held] > strong").textContent'), '4 h')
      assert.deepEqual(await evaluate('[...document.querySelectorAll("[aria-labelledby=hours-programmes-title] tbody tr")].map(row=>row.innerText.trim().split(/\\s+/))'), [['MBBS', '1.5', 'h'], ['DDES', '2.5', 'h']])
      const links = await evaluate('[...document.querySelectorAll(".ui-sidebar a")].map(a=>({path:a.getAttribute("href"),label:a.textContent.trim()}))')
      assert.equal(links.filter(link => link.path === '/lecture-hours' && link.label === 'Teaching hours').length, 1)
      for (const page of ['programmes', 'modules', 'batches', 'reports']) assert(!links.some(link => link.path === `/other-programmes/${page}`), `Lecturers must not see ${page}`)
      assert(links.some(link => link.path === '/other-programmes/sessions'))
      assert(links.some(link => link.path === '/other-programmes/verification'))
      assert(await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Unified hours must fit the viewport')
    }
    for (const page of ['programmes', 'modules', 'batches']) {
      await send('Page.navigate', { url: `http://127.0.0.1:4213/other-programmes/${page}` })
      await until('location.pathname==="/other-programmes/sessions" && Boolean(document.querySelector(".programme-page-heading"))')
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
    roleId = 1
    await navigate('/other-programmes/reports'); await until('Boolean(document.querySelector(".programme-report-stats"))')
    for (const page of ['programmes', 'modules', 'batches', 'reports']) assert(await evaluate(`[...document.querySelectorAll('.ui-sidebar a')].some(a=>a.getAttribute('href')==='/other-programmes/${page}')`), `Super Admin retains ${page}`)
    assert.equal(await evaluate('document.querySelector(".programme-stat-total strong").textContent'), '5.00')
    await screenshot('other-programmes-reports.png')
    for (const width of [1440, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 640 })
      for (const route of ['/other-programmes', '/other-programmes/sessions', '/other-programmes/sessions/create', '/other-programmes/sessions/99', '/other-programmes/programmes', '/other-programmes/modules', '/other-programmes/batches', '/other-programmes/reports']) {
        await navigate(route); await until('!document.querySelector(".other-programmes .ui-loading-panel")'); await pause(150)
        assert(await evaluate('document.documentElement.scrollWidth <= innerWidth && document.querySelector("main").scrollWidth <= document.querySelector("main").clientWidth + 1'), `${width}px ${route} must fit`)
        if (width === 390 && route === '/other-programmes/reports') await screenshot('other-programmes-mobile-report.png')
      }
    }
    assert.deepEqual(errors, [])
    console.log('PASS: programme selection clears dependent fields; full session duration for every lecturer; automatic credit updates when times change; draft plus submit once; separate lecturer verification; coordinator approval; report totals; role-specific navigation; desktop and mobile pages.')
  } finally { await browser.close() }
}
run().catch((error) => { console.error(error); process.exitCode = 1 })
