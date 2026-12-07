const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createBrowser, projectRoot, artifactDirectory, pause } = require('./support/browser.cjs')

const role = { id: 2, canonical_id: 2, name: 'System Admin' }
const user = { id: 98, name: 'Preview Admin', username: 'preview', role, roles: [role], active_role: role, permissions: [] }
const phase = { id: 1, name: 'Phase 1', code: 'P1' }
const strands = Array.from({ length: 84 }, (_, index) => ({ id: index + 1, code: `STR${String(index + 1).padStart(3, '0')}`, name: `Strand ${index + 1}`, is_active: index % 3 !== 0 }))
const modules = strands.map((strand, index) => ({ id: index + 1, code: `MED${String(index + 1).padStart(3, '0')}`, name: `Module ${index + 1}`, is_active: strand.is_active, phase_id: 1, phase, strand_id: strand.id, strand }))
const batches = modules.map((item, index) => ({ id: index + 1, code: `B${index + 1}`, batch_number: index + 100, academic_year: '2026/2027', current_year: 1, is_active: item.is_active, is_completed: false }))
const assignments = modules.map((item, index) => ({ id: item.id, batch_id: batches[index].id, module_id: item.id, batch: batches[index], module: item, is_active: item.is_active, status: 'draft', chair: { id: 1, title: 'Dr.', first_name: 'Preview', last_name: 'Chair' }, timetable_managers: [], representatives: [] }))
const fixtures = { '/auth/me': user, '/modules': modules, '/strands': strands, '/phases': [phase], '/batches': batches, '/batch-modules': assignments, '/reschedule-request-notifications': { count: 0, unread_count: 0, latest_id: 0, seen_id: 0, requests: [] } }

async function capture(root, port) {
  const browser = await createBrowser({ port, debugPort: port + 5000, root })
  const { socket, send, evaluate, until } = browser
  const errors = [], snapshots = {}
  socket.addEventListener('message', async (event) => {
    const message = JSON.parse(event.data)
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text)
    if (message.method !== 'Fetch.requestPaused') return
    try {
      const { request, requestId } = message.params
      assert(['GET', 'OPTIONS'].includes(request.method), 'List checks must not mutate records')
      const route = new URL(request.url).pathname.replace('/api', '')
      await send('Fetch.fulfillRequest', { requestId, responseCode: request.method === 'OPTIONS' ? 204 : 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }], body: request.method === 'OPTIONS' ? undefined : Buffer.from(JSON.stringify({ success: true, data: fixtures[route] || [] })).toString('base64') })
    } catch (error) { errors.push(error.stack || error.message) }
  })
  const snapshot = async (label) => {
    snapshots[label] = await evaluate(`(() => {
      const main = document.querySelector('main'), table = main.querySelector('table'), visible = element => element.getClientRects().length > 0;
      const box = element => {const r=element.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(number=>Math.round(number))};
      return { text:main.innerText.replace(/\\s+/g,' ').trim(), rows:table?.querySelectorAll('tbody tr').length||0,
        table:table?box(table):null, controls:[...main.querySelectorAll('button')].filter(visible).map(button=>({label:button.innerText.trim()||button.getAttribute('aria-label')||button.title,disabled:button.disabled,box:box(button),background:getComputedStyle(button).backgroundColor})),
        dialog:main.querySelector('[role=dialog], .fixed')?.innerText.replace(/\\s+/g,' ').trim()||null };
    })()`)
  }
  try {
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.clear();localStorage.setItem('token','management-preview')" })
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 })
      for (const route of ['/modules', '/strands', '/batches', '/batch-modules']) {
        await send('Page.navigate', { url: `http://127.0.0.1:${port}${route}` })
        await until("document.querySelectorAll('main table tbody tr').length===10 && !document.querySelector('.ui-loading-panel')")
        await pause(250)
        await snapshot(`${width}:${route}:initial`)
        await evaluate("(() => { const select=document.querySelector('select[aria-label=\"Rows per page\"]'); select.value='0'; select.dispatchEvent(new Event('change',{bubbles:true})) })()")
        await until("document.querySelectorAll('main table tbody tr').length===84")
        await snapshot(`${width}:${route}:all`)
        await evaluate("(() => {const input=document.querySelector('.ui-filter-bar input[type=search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'no-matching-record');input.dispatchEvent(new Event('input',{bubbles:true}))})()")
        await until("document.querySelectorAll('main table tbody tr').length<2")
        await snapshot(`${width}:${route}:empty`)
        await evaluate("[...document.querySelectorAll('.ui-filter-bar button')].find(button=>button.textContent.trim()==='Clear filters').click()")
        await until("document.querySelectorAll('main table tbody tr').length===84")
        if (width === 1440) {
          await evaluate("document.querySelector('main table tbody button[title^=Edit]').click()")
          await until("Boolean(document.querySelector('main form'))")
          await pause(120)
          await snapshot(`${width}:${route}:edit`)
        }
        console.log(`PASS: management list ${width}px ${route}: rows, All rows, search, reset${width === 1440 ? ', edit dialog' : ''}`)
      }
    }
    assert.deepEqual(errors, [], 'Browser errors')
    return snapshots
  } finally { await browser.close() }
}

async function run() {
  const current = await capture(path.join(projectRoot, 'dist'), 4190)
  if (process.env.MTS_BASELINE_DIST) {
    const original = await capture(path.resolve(process.env.MTS_BASELINE_DIST), 4191)
    assert.deepEqual(current, original, 'The rendered management screens differ from the saved baseline')
    console.log('PASS: rendered text, control states, geometry, and colors match the original management screens.')
  }
  fs.writeFileSync(path.join(artifactDirectory, 'management-lists.json'), JSON.stringify(current, null, 2))
}
run().catch((error) => { console.error(error); process.exitCode = 1 })
