const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createBrowser, artifactDirectory } = require('./support/browser.cjs')

const role = { id: 2, canonical_id: 2, name: 'System Admin' }
const user = { id: 98, username: 'holiday-preview', name: 'Holiday Admin', is_active: true, role, roles: [role], active_role: role, permissions: [] }
const holidays = [
  { id: 1, title: 'National Day', holiday_date: '2026-02-04', type: 'public', google_calendar_id: 'en.lk.official#holiday@group.v.calendar.google.com' },
  { id: 2, title: 'Faculty break', holiday_date: '2026-12-12', type: 'faculty', google_calendar_id: null },
  ...Array.from({ length: 11 }, (_, index) => ({ id: index + 3,
    title: index === 0 ? 'Day following Sinhala and Tamil New Year with an exceptionally long holiday name' : `Public holiday ${index + 1}`,
    holiday_date: `2027-01-${String(index + 1).padStart(2, '0')}`, type: 'public', google_calendar_id: 'test-google-calendar' })),
]

async function run() {
  const browser = await createBrowser({ port: 4235, debugPort: 9295 })
  const { socket, send, evaluate, until } = browser
  const errors = []
  let needsRetry = false
  socket.addEventListener('message', async ({ data }) => {
    const event = JSON.parse(data)
    if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text)
    if (event.method !== 'Fetch.requestPaused') return
    const { request, requestId } = event.params
    try {
      assert(['GET', 'OPTIONS'].includes(request.method), 'The holiday preview must not mutate records')
      const route = new URL(request.url).pathname.replace('/api', '')
      const payload = { success: true, data: [] }
      if (route === '/auth/me') payload.data = user
      if (route === '/holidays') {
        payload.data = holidays
        payload.sync = { enabled: true, label: 'Sri Lankan public holidays', current_year: 2026,
          last_success_at: '2026-11-11T05:00:00+00:00', needs_retry: needsRetry, available_years: needsRetry ? [2026] : [2026, 2027] }
      }
      if (route === '/reschedule-request-notifications') payload.data = { count: 0, unread_count: 0, requests: [] }
      await send('Fetch.fulfillRequest', { requestId, responseCode: request.method === 'OPTIONS' ? 204 : 200,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }],
        body: request.method === 'OPTIONS' ? undefined : Buffer.from(JSON.stringify(payload)).toString('base64') })
    } catch (error) { errors.push(error.stack || error.message) }
  })
  try {
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Fetch.enable', { patterns: [{ urlPattern: '*:8000/*' }] })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.clear();localStorage.setItem('token','holiday-preview')" })
    for (const width of [1440, 768, 390, 320]) {
      const mobile = width < 768
      needsRetry = mobile
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 640 })
      await send('Page.navigate', { url: 'http://127.0.0.1:4235/holidays' })
      await until("document.querySelectorAll('main tbody tr').length === 10")
      const snapshot = await evaluate(`(() => {
        const mobile = window.innerWidth < 768;
        const rows = [...document.querySelectorAll(mobile ? '.holiday-mobile-card' : 'main tbody tr')];
        return { text: document.querySelector('main').innerText,
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          mobileVisible: Boolean(document.querySelector('.holiday-mobile-list').getClientRects().length),
          tableVisible: Boolean(document.querySelector('.holiday-desktop-table').getClientRects().length),
          importExpanded: document.querySelector('.holiday-import').open,
          dates: rows.map(row => mobile ? row.querySelector('time').dateTime : row.cells[0].textContent.trim()),
          syncedButtons: rows[0].querySelectorAll('button').length,
          manualButtons: [...rows[1].querySelectorAll('button')].map(button => mobile ? button.textContent.trim() : button.title) };
      })()`)
      assert(snapshot.text.includes('Sri Lankan public holidays from Google Calendar'))
      assert(snapshot.text.includes('11 Nov 2026'))
      assert(snapshot.text.includes(mobile ? 'Google Calendar' : 'Google Calendar · Automatic'))
      assert.deepEqual(snapshot.dates.slice(0, 2), ['2026-02-04', '2026-12-12'])
      assert.equal(snapshot.overflow, false, 'The page must fit the viewport')
      assert.equal(snapshot.mobileVisible, mobile)
      assert.equal(snapshot.tableVisible, !mobile)
      assert.equal(snapshot.importExpanded, false)
      assert.equal(snapshot.syncedButtons, 0)
      assert.deepEqual(snapshot.manualButtons, ['Edit holiday', 'Delete holiday'])
      assert.equal(snapshot.text.includes('the system will retry automatically'), needsRetry)
      assert.equal(snapshot.text.includes('Next year’s dates will appear'), needsRetry)
      if (mobile) {
        assert.equal(await evaluate("[...document.querySelectorAll('.holiday-card-actions button')].every(button => button.getBoundingClientRect().height >= 44)"), true)
        const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
        fs.writeFileSync(path.join(artifactDirectory, `holiday-mobile-${width}.png`), Buffer.from(screenshot.data, 'base64'))
      }
      await evaluate("[...document.querySelectorAll('.holiday-pagination button')].find(button => button.textContent.trim() === 'Next').click()")
      await until("document.querySelectorAll('main tbody tr').length === 3")
      await evaluate("[...document.querySelectorAll('.holiday-pagination button')].find(button => button.textContent.trim() === 'Previous').click()")
      await until("document.querySelectorAll('main tbody tr').length === 10")
      const search = async (text) => evaluate(`(() => { const input = document.querySelector('.ui-filter-search input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(text)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`)
      await search('National Day')
      await until("document.querySelectorAll('main tbody tr').length === 1 && document.querySelector('main tbody tr').innerText.includes('National Day')")
      await search('no-matching-holiday')
      await until("document.querySelector('main').innerText.includes('No holidays match these filters.')")
      await evaluate("[...document.querySelectorAll('.ui-filter-controls button')].find(button => button.textContent.trim() === 'Clear filters').click()")
      await until("document.querySelectorAll('main tbody tr').length === 10")
      if (mobile) {
        await evaluate("document.querySelector('.holiday-card-actions button').click()")
        await until("Boolean(document.querySelector('[role=dialog]'))")
        assert.equal(await evaluate("document.querySelector('#holiday-date').value"), '2026-12-12')
        assert.equal(await evaluate("document.querySelector('[role=dialog]').scrollHeight > window.innerHeight"), false)
        await evaluate("[...document.querySelectorAll('[role=dialog] button')].find(button => button.textContent.trim() === 'Cancel').click()")
      }
      await evaluate("document.querySelector('.holiday-import > summary').click()")
      await until("document.querySelector('.holiday-import').open")
      assert.equal(await evaluate("document.documentElement.scrollWidth > window.innerWidth + 1"), false)
      console.log(`PASS: holidays ${width}px: ${mobile ? 'date cards and touch actions' : 'desktop table'}, no overflow, sync status, dates, read-only entries, pagination, search, empty state, import${mobile ? ', edit form' : ''}`)
    }
    assert.deepEqual(errors, [])
  } finally { await browser.close() }
}

run().catch((error) => { console.error(error); process.exitCode = 1 })
