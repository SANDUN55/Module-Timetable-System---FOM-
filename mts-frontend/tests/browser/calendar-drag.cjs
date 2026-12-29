const assert = require('node:assert/strict')
const { createBrowser, pause } = require('./support/browser.cjs')

const role = { id: 2, canonical_id: 2, name: 'System Admin' }
const user = { id: 98, name: 'Drag Admin', role, roles: [role], active_role: role, permissions: [] }
const assignment = { id: 1, status: 'published', batch: { batch_number: 45 }, module: { code: 'MED101', name: 'Clinical Medicine', phase: { name: 'Phase II' } } }
const original = { id: 1, topic: 'Drag target', group_name: 'Group 7', status: 'published', class_date: '2098-06-10', start_time: '09:00:00', end_time: '10:00:00',
  batch_module_id: 1, batch_module: assignment, laboratory_id: 2, venue: 'Test laboratory', activity_type: { name: 'Lecture' }, staff: [] }
const occupied = { ...original, id: 2, topic: 'Occupied slot', start_time: '11:00:00', end_time: '12:00:00' }
let item = { ...original }, browser, send, evaluate, until, holdRefresh = false
const moves = [], delayedReads = [], errors = []
const reads = { classes: 0, modules: 0, holidays: 0 }
const eventSelector = '.fc-event[aria-label="Drag target. View class details."]'

async function fulfill(requestId, data, responseCode = 200) {
  await send('Fetch.fulfillRequest', { requestId, responseCode,
    responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' },
      { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }],
    body: responseCode === 204 ? undefined : Buffer.from(JSON.stringify(data)).toString('base64') })
}

