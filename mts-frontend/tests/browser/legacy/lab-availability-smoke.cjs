const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), { spawn } = require('child_process')
const assert = require('node:assert/strict')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const user = { id: 1, name: 'Test Admin', username: 'admin', role: { id: 2, name: 'System Admin' },
  active_role: { id: 2, name: 'System Admin' }, assigned_roles: [{ id: 2, name: 'System Admin' }] }
const labs = [{ id: 2, name: 'Laboratory 02', capacity: 64, is_active: true }, { id: 3, name: 'Clinical Skills Laboratory', capacity: 40, is_active: true }]
const batchModule = { id: 1, status: 'draft', batch: { id: 1, code: 'B38', batch_number: 38 }, module: { id: 1, code: 'ANAT', name: 'Anatomy' } }
const savedClass = { id: 1, laboratory_id: 2, venue: labs[0].name, activity_type_id: 1, topic: 'Anatomy practical',
  status: 'draft', class_date: '2098-06-10', start_time: '09:00:00', end_time: '10:00:00', staff: [], batch_module: batchModule }
let browser, server, socket, failAvailability = false, bookingPosts = 0
let activeUser = user
const errors = [], requests = [], submittedClasses = []
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mts-lab-ui-'))

async function run() {
  server = http.createServer((req, res) => {
    const route = new URL(req.url, 'http://localhost').pathname
    const file = path.join(path.resolve(__dirname, '../../..'), 'dist', route === '/' || !path.extname(route) ? 'index.html' : route)
    if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return }
    res.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.png') ? 'image/png' : 'text/html')
    res.end(fs.readFileSync(file))
  }).listen(4183, '127.0.0.1')
  browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=9233', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
  let targets
  for (let i = 0; i < 70; i++) { try { targets = await (await fetch('http://127.0.0.1:9233/json')).json(); break } catch { await sleep(100) } }
  assert(targets, 'Chrome did not start')
  socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0
  const pending = new Map()
  function send(method, params = {}) { return new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) }) }
  socket.addEventListener('message', async (event) => {
    const data = JSON.parse(event.data)
    if (data.id) { const item = pending.get(data.id); pending.delete(data.id); if (data.error) item?.reject(data.error); else item?.resolve(data.result); return }
    if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text)
    if (data.method !== 'Fetch.requestPaused') return
    const request = data.params.request, url = new URL(request.url), route = url.pathname.replace('/api', '')
    requests.push(request.url)
    const headers = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' },
      { name: 'Access-Control-Allow-Methods', value: '*' }, { name: 'Content-Type', value: 'application/json' }]
    const fulfill = (status, body) => send('Fetch.fulfillRequest', { requestId: data.params.requestId, responseCode: status,
      responseHeaders: headers, body: Buffer.from(JSON.stringify(body)).toString('base64') }).catch((error) => {
        // Rapid date changes/navigation cancel requests while a mock is waiting.
        if (error.message !== 'Invalid InterceptionId.') throw error
      })
    if (request.method === 'OPTIONS') { await fulfill(204, {}); return }
    let payload = []
    if (route === '/auth/me') payload = activeUser
    if (route === '/reschedule-request-notifications') payload = { count: 0, unread_count: 0, requests: [] }
    if (route === '/batch-modules') payload = [batchModule]
    if (route === '/activity-types') payload = [{ id: 1, name: 'Practical' }]
    if (route === '/classes/1') payload = savedClass
    if (route === '/classes') payload = [{ ...savedClass, status: 'published' }]
    if (route === '/laboratories') payload = labs
    if (route === '/laboratories/available') {
      await sleep(180)
      if (failAvailability) { await fulfill(503, { message: 'Laboratory connection unavailable.' }); return }
      payload = url.searchParams.get('end_time') > '18:00' ? [] : url.searchParams.get('start_time') === '11:00' ? [labs[1]] : labs
    }
    if (/\/laboratories\/\d+\/availability/.test(route)) {
      const anchor = new Date(`${url.searchParams.get('date')}T12:00:00`)
      const week = url.searchParams.get('view') === 'week'
      if (week) anchor.setDate(anchor.getDate() - (anchor.getDay() + 6) % 7)
      const days = Array.from({ length: week ? 7 : 1 }, (_, index) => {
        const date = new Date(anchor); date.setDate(date.getDate() + index)
        const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
        return { date: key, bookings: [{ id: `booking-${index}`, label: 'Anatomy practical', start_time: '09:00:00', end_time: '10:00:00',
          class: { module: 'Anatomy', batch: 'B38', status: 'draft' } }], periods: [
          { start_time: '07:00:00', end_time: '09:00:00', available: true }, { start_time: '09:00:00', end_time: '10:00:00', available: false },
          { start_time: '10:00:00', end_time: '16:15:00', available: true },
        ] }
      })
      payload = { laboratory: labs.find((lab) => String(lab.id) === route.split('/')[2]), view: week ? 'week' : 'day', days,
        starts_on: days[0].date, ends_on: days.at(-1).date, opens_at: '07:00:00', closes_at: '16:15:00', timezone: 'Asia/Colombo' }
    }
    if (request.method === 'POST' && route === '/classes') {
      bookingPosts++; submittedClasses.push(JSON.parse(request.postData)); payload = savedClass
    }
    await fulfill(200, { success: true, data: payload,
      ...(route === '/laboratories/available' ? { meta: { booking_hours: { start: '07:00', end: '18:00', timezone: 'Asia/Colombo' } } } : {}),
    })
  })
  await send('Runtime.enable'); await send('Page.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('token','lab-ui-test');` })
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    return result.result.value
  }
  const waitFor = async (expression, label) => { for (let i = 0; i < 60; i++) { if (await evaluate(expression)) return; await sleep(100) } throw new Error(`Timeout: ${label}: ${await evaluate('document.body.innerText')}`) }
  const navigate = async (route) => { await send('Page.navigate', { url: `http://127.0.0.1:4183${route}` }); await waitFor('Boolean(document.querySelector(".app-shell")) || Boolean(document.querySelector("form"))', route); await sleep(200) }
  const setValue = async (selector, value) => evaluate(`(() => {const element=document.querySelector(${JSON.stringify(selector)});if(!element)throw new Error('Missing input');const setter=Object.getOwnPropertyDescriptor(element instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set;setter.call(element,${JSON.stringify(value)});element.dispatchEvent(new Event(element instanceof HTMLSelectElement?'change':'input',{bubbles:true}));})()`)
  const clickText = async (text) => evaluate(`(() => {const button=[...document.querySelectorAll('button')].find(button=>button.textContent.trim()===${JSON.stringify(text)});if(!button)throw new Error('Missing button');button.click()})()`)
  for (const width of [1440, 390]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 640 })
    await navigate('/lab-availability')
    await waitFor('document.body.innerText.includes("Choose a laboratory to begin")', 'empty state')
    await setValue('select[name="laboratory_id"], #availability-laboratory-native', '2').catch(async () => {
      // Shared Select uses a native select next to its public combobox.
      await evaluate(`(() => {const s=document.querySelector('.lab-controls select');s.value='2';s.dispatchEvent(new Event('change',{bubbles:true}));})()`)
    })
    await waitFor('Boolean(document.querySelector(".lab-calendar-card .fc"))', 'daily calendar')
    assert(await evaluate('document.body.innerText.includes("64 seats")'), 'Capacity missing')
    assert(await evaluate('document.body.innerText.includes("Anatomy practical") && document.body.innerText.includes("09:00–10:00")'), 'Booking times missing')
    await clickText('Weekly')
    await waitFor('document.querySelectorAll(".lab-day-list section").length===7', 'weekly days')
    assert(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), `Horizontal document overflow at ${width}`)
    await sleep(150)
    const screenshot = await send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(path.resolve(__dirname, '../../..'), '..', '.tmp', `lab-availability-${width}.png`), Buffer.from(screenshot.data, 'base64'))
  }
  await navigate('/classes/create?type=group&class_date=2027-07-21&start_time=09:30')
  await waitFor('document.body.innerText.includes("Choose an end time to load available venues.")', 'missing end time explanation')
  assert.equal(await evaluate('document.querySelector(".laboratory-field select").options.length'), 1)
  await setValue('#group-0-end_time', '10:30')
  await waitFor('document.querySelectorAll(".laboratory-field option").length===3', 'venues load after end time is filled')
  await setValue('#group-count', '3')
  await waitFor('document.querySelectorAll(".laboratory-field option").length===9', 'venues load for inherited group schedules')
  await setValue('#group-1-end_time', '09:00')
  await waitFor('document.body.innerText.includes("End time must be after start time to load available venues.")', 'invalid group time explanation')
  await setValue('#group-1-end_time', '10:30')
  await waitFor('document.querySelectorAll(".laboratory-field option").length===9', 'venues reload after correcting group end time')
  await setValue('#group-0-end_time', '20:31')
  await waitFor('document.querySelector("#group-1-lab-help").textContent.includes("9:30 AM–8:31 PM") && document.querySelector("#group-1-lab-help").textContent.includes("7:00 AM–6:00 PM")', 'exact reported evening range explanation')
  assert.equal(await evaluate('document.querySelector("#group-1-lab-native").options.length'), 1)
  await setValue('#group-0-end_time', '10:30')
  await waitFor('document.querySelectorAll(".laboratory-field option").length===9', 'venues return after changing to daytime hours')
  await navigate('/classes/create?class_date=2098-06-10&start_time=09:00&end_time=10:00')
  assert(await evaluate('!document.querySelector("input[name=venue]")'), 'Normal classes must not allow manual venue entry')
  await waitFor('document.querySelectorAll(".laboratory-field option").length===3', 'available lab options')
  assert(await evaluate('document.querySelector(".laboratory-field").textContent.includes("Laboratory 02 — Capacity: 64")'), 'Capacity option format')
  await setValue('select[name="batch_module_id"]', '1'); await setValue('select[name="activity_type_id"]', '1')
  await setValue('select[name="laboratory_id"]', '2')
  await setValue('#normal-end-time', '12:00'); await setValue('#normal-start-time', '11:00')
  await waitFor('document.body.innerText.includes("selected laboratory is unavailable")', 'time change invalidates selection')
  await evaluate('document.querySelector("form").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))')
  assert.equal(bookingPosts, 0, 'Unavailable laboratory submitted')
  await setValue('select[name="laboratory_id"]', '')
  await setValue('#normal-end-time', '14:00')
  await setValue('#normal-start-time', '13:00')
  await waitFor('document.querySelectorAll(".laboratory-field option").length===3', 'new time refresh')
  failAvailability = true
  await setValue('#normal-start-time', '10:30')
  await waitFor('document.body.innerText.includes("Laboratory connection unavailable")', 'connection error message')
  failAvailability = false
  await clickText('Retry availability')
  await waitFor('document.querySelectorAll(".laboratory-field option").length===3', 'retry available labs')
  await navigate('/classes/create?type=group&class_date=2098-06-10&start_time=09:00&end_time=10:00')
  await waitFor('Boolean(document.querySelector("#group-0-class_date"))', 'group schedule')
  assert.equal(await evaluate('document.querySelector("#group-0-class_date").value'), '2098-06-10')
  assert.equal(await evaluate('document.querySelector("#group-0-start_time").value'), '09:00')
  assert.equal(await evaluate('document.querySelector("#group-0-end_time").value'), '10:00')
  await setValue('#group-count', '3')
  await waitFor('Boolean(document.querySelector("#group-2-start_time"))', 'three groups')
  assert(await evaluate('[...document.querySelectorAll("input[type=date]")].every(input=>input.value==="2098-06-10")'), 'All groups must inherit the calendar date')
  assert(await evaluate('[...document.querySelectorAll("input[id$=start_time]")].every(input=>input.value==="09:00")'), 'All groups must inherit the calendar time')
  await setValue('#group-0-start_time', '08:00')
  assert.equal(await evaluate('document.querySelector("#group-2-start_time").value'), '08:00')
  await setValue('#group-1-start_time', '11:00')
  await setValue('#group-1-end_time', '12:00')
  await setValue('#group-0-end_time', '09:00')
  await setValue('#group-0-start_time', '07:00')
  assert.equal(await evaluate('document.querySelector("#group-1-start_time").value'), '11:00')
  assert.equal(await evaluate('document.querySelector("#group-1-end_time").value'), '12:00')
  assert.equal(await evaluate('document.querySelector("#group-2-end_time").value'), '09:00')
  await setValue('#group-count', '4')
  assert.equal(await evaluate('document.querySelector("#group-3-start_time").value'), '07:00')
  assert(await evaluate('!document.querySelector("input[id$=venue]") && !document.body.innerText.includes("Other venue")'), 'Groups must not allow manual venue entry')
  await waitFor('document.querySelectorAll(".laboratory-field select").length===4 && [...document.querySelectorAll(".laboratory-field select")].every(select=>select.options.length>=2)', 'group venue options')
  assert.equal(await evaluate('[...document.querySelectorAll(".laboratory-field select")].filter(select=>[...select.options].filter(option=>option.textContent==="No venue").length===1).length'), 4)
  assert(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'Group form must fit on mobile')
  await setValue('select[name="batch_module_id"]', '1')
  await setValue('select[name="activity_type_id"]', '1')
  await evaluate('document.querySelector("form").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))')
  await waitFor('location.pathname==="/classes"', 'No venue group save')
  assert.equal(submittedClasses.at(-1).groups.length, 4)
  assert(submittedClasses.at(-1).groups.every(group=>group.laboratory_id===null && group.venue===null), 'No venue must submit no lab identity or venue')
  await navigate('/classes/create?class_date=2098-06-11&start_time=13:00&end_time=14:00')
  await setValue('#normal-start-time', '12:00')
  await clickText('Group class')
  await waitFor('Boolean(document.querySelector("#group-0-start_time"))', 'group toggle from calendar')
  await setValue('#group-count', '2')
  assert.equal(await evaluate('document.querySelector("#group-1-class_date").value'), '2098-06-11')
  assert.equal(await evaluate('document.querySelector("#group-1-start_time").value'), '12:00')
  assert.equal(await evaluate('document.querySelector("#group-1-end_time").value'), '14:00')
  for (const [width, view] of [[1440, 'timeGridWeek'], [390, 'timeGridDay']]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 640 })
    await evaluate(`localStorage.setItem('mts-calendar-position:1', JSON.stringify({date:'2098-06-11',view:${JSON.stringify(view)}}))`)
    await navigate('/timetable?batch_module_id=1')
    await waitFor('Boolean(document.querySelector(".fc-timegrid-col[data-date=\\"2098-06-11\\"]")) && [...document.querySelectorAll("button")].some(button=>button.textContent==="Add class" && !button.disabled)', 'interactive timetable')
    const point = async (time) => evaluate(`(() => {
      const column=document.querySelector('.fc-timegrid-col[data-date="2098-06-11"]').getBoundingClientRect();
      const slot=document.querySelector('.fc-timegrid-slot[data-time="${time}:00"]').getBoundingClientRect();
      return {x:column.left+column.width/2,y:slot.top+slot.height/2};
    })()`)
    const start = await point('10:00')
    const middle = await point('10:30')
    const end = await point('11:00')
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...start })
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...start, button: 'left', buttons: 1, clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...middle, button: 'left', buttons: 1 })
    await waitFor('document.querySelector(".timetable-selection-time")?.textContent.trim()==="10:00 – 11:00"', `live drag label at ${width}`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...end, button: 'left', buttons: 1 })
    await waitFor('document.querySelector(".timetable-selection-time")?.textContent.trim()==="10:00 – 11:30"', 'adjusted drag label')
    const screenshot = await send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(path.resolve(__dirname, '../../..'), '..', '.tmp', `calendar-selection-${width}.png`), Buffer.from(screenshot.data, 'base64'))
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...end, button: 'left', buttons: 0, clickCount: 1 })
    await waitFor('Boolean(document.querySelector("#normal-start-time"))', 'form after dragging')
    assert.equal(await evaluate('document.querySelector("#normal-start-time").value'), '10:00')
    assert.equal(await evaluate('document.querySelector("#normal-end-time").value'), '11:30')
    assert(await evaluate('!document.querySelector(".timetable-selection-time")'), 'Drag label must disappear after release')
  }
  await navigate('/classes/1/edit')
  await waitFor('Boolean(document.querySelector("select[name=laboratory_id]"))', 'edit form')
  await waitFor('document.querySelector("select[name=laboratory_id]").value==="2" && !document.body.innerText.includes("checking")', 'preserved edit selection')
  assert(requests.some((url) => url.includes('exclude_class_id=1')), 'Editing must exclude its own booking')
  assert(await evaluate('!document.querySelector("input[name=venue]")'), 'Editing must not allow manual venue entry')
  await navigate('/classes/1/schedule')
  await waitFor('Boolean(document.querySelector("select[name=laboratory_id]"))', 'reschedule form')
  assert(await evaluate('!document.querySelector("input[name=venue]")'), 'Rescheduling must not allow manual venue entry')
  activeUser = { ...user, role: { id: 6, name: 'Lecturer' }, active_role: { id: 6, name: 'Lecturer' }, assigned_roles: [{ id: 6, name: 'Lecturer' }] }
  await navigate('/reschedule-requests')
  await waitFor('Boolean(document.querySelector("form button[role=combobox]"))', 'lecturer request form')
  await evaluate('document.querySelector("form button[role=combobox]").click()')
  await waitFor('document.querySelectorAll("[role=option]").length > 1', 'assigned class options')
  await evaluate('[...document.querySelectorAll("[role=option]")].find(option=>option.textContent.includes("Anatomy practical")).click()')
  await waitFor('document.body.innerText.includes("laboratory stays assigned")', 'retained laboratory explanation')
  assert(await evaluate('document.querySelector("form").innerText.includes("Laboratory 02") && !document.querySelector("form input[name=venue]")'), 'Lecturer must retain the assigned laboratory without manual venue entry')
  assert.equal(errors.length, 0, errors.join('\n'))
  process.stdout.write('PASS: group venue loading after entering an end time, invalid time guidance, desktop/mobile live drag times, form prefill, lab availability, group inheritance, No venue payloads, edit self-exclusion, lecturer lab retention.\n')
}
run().catch((error) => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1 }).finally(async () => {
  socket?.close(); browser?.kill(); server?.close()
  await sleep(400)
  // Remove only this script's own uniquely created temporary browser profile.
  const resolved = path.resolve(profile), tempRoot = path.resolve(os.tmpdir()) + path.sep
  if (resolved.startsWith(tempRoot) && path.basename(resolved).startsWith('mts-lab-ui-')) fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
})
