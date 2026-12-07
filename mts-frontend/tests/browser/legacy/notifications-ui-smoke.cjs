/* Run with node notifications-ui-smoke.cjs while Vite is running. All API calls are mocked. */
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict')
const { spawn, spawnSync } = require('node:child_process')
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const source = spawnSync('php', [path.resolve(path.resolve(__dirname, '../../..'), '../mts-api/tests/Fixtures/notification_ui_fixture.php')], { encoding: 'utf8', windowsHide: true })
assert.equal(source.status, 0, source.stderr)
const fixture = JSON.parse(source.stdout)
const roles = [{ id: 20, canonical_id: 2, name: 'System Admin' }, { id: 60, canonical_id: 6, name: 'Lecturer' }]
const baseUser = { id: 17, name: 'Notification Administrator', username: 'notification.review', email: 'review@example.test', user_auth: 'm', is_active: true, role: roles[0], roles: [roles[0]], active_role: roles[0], permissions: ['notifications.manage'] }
let activeUser = baseUser, browser, socket, sequence = 0, overviewFailure = false, store
const pending = new Map(), writes = [], errors = []
const output = path.resolve(path.resolve(__dirname, '../../..'), '../.tmp')
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) })
async function evaluate(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value }
async function until(expression) { for (let i = 0; i < 120; i++) { if (await evaluate(expression)) return; await pause(60) } throw Error('Timeout: ' + expression + '\n' + await evaluate('location.href+"\\n"+document.body.innerText.slice(-1800)')) }
async function click(selector) { await evaluate("[...document.querySelectorAll('[aria-label=\"Dismiss notification\"]')].forEach(b=>b.click())"); await evaluate('document.querySelector(' + JSON.stringify(selector) + ').scrollIntoView({block:"center",inline:"center"})'); await pause(70); const p = await evaluate('(()=>{const r=document.querySelector(' + JSON.stringify(selector) + ').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()'); await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p, button: 'left', clickCount: 1 }) }
async function button(text, root = 'main') { await evaluate('(()=>{const b=[...document.querySelectorAll(' + JSON.stringify(root + ' button') + ')].find(b=>b.textContent.trim()===' + JSON.stringify(text) + ');if(!b)throw Error("Missing button");b.click()})()'); await pause(100) }
async function fill(selector, value, tag = 'HTMLInputElement') { await evaluate('(()=>{const e=document.querySelector(' + JSON.stringify(selector) + ');Object.getOwnPropertyDescriptor(' + tag + '.prototype,"value").set.call(e,' + JSON.stringify(value) + ');e.dispatchEvent(new Event("input",{bubbles:true}))})()') }
async function navigate(route) { await send('Page.navigate', { url: 'about:blank' }); await until("location.href==='about:blank'"); await send('Page.navigate', { url: 'http://127.0.0.1:5173' + route }) }
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(output, name + '.png'), Buffer.from(r.data, 'base64')) }
function reset() {
  store = { global: false, events: structuredClone(fixture.events), templates: structuredClone(fixture.templates),
    users: [{ id: 31, name: 'Example Lecturer', username: 'lecturer.example', email: 'lecturer@example.test', roles: ['Lecturer'], preferences: {}, notification_count: 2 }],
    logs: [{ id: 901, event_key: 'class_drafted', type: 'class_drafted', recipient_user_id: 31, recipient_email: 'lecturer@example.test', recipient: { name: 'Example Lecturer' }, status: 'failed', attempt_count: 3, error_message: 'The mail transport could not accept the message.', delivery_uncertain: false, subject: 'MTS draft class', created_at: new Date().toISOString(), related_type: 'class', related_id: 77, payload: { rendered: { body: 'A draft class was assigned.' }, attempts: [1, 2, 3].map(attempt => ({ attempt, status: 'failed', started_at: new Date().toISOString(), finished_at: new Date().toISOString(), error_message: 'The mail transport could not accept the message.' })) } }] }
}
async function run() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mts-notification-ui-'))
  const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=9251', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
  let targets
  for (let i = 0; i < 70; i++) { try { targets = await (await fetch('http://127.0.0.1:9251/json', { signal: AbortSignal.timeout(500) })).json(); break } catch { await pause(100) } }
  assert(targets, 'Chrome did not start')
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  socket.addEventListener('message', async ({ data: raw }) => {
    const m = JSON.parse(raw)
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p?.reject(m.error) : p?.resolve(m.result); return }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)
    if (m.method !== 'Fetch.requestPaused') return
    const { requestId, request } = m.params, url = new URL(request.url), route = url.pathname.replace('/api', '')
    try {
      let status = request.method === 'OPTIONS' ? 204 : 200, data = [], message, validation, extra = {}
      if (request.method === 'GET') {
        if (route === '/auth/me') data = activeUser
        else if (route === '/notification-settings') {
          if (overviewFailure) { status = 500; message = 'Could not load notification settings.' }
          data = { global_enabled: store.global, events: store.events, recipient_categories: fixture.categories, statistics: { pending: 1, sent: 9, failed: 2, skipped: 3 }, pending_events: 0, last_delivery_at: null }
        } else if (route === '/notification-settings/users') { data = store.users.filter(u => !url.searchParams.get('search') || (u.name + u.username + u.email).includes(url.searchParams.get('search'))); extra = { current_page: 1, last_page: 1, total: data.length } }
        else if (route === '/notification-templates') { data = store.templates; extra.variables = fixture.variables }
        else if (route.startsWith('/notification-templates/')) { data = store.templates.find(t => t.event_key === route.split('/')[2]); extra.variables = fixture.variables }
        else if (route === '/notification-logs') { data = store.logs.filter(log => (!url.searchParams.get('status') || log.status === url.searchParams.get('status')) && (!url.searchParams.get('user_id') || log.recipient_user_id === Number(url.searchParams.get('user_id')))); extra = { current_page: 1, last_page: 1, total: data.length } }
        else if (route.startsWith('/notification-logs/')) data = store.logs.find(log => log.id === Number(route.split('/')[2]))
        else if (route === '/notification-mail-status') data = { mailer: 'log', delivery_mode: 'local_testing', from_address: 'mts@example.test', from_name: 'MTS', queue_ready: true, ready: true, queued_jobs: 1, waiting_events: 0, last_worker_activity: null, notes: ['Credentials stay on the server.', 'The log mailer does not send to an inbox.'] }
        else if (route === '/reschedule-request-notifications') data = { count: 0, unread_count: 0, requests: [] }
        else if (route === '/lecturer-hours') data = { months: [] }
      } else if (request.method !== 'OPTIONS') {
        const payload = JSON.parse(request.postData || '{}')
        writes.push({ method: request.method, route, payload })
        if (route === '/notification-settings/global') { store.global = payload.is_enabled; data = payload }
        else if (route.startsWith('/notification-settings/events/')) { const item = store.events.find(e => e.event_key === route.split('/')[3]); Object.assign(item, payload); data = item }
        else if (route.startsWith('/notification-settings/users/')) { const item = store.users.find(u => u.id === Number(route.split('/')[3])); Object.assign(item.preferences, payload.preferences, { '*': payload.is_enabled }); data = item }
        else if (route.startsWith('/notification-templates/')) {
          const key = route.split('/')[2], item = store.templates.find(t => t.event_key === key)
          if (route.endsWith('/preview')) { data = fixture.preview }
          else if (route.endsWith('/restore')) { Object.assign(item, fixture.templates.find(t => t.event_key === key)); data = item }
          else { Object.assign(item, payload); data = item }
        } else if (route.startsWith('/notification-logs/') && route.endsWith('/retry')) { const item = store.logs.find(log => log.id === Number(route.split('/')[2])); item.status = 'pending'; item.error_message = null; data = item }
        else if (route === '/notification-test-email') { status = 202; data = { id: 999, status: 'pending' } }
        else throw Error('Unexpected write: ' + route)
        message = 'Notification settings saved.'
      }
      await send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: 'GET,POST,PUT,OPTIONS' }], ...(status === 204 ? {} : { body: Buffer.from(JSON.stringify({ success: status < 400, data, message, errors: validation, ...extra })).toString('base64') }) })
    } catch (e) { if (!String(e.message).includes('InterceptionId')) errors.push(e.stack || e.message) }
  })
  await send('Runtime.enable'); await send('Page.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "if(location.origin==='http://127.0.0.1:5173')localStorage.setItem('token','isolated-notification-ui-review')" })
  for (const [width, height] of [[1440, 1000], [390, 844]]) {
    reset(); activeUser = baseUser
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 })
    await navigate('/notifications')
    await until("Boolean(document.querySelector('.notification-statistics'))")
    assert(await evaluate("Boolean(document.querySelector('nav [href=\"/notifications\"]'))"), 'Notifications missing from admin navigation')
    await shot('notification-overview-' + width)
    await click('[aria-label="Enable automated email notifications"]')
    await until("document.querySelector('[aria-label=\"Enable automated email notifications\"]').getAttribute('aria-checked')==='true'")
    assert.equal(store.global, true)
    await button('Notification Rules')
    await until("Boolean(document.querySelector('[data-event=class_drafted]'))")
    await click('[aria-label="Class drafted"]')
    await button('Save', '[data-event=class_drafted]')
    await until("document.querySelector('[data-event=class_drafted] button').getAttribute('aria-checked')==='false'")
    assert.equal(store.events.find(e => e.event_key === 'class_drafted').is_enabled, false)
    await button('Recipient Management')
    await until("Boolean(document.querySelector('.notification-recipient-options'))")
    await evaluate("[...document.querySelectorAll('[data-event=class_rescheduled] label')].find(l=>l.textContent.includes('module chair')).querySelector('input').click()")
    await button('Save', '[data-event=class_rescheduled]')
    await until("!document.querySelector('[data-event=class_rescheduled] .notification-actions button:not(:disabled)')")
    assert.equal(store.events.find(e => e.event_key === 'class_rescheduled').recipient_rules.module_chair, true)
    await button('User Preferences')
    await until("Boolean(document.querySelector('.notification-admin tbody'))")
    await fill('[aria-label="Search notification users"]', 'lecturer.example')
    await until("document.querySelector('.notification-admin tbody')?.innerText.includes('Example Lecturer')")
    await button('Preferences')
    await until("Boolean(document.querySelector('dialog[open]'))")
    await click('[aria-label="All automated emails for this user"]')
    await click('[aria-label="Class drafted for this user"]')
    await button('Save preferences', 'dialog[open]')
    await until("!document.querySelector('dialog[open]')")
    assert.equal(store.users[0].preferences['*'], false)
    assert.equal(store.users[0].preferences.class_drafted, false)
    await button('History')
    await until("location.search.includes('user_id=31') && Boolean(document.querySelector('.notification-user-filter'))")
    await button('View details')
    await until("Boolean(document.querySelector('dialog[open] .notification-log-body'))")
    assert.equal(await evaluate("document.querySelectorAll('dialog[open] .notification-attempts li').length"), 3)
    await button('Retry email', 'dialog[open]')
    await until("document.querySelector('dialog[open] .notification-badge')?.innerText.toLowerCase()==='pending'")
    await button('Close', 'dialog[open]')
    await button('Email Templates')
    await until("Boolean(document.querySelector('.notification-template-grid textarea'))")
    await fill('.notification-template-grid input', 'Updated {{module_code}} subject')
    await button('Save template')
    assert.equal(writes.at(-1).method, 'PUT')
    assert.equal(writes.at(-1).payload.subject, 'Updated {{module_code}} subject')
    await button('Preview email')
    await until("Boolean(document.querySelector('.notification-preview iframe'))")
    assert.equal(await evaluate("document.querySelector('.notification-preview iframe').getAttribute('sandbox')"), '')
    await shot('notification-template-' + width)
    await button('Restore default')
    await until("Boolean(document.querySelector('[role=alertdialog]'))")
    await button('Confirm', '[role=alertdialog]')
    await until("document.querySelector('.notification-template-grid input').value!=='Updated {{module_code}} subject'")
    await button('Email Configuration')
    await until("Boolean(document.querySelector('.notification-test-form'))")
    await fill('.notification-test-form input', 'test@example.test')
    await button('Send test email')
    await until("document.querySelector('.notification-success')?.innerText.includes('Test email queued')")
    assert.deepEqual(writes.at(-1), { method: 'POST', route: '/notification-test-email', payload: { email: 'test@example.test' } })
    assert(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'), 'Notification page has horizontal overflow')
    console.log(width + 'px: all seven tabs, global/event rules, recipients, user preferences/history, templates/preview/default restore, retries and test email passed.')
  }
  overviewFailure = true
  await navigate('/notifications'); await until("document.body.innerText.includes('Could not load notification settings.')")
  overviewFailure = false; await button('Try again')
  await until("Boolean(document.querySelector('.notification-statistics'))")
  activeUser = { ...baseUser, role: roles[1], roles: [roles[1]], active_role: roles[1] }
  await navigate('/notifications'); await until("location.pathname==='/dashboard'")
  assert(!await evaluate("Boolean(document.querySelector('nav [href=\"/notifications\"]'))"), 'Lecturer has notification management navigation')
  assert.deepEqual(errors, [], 'Browser exceptions')
  console.log('PASS: notification administration desktop/mobile and loading recovery; lecturer denied; every API intercepted, no real settings or emails changed.')
}
run().catch(e => { console.error(e); process.exitCode = 1 }).finally(async () => { try { if (socket?.readyState === 1) await send('Browser.close') } catch {} socket?.close(); browser?.kill() })
