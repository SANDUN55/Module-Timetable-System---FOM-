const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const http = require('node:http')
const { spawn } = require('node:child_process')

const projectRoot = path.resolve(__dirname, '../../..')
const artifactDirectory = path.join(projectRoot, 'test-results')
const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))

async function createBrowser({ port, debugPort, root = path.join(projectRoot, 'dist') }) {
  const executable = [process.env.MTS_BROWSER, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((candidate) => candidate && fs.existsSync(candidate))
  if (!executable) throw Error('Set MTS_BROWSER to a Chrome or Edge executable.')
  fs.mkdirSync(artifactDirectory, { recursive: true })
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname
    const file = path.resolve(root, '.' + (path.extname(pathname) ? pathname : '/index.html'))
    if (!file.startsWith(path.resolve(root) + path.sep) || !fs.existsSync(file)) { response.writeHead(404); response.end(); return }
    response.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.png') ? 'image/png' : file.endsWith('.svg') ? 'image/svg+xml' : 'text/html')
    response.end(fs.readFileSync(file))
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve) })
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mts-browser-test-'))
  const browser = spawn(executable, ['--headless=new', ...(process.env.MTS_BROWSER_NO_SANDBOX === '1' ? ['--no-sandbox'] : []), '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
  let socket, sequence = 0
  const pending = new Map()
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    const timer = setTimeout(() => { pending.delete(id); reject(Error('Browser command timed out: ' + method)) }, 12000)
    pending.set(id, { resolve: (value) => { clearTimeout(timer); resolve(value) }, reject: (error) => { clearTimeout(timer); reject(error) } })
    socket.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async (expression) => {
    const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text)
    return response.result.value
  }
  const until = async (expression) => {
    for (let attempt = 0; attempt < 100; attempt++) { if (await evaluate(expression)) return; await pause(60) }
    throw Error('Timed out: ' + expression + '\n' + await evaluate('document.body.innerText.slice(-800)'))
  }
  const close = async () => {
    try { if (socket?.readyState === 1) await send('Browser.close') } catch { /* The browser may have already exited. */ }
    socket?.close()
    browser.kill()
    server.close()
  }
  try {
    let targets
    for (let attempt = 0; attempt < 60; attempt++) {
      try { targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`, { signal: AbortSignal.timeout(500) })).json(); break } catch { await pause(100) }
    }
    if (!targets) throw Error('Browser did not start.')
    socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl)
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (!message.id) return
      const command = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) command?.reject(message.error)
      else command?.resolve(message.result)
    })
    return { socket, send, evaluate, until, close }
  } catch (error) { await close(); throw error }
}

module.exports = { createBrowser, projectRoot, artifactDirectory, pause }
