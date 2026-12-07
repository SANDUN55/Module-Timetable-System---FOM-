const assert = require('node:assert/strict')
const { createBrowser } = require('./support/browser.cjs')

const adminRole = { id: 2, canonical_id: 2, name: 'System Admin' }
const lecturerRole = { id: 6, canonical_id: 6, name: 'Lecturer' }
const adminToken = 'portal-regression-existing-admin'
const staffToken = 'portal-regression-staff-session'
const admin = { id: 201, username: 'portal-admin', name: 'Portal Admin', user_auth: 'm', is_active: true,
  role: adminRole, roles: [adminRole], active_role: adminRole, switchable_roles: [adminRole], permissions: [] }
const lecturer = { id: 202, username: 'portal-lecturer', name: 'Portal Lecturer', user_auth: 'm', is_active: true,
  role: adminRole, roles: [adminRole, lecturerRole], active_role: lecturerRole, switchable_roles: [lecturerRole], permissions: [] }
const portalError = 'This account belongs to a different login portal. Please choose the correct portal.'

async function run() {
  const browser = await createBrowser({ port: 4221, debugPort: 9281 })
  const { socket, send, evaluate, until } = browser
  const errors = []
  const loginRequests = []
  socket.addEventListener('message', async ({ data }) => {
    const event = JSON.parse(data)
    if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text)
    if (event.method !== 'Fetch.requestPaused') return
    const { request, requestId } = event.params
    let responseCode = 200, payload = { success: true, data: [] }
    try {
      const route = new URL(request.url).pathname.replace('/api', '')
      const authorization = Object.entries(request.headers).find(([key]) => key.toLowerCase() === 'authorization')?.[1]
      if (request.method === 'OPTIONS') responseCode = 204
      else if (request.method === 'POST') {
        assert.equal(route, '/auth/login', 'The regression only sends mocked login requests')
        const values = JSON.parse(request.postData)
        loginRequests.push(values)
        assert.equal(values.portal, 'staff', 'The selected Staff portal is sent to the server')
        if (values.username === admin.username) {
          responseCode = 403
          payload = { success: false, message: portalError }
        } else {
          assert.equal(values.username, lecturer.username)
          payload = { success: true, data: { user: lecturer, token: staffToken } }
        }
      } else {
        assert.equal(request.method, 'GET')
        if (route === '/auth/me') payload.data = authorization === `Bearer ${staffToken}` ? lecturer : admin
        else if (route === '/public/home') payload.data = { batches: [], batch_modules: [], upcoming_classes: [], timezone: 'Asia/Colombo', server_time: '2026-11-02T12:00:00+05:30' }
        else if (route === '/reschedule-request-notifications') payload.data = { count: 0, requests: [] }
        else if (route === '/lecturer-hours') payload.data = { months: [] }
      }
    } catch (error) {
      errors.push(error.stack || error.message)
      responseCode = 500
      payload = { success: false, message: 'Mock assertion failed' }
    }
    await send('Fetch.fulfillRequest', { requestId, responseCode,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }],
      body: responseCode === 204 ? undefined : Buffer.from(JSON.stringify(payload)).toString('base64') })
  })

  const navigate = (route) => send('Page.navigate', { url: `http://127.0.0.1:4221${route}` })
  const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const credentials = (username) => evaluate(`(() => {
    for (const [id, value] of [['username', ${JSON.stringify(username)}], ['password', 'regression-password']]) {
      const input = document.getElementById(id);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  })()`)

  try {
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear();localStorage.setItem('token',${JSON.stringify(adminToken)})` })
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 })
      await navigate('/login')
      await until("location.pathname === '/dashboard' && Boolean(document.querySelector('.admin-dashboard'))")
      assert.equal(loginRequests.length, width === 1440 ? 0 : 2, 'Plain /login reuses the existing session without posting credentials')

      await navigate('/')
      await until("Boolean(document.querySelector('.public-home')) && Boolean(document.querySelector('a[href=\"/dashboard\"]'))")
      await click('button.public-login')
      await until("Boolean(document.querySelector('#public-login-options a[href=\"/login?portal=staff\"]'))")
      await click('#public-login-options a[href="/login?portal=staff"]')
      await until("location.pathname === '/login' && document.querySelector('input[name=portal]:checked')?.value === 'staff'")
      assert.equal(await evaluate('localStorage.getItem("token")'), adminToken, 'Opening an explicit portal preserves the current session until a successful login')

      await credentials(admin.username)
      await click('.mts-login-form button[type=submit]')
      await until(`document.querySelector('.mts-login-error[role=alert]')?.textContent === ${JSON.stringify(portalError)}`)
      assert.equal(await evaluate('location.pathname'), '/login', 'Wrong-portal credentials cannot redirect to the old admin dashboard')
      assert.equal(await evaluate('localStorage.getItem("token")'), adminToken, 'Rejected Staff login does not replace the admin token')
      assert.equal(await evaluate('JSON.parse(localStorage.getItem("user")).active_role.canonical_id'), 2, 'Rejected login preserves the existing account')

      await credentials(lecturer.username)
      await click('.mts-login-form button[type=submit]')
      await until("location.pathname === '/dashboard' && Boolean(document.querySelector('.lecturer-dashboard'))")
      assert.equal(await evaluate('localStorage.getItem("token")'), staffToken, 'Successful Staff login installs the new token')
      assert.deepEqual(await evaluate('JSON.parse(localStorage.getItem("user")).switchable_roles.map(role => role.canonical_id)'), [6], 'A multi-role Staff login keeps only Lecturer switchable')
      assert.equal(await evaluate(`Boolean(document.querySelector('.ui-sidebar a[href="/users"]'))`), false, 'The lecturer dashboard does not expose admin navigation')
      console.log(`PASS: ${width}px existing admin session respects the Staff login portal; wrong-portal errors stay visible and valid Staff login opens the lecturer workspace.`)
    }
    assert.deepEqual(errors, [], 'No runtime or API mock errors')
  } finally { await browser.close() }
}

run().catch((error) => { console.error(error); process.exitCode = 1 })