async function clickText(text) {
  await evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === ${JSON.stringify(text)}); if (!button) throw Error('Missing button: ' + ${JSON.stringify(text)}); button.click() })()`)
}

async function drag(time, touch = false) {
  const points = await evaluate(`(() => {
    const event = document.querySelector(${JSON.stringify(eventSelector)}), rect = event.getBoundingClientRect();
    const before = document.querySelector('.fc-timegrid-slot-lane[data-time="' + event.innerText.trim().slice(0,5) + ':00"]').getBoundingClientRect();
    const after = document.querySelector('.fc-timegrid-slot-lane[data-time="${time}:00"]').getBoundingClientRect();
    const from = { x: rect.x + rect.width / 2, y: rect.y + Math.min(12, rect.height / 2) };
    return { from, to: { x: from.x, y: from.y + after.y - before.y } };
  })()`)
  await pointerDrag(points.from, points.to, touch)
}

async function pointerDrag(from, to, touch = false) {
  if (touch) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...from, id: 1 }] })
    await pause(350)
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...from })
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...from, button: 'left', buttons: 1, clickCount: 1 })
  }
  for (let step = 1; step <= 12; step++) {
    const point = { x: from.x + (to.x - from.x) * step / 12, y: from.y + (to.y - from.y) * step / 12 }
    if (touch) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, id: 1 }] })
    else await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point, buttons: 1 })
    await pause(18)
  }
  await pause(90)
  if (touch) await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  else await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...to, button: 'left', buttons: 0, clickCount: 1 })
}

async function waitMove(count) {
  await until("Boolean(document.querySelector('.ui-confirm-card'))")
  assert.equal(await evaluate("document.querySelector('#confirmation-title').textContent"), 'Reschedule class')
  const layout = await evaluate("(() => { const panels = [...document.querySelectorAll('.ui-shift-schedule')].map(panel => panel.getBoundingClientRect()); const card = document.querySelector('.ui-confirm-card'); return { count: panels.length, sideBySide: panels.length === 2 && Math.abs(panels[0].top - panels[1].top) < 1 && panels[0].right <= panels[1].left, overflow: card.scrollWidth > card.clientWidth }; })()")
  assert.equal(layout.count, 2, 'Schedule comparison missing')
  assert(layout.sideBySide && !layout.overflow, 'Schedule comparison does not fit side by side')
  assert.equal(moves.length, count - 1, 'A drag saved before confirmation')
  await clickText('Move class')
  for (let attempt = 0; attempt < 100 && moves.length < count; attempt++) await pause(60)
  assert.equal(moves.length, count, 'A drag did not send exactly one move: ' + await evaluate('document.body.innerText.slice(-700)'))
  await until("Boolean(document.querySelector('.timetable-event-saving'))")
}

async function saved() {
  const move = moves.at(-1)
  item = { ...item, class_date: move.body.class_date, start_time: move.body.start_time + ':00', end_time: move.body.end_time + ':00' }
  await fulfill(move.id, { success: true, data: item, message: 'Class rescheduled successfully.' })
  await until("!document.querySelector('.timetable-event-saving') && !document.querySelector('.timetable-page-controls button:disabled')")
}

async function run() {
  browser = await createBrowser({ port: 4195, debugPort: 9255 })
  ;({ send, evaluate, until } = browser)
  browser.socket.addEventListener('message', async ({ data }) => {
    const event = JSON.parse(data)
    if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description || 'Browser exception')
    if (event.method !== 'Fetch.requestPaused') return
    try {
      const { request, requestId } = event.params, route = new URL(request.url).pathname.replace('/api', '')
      if (request.method === 'OPTIONS') { await fulfill(requestId, null, 204); return }
      if (request.method === 'POST' && route === '/classes/1/reschedule') { moves.push({ id: requestId, body: JSON.parse(request.postData) }); return }
      assert.equal(request.method, 'GET', 'Unexpected API mutation')
      if (route === '/classes') {
        reads.classes++
        if (holdRefresh) { delayedReads.push({ id: requestId, data: [{ ...item }, occupied] }); return }
      }
      if (route === '/batch-modules') reads.modules++
      if (route === '/holidays') reads.holidays++
      const result = route === '/auth/me' ? user : route === '/classes' ? [item, occupied] : route === '/batch-modules' ? [assignment]
        : route === '/reschedule-request-notifications' ? { count: 0, unread_count: 0, requests: [] } : []
      await fulfill(requestId, { success: true, data: result })
    } catch (error) { errors.push(error.stack || String(error)) }
  })
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.clear();localStorage.setItem('token','drag-preview');localStorage.setItem('mts-calendar-position:98',JSON.stringify({date:'2098-06-10',view:'timeGridDay'}));" })
  await send('Page.navigate', { url: 'http://127.0.0.1:4195/timetable?batch_module_id=1' })
  await until(`Boolean(document.querySelector(${JSON.stringify(eventSelector)})) && !document.querySelector('.timetable-page-controls button:disabled')`)
  await send('Page.navigate', { url: 'http://127.0.0.1:4195/timetable' })
  await until(`Boolean(document.querySelector(${JSON.stringify(eventSelector)})) && !document.querySelector('.timetable-page-controls button:disabled')`)
  await clickText('Week')
  await drag('13:00')
  await until("Boolean(document.querySelector('.ui-shift-confirm'))")
  assert.equal(moves.length, 0, 'All-module Week drag saved without confirmation')
  await clickText('Cancel')
  await until("!document.querySelector('.ui-confirm-card') && !document.querySelector('.timetable-page-controls button:disabled')")
  console.log('PASS: dragging an existing class in All modules Week view opens confirmation')
  await send('Page.navigate', { url: 'http://127.0.0.1:4195/timetable?batch_module_id=1' })
  await until(`Boolean(document.querySelector(${JSON.stringify(eventSelector)})) && !document.querySelector('.timetable-page-controls button:disabled')`)
  await clickText('Day')
  const before = { ...reads }
  await drag('13:00')
  await until("Boolean(document.querySelector('.ui-confirm-card'))")
  const confirmation = await evaluate("document.querySelector('.ui-confirm-card').innerText")
  assert(await evaluate(`document.querySelector(${JSON.stringify(eventSelector)}).innerText.includes('13:00')`), 'The class jumped back while awaiting confirmation')
  assert.equal(await evaluate("Boolean(document.querySelector('.timetable-event-saving'))"), false, 'Unconfirmed move is shown as saving')
  for (const text of ['Drag target', 'Group 7', 'Batch 45', 'Phase II', '09:00', '10:00', '13:00', '14:00', '2098']) assert(confirmation.includes(text), 'Missing confirmation detail: ' + text)
  assert.equal(moves.length, 0, 'A drag saved before confirmation')
  await clickText('Cancel')
  await until("!document.querySelector('.ui-confirm-card') && !document.querySelector('.timetable-page-controls button:disabled')")
  assert.equal(moves.length, 0, 'Cancelling saved a move')
  assert(await evaluate(`document.querySelector(${JSON.stringify(eventSelector)}).innerText.includes('09:00')`), 'Cancellation did not restore original time')
  await drag('13:00')
  await until("Boolean(document.querySelector('.ui-confirm-card'))")
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await until("!document.querySelector('.ui-confirm-card') && !document.querySelector('.timetable-page-controls button:disabled')")
  assert.equal(moves.length, 0, 'Dismissing confirmation saved a move')
  console.log('PASS: dragging requires confirmation with original/proposed times; Cancel and Escape keep the original schedule without API writes')
  await drag('13:00')
  await waitMove(1)
  assert.equal(moves[0].body.start_time, '13:00')
  assert.equal(moves[0].body.end_time, '14:00')
  for (let sample = 0; sample < 5; sample++) {
    assert(await evaluate("document.querySelector('.timetable-event-saving')?.innerText.includes('13:00')"), 'Class jumped back while saving')
    await pause(100)
  }
  await saved()
  assert.deepEqual(reads, before, 'A move reloaded calendar catalogues or classes')
  console.log('PASS: a real mouse drag stays at its new time during a delayed save, preserves duration, and updates without a calendar reload')

  await drag('15:00')
  await waitMove(2)
  await fulfill(moves.at(-1).id, { message: 'Validation failed.', errors: { laboratory_id: ['This laboratory is already booked at the selected time.'] } }, 422)
  await until("!document.querySelector('.timetable-event-saving') && document.querySelector('.timetable-calendar-error[role=alert]')?.innerText.includes('laboratory is already booked')")
  assert(await evaluate(`document.querySelector(${JSON.stringify(eventSelector)}).innerText.includes('13:00')`), 'Rejected move did not return to the original time')
  await drag('11:00')
  await pause(350)
  assert.equal(moves.length, 2, 'Dropping into an occupied visible slot sent a request')
  console.log('PASS: a lab conflict restores the original time and displays its reason; occupied visible slots reject drops')

  holdRefresh = true
  await clickText('Refresh')
  for (let attempt = 0; attempt < 100 && delayedReads.length === 0; attempt++) await pause(60)
  assert.equal(delayedReads.length, 1)
  await drag('16:00')
  await waitMove(3)
  // The refresh remains pending while the save response updates this class.
  const move = moves.at(-1)
  item = { ...item, start_time: move.body.start_time + ':00', end_time: move.body.end_time + ':00' }
  await fulfill(move.id, { success: true, data: item })
  await until("!document.querySelector('.timetable-event-saving')")
  holdRefresh = false
  await fulfill(delayedReads[0].id, { success: true, data: delayedReads[0].data })
  await until("!document.querySelector('.timetable-page-controls button:disabled')")
  assert(await evaluate(`document.querySelector(${JSON.stringify(eventSelector)}).innerText.includes('16:00')`), 'A stale refresh replaced the saved time')
  console.log('PASS: a late refresh cannot overwrite a confirmed move; dragging remains available during background refresh')

  await clickText('Month')
  await until("Boolean(document.querySelector('.fc-dayGridMonth-view'))")
  const points = await evaluate(`(() => { const event = document.querySelector(${JSON.stringify(eventSelector)}).getBoundingClientRect(), day = document.querySelector('.fc-daygrid-day[data-date="2098-06-12"]').getBoundingClientRect(); return {from:{x:event.x+event.width/2,y:event.y+event.height/2},to:{x:day.x+day.width/2,y:day.y+35}} })()`)
  await pointerDrag(points.from, points.to)
  await waitMove(4)
  assert.equal(moves.at(-1).body.class_date, '2098-06-12')
  assert.equal(moves.at(-1).body.start_time, '16:00')
  assert.equal(moves.at(-1).body.end_time, '17:00')
  await saved()
  console.log('PASS: month dragging changes the day while preserving the class times')

  item = { ...original }
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  await send('Page.navigate', { url: 'http://127.0.0.1:4195/timetable?batch_module_id=1' })
  await until(`Boolean(document.querySelector(${JSON.stringify(eventSelector)})) && !document.querySelector('.timetable-page-controls button:disabled')`)
  await drag('13:00', true)
  await waitMove(5)
  await saved()
  assert.equal(moves.at(-1).body.start_time, '13:00')
  await drag('15:00', true)
  await waitMove(6)
  assert.equal(moves.at(-1).body.calendar_original.start_time, '13:00')
  item = { ...item, start_time: '14:00:00', end_time: '15:00:00' }
  await fulfill(moves.at(-1).id, { success: false, code: 'CLASS_SCHEDULE_CHANGED',
    message: 'Another user changed this class. Its latest saved time is now shown.', data: item }, 409)
  await until("!document.querySelector('.timetable-event-saving') && document.querySelector('.timetable-calendar-error[role=alert]')?.innerText.includes('latest saved time')")
  assert(await evaluate(`document.querySelector(${JSON.stringify(eventSelector)}).innerText.includes('14:00')`), 'A stale move did not show the server current schedule')
  assert.deepEqual(errors, [], 'Browser exceptions or unexpected API writes')
  console.log('PASS: mobile touch dragging saves exactly once; stale moves show the server current time; all API calls mocked')
  item = { ...original }
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "{ const NativeDate = Date, actualNow = NativeDate.now.bind(NativeDate), realStart = actualNow(), scheduledNow = NativeDate.parse('2098-06-10T03:29:57Z'); window.Date = class extends NativeDate { constructor(...args) { super(...(args.length ? args : [scheduledNow + actualNow() - realStart])) } static now() { return scheduledNow + actualNow() - realStart } }; }" })
  await send('Page.navigate', { url: 'http://127.0.0.1:4195/timetable?batch_module_id=1' })
  await until(`document.querySelector(${JSON.stringify(eventSelector)})?.classList.contains('fc-event-draggable')`)
  await until(`Boolean(document.querySelector(${JSON.stringify(eventSelector)})) && !document.querySelector(${JSON.stringify(eventSelector)}).classList.contains('fc-event-draggable')`)
  await evaluate(`document.querySelector(${JSON.stringify(eventSelector)}).click()`)
  await until("Boolean(document.querySelector('.calendar-class-dialog[open]'))")
  assert.equal(await evaluate("Boolean(document.querySelector('.calendar-class-actions'))"), false, 'Started class still has change actions')
  assert((await evaluate("document.querySelector('.calendar-class-lock-notice').innerText")).includes('has started'))
  console.log('PASS: class becomes non-draggable automatically at its start time and its details become read-only without refreshing')
}

run().catch(error => { console.error(error); process.exitCode = 1 }).finally(async () => { await browser?.close() })
