const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createBrowser, artifactDirectory } = require('./support/browser.cjs')

const role = { id: 2, canonical_id: 2, name: 'System Admin' }
const user = { id: 98, name: 'Preview Admin', role, roles: [role], active_role: role, permissions: [] }
const batch = { id: 1, batch_number: 34, is_active: true, is_completed: false }
const moduleRecord = { id: 1, code: 'MED01', name: 'Anatomy', phase: { name: 'Phase I' }, is_active: true }
const chair = { id: 1, first_name: 'Module', last_name: 'Convener', eligible_roles: [4] }
const deputy = { id: 3, first_name: 'Second', last_name: 'Convener', designation: 'Senior Lecturer', eligible_roles: [4, 5, 6] }
const manager = { id: 2, first_name: 'Timetable', last_name: 'Manager', eligible_roles: [5] }
const representatives = [{ id: 11, batch_id: 1, student_id: 'ST11', name: 'Existing Representative' }, { id: 12, batch_id: 1, student_id: 'ST12', name: 'Available Representative' }]
const assignment = { id: 1, batch_id: 1, module_id: 1, chair_id: 1, co_chair_id: 2, batch, module: moduleRecord, chair, co_chair: manager, status: 'draft', is_active: true, representatives: [representatives[0]] }
const createDetails = ['This module is already assigned to the selected batch.', 'Select an active timetable manager for this batch.']
const editDetail = 'The end date must be after the start date.'
const deleteDetail = 'This assignment contains completed classes and cannot be deleted.'
const toggleDetail = 'This module cannot be disabled while it has active assignments.'

