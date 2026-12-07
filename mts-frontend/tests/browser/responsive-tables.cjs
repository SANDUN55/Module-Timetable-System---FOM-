const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createBrowser, artifactDirectory, pause } = require('./support/browser.cjs')

const role = { id: 2, canonical_id: 2, name: 'System Admin' }
const user = { id: 98, name: 'Preview Admin', username: 'preview', role, roles: [role], active_role: role, permissions: [] }
const fullName = 'Clinical anatomy and comprehensive laboratory demonstration with detailed practical teaching requirements'
const phase = { id: 1, code: 'P1', name: 'Phase 1' }
const strand = { id: 1, code: 'STR1', name: fullName, is_active: true }
const moduleRecord = { id: 1, code: 'MED101', name: fullName, is_active: true, phase_id: 1, phase, strand_id: 1, strand }
const batch = { id: 1, code: 'B34', batch_number: 34, academic_year: '2098', current_year: 1, is_active: true, is_completed: false }
const staff = { id: 1, title: 'Dr.', first_name: 'Alexandra', last_name: 'Longname Demonstration', staff_code: 'STAFF001', staff_type: 'permanent', designation: 'Senior Lecturer', department: { id: 1, name: 'Department of Clinical Anatomy and Medical Sciences' }, email: 'alexandra.longname@example.test', is_active: true, eligible_roles: [4, 5, 6] }
const representative = { id: 1, batch_id: 1, batch, name: 'Student Representative With A Long Name', email: 'representative.longname@example.test', phone: '0771234567', student_id: 'MED2098001', is_active: true }
const assignment = { id: 1, batch_id: 1, module_id: 1, batch, module: moduleRecord, chair_id: 1, co_chair_id: 1, chair: staff, co_chair: staff, timetable_managers: [staff], representatives: [representative], status: 'draft', is_active: true, start_date: '2098-06-01', end_date: '2098-06-30' }
const classes = ['published', 'published', 'scheduled', 'draft'].map((status, index) => ({ id: index + 1, status, class_date: '2098-06-01', start_time: '09:00:00', end_time: '11:30:00', topic: fullName, group_name: 'Group A', batch_module_id: 1, batch_module: assignment, activity_type: { id: 1, name: 'Practical demonstration' }, venue: 'Faculty of Medicine Main Lecture Hall and Laboratory', staff: [staff], can_report_attendance: false }))
const fixtures = { '/auth/me': user, '/classes': classes, '/classes/my-confirmations': classes, '/batch-modules': [assignment], '/batch-modules/1': assignment, '/modules': [moduleRecord], '/batches': [batch], '/strands': [strand], '/phases': [phase], '/staff': [staff], '/batch-representatives': [representative], '/roles': [role], '/users': [{ ...user, id: 99, name: 'Preview User With A Long Name', username: 'preview-long-username', email: 'long.email.address@example.test', is_active: true, user_auth: 'm' }], '/holidays': [{ id: 1, name: 'Faculty annual holiday', title: 'Faculty annual holiday', holiday_date: '2098-06-10', start_date: '2098-06-10', end_date: '2098-06-10', description: fullName, is_active: true }], '/reschedule-request-notifications': { count: 0, requests: [] } }

const summary = { held_minutes: 120, not_held_minutes: 0, pending_minutes: 60, disputed_minutes: 0, upcoming_minutes: 90 }
fixtures['/lecturer-hours'] = { from: '2098-06-01', to: '2098-06-30', summary, session_count: 1,
  modules: [{ id: 1, name: fullName, code: 'MED101', batch: 34, ...summary }], months: [],
  lecturers: [{ id: 1, name: 'Dr. Alexandra Longname Demonstration', ...summary }], lecturer_options: [],
  sessions: [{ id: 1, lecturer_id: 1, lecturer: 'Dr. Alexandra Longname Demonstration', date: '2098-06-01', start_time: '09:00', end_time: '11:00', topic: fullName, module: 'MED101', batch: 34, minutes: 120, state: 'pending' }] }
fixtures['/activity-types'] = [{ id: 1, name: 'Lecture', is_active: true }]

