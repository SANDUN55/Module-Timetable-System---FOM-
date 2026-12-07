const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const os = require('node:os')
const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')

const port = 4192
const debugPort = 9239
const roleNames = { 1: 'Super Admin', 2: 'System Admin', 3: 'Manager', 4: 'Module Chair', 5: 'Timetable Manager', 6: 'Lecturer', 7: 'Batch Representative' }
const account = (role) => ({ id: role, name: `Role ${role}`, username: `role${role}`, user_auth: 'm', is_active: true, role_id: role, role: { id: role, canonical_id: role, name: roleNames[role] }, staff_id: [5, 6].includes(role) ? 17 : null, staff: [5, 6].includes(role) ? { id: 17, first_name: 'Asha', last_name: 'Perera' } : null })
let activeUser = account(1)
const staff = [{ id: 17, first_name: 'Asha', last_name: 'Perera', staff_code: 'ST017', is_active: true }, { id: 18, first_name: 'Nimal', last_name: 'Silva', staff_code: 'ST018', is_active: true }]
const representative = { id: 37, name: 'Student One', student_id: 'MED037', batch_id: 1, user_id: null, is_active: true, batch: { id: 1, batch_number: 1 } }
const batchModule = { id: 41, batch_id: 1, module_id: 1, co_chair_id: 17, is_active: true, status: 'draft', batch: { id: 1, batch_number: 1, is_active: true }, module: { id: 1, code: 'MED101', name: 'Medicine', is_active: true }, representatives: [representative] }
const completed = { id: 101, topic: 'Completed lecture', status: 'published', class_date: '2026-10-01', start_time: '08:00', end_time: '09:00', venue: 'Hall A', can_report_attendance: true, attendance_report: null, batch_module_id: 41, batch_module: batchModule, activity_type_id: 1, activity_type: { id: 1, name: 'Lecture' }, staff: [staff[0]] }
const classes = [completed, { ...completed, id: 102, topic: 'Future lecture', class_date: '2099-10-01', can_report_attendance: false }]
let users = [account(1), { ...account(6), username: 'lecturer' }, account(7)]
const mutations = []
const errors = []
let browser, server, socket
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mts-rbac-check-'))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function run() {
  server = http.createServer((req, res) => {
    const route = req.url.split('?')[0]
    const file = path.join(path.resolve(__dirname, '../../..'), 'dist', route === '/' || !path.extname(route) ? 'index.html' : route)
    if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return }
    res.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.png') ? 'image/png' : 'text/html')
    res.end(fs.readFileSync(file))
  }).listen(port, '127.0.0.1')
  browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
  console.log('Starting isolated browser checks.');
  let targets
  for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`, { signal: AbortSignal.timeout(400) })).json(); break } catch { await sleep(100) } }
  assert.ok(targets, 'Headless Chrome did not start'); console.log('Browser debug target connected.');
  socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0
  const pending = new Map()
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; const timer = setTimeout(() => { pending.delete(id); reject(new Error('Browser request timed out: ' + method)) }, 10000); pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params })) })
  const fulfill = (id, data, code = 200) => send('Fetch.fulfillRequest', { requestId: id, responseCode: code, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }], body: Buffer.from(JSON.stringify(data)).toString('base64') })
  socket.addEventListener('message', async (event) => {
    const data = JSON.parse(event.data)
    if (data.id) { const request = pending.get(data.id); pending.delete(data.id); clearTimeout(request?.timer); if (data.error) request?.reject(data.error); else request?.resolve(data.result); return }
    if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text)
    if (data.method !== 'Fetch.requestPaused') return
    try {
      const request = data.params.request
      const requestId = data.params.requestId
      const route = new URL(request.url).pathname.replace('/api', '')
      if (request.method === 'OPTIONS') { await fulfill(requestId, {}, 204); return }
      const payload = request.postData ? JSON.parse(request.postData) : {}
      if (request.method !== 'GET') mutations.push({ route, payload })
      if (route === '/auth/me') { await fulfill(requestId, activeUser ? { success: true, data: activeUser } : { message: 'Unauthenticated' }, activeUser ? 200 : 401); return }
      if (route === '/auth/login') { activeUser = account(payload.portal === 'staff' ? 6 : payload.portal === 'student' ? 7 : 1); await fulfill(requestId, { success: true, data: { token: 'checked-token', user: activeUser } }); return }
      if (route === '/users' && request.method === 'POST') { const created = { ...account(Number(payload.role_ids?.[0] || payload.role_id)), ...payload, id: 20, roles: payload.role_ids.map((id) => account(id).role), is_active: true, batch_representative: payload.representative_profile ? { ...representative, ...payload.representative_profile, user_id: 20, name: payload.name, email: payload.email } : null }; users.push(created); await fulfill(requestId, { success: true, data: created, message: 'User created.' }); return }
      if (/^\/users\/\d+\/identity$/.test(route)) { const id = Number(route.split('/')[2]); const updated = { ...users.find((user) => user.id === id), ...payload, staff: staff.find((item) => item.id === payload.staff_id) }; users = users.map((user) => user.id === id ? updated : user); await fulfill(requestId, { success: true, data: updated, message: 'Account linked.' }); return }
      if (route === '/users/assign-staff') {
        const person = staff.find((item) => item.id === payload.staff_id);
        let current = users.find((item) => item.staff_id === payload.staff_id || item.username === payload.username);
        const updated = { ...(current || account(payload.role_ids[0])), id: current?.id || 21, username: current?.username || payload.username, user_auth: current?.user_auth || payload.user_auth, staff_id: person.id, staff: person, roles: payload.role_ids.map((id) => account(id).role), role: account(payload.role_ids[0]).role };
        users = [...users.filter((item) => item.id !== updated.id), updated];
        await fulfill(requestId, { success: true, data: updated, message: 'Staff roles saved.' }, current ? 200 : 201); return;
      }
      if (/^\/users\/\d+\/roles$/.test(route)) {
        const id = Number(route.split('/')[2]);
        const updated = { ...users.find((item) => item.id === id), ...payload, roles: payload.role_ids.map((value) => account(value).role), role: account(payload.role_ids[0]).role };
        users = users.map((item) => item.id === id ? updated : item);
        await fulfill(requestId, { success: true, data: updated, message: 'Roles saved.' }); return;
      }
      if (route.endsWith('/attendance')) { await fulfill(requestId, { success: true, data: { id: 1, ...payload, reported_by: activeUser.id }, message: 'Confirmation saved.' }); return }
      const fixtures = { '/roles': Object.keys(roleNames).map((id) => account(Number(id)).role), '/users': users, '/staff': staff.map((person) => ({ ...person, user: users.find((item) => item.staff_id === person.id) || null })), '/batch-representatives': [representative], '/batch-modules': [batchModule], '/batch-modules/41': batchModule, '/classes': classes, '/classes/101': completed, '/activity-types': [completed.activity_type], '/holidays': [], '/batches': [batchModule.batch], '/modules': [batchModule.module], '/strands': [], '/public/home': { batches: [batchModule.batch], batch_modules: [batchModule], upcoming_classes: [classes[1]] } }
      await fulfill(requestId, { success: true, data: fixtures[route] || [] })
    } catch (error) { errors.push(String(error)) }
  })
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('token','mock-session'); localStorage.setItem('user',${JSON.stringify(JSON.stringify(account(1)))}); window.alert=()=>{throw new Error('Native alert used')}; window.confirm=()=>{throw new Error('Native confirm used')};` })
  const evaluate = async (expression) => { const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value }
  const waitFor = async (expression) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50) } throw new Error(`Timed out: ${expression}; ${await evaluate('document.body.innerText')}`) }
  const go = async (route, expected = route.split('?')[0]) => { await send('Page.navigate', { url: `http://127.0.0.1:${port}${route}` }); await waitFor(`location.pathname===${JSON.stringify(expected)} && Boolean(document.querySelector('.app-shell,[role="dialog"],#username,#public-content'))`); await sleep(120); assert.equal(await evaluate('location.pathname'), expected) }
  const select = async (selector, value) => { await evaluate(`(()=>{const element=document.querySelector(${JSON.stringify(selector)});if(!element)throw new Error('Missing select');element.value=${JSON.stringify(String(value))};element.dispatchEvent(new Event('change',{bubbles:true}))})()`); await sleep(60) }
  const input = async (selector, value) => { await evaluate(`(()=>{const element=document.querySelector(${JSON.stringify(selector)});if(!element)throw new Error('Missing input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(element,${JSON.stringify(value)});element.dispatchEvent(new Event('input',{bubbles:true}))})()`); await sleep(50) }
  const click = (label) => evaluate(`(()=>{const button=[...document.querySelectorAll('button')].find((item)=>item.textContent.trim()===${JSON.stringify(label)}&&!item.disabled);if(!button)throw new Error('Missing enabled button: ${label}');button.click()})()`)
  for (const width of process.argv.includes('--quick') ? [] : [390, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 640 })
    for (let role = 1; role <= 7; role++) {
      activeUser = account(role)
      await go('/dashboard')
      const navigation = await evaluate('[...document.querySelectorAll("aside a")].map((item)=>item.getAttribute("href"))')
      const expected = role <= 2 ? ['/dashboard', '/timetable', '/modules', '/batches', '/strands', '/batch-modules', '/representatives', '/timetable-managers', '/classes', '/tentative-timetable', '/published-classes', '/holidays', '/batch-representatives', '/staff', '/users'] : [3, 4].includes(role) ? ['/dashboard'] : role === 7 ? ['/dashboard', '/timetable', '/batch-modules', '/my-classes'] : ['/dashboard', '/timetable', '/batch-modules', '/classes', '/published-classes']
      if ([1, 2, 5].includes(role)) expected.splice(expected.indexOf('/classes') + 1, 0, '/classes/create?type=group')
      assert.deepEqual(navigation, expected, `Navigation differs for role ${role}`)
      assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'), `Dashboard overflow, role ${role}, ${width}px`)
      for (const route of ['/users', '/classes/create', '/classes/101/edit', '/classes/101/schedule', '/tentative-timetable', '/classes', '/published-classes', '/my-classes', '/batch-modules', '/batch-modules/41/timetable', '/timetable', '/holidays']) {
        const allowed = route === '/classes/create' ? [1, 2, 5] : ['/classes', '/published-classes'].includes(route) ? [1, 2, 5, 6] : route === '/my-classes' ? [1, 2, 7] : ['/batch-modules', '/batch-modules/41/timetable', '/timetable'].includes(route) ? [1, 2, 5, 6, 7] : [1, 2]
        await go(route, allowed.includes(role) ? route : '/dashboard')
      }
      console.log(`PASS role ${role}: ${width}px navigation and route permissions.`)
    }
  }
  console.log('Checking manager controls and login portals.');
  activeUser = account(5)
  for (const route of ['/classes', '/published-classes', '/batch-modules/41/timetable', '/timetable']) {
    await go(route)
    assert.equal(await evaluate('[...document.querySelectorAll("button,a")].filter((element)=>/^(Edit|Delete|Postpone|Reschedule|Publish) class$/i.test(element.title || element.getAttribute("aria-label") || element.textContent.trim())).length'), 0, `Timetable manager has management actions in ${route}`)
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'), `Timetable manager page overflow in ${route}`)
  }
  for (const portal of ['staff', 'student', 'convener']) {
    activeUser = null
    await go(`/login?portal=${portal}`)
    assert.equal(await evaluate('document.querySelector("#login-portal-native").value'), portal)
    await input('#username', 'portal-user')
    await input('#password', 'password123')
    await click('Sign in')
    await waitFor('location.pathname==="/dashboard" && Boolean(document.querySelector(".app-shell"))')
    assert.equal(mutations.at(-1).payload.portal, portal)
  }
  activeUser = account(1)
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true })
  await go('/users')
  const roleCheck = async (label) => { const selected = await evaluate(`Boolean(document.querySelector('[aria-label="Remove ${label} role"]'))`); if (selected) await evaluate(`document.querySelector('[aria-label="Remove ${label} role"]').click()`); else await choose('#account-role', label); await sleep(60) };
  const choose = async (selector, label) => { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); await waitFor('Boolean(document.querySelector(".shared-select-popup"))'); await evaluate(`(()=>{const option=[...document.querySelectorAll('.shared-select-popup [role=option]')].find((item)=>item.textContent.includes(${JSON.stringify(label)}));if(!option)throw new Error('Missing option');option.click()})()`); await sleep(60) };
  console.log('Checking local creation and staff role management.');
  const beforeUserLoad = mutations.length;
  await click('Add user (local login)');
  await roleCheck('Batch Representative');
  await waitFor('document.querySelector("#account-batch-native")?.options.length>=2');
  assert.equal(await evaluate('Boolean(document.querySelector("#account-representative"))'), false, 'Existing representative picker was removed');
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'), 'Mobile account dialog overflow');
  await input('input[name="student_id"]', 'MED-LOCAL-001');
  await choose('#account-batch', '1');
  await input('input[name="name"]', 'Student Account');
  await input('input[name="username"]', 'student-account');
  await input('input[name="email"]', 'student.account@example.test');
  await input('input[name="password"]', 'password123');
  await input('input[name="password_confirmation"]', 'password123');
  await click('Create user'); await waitFor('!document.querySelector("[role=dialog]")');
  assert.equal(mutations.length, beforeUserLoad + 1);
  assert.equal(Object.hasOwn(mutations.at(-1).payload, 'representative_id'), false);
  assert.deepEqual(mutations.at(-1).payload.representative_profile, { batch_id: 1, student_id: 'MED-LOCAL-001' });
  assert.equal(mutations.at(-1).payload.staff_id, null);
  assert.equal(mutations.at(-1).payload.user_auth, 'm');
  assert.deepEqual(mutations.at(-1).payload.role_ids.map(Number), [7]);
  await evaluate(`document.querySelector(${JSON.stringify('[aria-label="Link account record for lecturer"]')}).click()`);
  await waitFor('document.querySelector("#account-staff-native")?.options.length>=3 && !document.querySelector("#account-staff").disabled');
  assert.equal(await evaluate('document.querySelector("#account-staff-native").value'), '17');
  await choose('#account-staff', 'Nimal'); await click('Save account link'); await waitFor('!document.querySelector("[role=dialog]")');
  assert.equal(mutations.at(-1).route, '/users/6/identity');
  assert.equal(mutations.at(-1).payload.staff_id, 18);
  await click('Assign staff roles');
  await waitFor('document.querySelector("#account-staff-native")?.options.length>=3 && !document.querySelector("#account-staff").disabled');
  await choose('#account-staff', 'Asha'); await input('input[name=username]', 'directory-account');
  await input('input[name=email]', 'directory.account@example.test');
  assert.equal(await evaluate('Boolean(document.querySelector("input[name=password]"))'), false, 'External account must not request a local password');
  await roleCheck('Lecturer'); await roleCheck('Timetable Manager');
  await click('Save roles'); await waitFor('!document.querySelector("[role=dialog]")');
  assert.equal(mutations.at(-1).route, '/users/assign-staff');
  assert.equal(mutations.at(-1).payload.user_auth, 'l');
  assert.deepEqual(mutations.at(-1).payload.role_ids, [6, 5]);
  assert.equal('password' in mutations.at(-1).payload, false);
  assert.ok(await evaluate('document.body.innerText.includes("External")'));
  assert.equal(await evaluate(`Boolean(document.querySelector(${JSON.stringify('[aria-label="Reset password for directory-account"]')}))`), false);
  await click('Assign staff roles');
  await waitFor('!document.querySelector("#account-staff").disabled');
  await choose('#account-staff', 'Asha');
  assert.ok(await evaluate('document.body.innerText.includes("Updating existing account: directory-account")'));
  assert.equal(await evaluate('document.querySelector("input[name=username]").readOnly'), true);
  await roleCheck('Timetable Manager'); await click('Save roles'); await waitFor('!document.querySelector("[role=dialog]")');
  assert.equal(mutations.at(-1).payload.staff_id, 17);
  assert.deepEqual(mutations.at(-1).payload.role_ids, [6]);
  assert.equal('user_auth' in mutations.at(-1).payload, false, 'Role edits must preserve authentication');
  assert.equal(users.filter((item) => item.username === 'directory-account').length, 1);
  await evaluate(`document.querySelector(${JSON.stringify('[aria-label="Edit roles for directory-account"]')}).click()`);
  await roleCheck('Timetable Manager'); await click('Save roles'); await waitFor('!document.querySelector("[role=dialog]")');
  assert.equal(mutations.at(-1).route, '/users/21/roles');
  assert.deepEqual(mutations.at(-1).payload.role_ids, [6, 5]);
  activeUser = account(7)
  await go('/my-classes')
  assert.equal(await evaluate('[...document.querySelectorAll("tbody button")].filter((button)=>button.disabled).length'), 1, 'Future class confirmation must be disabled')
  await click('Confirm class')
  await waitFor('document.querySelector("[role=dialog]")?.contains(document.activeElement)')
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'), 'Representative dialog overflow')
  await evaluate('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))')
  await waitFor('!document.querySelector("[role=dialog]")')
  await click('Confirm class')
  await select('[role="dialog"] select', 'false')
  await click('Save confirmation')
  await waitFor('!document.querySelector("[role=dialog]") && document.body.innerText.includes("Not held")')
  assert.equal(mutations.at(-1).route, '/classes/101/attendance')
  assert.equal(mutations.at(-1).payload.was_held, false)
  assert.deepEqual(errors, [])
  console.log(`PASS: ${process.argv.includes('--quick') ? 'remaining role controls' : 'all seven roles at mobile and desktop widths and guarded routes'}; three login portals; searchable account linking; representative confirmation and keyboard dismissal; no runtime errors.`)
}

run().catch((error) => { console.error(error); process.exitCode = 1 }).finally(() => { socket?.close(); browser?.kill(); server?.close(); console.log(`Temporary browser profile: ${profile}`) })
