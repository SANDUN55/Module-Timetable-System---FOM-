// Local headless-browser verification of public discovery and read-only timetables.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')
const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))
const baseURL = 'http://127.0.0.1:4183'
const debugURL = 'http://127.0.0.1:9233'
const artifactDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mts-public-ui-'))
const batches = [{ id: 1, code: 'B2025', batch_number: 45, academic_year: '2025/2026' }, { id: 2, code: 'B2026', batch_number: 46, academic_year: '2026/2027' }]
// Match PublicController's DTO: module_id is nested, staff is an array,
// and class rows deliberately have no top-level batch_module_id.
const batchModules = batches.map((batch, index) => ({ id: index + 11, batch_id: batch.id, module_id: index + 1, batch, module: { id: index + 1, code: index ? 'BIO' : 'ANA', name: index ? 'Biochemistry' : 'Anatomy' } }))
const staff = [{ id: 71, title: 'Dr.', first_name: 'Alex', last_name: 'Perera' }, { id: 72, title: 'Prof.', first_name: 'Sam', last_name: 'Fernando' }]
const classes = batchModules.map((batchModule, index) => ({ id: index + 31, batch_module: batchModule, class_date: '2026-10-20', start_time: '09:00:00', end_time: '10:00:00', topic: index ? 'Cell metabolism' : 'Anatomy overview', status: 'published', venue: 'Lecture Hall 1', group_name: 'All groups', staff, activity_type: { id: 1, name: 'Lecture' } }))
const requests = []
const errors = []
let emptyData = false
let failedHome = false
let browser, vite, socket

