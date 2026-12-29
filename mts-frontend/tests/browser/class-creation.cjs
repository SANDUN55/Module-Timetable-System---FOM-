const { createBrowser, projectRoot } = require('./support/browser.cjs')
const path = require('node:path')
const assert = require('node:assert/strict')
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const root = path.join(projectRoot, 'dist')
const role = { id: 2, canonical_id: 2, name: 'System Admin' }
const user = { id: 98, name: 'Preview Admin', role, roles: [role], active_role: role, permissions: [] }
const moduleItem = { id: 1, status: 'published', batch: { id: 1, batch_number: 45 }, module: { code: 'MED101', name: 'Clinical Medicine' } }
let harness, socket, send, evaluate, until, delayCalendar = false
const creates = [], errors = []
async function fulfill(requestId, data, responseCode = 200) {
  await send('Fetch.fulfillRequest', { requestId, responseCode, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }], body: responseCode === 204 ? undefined : Buffer.from(JSON.stringify(data)).toString('base64') })
}
async function field(selector, value) {
  await evaluate(`(() => { const input = document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(input.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true})) })()`)
}
async function openForm(group = false, direct = false) {
  delayCalendar = false
  await send('Page.navigate', { url: 'http://127.0.0.1:4189' + (direct ? '/classes/create?batch_module_id=1&class_date=2098-06-10&start_time=08:00&end_time=09:00' : '/timetable?batch_module_id=1') })
  if (!direct) {
    await until("Boolean(document.querySelector('.fc')) && !document.querySelector('.timetable-page-controls button:disabled')")
    await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Add class').click()")
  }
  await until("document.querySelector('#class-activity-native')?.options.length===2")
  await field('#class-activity-native', '1')
  await field('#class-topic', group ? 'Group submission test' : 'Normal submission test')
  if (group) {
    await evaluate("[...document.querySelectorAll('.class-type-toggle button')].find(b=>b.textContent==='Group class').click()")
    await evaluate("document.querySelector('[aria-label=\"Increase number of groups\"]').click()")
    assert.equal(await evaluate("document.querySelectorAll('.class-schedule-table tbody tr').length"), 2)
  }
  assert(await evaluate("document.querySelector('.class-form').checkValidity()"), 'Test form is invalid')
}
async function burst() {
  await evaluate("(() => { const form=document.querySelector('.class-form'),button=form.querySelector('[type=submit]'); button.click(); button.click(); for(let i=0;i<5;i++)form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})) })()")
  await pause(150)
}
async function run() {
  harness = await createBrowser({port:4189,debugPort:9249,root})
  ;({socket,send,evaluate,until}=harness)
  socket.addEventListener('message', async event => {
    const message=JSON.parse(event.data)
    if (message.id) return
    if(message.method==='Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || JSON.stringify(message.params.exceptionDetails))
    if(message.method==='Fetch.requestPaused') {
      try {
        const {request,requestId}=message.params, route=new URL(request.url).pathname.replace('/api','')
        if(request.method==='OPTIONS'){await fulfill(requestId,null,204);return}
        if(request.method==='POST' && route==='/classes'){creates.push({requestId,body:JSON.parse(request.postData)});return}
        assert.equal(request.method,'GET','Unexpected live mutation')
        const data=route==='/auth/me'?user:route==='/batch-modules'?[moduleItem]:route==='/activity-types'?[{id:1,name:'Lecture'}]:route==='/reschedule-request-notifications'?{count:0,unread_count:0,latest_id:0,seen_id:0,requests:[]}:[]
        if(delayCalendar && ['/classes','/batch-modules','/holidays'].includes(route)) await pause(1200)
        await fulfill(requestId,{success:true,data})
      }catch(error){errors.push(error.stack || JSON.stringify(error))}
    }
  })
  await send('Runtime.enable');await send('Page.enable')
  await send('Fetch.enable',{patterns:[{urlPattern:'http://127.0.0.1:8000/*'}]})
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.clear();localStorage.setItem('token','submit-preview');localStorage.setItem('mts-calendar-position:98',JSON.stringify({date:'2098-06-10',view:'timeGridDay'}));window.classUpdates=0;window.addEventListener('classes-updated',()=>window.classUpdates++);"})
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'http://127.0.0.1:4189/timetable' })
  await until("Boolean(document.querySelector('.fc-timegrid-slot-lane')) && !document.querySelector('.timetable-page-controls button:disabled')")
  await evaluate("Array.from(document.querySelectorAll('[aria-label=\"Calendar view\"] button')).find(button => button.textContent === 'List').click()")
  await until("Array.from(document.querySelectorAll('button')).some(button => button.textContent === 'Drag to create')")
  await evaluate("Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Drag to create').click()")
  await until("Boolean(document.querySelector('.fc-timeGridWeek-view'))")
  for (const view of ['Day', 'Week']) {
    await send('Page.navigate', { url: 'http://127.0.0.1:4189/timetable' })
    await until("Boolean(document.querySelector('.fc-timegrid-slot-lane')) && !document.querySelector('.timetable-page-controls button:disabled')")
    await evaluate(`Array.from(document.querySelectorAll('[aria-label="Calendar view"] button')).find(button => button.textContent === '${view}').click()`)
    const points = await evaluate("(() => { const day = document.querySelector('.fc-timegrid-col[data-date=\"2098-06-10\"]').getBoundingClientRect(); const start = document.querySelector('.fc-timegrid-slot-lane[data-time=\"13:00:00\"]').getBoundingClientRect(); const end = document.querySelector('.fc-timegrid-slot-lane[data-time=\"14:00:00\"]').getBoundingClientRect(); return { x: day.x + day.width / 2, start: start.y + 2, end: end.y - 2 }; })()")
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: points.x, y: points.start })
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: points.x, y: points.start, button: 'left', buttons: 1, clickCount: 1 })
    for (let step = 1; step <= 10; step++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: points.x, y: points.start + (points.end - points.start) * step / 10, buttons: 1 })
      await pause(20)
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: points.x, y: points.end, button: 'left', buttons: 0, clickCount: 1 })
    await until("Boolean(document.querySelector('#normal-class-date'))")
    assert.equal(await evaluate("document.querySelector('#normal-class-date').value"), '2098-06-10')
    const query = new URL(await evaluate('location.href')).searchParams
    assert.equal(query.get('start_time'), '13:00')
    assert.equal(query.get('end_time'), '14:00')
    assert.equal(creates.length, 0, 'Selecting a range saved without submitting the form')
    console.log(`PASS: ${view} empty-slot dragging opens class creation with the selected date and time range`)
  }
  for(const group of [false,true]) {
    await openForm(group)
    if (group) {
      await field('#group-count', '30')
      assert.equal(await evaluate("document.querySelectorAll('.class-schedule-table tbody tr').length"), 30)
      assert(await evaluate("document.querySelector('[aria-label=\"Increase number of groups\"]').disabled"))
    }
    const before=creates.length
    for (const topic of ['', '   ']) {
      await field('#class-topic', topic)
      assert.equal(await evaluate("document.querySelector('#class-topic').checkValidity()"), false, 'Blank topics must fail native validation')
      await burst()
      assert.equal(creates.length, before, 'Bypassing native validation submitted a class without a topic')
    }
    await field('#class-topic', group ? 'Group submission test' : 'Normal submission test')
    await burst()
    assert.equal(creates.length,before+1,'Rapid repeated submissions sent duplicate class requests')
    assert(await evaluate("document.querySelector('.class-form [type=submit]').disabled"),'Submit not disabled during request')
    if(group)assert.equal(creates.at(-1).body.groups.length,30,'Groups were lost')
    delayCalendar=true
    await fulfill(creates.at(-1).requestId,{success:true,data:[],message:'Created'},201)
    await until("location.pathname==='/timetable' && !document.querySelector('.class-form')")
    assert.equal(await evaluate('window.classUpdates'),1,'Calendar refreshed more than once')
    await pause(150)
    assert.equal(creates.length,before+1,'Duplicate request after success')
    console.log('PASS: '+(group?'Group':'Normal')+' class: repeated clicks/submits produce one request and return to calendar while refresh is delayed')
    await pause(1300)
  }
  await openForm()
  const before=creates.length
  await burst()
  assert.equal(creates.length,before+1)
  await fulfill(creates.at(-1).requestId,{message:'Please correct the activity.',errors:{activity_type_id:['Please correct the activity.']}},422)
  await until("document.querySelector('.class-form [type=submit]')?.disabled===false")
  assert.equal(await evaluate('location.pathname'),'/classes/create','Validation error left form')
  await burst()
  assert.equal(creates.length,before+2,'Failed save could not retry once')
  await fulfill(creates.at(-1).requestId,{success:true,data:[]},201)
  await until("location.pathname==='/timetable'")
  console.log('PASS: validation failure unlocks the form; retry creates one request')
  await openForm(false,true)
  const directBefore=creates.length
  await burst()
  await fulfill(creates.at(-1).requestId,{success:true,data:[]},201)
  await until("location.pathname==='/classes' && !document.querySelector('.class-form')")
  assert.equal(creates.length,directBefore+1)
  for (const group of [false, true]) {
    await openForm(group)
    const selector = group ? '#group-1-class_date' : '#normal-class-date'
    const dateInputs = await evaluate("[...document.querySelectorAll('input[type=date]')].map(input=>({value:input.value,min:input.min}))")
    assert(dateInputs.every(input => /^\d{4}-\d{2}-\d{2}$/.test(input.min)), 'A date input allows past dates')
    await field(selector, '2000-01-01')
    assert.equal(await evaluate("document.querySelector('.class-form').checkValidity()"), false, 'Past date passed native validation')
    const before = creates.length
    await burst()
    assert.equal(creates.length, before, 'Bypassing native validation submitted a past class')
    assert.equal(await evaluate("document.querySelector('.class-form [type=submit]').disabled"), false, 'Rejected date left the form locked')
    console.log('PASS: ' + (group ? 'Grouped' : 'Normal') + ' class rejects past dates in the date picker and submit handler')
  }
  assert.deepEqual(errors,[],'Browser exceptions')
  console.log('PASS: direct class creation returns to class list; no browser exceptions; all API requests mocked')
}
run().catch(error=>{console.error(error);process.exitCode=1}).finally(async () => { await harness?.close() })
