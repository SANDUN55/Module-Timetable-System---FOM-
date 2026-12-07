const { createBrowser, projectRoot, artifactDirectory } = require('./support/browser.cjs')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const root = path.join(projectRoot, 'dist')
const names = { 1: 'Super Admin', 2: 'System Admin', 4: 'Module Chair', 5: 'Timetable Manager', 6: 'Lecturer', 7: 'Batch Representative' }
const batch = { id: 1, batch_number: 45 }
const moduleItem = { id: 1, batch_id: 1, status: 'published', chair_id: 11, co_chair_id: 11, batch, module: { id: 1, code: 'MED 2101', name: 'Clinical Medicine' } }
const record = { id: 1, topic: 'Clinical assessment', status: 'published', class_date: '2098-06-10', start_time: '09:00:00', end_time: '11:00:00', batch_module_id: 1, batch_module: moduleItem, activity_type_id: 1, activity_type: { id: 1, name: 'Lecture' }, venue: 'Lecture Hall A', group_name: 'Group A', staff: [{ id: 11, title: 'Dr.', first_name: 'Test', last_name: 'Lecturer' }] }
let role = 0, currentStatus = 'published', currentDate = record.class_date, harness, socket, send, evaluate, until
const errors = [], mutations = []
async function clickText(text, scope = 'document') {
  await evaluate(`(() => { const button = [...${scope}.querySelectorAll('button')].find((item) => item.textContent.trim() === ${JSON.stringify(text)}); if (!button) throw Error('Missing button: ${text}'); button.click() })()`)
}
async function key(key, code, windowsVirtualKeyCode) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode })
}
async function open() {
  await evaluate("document.querySelector('.fc-event[role=button]').focus(); document.querySelector('.fc-event[role=button]').click()")
  await until("Boolean(document.querySelector('.calendar-class-dialog[open]'))")
  await pause(210)
}
async function closed() {
  await until("!document.querySelector('.calendar-class-dialog')")
  assert(await evaluate("document.activeElement.matches('.fc-event[role=button]')"), 'Focus was not restored')
}
async function navigate(url) {
  await send('Page.navigate', { url: 'http://127.0.0.1:4188' + url })
  await until("Boolean(document.querySelector('.fc-event[role=button]')) && !document.querySelector('.timetable-page-controls button:disabled')")
}
async function clickConfirmation(text) {
  const point = await evaluate(`(() => { const button = [...document.querySelectorAll('.ui-confirm-card button')].find((item) => item.textContent.trim() === ${JSON.stringify(text)}); const rect = button.getBoundingClientRect(); return {x:rect.x+rect.width/2,y:rect.y+rect.height/2} })()`)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
}
async function checkLockedViews(path, showLocks, label) {
  const mutationCount = mutations.length
  await navigate(path)
  for (const [view, selector] of [['Month', '.fc-dayGridMonth-view'], ['Week', '.fc-timeGridWeek-view'], ['Day', '.fc-timeGridDay-view'], ['List', '.fc-listWeek-view']]) {
    await clickText(view, "document.querySelector('.timetable-view-options')")
    await until(`Boolean(document.querySelector('${selector} .fc-event[role=button]'))`)
    assert.equal(await evaluate("Boolean(document.querySelector('.timetable-calendar .class-lock-badge'))"), showLocks, `${label} ${view}: incorrect calendar lock visibility`)
    await open()
    assert.equal(await evaluate("Boolean(document.querySelector('.calendar-class-lock-notice'))"), showLocks, `${label} ${view}: incorrect lock notice visibility`)
    assert.equal(await evaluate("Boolean(document.querySelector('.calendar-class-dialog .class-lock-badge'))"), showLocks, `${label} ${view}: incorrect popup lock visibility`)
    assert.equal(await evaluate("Boolean(document.querySelector('.calendar-class-actions'))"), false, `${label} ${view}: locked class permits changes`)
    await key('Escape', 'Escape', 27)
    await closed()
  }
  assert.equal(mutations.length, mutationCount, `${label}: inspecting locks changed class data`)
  console.log(`PASS: ${label}; Month/Week/Day/List lock badges and notices ${showLocks ? 'visible' : 'hidden'}; locked class has no management actions`)
}
async function run() {
  harness = await createBrowser({port:4188,debugPort:9248,root})
  ;({socket,send,evaluate,until}=harness)
  socket.addEventListener('message', async (event) => {
    const message = JSON.parse(event.data)
    if (message.id) return
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text)
    if (message.method === 'Fetch.requestPaused') {
      try {
        const { request, requestId } = message.params
        const route = new URL(request.url).pathname.replace('/api', '')
        const active = { id: role, canonical_id: role, name: names[role] }
        const user = { id: 98, name: 'Preview User', username: 'preview', role: active, roles: [active], active_role: active, staff: { id: 11 }, switchable_roles: [active], permissions: [] }
        const item = { ...record, status: currentStatus, class_date: currentDate }
        let data = []
        if (route === '/auth/me') data = user
        if (route === '/classes' || route === '/public/classes') data = [item]
        if (route === '/classes/1') data = item
        if (route === '/batch-modules') data = [moduleItem]
        if (route === '/activity-types') data = [record.activity_type]
        if (route === '/staff-options') data = record.staff
        if (route === '/public/home') data = { batches: [batch], batch_modules: [moduleItem] }
        if (route === '/reschedule-request-notifications') data = { count: 0, unread_count: 0, latest_id: 0, seen_id: 0, requests: [] }
        if (!['GET', 'OPTIONS'].includes(request.method)) mutations.push({ route, method: request.method })
        await send('Fetch.fulfillRequest', { requestId, responseCode: request.method === 'OPTIONS' ? 204 : 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }], body: request.method === 'OPTIONS' ? undefined : Buffer.from(JSON.stringify({ data, scope: { batch, module: moduleItem.module } })).toString('base64') })
      } catch (error) { errors.push(error.stack) }
    }
  })
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
  let initScript
  const readonly = new Map()
  for (role of [0, 1, 2, 4, 5, 6, 7]) {
    if (initScript) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: initScript })
    initScript = (await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear();${role ? "localStorage.setItem('token','popup-preview');" : ''}localStorage.setItem('mts-calendar-position:98',JSON.stringify({date:'2098-06-10',view:'timeGridDay'}));for(const scope of ['batch:1','module:1'])localStorage.setItem('mts-public-calendar-position:'+scope,JSON.stringify({date:'2098-06-10',view:'timeGridDay'}));` })).identifier
    for (const [width, height] of [[1440, 900], [390, 844], [320, 568]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 })
      await navigate(role ? '/timetable' : '/public/calendar?batch_id=1')
      await open()
      const metrics = await evaluate("(() => {const d=document.querySelector('.calendar-class-dialog'),r=d.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,clientWidth:d.clientWidth,scrollWidth:d.scrollWidth,text:d.innerText,actionCount:d.querySelectorAll('.calendar-class-actions button').length,header:getComputedStyle(d.querySelector('header')).backgroundColor}})()")
      const manages = [1, 2, 4, 5].includes(role)
      assert(metrics.x >= 8 && metrics.y >= 8 && metrics.x + metrics.width <= width - 8 && metrics.y + metrics.height <= height - 8, 'Dialog outside viewport: ' + JSON.stringify(metrics))
      assert(metrics.scrollWidth <= metrics.clientWidth + 1, 'Horizontal overflow')
      assert.equal(metrics.actionCount, manages ? 3 : 0, 'Incorrect management permissions for role ' + role)
      for (const value of ['Clinical assessment', 'MED 2101', 'Clinical Medicine', 'Batch 45', 'Group A', 'Lecture Hall A', 'Dr. Test Lecturer', '09:00', '11:00']) assert(metrics.text.includes(value), 'Missing detail: ' + value)
      assert(await evaluate("document.activeElement.getAttribute('aria-label')==='Close class details'"), 'Initial focus missing')
      await key('Tab', 'Tab', 9)
      assert(await evaluate("document.querySelector('dialog').contains(document.activeElement)"), 'Focus escaped dialog')
      if ([0, 6, 7].includes(role)) { const previous = readonly.get(width); if (previous) assert.equal(metrics.width, previous.width, 'Card widths differ'); else readonly.set(width, metrics) }
      if ([0, 2, 6].includes(role) && width !== 390) {
        const shot = await send('Page.captureScreenshot', { format: 'png' })
        fs.writeFileSync(path.join(artifactDirectory, `shared-calendar-popup-${role}-${width}.png`), Buffer.from(shot.data, 'base64'))
      }
      await key('Escape', 'Escape', 27)
      await closed()
      console.log(`PASS: ${names[role] || 'Public'} ${width}x${height}; ${Math.round(metrics.width)}x${Math.round(metrics.height)} card; ${metrics.actionCount} actions`)
    }
    if (role === 0) {
      await navigate('/public/calendar?batch_module_id=1')
      await evaluate("document.querySelector('.fc-event[role=button]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))")
      await until("Boolean(document.querySelector('dialog[open]'))")
      await pause(200)
      await clickText('Close', "document.querySelector('dialog')")
      await closed()
    }
    currentStatus = 'conducted'
    await checkLockedViews(role ? '/timetable' : '/public/calendar?batch_id=1', [1, 2, 4, 5].includes(role), names[role] || 'Public batch')
    if (role === 0) await checkLockedViews('/public/calendar?batch_module_id=1', false, 'Public module')
    if (role === 2) {
      await checkLockedViews('/public/calendar?batch_id=1', false, 'Logged-in System Admin viewing public batch')
      await checkLockedViews('/public/calendar?batch_module_id=1', false, 'Logged-in System Admin viewing public module')
    }
    currentStatus = 'published'
    await navigate(role ? '/timetable' : '/public/calendar?batch_id=1')
    if (role === 2) {
      await open()
      for (const action of ['Delete class', 'Postpone class']) {
        await clickText(action, "document.querySelector('dialog')")
        await until("Boolean(document.querySelector('.ui-confirm-card')) && !document.querySelector('dialog[open]')")
        assert(await evaluate("document.querySelector('.ui-confirm-card').contains(document.activeElement)"), 'Confirmation did not receive focus')
        await clickConfirmation('Cancel')
        await until("Boolean(document.querySelector('dialog[open]')) && !document.querySelector('.ui-confirm-card')")
      }
      assert.equal(mutations.length, 0, 'Cancelling caused a mutation')
      await clickText('Postpone class', "document.querySelector('dialog')")
      await until("Boolean(document.querySelector('.ui-confirm-card'))")
      await clickConfirmation('Confirm')
      await until("!document.querySelector('.calendar-class-dialog') && !document.querySelector('.ui-confirm-card')")
      assert.deepEqual(mutations.pop(), { route: '/classes/1/postpone', method: 'POST' })
      await until("!document.querySelector('.timetable-page-controls button:disabled')")
      await open()
      await clickText('Edit class', "document.querySelector('dialog')")
      await until("location.pathname==='/classes/1/edit' && Boolean(document.querySelector('input[name=topic]')) && !document.querySelector('.calendar-class-dialog')")
      assert.equal(await evaluate("document.querySelector('input[name=topic]').value"), record.topic, 'Edit opened wrong class')
      await navigate('/timetable')
      await open()
      await clickText('Delete class', "document.querySelector('dialog')")
      await until("Boolean(document.querySelector('.ui-confirm-card'))")
      await clickConfirmation('Confirm')
      await until("!document.querySelector('.calendar-class-dialog') && !document.querySelector('.ui-confirm-card')")
      assert.deepEqual(mutations.pop(), { route: '/classes/1', method: 'DELETE' })
      currentStatus = 'conducted'
      await navigate('/timetable')
      await open()
      assert.equal(await evaluate("Boolean(document.querySelector('.calendar-class-actions'))"), false, 'Conducted class permits changes')
      await key('Escape', 'Escape', 27)
      await closed()
      currentStatus = 'published'
      currentDate = '2000-01-01'
      const pastScript = (await send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('mts-calendar-position:98',JSON.stringify({date:'2000-01-01',view:'timeGridDay'}));" })).identifier
      await navigate('/timetable')
      await open()
      assert.equal(await evaluate("Boolean(document.querySelector('.calendar-class-actions'))"), false, 'Past class permits changes')
      assert.equal(await evaluate("document.querySelector('.fc-event').classList.contains('fc-event-draggable')"), false, 'Past class permits dragging')
      await key('Escape', 'Escape', 27)
      await closed()
      for (const path of ['/classes/1/edit', '/classes/1/schedule']) {
        await send('Page.navigate', { url: 'http://127.0.0.1:4188' + path })
        await until("document.querySelector('[role=alert]')?.textContent.includes('after their start time')")
        assert.equal(await evaluate("Boolean(document.querySelector('form'))"), false, 'Direct URL opened a form for a past class')
      }
      await navigate('/timetable')
      await clickText('Add class')
      await until("Boolean(document.querySelector('#normal-class-date'))")
      assert.equal(await evaluate("document.querySelector('#normal-class-date').value===document.querySelector('#normal-class-date').min"), true, 'Adding from a historical calendar defaults to a past date')
      assert.equal(mutations.length, 0, 'Viewing finished classes sent a mutation')
      await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: pastScript })
      currentDate = record.class_date
      console.log('PASS: past classes are read-only in calendar and direct edit/reschedule URLs; historical Add class defaults to today')
    }
  }
  await open()
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 4, y: 4, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 4, y: 4, button: 'left', clickCount: 1 })
  await closed()
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await open()
  assert.equal(await evaluate("getComputedStyle(document.querySelector('dialog')).animationName"), 'none', 'Reduced motion ignored')
  await evaluate("document.querySelector('[aria-label=\"Close class details\"]').click()")
  await closed()
  assert.deepEqual(errors, [], 'Browser exceptions')
  console.log('PASS: shared public/batch/module and all signed-in role popups; mobile bounds; focus; keyboard; reduced motion; confirmation cancellation; mocked Delete/Postpone; Edit navigation. No live API writes.')
}
run().catch((error) => { console.error(error); process.exitCode = 1 }).finally(async () => { await harness?.close() })
