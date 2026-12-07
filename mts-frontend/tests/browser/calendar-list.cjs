const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createBrowser, artifactDirectory, pause } = require('./support/browser.cjs')

const batch = { id: 1, batch_number: 45 }
const assignment = { id: 1, batch_id: 1, batch, status: 'published', convener_department: { directory_source_id: 1, name: 'Department of Anatomy' }, module: { id: 1, code: 'MED101', name: 'Clinical Medicine and Patient Care' } }
const original = { id: 1, topic: 'Clinical assessment', class_date: '2098-06-10', start_time: '09:00:00', end_time: '10:00:00', status: 'published',
  batch_module_id: 1, batch_module: assignment, activity_type: { name: 'Lecture' }, group_name: 'Group A', venue: 'Lecture Hall A',
  staff: [{ id: 11, title: 'Dr.', first_name: 'Test', last_name: 'Lecturer' }] }
const classes = [{ ...original, id: 3, class_date: '2098-06-11', start_time: '14:00:00', end_time: '15:00:00',
  topic: 'An extended clinical teaching topic that must wrap naturally within the calendar list on a narrow phone screen', group_name: 'Group B' },
{ ...original, id: 2, topic: 'Draft session', status: 'draft', start_time: '15:00:00', end_time: '16:00:00' }, original,
{ ...original, id: 4, topic: 'Following week session', class_date: '2098-06-20' }]
let browser, send, evaluate, until, role = 2
const errors = [], mutations = []

