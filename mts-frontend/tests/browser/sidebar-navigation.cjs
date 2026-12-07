const assert = require('node:assert/strict')
const { createBrowser, pause } = require('./support/browser.cjs')

async function run() {
  const browser = await createBrowser({ port: 4214, debugPort: 9314 })
  const { socket, send, evaluate, until } = browser
  const errors = []
  const role = { id: 1, canonical_id: 1, name: 'Super Admin' }
  const capabilities = { view: true, catalog_manage: true, create: true, approve: true, verify: false }
  socket.addEventListener('message', async ({ data }) => {
    const event = JSON.parse(data)
    if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text)
    if (event.method !== 'Fetch.requestPaused') return
    const { request, requestId } = event.params
    const route = new URL(request.url).pathname.replace('/api', '')
    const response = { success: true, data: [] }
    if (route === '/auth/me') response.data = { id: 1, name: 'Sidebar regression', roles: [role], role, active_role: role, permissions: [], other_programmes: capabilities }
    else if (route === '/other-programmes/options') response.data = { capabilities, programmes: [], modules: [], batches: [], activity_types: [], lecturers: [], departments: [] }
    else if (route === '/reschedule-request-notifications') response.data = { count: 0, requests: [] }
    await send('Fetch.fulfillRequest', { requestId, responseCode: request.method === 'OPTIONS' ? 204 : 200,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }],
      body: request.method === 'OPTIONS' ? undefined : Buffer.from(JSON.stringify(response)).toString('base64') })
  })
  const sidebarScroll = () => evaluate('document.querySelector(".ui-sidebar nav").scrollTop')
  const openMobileMenu = async () => {
    await evaluate(`(() => { if(innerWidth<1024) document.querySelector('.ui-navbar button[aria-label="Open navigation"]')?.click() })()`)
    await pause(450)
  }
  const clickLink = async (path) => {
    await openMobileMenu()
    await evaluate(`document.querySelector('.ui-sidebar a[href="${path}"]').scrollIntoView({block:'center'})`)
    await pause(100)
    const before = await sidebarScroll()
    assert(before > 100, 'The sidebar must be scrolled before navigation')
    const point = await evaluate(`(() => { const box=document.querySelector('.ui-sidebar a[href="${path}"]').getBoundingClientRect();return {x:box.x+box.width/2,y:box.y+box.height/2} })()`)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
    await until(`location.pathname===${JSON.stringify(path)} && Boolean(document.querySelector('.ui-sidebar'))`)
    await pause(350)
    assert(Math.abs(await sidebarScroll() - before) <= 1, `Sidebar scroll must stay at ${before}px after navigating to ${path}; got ${await sidebarScroll()}px`)
    if (await evaluate('innerWidth<1024')) {
      assert.equal(await evaluate(`document.querySelector('.ui-navbar button[aria-label="Open navigation"]').getAttribute('aria-expanded')`), 'false', 'Choosing a page must close the mobile menu')
      await openMobileMenu()
      assert(Math.abs(await sidebarScroll() - before) <= 1, 'Reopening mobile navigation must preserve its position')
    }
    return before
  }
  try {
    await send('Runtime.enable'); await send('Page.enable')
    await send('Fetch.enable', { patterns: [{ urlPattern: 'http://127.0.0.1:8000/*' }] })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.clear();localStorage.setItem('token','sidebar-test')" })
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 700, deviceScaleFactor: 1, mobile: false })
    await send('Page.navigate', { url: 'http://127.0.0.1:4214/other-programmes/sessions' })
    await until('Boolean(document.querySelector(".programme-page-heading"))')
    for (const viewport of [{ width: 1440, height: 700, mobile: false }, { width: 390, height: 650, mobile: true }]) {
      await send('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: 1 })
      await clickLink('/classes')
      const position = await clickLink('/other-programmes/batches')
      const history = await send('Page.getNavigationHistory')
      await send('Page.navigateToHistoryEntry', { entryId: history.entries[history.currentIndex - 1].id })
      await until('location.pathname==="/classes" && Boolean(document.querySelector(".ui-sidebar"))')
      await pause(350)
      assert(Math.abs(await sidebarScroll() - position) <= 1, 'Browser Back must preserve sidebar scroll')
      await openMobileMenu()
      await clickLink('/other-programmes/batches')
    }
    assert.deepEqual(errors, [])
    console.log('PASS: sidebar preserves scroll across programme/timetable navigation and browser Back on desktop and mobile; mobile menu still closes on selection and retains position when reopened.')
  } finally { await browser.close() }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