async function run() {
  const browser = await createBrowser({ port: 4200, debugPort: 9260 })
  const { socket, send, evaluate, until } = browser
  const errors = []
  socket.addEventListener('message', async ({ data }) => {
    const event = JSON.parse(data)
    if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text)
    if (event.method === 'Runtime.consoleAPICalled' && event.params.args?.some(arg => arg.value?.includes?.('ResizeObserver loop'))) errors.push('ResizeObserver loop')
    if (event.method !== 'Fetch.requestPaused') return
    try {
      const { request, requestId } = event.params
      assert(['GET', 'OPTIONS'].includes(request.method), 'Responsive checks must not change records')
      const route = new URL(request.url).pathname.replace('/api', '')
      await send('Fetch.fulfillRequest', { requestId, responseCode: request.method === 'OPTIONS' ? 204 : 200,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }],
        body: request.method === 'OPTIONS' ? undefined : Buffer.from(JSON.stringify({ success: true, data: fixtures[route] || [], directory_managed: false, has_more: false })).toString('base64') })
    } catch (error) { errors.push(error.stack || error.message) }
  })
  const navigate = async (route) => send('Page.navigate', { url: `http://127.0.0.1:4200${route}` })
  const metrics = async (width) => send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 640 })
  const shot = async (name) => { const result = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(artifactDirectory, name), Buffer.from(result.data, 'base64')) }
  const hover = async (expression) => {
    const point = await evaluate(`(() => { const element=${expression}; element.scrollIntoView({block:'center',inline:'center'}); const r=element.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2} })()`)
    await pause(80)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
  }
  try {
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.clear();localStorage.setItem('token','responsive-preview')" })
    for (const width of process.env.MTS_RESPONSIVE_WIDTHS?.split(',').map(Number) || [320, 390, 768, 1024, 1920]) {
      await metrics(width)
      for (const route of ['/published-classes', '/classes', '/tentative-timetable', '/batch-modules', '/users', '/staff', '/holidays', '/batch-representatives', '/timetable-managers', '/representatives', '/modules', '/batches', '/strands', '/batch-modules/1/timetable', '/my-classes', '/lecture-hours', '/classes/create?type=group']) {
        await navigate(route)
        await until("Boolean(document.querySelector('main h1')) && !document.querySelector('.ui-page-skeleton')")
        if (route === '/staff') await evaluate("(() => {const input=document.querySelector('main input[type=search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Alexandra');input.dispatchEvent(new Event('input',{bubbles:true}))})()")
        await until("document.querySelectorAll('main tbody tr').length>0")
        await pause(80)
        const result = await evaluate(`(() => {
          const visible=element=>element.getClientRects().length>0;
          const tables=[...document.querySelectorAll('main .ui-table-region')].filter(visible);
          return {page:document.documentElement.scrollWidth>innerWidth,main:document.querySelector('main').scrollWidth>document.querySelector('main').clientWidth+1,
            tables:tables.map(region=>({overflow:region.scrollWidth>region.clientWidth+1,stacked:region.querySelector('table').dataset.layout==='stacked',labels:[...region.querySelectorAll('tbody tr:first-child td')].filter(cell=>cell.colSpan===1).map(cell=>cell.dataset.label)})),
            scrollers:[...document.querySelectorAll('main .overflow-x-auto')].filter(visible).some(element=>element.scrollWidth>element.clientWidth+1)};
        })()`)
        assert.equal(result.page || result.main || result.scrollers || result.tables.some(table=>table.overflow), false, `${width}px ${route} must fit without sideways scrolling: ${JSON.stringify(result)}`)
        for (const table of result.tables) if (table.stacked) assert(table.labels.every(Boolean), 'Stacked fields retain their column labels')
        if (width === 390 && ['/published-classes', '/users', '/batch-modules'].includes(route)) {
          await evaluate("document.querySelector('main .ui-data-table')?.scrollIntoView({block:'start'})")
          await shot(`responsive-${route.slice(1)}.png`)
        }
      }
      console.log(`PASS: ${width}px management and class sections fit without horizontal scrolling.`)
    }

    await metrics(1920)
    await navigate('/published-classes')
    await until("document.querySelectorAll('main tbody tr').length===2")
    await until("!document.querySelector('main table').dataset.layout")
    const target = "document.querySelector('main tbody tr p.truncate')"
    await hover(target)
    await until("Boolean(document.querySelector('[role=tooltip]:popover-open'))")
    assert.equal(await evaluate("document.querySelector('[role=tooltip]').textContent"), fullName, 'Hover reveals the entire value')
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
    await until("!document.querySelector('[role=tooltip]')")
    await evaluate(`${target}.focus()`)
    await until("Boolean(document.querySelector('[role=tooltip]:popover-open'))")
    assert.equal(await evaluate(`${target}.getAttribute('aria-describedby')`), await evaluate("document.querySelector('[role=tooltip]').id"))
    await shot('responsive-text-tooltip.png')
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
    await metrics(390)
    await until("document.querySelector('main table').dataset.layout==='stacked'")
    await metrics(1920)
    await until("!document.querySelector('main table').dataset.layout")

    await evaluate(`(() => {const dialog=document.createElement('dialog');dialog.id='tooltip-dialog-check';dialog.style.cssText='width:200px;padding:20px';const p=document.createElement('p');p.className='truncate';p.textContent=${JSON.stringify(fullName)};dialog.append(p);document.body.append(dialog);dialog.showModal()})()`)
    await hover("document.querySelector('#tooltip-dialog-check p')")
    await until("Boolean(document.querySelector('[role=tooltip]:popover-open'))")
    const tooltip = await evaluate("(() => {const t=document.querySelector('[role=tooltip]'),r=t.getBoundingClientRect();return {visible:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===t,within:r.left>=12&&r.right<=innerWidth-12&&r.top>=12&&r.bottom<=innerHeight-12}})()")
    assert(tooltip.visible && tooltip.within, 'Full text remains visible above dialogs and within the screen')
    await evaluate("document.querySelector('#tooltip-dialog-check').remove()")
    assert.deepEqual(errors, [], 'Browser and mock errors')
    console.log('PASS: full-text tooltips support hover, focus, Escape, dialogs, and responsive resizing.')
  } finally { await browser.close() }
}

run().catch(error => { console.error(error); process.exitCode = 1 })