async function run() {
  vite = spawn(process.execPath, [path.join(path.resolve(__dirname, '../../..'), 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '4183', '--strictPort'], { cwd: path.resolve(__dirname, '../../..'), windowsHide: true, stdio: 'ignore' })
  for (let attempt = 0; attempt < 60; attempt++) {
    try { if ((await fetch(baseURL, { signal: AbortSignal.timeout(500) })).ok) break } catch { /* Server is starting. */ }
    await pause(100)
  }
  browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=9233', `--user-data-dir=${path.join(artifactDir, 'profile')}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
  let targets
  for (let attempt = 0; attempt < 60; attempt++) {
    try { targets = await (await fetch(`${debugURL}/json`, { signal: AbortSignal.timeout(500) })).json(); break } catch { await pause(100) }
  }
  assert(targets, 'Headless Chrome did not start')
  socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0
  const pending = new Map()
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    pending.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params }))
  })
  socket.addEventListener('message', async (message) => {
    const data = JSON.parse(message.data)
    if (data.id) {
      const request = pending.get(data.id)
      pending.delete(data.id)
      if (data.error) request?.reject(data.error)
      else request?.resolve(data.result)
      return
    }
    if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text)
    if (data.method !== 'Fetch.requestPaused') return
    const { requestId, request } = data.params
    const url = new URL(request.url)
    const headers = [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }]
    if (request.method === 'OPTIONS') return send('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: headers })
    requests.push({ method: request.method, path: url.pathname, search: url.search })
    let body = { success: true, data: [] }
    let responseCode = 200
    if (url.pathname === '/api/public/home') {
      if (failedHome) { body = { success: false, message: 'Temporarily unavailable' }; responseCode = 503 }
      else body.data = { ...(emptyData ? { batches: [], batch_modules: [], upcoming_classes: [] } : { batches, batch_modules: batchModules, upcoming_classes: classes }), timezone: 'Asia/Colombo', server_time: '2026-10-12T14:00:00+05:30' }
    } else if (url.pathname === '/api/public/classes') {
      const moduleId = Number(url.searchParams.get('batch_module_id'))
      const batchId = Number(url.searchParams.get('batch_id'))
      const batchModule = batchModules.find((item) => moduleId ? item.id === moduleId : item.batch_id === batchId)
      body.data = emptyData ? [] : classes.filter((item) => moduleId ? item.batch_module.id === moduleId : item.batch_module.batch_id === batchId)
      body.scope = moduleId ? batchModule : { batch: batchModule.batch, module: null }
      // Defensive display check: draft records may never appear publicly.
      if (!emptyData) body.data.push({ ...classes[0], id: 99, status: 'draft', topic: 'Private draft topic' })
    } else if (url.pathname === '/api/public/holidays') body.data = [{ id: 1, title: 'Faculty holiday', holiday_date: '2026-10-21', type: 'faculty', description: null }]
    else if (url.pathname === '/api/auth/me') {
      responseCode = 401
      body = { success: false, message: 'Unauthenticated.' }
    }
    await send('Fetch.fulfillRequest', { requestId, responseCode, responseHeaders: headers, body: Buffer.from(JSON.stringify(body)).toString('base64') })
  })
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "if(!sessionStorage.getItem('public-smoke-started')){localStorage.clear();sessionStorage.setItem('public-smoke-started','1')}window.alert=()=>{throw Error('Native alert used')};window.confirm=()=>{throw Error('Native confirm used')};" })
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }).catch((error) => { throw new Error(`${error.message}: ${expression}`) })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    return result.result.value
  }
  const waitFor = async (expression, message) => {
    for (let attempt = 0; attempt < 80; attempt++) { if (await evaluate(`Boolean(${expression})`)) return; await pause(100) }
    throw new Error(`${message}: ${await evaluate('document.body.innerText')}`)
  }
  const navigate = async (route) => { await send('Page.navigate', { url: baseURL + route }); await waitFor('document.querySelector("#public-content") && !document.querySelector(".ui-page-skeleton")', 'Public page failed to finish loading'); await pause(200) }
  const click = async (label) => {
    await evaluate(`(()=>{const control=[...document.querySelectorAll('button')].find(button=>button.textContent.trim()===${JSON.stringify(label)});if(!control)throw Error('Missing button: '+${JSON.stringify(label)});control.click()})()`)
    await pause(100)
  }
  const screenshot = async (name) => { const result = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(artifactDir, name), Buffer.from(result.data, 'base64')) }
  for (const width of [390, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 950, deviceScaleFactor: 1, mobile: width < 640 })
    await navigate('/')
    await evaluate("localStorage.removeItem('mts-public-calendar-position:module:11');localStorage.removeItem('mts-public-calendar-position:batch:2')")
    assert(await evaluate('document.body.innerText.includes("Anatomy") && document.body.innerText.includes("Active batches")'), 'Public discovery cards missing')
    assert(await evaluate('document.querySelector("section[aria-labelledby=upcoming-title] a").getAttribute("href") === "/public/calendar?batch_module_id=11"'), 'Upcoming class link must use the nested module ID from the public DTO')
    assert(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), `Homepage overflow at ${width}`)
    assert(await evaluate('!document.querySelector("aside")'), 'Public page must not expose the administration sidebar')
    await click('Login')
    assert.deepEqual(await evaluate('[...document.querySelectorAll("#public-login-options a")].map(link=>new URL(link.href).searchParams.get("portal"))'), ['staff', 'student', 'convener'])
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    assert(await evaluate('!document.querySelector("#public-login-options")'), 'Escape did not close portal dropdown')
    await evaluate("(()=>{const select=document.querySelector('[aria-label=Batch]');select.value='2';select.dispatchEvent(new Event('change',{bubbles:true}))})()")
    await pause(100)
    assert.equal(await evaluate('document.querySelector("section[aria-labelledby=available-modules-title]").querySelectorAll("a.ui-card").length'), 1, 'Batch module filter failed')
    await click('Clear filters')
    await evaluate("(()=>{const input=document.querySelector('input[type=search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'not a module');input.dispatchEvent(new Event('input',{bubbles:true}))})()")
    await pause(100)
    assert(await evaluate('document.body.innerText.includes("No matching modules")'), 'Module search empty state missing')
    await click('Clear filters')
    await screenshot(`home-${width}.png`)
    await navigate('/public/calendar?batch_module_id=11')
    assert(await evaluate('document.querySelector("h1").textContent === "Anatomy"'), 'Scope module heading missing')
    assert(await evaluate('!document.body.innerText.includes("Private draft topic")'), 'Unpublished class displayed')
    await click('Month')
    await waitFor('document.querySelector(".fc-dayGridMonth-view")', 'Month view failed')
    assert(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), `Calendar overflow at ${width}`)
    await evaluate("document.querySelector('.fc-event[role=button]').click()")
    assert(await evaluate('Boolean(document.querySelector("dialog[open]")) && document.querySelector("dialog").textContent.includes("Lecture Hall 1")'), 'Class details failed')
    assert.deepEqual(await evaluate('[...document.querySelectorAll("dialog ul li")].map(item=>item.textContent)'), ['Dr. Alex Perera', 'Prof. Sam Fernando'], 'Public details must display every assigned lecturer')
    await click('Close')
    await evaluate("(()=>{const event=document.querySelector('.fc-event[role=button]');event.focus();event.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))})()")
    assert(await evaluate('Boolean(document.querySelector("dialog[open]"))'), 'Keyboard class details failed')
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await pause(100)
    assert(await evaluate('!document.querySelector("dialog[open]")'), 'Escape did not close class details')
    await screenshot(`calendar-${width}.png`)
    await evaluate("document.querySelector('[aria-label=\"Previous calendar period\"]').click()")
    await pause(100)
    const rememberedTitle = await evaluate('document.querySelector("h2[aria-live]").textContent')
    await navigate('/public/calendar?batch_module_id=11')
    assert.equal(await evaluate('document.querySelector("h2[aria-live]").textContent'), rememberedTitle, 'Last calendar date was not restored')
    assert(await evaluate('Boolean(document.querySelector(".fc-dayGridMonth-view"))'), 'Last calendar view was not restored')
    await navigate('/public/calendar?batch_id=2')
    assert(await evaluate('document.querySelector("h1").textContent === "B2026"'), 'Batch scope heading failed')
    await click('Month')
    await waitFor('document.querySelector(".fc-dayGridMonth-view")', 'Batch month view failed')
    assert(await evaluate('document.body.innerText.includes("Cell metabolism") && !document.body.innerText.includes("Anatomy overview")'), 'Scoped public classes failed')
    await navigate('/public/calendar')
    assert(await evaluate('document.body.innerText.includes("Choose a timetable first")'), 'Missing scope empty state failed')
    emptyData = true
    await navigate('/')
    assert(await evaluate('document.body.innerText.includes("No active batches yet") && document.body.innerText.includes("No upcoming classes") && document.body.innerText.includes("No batch modules available yet")'), 'Public homepage empty states failed')
    await navigate('/public/calendar?batch_module_id=11')
    assert(await evaluate('document.body.innerText.includes("No published classes yet") && Boolean(document.querySelector(".fc"))'), 'Empty timetable should keep calendar usable')
    emptyData = false
    failedHome = true
    await navigate('/')
    assert(await evaluate('document.body.innerText.includes("Timetables are temporarily unavailable")'), 'Public error state missing')
    failedHome = false
    await click('Try again')
    await waitFor('document.body.innerText.includes("Anatomy")', 'Retry failed')

    for (const route of ['/dashboard', '/users', '/unrecognized-startup-page']) {
      await navigate(route)
      assert.equal(await evaluate('location.pathname'), '/', `Guest startup at ${route} must return to the public homepage`)
      assert(await evaluate('document.body.innerText.includes("Active batches") && !document.querySelector("#login-title")'), `Guest startup at ${route} must not require login`)
    }
    const documentStartedAt = await evaluate('performance.timeOrigin')
    await send('Page.reload')
    await pause(200)
    await waitFor(`performance.timeOrigin !== ${documentStartedAt} && document.querySelector("#public-content") && document.body.innerText.includes("Anatomy")`, 'Reloaded homepage failed')
    assert.equal(await evaluate('location.pathname'), '/', 'Reload must keep the public homepage')
    await click('Login')
    await evaluate("document.querySelector('#public-login-options a[href=\"/login?portal=staff\"]').click()")
    await waitFor('document.querySelector("#login-title")', 'Optional staff login failed to open')
    assert.equal(await evaluate('location.pathname + location.search'), '/login?portal=staff', 'Explicit login selection must remain available')
    assert.equal(await evaluate('document.querySelector("#login-portal").value'), 'staff', 'Explicit staff login must retain the selected portal')
    await navigate('/')
  }
  assert(requests.some((request) => request.path === '/api/public/classes' && request.search.includes('batch_id=2')), 'Batch scope was not sent to API')
  assert(requests.some((request) => request.path === '/api/public/classes' && request.search.includes('batch_module_id=11')), 'Module scope was not sent to API')
  assert(requests.every((request) => request.method === 'GET' && request.path.startsWith('/api/public/')), 'Public browsing made authenticated or mutating requests')

  await evaluate("localStorage.setItem('token','expired-viewer-session');localStorage.setItem('user',JSON.stringify({id:100,name:'Expired viewer',role:{id:2,name:'System Admin',canonical_id:2}}))")
  await navigate('/dashboard')
  assert.equal(await evaluate('location.pathname'), '/', 'An expired session must return to the public homepage')
  assert(await evaluate('document.body.innerText.includes("Active batches") && !document.querySelector("#login-title")'), 'An expired session must not force viewer login')
  assert(await evaluate('!localStorage.getItem("token") && !localStorage.getItem("user")'), 'An invalid saved session must be cleared')
  const sessionChecks = requests.filter((request) => request.path === '/api/auth/me').length
  // Development StrictMode can repeat the initial authentication effect.
  assert(sessionChecks >= 1 && sessionChecks <= 2, 'Only the saved session should trigger initial authentication validation')
  await navigate('/public/calendar?batch_module_id=11')
  assert(await evaluate('document.querySelector("h1").textContent === "Anatomy"'), 'Public calendar must remain available after an expired session')
  assert.equal(requests.filter((request) => request.path === '/api/auth/me').length, sessionChecks, 'Public browsing must not restart authentication after clearing the saved session')
  assert(requests.every((request) => request.method === 'GET' && (request.path.startsWith('/api/public/') || request.path === '/api/auth/me')), 'Viewer startup made unexpected authenticated or mutating requests')
  assert.deepEqual(errors, [], 'Browser runtime exceptions')
  console.log('PASS: Public cards, module search/batch filtering, login portals, scoped published calendars, keyboard/click class details, browser date/view memory, empty/error/retry states, guest startup and reload without login, optional explicit login, expired-session recovery, no mutations or runtime exceptions, no overflow at 390px and 1440px.')
  console.log(`Screenshots and temporary profile: ${artifactDir}`)
}
run().catch((error) => { console.error(error); process.exitCode = 1 }).finally(() => { socket?.close(); browser?.kill(); vite?.kill() })