async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`) }
async function closeDetails() {
  await click('[aria-label="Close class details"]')
  await until("!document.querySelector('.calendar-class-dialog')")
}

async function run() {
  browser = await createBrowser({ port: 4197, debugPort: 9257 })
  ;({ send, evaluate, until } = browser)
  browser.socket.addEventListener('message', async ({ data }) => {
    const event = JSON.parse(data)
    if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description || 'Browser exception')
    if (event.method !== 'Fetch.requestPaused') return
    try {
      const { request, requestId } = event.params, route = new URL(request.url).pathname.replace('/api', '')
      if (!['GET', 'OPTIONS'].includes(request.method)) mutations.push({ route, method: request.method })
      const active = { id: role, canonical_id: role, name: role === 6 ? 'Lecturer' : 'System Admin' }
      const user = { id: 98, name: 'List User', role: active, roles: [active], active_role: active, staff: { id: 11 }, permissions: [] }
      const result = route === '/auth/me' ? user : route === '/classes' || route === '/public/classes' ? classes : route === '/batch-modules' ? [assignment]
        : route === '/public/home' ? { batches: [batch], batch_modules: [assignment], upcoming_classes: [], timezone: 'Asia/Colombo' }
          : route === '/reschedule-request-notifications' ? { count: 0, unread_count: 0, requests: [] } : []
      await send('Fetch.fulfillRequest', { requestId, responseCode: request.method === 'OPTIONS' ? 204 : 200,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }],
        body: request.method === 'OPTIONS' ? undefined : Buffer.from(JSON.stringify({ success: true, data: result, scope: { batch, module: assignment.module } })).toString('base64') })
    } catch (error) { errors.push(error.stack || String(error)) }
  })
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "if(!sessionStorage.getItem('list-preview')){localStorage.clear();localStorage.setItem('token','list-preview');sessionStorage.setItem('list-preview','1');localStorage.setItem('mts-calendar-position:98',JSON.stringify({date:'2098-06-10',view:'timeGridDay'}));}" })
  await send('Page.navigate', { url: 'http://127.0.0.1:4197/timetable' })
  await until("Boolean(document.querySelector('.fc'))")
  for (role of [2, 6, 0]) {
    for (const [width, height] of [[1440, 900], [390, 844], [320, 568]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 })
      const publicView = role === 0, memoryKey = publicView ? 'mts-public-calendar-position:batch:1' : 'mts-calendar-position:98'
      await evaluate(`localStorage.${publicView ? "removeItem('token')" : "setItem('token','list-preview')"};localStorage.setItem(${JSON.stringify(memoryKey)},JSON.stringify({date:'2098-06-10',view:'timeGridDay'}))`)
      await send('Page.navigate', { url: 'http://127.0.0.1:4197' + (publicView ? '/public/calendar?batch_id=1' : '/timetable?batch_module_id=1') })
      await until("Boolean(document.querySelector('.fc')) && document.querySelectorAll('.timetable-view-options button').length===4")
      await evaluate("[...document.querySelectorAll('.timetable-view-options button')].find(button=>button.textContent==='List').click()")
      await until(`document.querySelectorAll('.fc-list-event').length===${publicView ? 2 : 3}`)
      const data = await evaluate("(()=>{const list=document.querySelector('.fc-list');return{rows:[...document.querySelectorAll('.fc-list-event')].map(row=>({time:row.querySelector('.fc-list-event-time').textContent,text:row.innerText})),days:document.querySelectorAll('.fc-list-day').length,overflow:list.scrollWidth>list.clientWidth+1,titleWidth:document.querySelector('.fc-list-event-title').getBoundingClientRect().width,graphicWidth:document.querySelector('.fc-list-event-graphic').getBoundingClientRect().width}})()")
      assert.equal(data.days, 2)
      assert(data.rows[0].time.includes('09:00') && data.rows[0].time.includes('10:00'), 'List omitted the time range')
      for (const value of ['Clinical assessment', 'MED101', 'Clinical Medicine', 'Batch 45', 'Group A', 'Lecture Hall A', 'Dr. Test Lecturer']) {
        assert(data.rows[0].text.includes(value), 'Missing list detail: ' + value)
      }
      assert.equal(data.overflow, false, 'List overflow: ' + JSON.stringify(data))
      assert(data.titleWidth > 100 && data.graphicWidth < 40, 'List columns waste the phone width: ' + JSON.stringify(data))
      assert.equal(await evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(memoryKey)})).view`), 'listWeek')
      await click('.fc-list-event')
      await until("Boolean(document.querySelector('.calendar-class-dialog[open]'))")
      const actions = await evaluate("document.querySelectorAll('.calendar-class-actions button').length")
      assert.equal(actions, role === 2 ? 3 : 0, 'List changed management permissions')
      await closeDetails()
      const focusState = await evaluate("(() => { const row = document.querySelector('.fc-list-event'), dot = row.querySelector('.fc-list-event-dot'); return { focused: document.activeElement === row, before: getComputedStyle(row, '::before').content, after: getComputedStyle(row, '::after').content, dotVisible: dot.getBoundingClientRect().width > 0, color: getComputedStyle(dot).borderTopColor }; })()")
      assert(focusState.focused, 'Closing class details did not restore focus')
      assert.equal(focusState.before, 'none', 'Focused row leaves an overlay above the list')
      assert.equal(focusState.after, 'none', 'Focused row leaves dimming above the list')
      assert(focusState.dotVisible, 'Module color circle is hidden')
      assert.equal(focusState.color, 'rgb(248, 117, 170)', 'Circle does not match the module department color')
      if (role === 2 && width === 1440) {
        await evaluate("document.querySelector('.fc-list-event').focus();document.querySelector('.fc-list-event').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))")
        await until("Boolean(document.querySelector('.calendar-class-dialog[open]'))")
        await closeDetails()
        assert(await evaluate("document.activeElement.matches('.fc-list-event')"), 'List did not restore keyboard focus')
      }
      const heading = await evaluate("document.querySelector('.timetable-calendar-title').textContent")
      await send('Page.reload')
      await until(`document.querySelectorAll('.fc-list-event').length===${publicView ? 2 : 3}`)
      assert.equal(await evaluate("document.querySelector('.timetable-calendar-title').textContent"), heading, 'Reload changed the selected week')
      await click('.timetable-calendar-navigation button[aria-label^="Next"]')
      await until("document.querySelectorAll('.fc-list-event').length===1 && document.querySelector('.fc-list-event').innerText.includes('Following week')")
      await click('.timetable-calendar-navigation button[aria-label^="Next"]')
      await until("document.querySelector('.fc-list-empty')?.textContent.includes('No classes scheduled for this week')")
      await click('.timetable-calendar-navigation button[aria-label^="Previous"]')
      await until("document.querySelectorAll('.fc-list-event').length===1")
      if (width === 320) {
        await click('.timetable-calendar-navigation button[aria-label^="Previous"]')
        await until(`document.querySelectorAll('.fc-list-event').length===${publicView ? 2 : 3}`)
        await pause(100)
        const shot = await send('Page.captureScreenshot', { format: 'png' })
        fs.writeFileSync(path.join(artifactDirectory, `calendar-list-${role}-${width}.png`), Buffer.from(shot.data, 'base64'))
      }
      console.log(`PASS: ${role ? 'Role ' + role : 'Public'} ${width}px list: chronological days/times, details, permissions, saved view, week navigation and empty state`)
    }
  }
  assert.deepEqual(mutations, [], 'List view must not mutate timetable data')
  assert.deepEqual(errors, [], 'Browser exceptions')
}
run().catch(error => { console.error(error); process.exitCode = 1 }).finally(async () => { await browser?.close() })
