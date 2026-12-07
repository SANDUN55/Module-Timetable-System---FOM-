const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createBrowser, artifactDirectory } = require('./support/browser.cjs')

const date = '2026-02-04'
const role = { id: 2, canonical_id: 2, name: 'System Admin' }
const user = { id: 98, name: 'Holiday Preview', username: 'holiday-preview', is_active: true, role, roles: [role], active_role: role, permissions: [] }
const holidays = [{ id: 1, holiday_date: date, title: 'National Day', type: 'public' }, { id: 2, holiday_date: date, title: 'Additional public holiday', type: 'public' }]

async function run() {
  const browser = await createBrowser({ port: 4236, debugPort: 9296 })
  const { send, evaluate, until, socket } = browser
  const errors = []
  socket.addEventListener('message', async ({ data }) => {
    const event = JSON.parse(data)
    if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text)
    if (event.method !== 'Fetch.requestPaused') return
    const { request, requestId } = event.params
    try {
      assert(['GET', 'OPTIONS'].includes(request.method), 'Holiday inspection must not mutate records')
      const route = new URL(request.url).pathname.replace('/api', '')
      let response = []
      if (route === '/auth/me') response = user
      if (route === '/holidays' || route === '/public/holidays') response = holidays
      if (route === '/reschedule-request-notifications') response = { count: 0, unread_count: 0, requests: [] }
      const payload = { success: true, data: response, scope: { batch: { id: 1, batch_number: 45 } } }
      await send('Fetch.fulfillRequest', { requestId, responseCode: request.method === 'OPTIONS' ? 204 : 200,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }],
        body: request.method === 'OPTIONS' ? undefined : Buffer.from(JSON.stringify(payload)).toString('base64') })
    } catch (error) { errors.push(error.stack || error.message) }
  })
  const key = async (value, code, windowsVirtualKeyCode) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: value, code, windowsVirtualKeyCode })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: value, code, windowsVirtualKeyCode })
  }
  const point = async (selector) => evaluate(`(() => { const element = document.querySelector(${JSON.stringify(selector)}); element.scrollIntoView({block: 'nearest', inline: 'nearest'}); const r = element.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`)
  const tap = async (position) => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...position, radiusX: 2, radiusY: 2, force: 1 }] })
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  try {
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Fetch.enable', { patterns: [{ urlPattern: '*:8000/*' }] })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear(); localStorage.setItem('token','holiday-calendar-preview'); localStorage.setItem('mts-calendar-position:98',JSON.stringify({date:'${date}',view:'dayGridMonth'})); localStorage.setItem('mts-public-calendar-position:batch:1',JSON.stringify({date:'${date}',view:'dayGridMonth'}));` })
    for (const width of [1440, 390]) {
      const touch = width === 390
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: touch })
      await send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: 1 })
      for (const [label, route] of [['public', '/public/calendar?batch_id=1'], ['signed-in', '/timetable']]) {
        await send('Page.navigate', { url: `http://127.0.0.1:4236${route}` })
        await until("Boolean(document.querySelector('.holiday-marker'))")
        for (const [view, selector] of [
          ['Month', `.fc-daygrid-day[data-date="${date}"] .holiday-marker`],
          ['Week', `.fc-col-header-cell[data-date="${date}"] .holiday-marker`],
          ['Day', `.fc-col-header-cell[data-date="${date}"] .holiday-marker`],
        ]) {
          await evaluate(`[...document.querySelectorAll('.timetable-view-options button')].find(button => button.textContent.trim() === '${view}').click()`)
          await until(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)
          const position = await point(selector)
          const color = await evaluate(`(() => { const marker = document.querySelector(${JSON.stringify(selector)}); return getComputedStyle(marker.querySelector('.holiday-date-circle') || marker.closest('.fc-daygrid-day-number')).backgroundColor; })()`)
          assert.equal(color, 'rgb(251, 191, 36)', `${label} ${view}: holiday circle must be filled`)
          if (touch) await tap(position)
          else await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...position })
          await until("Boolean(document.querySelector('.holiday-name-tooltip')) && getComputedStyle(document.querySelector('.holiday-name-tooltip')).visibility === 'visible'")
          const tooltip = await evaluate("(() => { const el = document.querySelector('.holiday-name-tooltip'), r = el.getBoundingClientRect(); return { text: el.innerText, x: r.x, y: r.y, right: r.right, bottom: r.bottom, role: el.getAttribute('role') }; })()")
          assert(tooltip.text.includes('National Day') && tooltip.text.includes('Additional public holiday'))
          assert(tooltip.text.includes('4 February 2026'))
          assert.equal(tooltip.role, 'tooltip')
          assert(tooltip.x >= 8 && tooltip.y >= 8 && tooltip.right <= width - 8 && tooltip.bottom <= 892, 'Holiday popup must fit the viewport')
          assert.equal(await evaluate("Boolean(document.querySelector('dialog, [role=dialog]'))"), false, 'Opening a holiday must not open a class dialog')
          if (touch && label === 'public' && view === 'Month') {
            const shot = await send('Page.captureScreenshot', { format: 'png' })
            fs.writeFileSync(path.join(artifactDirectory, 'calendar-holiday-touch.png'), Buffer.from(shot.data, 'base64'))
          }
          if (touch) await tap(await point('.timetable-calendar-title'))
          else await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })
          await until("!document.querySelector('.holiday-name-tooltip')")
          await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`)
          await until("Boolean(document.querySelector('.holiday-name-tooltip'))")
          await key('Escape', 'Escape', 27)
          await until("!document.querySelector('.holiday-name-tooltip')")
          await key('Enter', 'Enter', 13)
          await until("Boolean(document.querySelector('.holiday-name-tooltip'))")
          await key('Escape', 'Escape', 27)
          await evaluate(`document.querySelector(${JSON.stringify(selector)}).blur()`)
          console.log(`PASS: ${label} ${width}px ${view}: filled holiday circle, ${touch ? 'touch popup and outside dismissal' : 'hover popup and dismissal'}, multiple names, viewport bounds, keyboard access`)
        }
      }
    }
    assert.deepEqual(errors, [], 'Browser errors')
  } finally { await browser.close() }
}

run().catch(error => { console.error(error); process.exitCode = 1 })
