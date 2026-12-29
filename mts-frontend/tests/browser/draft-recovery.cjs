const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createBrowser, artifactDirectory } = require('./support/browser.cjs')

const assignment = { id: 1, status: 'draft', chair_id: 11, co_chair_id: 11,
  batch: { id: 1, batch_number: 45 }, module: { id: 1, code: 'MED101', name: 'Clinical Medicine' } }
const original = { id: 1, topic: 'Draft to update', status: 'draft', class_date: '2000-01-01',
  start_time: '09:00:00', end_time: '10:00:00', batch_module_id: 1, batch_module: assignment,
  activity_type_id: 1, activity_type: { id: 1, name: 'Lecture' }, staff: [], laboratory_id: null }
const fixtures = () => [{ ...original, class_date: '2098-06-10' }, { ...original, class_date: '2098-06-10', id: 2, topic: 'Draft to remove' },
  { ...original, id: 3, topic: 'Published past class', status: 'published' },
  { ...original, id: 4, topic: 'Upcoming draft', class_date: '2098-06-10' },
  { ...original, id: 5, topic: 'Finished scheduled class', status: 'scheduled' },
  { ...original, id: 6, topic: 'Expired draft' }].map(item => ({ ...item }))
let browser, send, evaluate, until, role = 2, records = []
const errors = [], mutations = []
const row = (topic) => `[...document.querySelectorAll('main tbody tr')].find(row=>row.textContent.includes(${JSON.stringify(topic)}))`

async function field(selector, value) {
  await evaluate(`(() => { const input=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true})) })()`)
}
async function confirm(action) {
  await until("Boolean(document.querySelector('.ui-confirm-card'))")
  await evaluate(`[...document.querySelectorAll('.ui-confirm-card button')].find(button=>button.textContent.trim()===${JSON.stringify(action)}).click()`)
}

