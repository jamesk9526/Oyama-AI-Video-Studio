const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const WebSocket = require('ws')

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'oyama-tool-navigation-'))
const port = 9800 + Math.floor(Math.random() * 200)
const environment = { ...process.env, APPDATA: profile, LOCALAPPDATA: profile, VITE_DEV_SERVER_URL: 'http://127.0.0.1:5173' }
delete environment.ELECTRON_RUN_AS_NODE
const child = spawn(require('electron'), ['.', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`], { cwd: path.join(__dirname, '..'), env: environment, windowsHide: true, stdio: 'ignore' })
let socket
let nextId = 0
const pending = new Map()
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

async function until(check, label, timeout = 25000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const result = await check().catch(() => null)
    if (result) return result
    await delay(150)
  }
  throw new Error(`Timed out waiting for ${label}`)
}
function send(method, params = {}) {
  const id = ++nextId
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params }))
  })
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
  return result.result?.value
}
async function click(selector, label) {
  return evaluate(`(() => { const target = [...document.querySelectorAll(${JSON.stringify(selector)})].find(node => node.textContent.trim().startsWith(${JSON.stringify(label)})); target?.click(); return Boolean(target) })()`)
}
async function mouseClick(selector) {
  const point = await evaluate(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (!node) return null; const rect = node.getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } })()`)
  if (!point) return false
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 })
  return true
}
async function size(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await delay(200)
  assert.ok(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), `No page overflow at ${width} × ${height}`)
  assert.ok(await evaluate(`(() => { const bar = document.querySelector('.workspace-tool-bar').getBoundingClientRect(); return bar.right <= innerWidth && bar.width > 0 })()`), 'Tool bar fits the viewport')
}
async function screenshot(name) {
  const output = process.env.TOOL_NAV_SCREENSHOT_DIR
  if (!output) return
  fs.mkdirSync(output, { recursive: true })
  const image = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.join(output, `${name}.png`), Buffer.from(image.data, 'base64'))
}

async function main() {
  const target = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(item => item.type === 'page' && item.url.startsWith('http://127.0.0.1:5173/')), 'Electron renderer')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject) })
  socket.on('message', data => {
    const message = JSON.parse(String(data))
    if (!message.id || !pending.has(message.id)) return
    const request = pending.get(message.id)
    pending.delete(message.id)
    if (message.error) request.reject(new Error(message.error.message))
    else request.resolve(message.result)
  })
  await send('Runtime.enable')
  await send('Page.enable')
  await until(() => evaluate(`document.querySelector('.workspace-tool-bar .workspace-tool-tab.active')?.textContent === 'H3 Video'`), 'H3 tool bar')
  await size(1480, 940)
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.workspace-tool-tabs button')].map(button => button.textContent.trim())`), ['H3 Video', 'Continue', 'LTX 2.5', 'Ripple'])
  assert.ok(await evaluate(`(() => { const rows = [...document.querySelectorAll('.sidebar-nav .nav-button')].map(node => node.getBoundingClientRect().height); return rows.length === 7 && rows.every(height => height >= 34 && height <= 44) })()`), 'Sidebar rows remain compact')
  const draft = await evaluate(`document.querySelector('.video-workbench textarea')?.value`)
  await evaluate(`document.querySelector('.sidebar-toggle').click()`)
  assert.ok(await evaluate(`document.querySelector('.app-shell').classList.contains('sidebar-collapsed')`), 'Sidebar collapses')
  await evaluate(`document.querySelector('.sidebar-toggle').click()`)
  assert.ok(await evaluate(`!document.querySelector('.app-shell').classList.contains('sidebar-collapsed')`), 'Sidebar expands')
  await screenshot('h3-desktop')
  await size(760, 620)
  await screenshot('h3-compact')
  assert.ok(await click('.workspace-tool-tabs button', 'Continue'))
  await until(() => evaluate(`document.querySelector('.workspace-tool-tab.active')?.textContent === 'Continue'`), 'Continue active tab')
  assert.ok(await click('.workspace-tool-tabs button', 'Ripple'))
  await until(() => evaluate(`document.querySelector('.workspace-tool-tab.active')?.textContent === 'Ripple'`), 'Ripple active tab')
  assert.ok(await click('.workspace-tool-tabs button', 'H3 Video'))
  await until(() => evaluate(`document.querySelector('.workspace-tool-tab.active')?.textContent === 'H3 Video'`), 'H3 return tab')
  assert.equal(await evaluate(`document.querySelector('.video-workbench textarea')?.value`), draft, 'H3 draft survives tool switches')
  await size(520, 700)
  await screenshot('h3-narrow-sidebar')
  if (await evaluate(`Boolean(document.querySelector('.mobile-sidebar-backdrop')?.getClientRects().length)`)) await mouseClick('.mobile-sidebar-backdrop')
  assert.ok(await evaluate(`document.querySelector('.workspace-tool-tab.active')?.textContent === 'H3 Video'`), 'Active tab remains visible when compact')
  await screenshot('h3-narrow')
  assert.ok(await mouseClick('.workspace-tool-all'))
  await until(() => evaluate(`Boolean(document.querySelector('.workspace-navigator'))`), 'All tools dialog')
  assert.ok(await click('[data-workspace-result]', 'Characters'))
  await until(() => evaluate(`document.querySelector('.workspace-tool-tab.active')?.textContent === 'Characters'`), 'Assets tool bar')
  assert.ok(await evaluate(`Boolean(document.querySelector('button.workspace-tool-more'))`), 'More menu appears when asset tabs overflow')
  assert.ok(await mouseClick('button.workspace-tool-more'))
  await until(() => evaluate(`Boolean(document.querySelector('.workspace-tool-menu [role="menuitem"]'))`), 'More menu items')
  assert.ok(await evaluate(`document.querySelector('.workspace-tool-menu').textContent.includes('Locations')`), 'Overflow keeps Locations available')
  await screenshot('assets-narrow-more')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await evaluate(`document.querySelector('button.workspace-tool-more').focus()`)
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter' })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' })
  await until(() => evaluate(`document.querySelector('button.workspace-tool-more')?.getAttribute('data-state') === 'open'`), 'More menu opens from keyboard')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  assert.ok(await mouseClick('.workspace-tool-all'))
  await until(() => evaluate(`Boolean(document.querySelector('.workspace-navigator'))`), 'All tools dialog')
  assert.ok(await click('[data-workspace-result]', 'Photo Edit · FireRed'))
  await until(() => evaluate(`document.querySelector('.workspace-tool-tab.active')?.textContent === 'Photo Edit'`), 'Images tool bar')
  await size(1480, 940)
  await screenshot('images-desktop')
  console.log('PASS: Electron tool tabs, narrow overflow, sidebar density, All tools, and image navigation')
}

main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => {
  socket?.close()
  child.kill()
  try { fs.rmSync(profile, { recursive: true, force: true }) } catch { /* Windows may still be releasing Electron files. */ }
})