async function run() {
  const browser = await createBrowser({ port: 4198, debugPort: 9258 })
  const { socket, send, evaluate, until } = browser
  const errors = []
  let state
  socket.addEventListener('message', async ({ data }) => {
    const event = JSON.parse(data)
    if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text)
    if (event.method !== 'Fetch.requestPaused') return
    const { request, requestId } = event.params
    try {
      const route = new URL(request.url).pathname.replace('/api', '')
      let responseCode = 200, payload
      if (request.method === 'OPTIONS') responseCode = 204
      else if (request.method === 'GET') {
        if (route === '/batch-modules' && state.failList) { responseCode = 503; payload = {} }
        else if (route === '/staff-options' && state.failChoices) { responseCode = 503; payload = { message: 'Assignment choices are temporarily unavailable.' } }
        else {
          const fixtures = { '/batch-representatives': representatives, '/auth/me': user, '/batches': [batch], '/modules': [moduleRecord], '/staff-options': [chair, manager, deputy], '/batch-modules': state.items, '/batch-modules/1': state.items[0], '/reschedule-request-notifications': { count: 0, requests: [] } }
          payload = { success: true, data: fixtures[route] || [] }
        }
      } else {
        assert.match(route, /^\/batch-modules(?:\/\d+)?$/, 'Only mocked assignment requests are allowed')
        state.requests.push(request.method)
        if (request.method === 'PUT') assert.deepEqual(JSON.parse(request.postData).representative_ids, [12], 'Editing saves the changed representative selection')
        if (request.method === 'POST') {
          const values = JSON.parse(request.postData)
          assert.equal(values.deputy_chair_id, 3, 'Creation sends the selected co-chair')
          assert.equal(values.start_date, '2098-06-01', 'Creation sends the selected start date')
          assert.equal(values.end_date, '2098-06-30', 'Creation sends the selected end date')
        }
        if (state.failWrites) {
          responseCode = 422
          payload = request.method === 'POST'
            ? { message: 'The given data was invalid.', errors: { batch_id: [createDetails[0]], co_chair_id: [createDetails[1], createDetails[1]] } }
            : request.method === 'PUT'
              ? { message: 'The given data was invalid.', errors: { end_date: [editDetail] } }
              : { message: request.method === 'DELETE' ? deleteDetail : toggleDetail }
        } else {
          const values = request.postData ? JSON.parse(request.postData) : {}
          if (request.method === 'POST') state.items.push({ ...assignment, ...values, id: 2 })
          else if (request.method === 'DELETE') state.items = state.items.filter((item) => item.id !== 1)
          else state.items[0] = { ...state.items[0], ...values }
          payload = { success: true, data: request.method === 'POST' ? state.items.at(-1) : state.items[0] }
        }
      }
      await send('Fetch.fulfillRequest', { requestId, responseCode,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }],
        body: responseCode === 204 ? undefined : Buffer.from(JSON.stringify(payload)).toString('base64') })
    } catch (error) { errors.push(error.stack || error.message) }
  })

  const click = async (selector) => evaluate(`(() => { const button=document.querySelector(${JSON.stringify(selector)}); button.scrollIntoView({block:'center'}); button.click() })()`)
  const clickText = async (selector, text) => evaluate(`(() => { const button=[...document.querySelectorAll(${JSON.stringify(selector)})].find(element=>element.textContent.trim()===${JSON.stringify(text)}); button.scrollIntoView({block:'center'}); button.click() })()`)
  const choose = async (selector, value) => {
    const optionId = await evaluate(`(() => {
      const native=document.querySelector(${JSON.stringify(selector)}), id=native.id.replace(/-native$/,'');
      const index=[...native.options].findIndex(option=>option.value===${JSON.stringify(value)});
      if(index<0)throw Error('Missing option');
      const trigger=document.getElementById(id); trigger.scrollIntoView({block:'center'}); trigger.click();
      return id+'-option-'+index;
    })()`)
    await until(`Boolean(document.getElementById(${JSON.stringify(optionId)}))`)
    await evaluate(`document.getElementById(${JSON.stringify(optionId)}).click()`)
  }
  const assertAlert = async (selector, details, focus = true) => {
    await until(`document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(details[0])})`)
    const result = await evaluate(`(() => {
      const alert=document.querySelector(${JSON.stringify(selector)}), r=alert.getBoundingClientRect();
      const top=document.elementFromPoint(r.left+r.width/2,r.top+Math.min(r.height/2,20));
      return {text:alert.textContent.trim(),focus:document.activeElement===alert,visible:r.top>=0&&r.bottom<=innerHeight&&Boolean(top&&(top===alert||alert.contains(top)))};
    })()`)
    assert.equal(result.text, details.join('\n'), 'Specific errors appear once and remain inline')
    assert(result.visible, 'Error must be visible above the dialog backdrop and within the viewport')
    if (focus) assert(result.focus, 'Failed action brings keyboard focus to its error')
  }
  const navigate = async (route) => send('Page.navigate', { url: `http://127.0.0.1:4198${route}` })
  const setDate = async (scope, name, value) => evaluate(`(() => {
    const input=document.querySelector(${JSON.stringify(`${scope} input[name=${name}]`)});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});
    input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true}));
  })()`)
  const checkDates = async (scope) => {
    assert.deepEqual(await evaluate(`[...document.querySelectorAll(${JSON.stringify(`${scope} input[type=date]`)})].map(input=>({name:input.name,required:input.required}))`),
      [{ name: 'start_date', required: true }, { name: 'end_date', required: true }], 'Both creation dates are required')
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(`${scope} input[name=start_date]`)}).validity.valueMissing`), true)
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(`${scope} input[name=end_date]`)}).validity.valueMissing`), true)
    await setDate(scope, 'start_date', '2098-06-01')
    await setDate(scope, 'end_date', '2098-05-31')
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(`${scope} input[name=end_date]`)}).validity.rangeUnderflow`), true, 'An end date before the start date is invalid')
    const requestCount = state.requests.length
    await click(`${scope} button[type=submit]`)
    assert.equal(state.requests.length, requestCount, 'Invalid dates cannot submit a request')
    await setDate(scope, 'end_date', '2098-06-30')
  }

  try {
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.clear();localStorage.setItem('token','batch-module-error-preview')" })
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      state = { items: [{ ...assignment }], requests: [], failList: true, failChoices: false, failWrites: true }
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 })
      await navigate('/batch-modules')
      await assertAlert('main [role=alert]', ['Failed to load batch modules. Please retry using Refresh.'], false)
      state.failList = false
      await clickText('main button', 'Refresh')
      await until("document.querySelectorAll('main tbody tr').length===1 && !document.querySelector('main [role=alert]')")
      assert.equal(await evaluate("document.querySelector('a[href=\"/batch-modules\"]').textContent.trim()"), 'Batch Module', 'Sidebar uses the requested name')

      state.failChoices = true
      await clickText('main button', 'Create Batch Module')
      await assertAlert('[role=dialog] [role=alert]', ['Assignment choices are temporarily unavailable.'])
      await click('[aria-label="Close assignment dialog"]')
      state.failChoices = false
      await clickText('main button', 'Create Batch Module')
      await until("document.querySelector('#create-chair-id-native')?.options.length===3")
      assert.match(await evaluate("document.querySelector('main tbody').textContent"), /Anatomy .* Phase I/)
      assert.match(await evaluate("document.querySelector('#create-module-id-native').textContent"), /MED01 .* Anatomy .* Phase I/)
      for (const [name, value] of [['batch-id', '1'], ['module-id', '1'], ['chair-id', '1'], ['deputy-chair-id', '3'], ['co-chair-id', '2']]) await choose(`#create-${name}-native`, value)
      await checkDates('[role=dialog] form')
      await click('[role=dialog] button[type=submit]')
      await assertAlert('[role=dialog] [role=alert]', createDetails)
      assert.deepEqual(await evaluate("[...document.querySelectorAll('[role=dialog] select')].map(select=>select.value)"), ['1', '1', '1', '3', '2'], 'Failed creation preserves the selections')
      assert.deepEqual(await evaluate("[...document.querySelectorAll('[role=dialog] input[type=date]')].map(input=>input.value)"), ['2098-06-01', '2098-06-30'], 'Failed creation preserves the dates')
      if (width === 390) {
        const screenshot = await send('Page.captureScreenshot', { format: 'png' })
        fs.writeFileSync(path.join(artifactDirectory, 'batch-module-error-mobile.png'), Buffer.from(screenshot.data, 'base64'))
      }
      state.failWrites = false
      await click('[role=dialog] button[type=submit]')
      await until("!document.querySelector('[role=dialog]') && document.querySelectorAll('main tbody tr').length===2")
      assert.equal(state.requests.filter((method) => method === 'POST').length, 2, 'Creation can be retried')

      state.failWrites = true
      await click('main tbody button[title="Edit module assignment"]')
      await until("Boolean(document.querySelector('#edit-batch-id-native'))")
      await until("document.querySelectorAll('[role=dialog] fieldset input[type=checkbox]').length === 2 && !document.querySelector('[role=dialog] fieldset input').disabled")
      assert.equal(await evaluate("document.querySelector('[role=dialog] fieldset input').checked"), true, 'Existing representative is selected')
      await click('[role=dialog] fieldset li:first-child input')
      await click('[role=dialog] fieldset li:nth-child(2) input')
      await click('[role=dialog] button[type=submit]')
      await assertAlert('[role=dialog] [role=alert]', [editDetail])
      state.failWrites = false
      await click('[role=dialog] button[type=submit]')
      await until("!document.querySelector('[role=dialog]')")

      for (const [title, action, detail] of [['Disable batch module', 'Disable Batch Module', toggleDetail], ['Delete module assignment', 'Delete Assignment', deleteDetail]]) {
        state.failWrites = true
        await click(`main tbody button[title="${title}"]`)
        await clickText('[role=dialog] button', action)
        await assertAlert('[role=dialog] [role=alert]', [detail])
        assert.equal(await evaluate("document.querySelectorAll('main tbody tr').length"), 2, 'Failure preserves assignments')
        state.failWrites = false
        await clickText('[role=dialog] button', action)
        await until("!document.querySelector('[role=dialog]')")
      }
      console.log(`PASS: ${width}px batch-module load, option loading, create, edit, status and deletion errors stay visible; retries succeed.`)

      state.items = [{ ...assignment }]
      state.failWrites = true
      await navigate('/batch-modules/1/edit')
      await until("Boolean(document.querySelector('main form select[name=batch_id]'))")
      await until("document.querySelectorAll('main form fieldset input[type=checkbox]').length === 2 && !document.querySelector('main form fieldset input').disabled")
      assert.equal(await evaluate("document.querySelector('main form fieldset input').checked"), true, 'Existing representative is selected')
      await click('main form fieldset li:first-child input')
      await click('main form fieldset li:nth-child(2) input')
      await click('main form button[type=submit]')
      await assertAlert('main form [role=alert]', [editDetail])
      assert.equal(await evaluate("document.querySelector('main form button[type=submit]').disabled"), false, 'Validation errors must not permanently disable editing')
      state.failWrites = false
      await click('main form button[type=submit]')
      await until("location.pathname==='/batch-modules'")

      state.failWrites = true
      await navigate('/batch-modules/create')
      await until("document.querySelector('main form select[name=chair_id]')?.options.length===3")
      for (const [name, value] of [['batch_id', '1'], ['module_id', '1'], ['chair_id', '1'], ['deputy_chair_id', '3'], ['co_chair_id', '2']]) await choose(`main form select[name=${name}]`, value)
      await checkDates('main form')
      await click('main form button[type=submit]')
      await assertAlert('main form [role=alert]', createDetails)
      state.failWrites = false
      await click('main form button[type=submit]')
      await until("location.pathname==='/batch-modules'")
      console.log(`PASS: ${width}px standalone create/edit pages show validation details and allow retry.`)

      state.items[0].status = 'completed'
      await navigate('/batch-modules/1/edit')
      await assertAlert('main form [role=alert]', ['This batch module is completed and cannot be edited.'])
      assert.equal(await evaluate("document.querySelector('main form button[type=submit]').disabled"), true, 'Completed assignments remain protected')
    }
    assert.deepEqual(errors, [], 'No browser runtime or mock errors')
  } finally { await browser.close() }
}

run().catch((error) => { console.error(error); process.exitCode = 1 })