async function run() {
  browser = await createBrowser({ port: 4198, debugPort: 9258 })
  ;({ send, evaluate, until } = browser)
  browser.socket.addEventListener('message', async ({ data }) => {
    const event = JSON.parse(data)
    if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description || 'Browser exception')
    if (event.method !== 'Fetch.requestPaused') return
    try {
      const { request, requestId } = event.params, route = new URL(request.url).pathname.replace('/api', '')
      const active = { id: role, canonical_id: role, name: role === 4 ? 'Module Chair' : 'System Admin' }
      const user = { id: 98, name: 'Draft reviewer', role: active, roles: [active], active_role: active, staff: { id: 11 }, permissions: [] }
      let result = []
      if (!['GET', 'OPTIONS'].includes(request.method)) {
        mutations.push({ method: request.method, route, body: request.postData ? JSON.parse(request.postData) : undefined })
        const index = records.findIndex(item => item.id === Number(route.split('/')[2]))
        assert(index >= 0, 'Unknown class mutation')
        if (request.method === 'PUT' && route === '/classes/1') records[index] = { ...records[index], ...JSON.parse(request.postData) }
        else if (request.method === 'POST' && route === '/classes/1/publish') records[index].status = 'published'
        else if (request.method === 'DELETE' && route === '/classes/2') records.splice(index, 1)
        else assert.fail('Unexpected mutation: ' + request.method + ' ' + route)
      }
      if (route === '/auth/me') result = user
      if (route === '/classes') result = records
      if (route === '/classes/1') result = records.find(item => item.id === 1)
      if (route === '/batch-modules') result = [assignment]
      if (route === '/activity-types') result = [original.activity_type]
      if (route === '/reschedule-request-notifications') result = { count: 0, unread_count: 0, requests: [] }
      await send('Fetch.fulfillRequest', { requestId, responseCode: request.method === 'OPTIONS' ? 204 : 200,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' },
          { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }],
        body: request.method === 'OPTIONS' ? undefined : Buffer.from(JSON.stringify({ success: true, data: result })).toString('base64') })
    } catch (error) { errors.push(error.stack || String(error)) }
  })
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.clear();localStorage.setItem('token','draft-preview')" })
  for (role of [2, 4]) {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      records = fixtures()
      mutations.length = 0
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 })
      await send('Page.navigate', { url: 'http://127.0.0.1:4198/tentative-timetable' })
      await until("document.querySelectorAll('main tbody tr').length===5")
      assert.equal(await evaluate(`Boolean(${row('Draft to update')}.querySelector('.class-lock-badge'))`), false, 'Future draft should remain editable')
      assert.equal(await evaluate(`Boolean(${row('Expired draft')}.querySelector('.class-lock-badge'))`), true, 'Expired draft must stay locked')
      assert.equal(await evaluate(`${row('Expired draft')}.querySelectorAll('a,button:not(:disabled)').length`), 0, 'Expired draft cannot expose enabled actions')
      assert.equal(await evaluate(`${row('Draft to update')}.querySelector('button[title="Publish class"]').disabled`), false, 'Future draft may publish')
      assert(await evaluate(`${row('Finished scheduled class')}.querySelector('.class-lock-badge')?.textContent.includes('Locked')`), 'Finished scheduled class lost its lock')
      assert.equal(await evaluate(`${row('Finished scheduled class')}.querySelectorAll('a,button').length`), 0, 'Finished non-draft has actions')
      assert(await evaluate(`(() => { const cell=${row('Draft to update')}.lastElementChild, bounds=cell.getBoundingClientRect();return [...cell.querySelectorAll('a,button')].every(control=>{const rect=control.getBoundingClientRect();return rect.left>=bounds.left-1&&rect.right<=bounds.right+1}) })()`), 'Draft actions overlap neighboring columns')
      const screenshot = await send('Page.captureScreenshot', { format: 'png' })
      fs.writeFileSync(path.join(artifactDirectory, `draft-recovery-${role}-${width}.png`), Buffer.from(screenshot.data, 'base64'))
      await evaluate(`${row('Draft to update')}.querySelector('a[title="Edit class"]').click()`)
      await until("Boolean(document.querySelector('#edit-class_date'))")
      assert.equal(await evaluate("document.querySelector('#edit-class_date').value"), '2098-06-10', 'Future draft could not open its edit form')
      await field('#edit-class_date', '2098-06-10')
      await field('#edit-start_time', '13:00')
      await field('#edit-end_time', '14:00')
      await evaluate("document.querySelector('form button[type=submit]').click()")
      await until(`location.pathname==='/tentative-timetable' && ${row('Draft to update')}?.textContent.includes('13:00')`)
      assert.equal(await evaluate(`${row('Draft to update')}.querySelector('button[title="Publish class"]').disabled`), false)
      await evaluate(`${row('Draft to update')}.querySelector('button[title="Publish class"]').click()`)
      await confirm('Publish')
      await until(`!${row('Draft to update')}`)
      await evaluate(`${row('Draft to remove')}.querySelector('button[title="Delete draft class"]').click()`)
      await confirm('Delete')
      await until(`!${row('Draft to remove')}`)
      assert.deepEqual(mutations.map(({ method, route }) => ({ method, route })), [
        { method: 'PUT', route: '/classes/1' }, { method: 'POST', route: '/classes/1/publish' }, { method: 'DELETE', route: '/classes/2' }])
      assert.equal(mutations[0].body.class_date, '2098-06-10')
      assert.equal(mutations[0].body.start_time, '13:00')
      assert.equal(mutations[0].body.end_time, '14:00')
      console.log(`PASS: role ${role}, ${width}px: future draft edits date/time, returns to tentative list, publishes, and deletes; expired draft and finished classes stay locked`)
    }
  }
  assert.deepEqual(errors, [], 'Browser errors')
}
run().catch(error => { console.error(error); process.exitCode = 1 }).finally(async () => { await browser?.close() })
