const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createBrowser, artifactDirectory } = require('./support/browser.cjs')

const role = { id: 2, canonical_id: 2, name: 'System Admin' }
const moduleItem = { id: 1, status: 'published', batch: { id: 1, batch_number: 45 }, module: { id: 1, code: 'MED 2101', name: 'Clinical Medicine' } }
const classes = Array.from({ length: 24 }, (_, index) => ({
  id: index + 1, topic: `Concurrent class ${index + 1}`, status: 'published',
  class_date: '2098-06-10', start_time: '09:00:00', end_time: '11:00:00',
  batch_module_id: 1, batch_module: moduleItem, activity_type: { name: 'Lecture' }, staff: [],
}))
let harness
const errors = [], mutations = []

async function run() {
  harness = await createBrowser({ port: 4192, debugPort: 9252 })
  const { socket, send, evaluate, until } = harness
  socket.addEventListener('message', async ({ data }) => {
    const message = JSON.parse(data)
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text)
    if (message.method !== 'Fetch.requestPaused') return
    try {
      const { request, requestId } = message.params
      const route = new URL(request.url).pathname.replace('/api', '')
      let data = []
      if (route === '/auth/me') data = { id: 98, name: 'Admin', role, roles: [role], active_role: role, switchable_roles: [role], permissions: [] }
      if (route === '/classes') data = classes
      if (route === '/batch-modules') data = [moduleItem]
      if (!['GET', 'OPTIONS'].includes(request.method)) mutations.push(request.method + ' ' + route)
      await send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [
        { name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' },
        { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' },
      ], body: Buffer.from(JSON.stringify({ data })).toString('base64') })
    } catch (error) { errors.push(error.message) }
  })
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.clear();localStorage.setItem('token','density-test');localStorage.setItem('mts-calendar-position:98',JSON.stringify({date:'2098-06-10',view:'timeGridWeek'}));" })
  for (const width of [1440, 390]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 640 })
    await send('Page.navigate', { url: 'http://127.0.0.1:4192/timetable' })
    await until("Boolean(document.querySelector('.fc-timegrid-more-link'))")
    for (const view of ['Week', 'Day']) {
      await evaluate(`Array.from(document.querySelectorAll('[aria-label="Calendar view"] button')).find(button => button.textContent === '${view}').click()`)
      await until("Boolean(document.querySelector('.fc-timegrid-more-link'))")
      const visible = await evaluate("document.querySelectorAll('.fc-timegrid-event-harness:not([style*=\"visibility: hidden\"]) .fc-event').length")
      assert(visible <= (view === 'Week' ? 1 : 2), `${view}: too many visible events: ${visible}`)
      await evaluate("document.querySelector('.fc-timegrid-more-link').click()")
      await until("Boolean(document.querySelector('.fc-more-popover .fc-event'))")
      const popup = await evaluate("(() => { const body = document.querySelector('.fc-more-popover .fc-popover-body'); return { count: body.querySelectorAll('.fc-event').length, height: body.clientHeight, scroll: body.scrollHeight, width: body.clientWidth, scrollWidth: body.scrollWidth } })()")
      assert(popup.count >= 22, 'Hidden classes missing from popup')
      assert(popup.scroll > popup.height, 'Dense popup does not scroll')
      assert(popup.scrollWidth <= popup.width + 1, 'Popup has horizontal overflow')
      if (view === 'Day') {
        const points = await evaluate("(() => { const source = document.querySelector('.fc-more-popover .fc-event').getBoundingClientRect(), popup = document.querySelector('.fc-more-popover').getBoundingClientRect(), day = document.querySelector('.fc-timegrid-col[data-date=\"2098-06-10\"]').getBoundingClientRect(), target = document.querySelector('.fc-timegrid-slot-lane[data-time=\"12:00:00\"]').getBoundingClientRect(); const from = { x: source.x + source.width / 2, y: source.y + 10 }; const to = { x: Math.max(day.x + 10, Math.min(popup.x + popup.width / 2, day.right - 10)), y: target.y + 5 }; return { from, to, covered: to.x >= popup.left && to.x <= popup.right && to.y >= popup.top && to.y <= popup.bottom }; })()")
        assert(points.covered, 'Test target must be underneath the popup')
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...points.from })
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...points.from, button: 'left', buttons: 1, clickCount: 1 })
        for (let step = 1; step <= 12; step++) {
          await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: points.from.x + (points.to.x - points.from.x) * step / 12, y: points.from.y + (points.to.y - points.from.y) * step / 12, buttons: 1 })
          await evaluate("new Promise(resolve => setTimeout(resolve, 25))")
        }
        assert(await evaluate("getComputedStyle(document.querySelector('.fc-more-popover')).visibility === 'hidden'"), 'Popup still covers the drag destination')
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...points.to, button: 'left', buttons: 0, clickCount: 1 })
        await until("Boolean(document.querySelector('.ui-shift-confirm'))")
        assert((await evaluate("document.querySelector('.ui-shift-confirm').innerText")).includes('12:00'), 'Drop did not use the covered time slot')
        await evaluate("Array.from(document.querySelectorAll('.ui-confirm-card button')).find(button => button.textContent === 'Cancel').click()")
        await until("!document.querySelector('.ui-confirm-card') && !document.querySelector('.timetable-dragging-class')")
        await evaluate("document.querySelector('.fc-popover-close')?.click()")
        await evaluate("document.querySelector('.fc-timegrid-more-link').click()")
        await until("Boolean(document.querySelector('.fc-more-popover .fc-event'))")
        console.log(`PASS: ${width}px; dragging from popup reveals covered slot, opens confirmation, and cancellation restores the class`)
      }
      await evaluate("document.querySelector('.fc-more-popover .fc-event').click()")
      await until("Boolean(document.querySelector('.calendar-class-dialog[open]'))")
      assert((await evaluate("document.querySelector('.calendar-class-dialog').innerText")).includes('Concurrent class'), 'Class details did not open')
      await evaluate("document.querySelector('[aria-label=\"Close class details\"]').click()")
      await until("!document.querySelector('.calendar-class-dialog')")
      await evaluate("document.querySelector('.fc-popover-close')?.click()")
    }
    await evaluate("Array.from(document.querySelectorAll('[aria-label=\"Calendar view\"] button')).find(button => button.textContent === 'Week').click()")
    await until("Boolean(document.querySelector('.fc-timegrid-more-link'))")
    const screenshot = await send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(artifactDirectory, `calendar-density-${width}.png`), Buffer.from(screenshot.data, 'base64'))
    await evaluate("Array.from(document.querySelectorAll('[aria-label=\"Calendar view\"] button')).find(button => button.textContent === 'List').click()")
    await until("document.querySelectorAll('.fc-list-event').length === 24")
    await evaluate("new Promise(resolve => setTimeout(resolve, 300))")
    assert(await evaluate("document.documentElement.scrollWidth <= innerWidth"), 'Agenda overflows viewport')
    const agendaScreenshot = await send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(artifactDirectory, `calendar-cards-${width}.png`), Buffer.from(agendaScreenshot.data, 'base64'))
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.fc-view')).animationName"), 'none', 'Reduced motion ignored')
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.timetable-view-options'), '::before').transitionDuration"), '0s', 'Sliding selector ignores reduced motion')
    await send('Emulation.setEmulatedMedia', { features: [] })
    console.log(`PASS: ${width}px; 24 concurrent classes grouped in Week/Day; scrollable overflow; class details; all classes in List`)
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(mutations, [], 'Viewing timetable caused mutations')
}
run().catch(error => { console.error(error); process.exitCode = 1 }).finally(async () => { await harness?.close() })
