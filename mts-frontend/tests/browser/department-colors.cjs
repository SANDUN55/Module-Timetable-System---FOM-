const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { createBrowser, projectRoot, artifactDirectory, pause } = require('./support/browser.cjs')

async function run() {
  const { DEPARTMENT_PALETTE, departmentTheme } = await import(pathToFileURL(path.join(projectRoot, 'src/utils/departmentColors.js')).href)
  const batch = { id: 1, batch_number: 45, academic_year: '2026', current_year: 1 }
  const modules = Object.entries(DEPARTMENT_PALETTE).map(([id, entry]) => ({
    id: Number(id), batch_id: 1, batch, module: { id: Number(id), code: `MED${id}`, name: entry.name }, status: 'published', is_active: true,
    chair: { id: Number(id), title: 'Dr.', first_name: 'Convener', last_name: id, department: { id: Number(id) + 100, directory_source_id: Number(id), name: entry.name } },
  }))
  const publicModules = modules.map(({ chair, ...item }) => ({ ...item, convener: chair, convener_department: chair.department }))
  const classes = modules.map((module, index) => ({ id: module.id, topic: module.module.name, batch_module_id: module.id, batch_module: module, class_date: `2026-10-${String(index + 1).padStart(2, '0')}`, start_time: '09:00:00', end_time: '11:00:00', status: 'published', venue: 'Lecture Hall', activity_type: { name: 'Lecture' }, staff: [] }))
  const publicClasses = classes.map((item, index) => ({ ...item, batch_module: publicModules[index] }))
  const role = { id: 2, canonical_id: 2, name: 'System Admin' }
  const user = { id: 98, name: 'Preview Admin', username: 'preview', role, roles: [role], active_role: role, permissions: [] }
  const browser = await createBrowser({ port: 4192, debugPort: 9247 })
  const { socket, send, evaluate, until } = browser
  const errors = []
  const rgb = (hex) => `rgb(${[1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16)).join(', ')})`
  socket.addEventListener('message', async (event) => {
    const message = JSON.parse(event.data)
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text)
    if (message.method !== 'Fetch.requestPaused') return
    try {
      const { request, requestId } = message.params
      assert(['GET', 'OPTIONS'].includes(request.method), 'Color check must not write to the API')
      const route = new URL(request.url).pathname.replace('/api', '')
      const data = route === '/auth/me' ? user : route === '/public/home' ? { batches: [batch], batch_modules: publicModules, upcoming_classes: [], timezone: 'Asia/Colombo' } : route === '/public/classes' ? publicClasses : route === '/classes' ? classes : route === '/batch-modules' ? modules : route === '/batches' ? [batch] : route === '/reschedule-request-notifications' ? { count: 0, unread_count: 0, latest_id: 0, seen_id: 0, requests: [] } : []
      await send('Fetch.fulfillRequest', { requestId, responseCode: request.method === 'OPTIONS' ? 204 : 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }], body: request.method === 'OPTIONS' ? undefined : Buffer.from(JSON.stringify({ success: true, data, scope: { batch, module: null } })).toString('base64') })
    } catch (error) { errors.push(error.stack || error.message) }
  })
  try {
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.clear();localStorage.setItem('token','department-preview');localStorage.setItem('mts-calendar-position:98',JSON.stringify({date:'2026-10-15',view:'dayGridMonth'}));localStorage.setItem('mts-public-calendar-position:batch:1',JSON.stringify({date:'2026-10-15',view:'dayGridMonth'}));" })
    const shot = async (name) => { const result = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(artifactDirectory, name), Buffer.from(result.data, 'base64')) }
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 })
      await send('Page.navigate', { url: 'http://127.0.0.1:4192/' })
      await until("document.querySelectorAll('.home-module-card').length===12")
      await evaluate("document.querySelector('.home-load-more-button').click()")
      await until("document.querySelectorAll('.home-module-card').length===19")
      for (const [id, entry] of Object.entries(DEPARTMENT_PALETTE)) {
        const color = await evaluate(`getComputedStyle(document.querySelector('.home-module-card[href$="=${id}"]')).borderLeftColor`)
        assert.equal(color, rgb(entry.color), 'Module card color ' + id)
      }
      await evaluate("document.querySelector('#home-module-grid').scrollIntoView({block:'start'})")
      await pause(200)
      await shot(`department-modules-${width}.png`)
      await send('Page.navigate', { url: 'http://127.0.0.1:4192/dashboard' })
      await until("document.querySelectorAll('.dashboard-module-list a').length===4")
      for (const id of ['1', '2', '3', '4']) {
        const color = await evaluate(`getComputedStyle(document.querySelector('.dashboard-module-list a[data-department-color="${DEPARTMENT_PALETTE[id].color}"]')).borderLeftColor`)
        assert.equal(color, rgb(DEPARTMENT_PALETTE[id].color), 'Dashboard module color ' + id)
      }
      await shot(`department-dashboard-${width}.png`)
      for (const route of ['/public/calendar?batch_id=1', '/timetable']) {
        await send('Page.navigate', { url: 'http://127.0.0.1:4192' + route })
        await until("document.querySelectorAll('.fc-event[role=button]').length===19")
        await pause(220)
        for (const [id, entry] of Object.entries(DEPARTMENT_PALETTE)) {
          const actual = await evaluate(`(() => {const event=[...document.querySelectorAll('.fc-event[role=button]')].find(node=>node.getAttribute('aria-label').startsWith(${JSON.stringify(entry.name)})); return {background:getComputedStyle(event).backgroundColor,text:getComputedStyle(event.querySelector('.fc-event-main > div')).color}})()`)
          assert.equal(actual.background, rgb(departmentTheme(entry.color).surface), route + ': pastel event color ' + id)
          assert.equal(actual.text, rgb(departmentTheme(entry.color).text), route + ': readable event text ' + id)
        }
        await shot(`department-calendar-${route.startsWith('/public') ? 'public' : 'signed-in'}-${width}.png`)
        for (const id of ['4', '16']) {
          const entry = DEPARTMENT_PALETTE[id]
          await evaluate(`(() => {const event=[...document.querySelectorAll('.fc-event[role=button]')].find(node=>node.getAttribute('aria-label').startsWith(${JSON.stringify(entry.name)}));event.focus();event.click()})()`)
          await until("Boolean(document.querySelector('dialog[open]'))")
          await pause(180)
          const details = await evaluate("(() => {const d=document.querySelector('dialog'),r=d.getBoundingClientRect();return {border:getComputedStyle(d).borderTopColor,color:d.dataset.departmentColor,x:r.x,y:r.y,right:r.right,bottom:r.bottom,scroll:d.scrollWidth,client:d.clientWidth}})()")
          assert.equal(details.color, entry.color)
          assert.equal(details.border, rgb(entry.color))
          assert(details.x >= 8 && details.y >= 8 && details.right <= width - 8 && details.bottom <= height - 8 && details.scroll <= details.client + 1, 'Popup exceeds viewport')
          await shot(`department-popup-${route.startsWith('/public') ? 'public' : 'signed-in'}-${id}-${width}.png`)
          await evaluate("document.querySelector('dialog [aria-label=\"Close class details\"]').click()")
          await until("!document.querySelector('dialog')")
        }
        console.log(`PASS: ${width}px ${route}: all 19 department event colors, readable foregrounds, dark/light popup accents`)
      }
    }
    assert.deepEqual(errors, [], 'Browser errors')
    console.log('PASS: all department colors match module cards and both calendars; no API writes.')
  } finally { await browser.close() }
}
run().catch((error) => { console.error(error); process.exitCode = 1 })
