const assert = require('node:assert/strict')
const { spawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { load } = require('./test-ts-loader.cjs')
const { readContinuationScript, takeSignature } = load('src/lib/continuationReview.ts')
const WebSocket = require('ws')

const port = 9700 + Math.floor(Math.random() * 200)
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'oyama-h3-review-electron-'))
const environment = { ...process.env, APPDATA: profile, LOCALAPPDATA: profile, VITE_DEV_SERVER_URL: 'http://127.0.0.1:5173' }
delete environment.ELECTRON_RUN_AS_NODE
const child = spawn(require('electron'), ['.', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`], { cwd: path.join(__dirname, '..'), env: environment, windowsHide: true, stdio: 'ignore' })
let socket
let nextId = 0
const pending = new Map()
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

async function until(fn, label, timeout = 25000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const value = await fn().catch(() => null)
    if (value) return value
    await delay(200)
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
  const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.text)
  return response.result?.value
}


async function click(selector, text) {
  return evaluate(`(() => { const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find(node => node.textContent.includes(${JSON.stringify(text)})); button?.click(); return Boolean(button) })()`)
}
async function navigate(label) {
  await evaluate(`document.querySelector('.sidebar-browse').click()`)
  await until(() => evaluate(`Boolean(document.querySelector('.workspace-navigator'))`), 'workspace navigator')
  assert.ok(await click('[data-workspace-result]', label))
}
async function main() {
  const ffmpeg = process.env.FFMPEG_PATH || 'C:/FFMPEG/bin/ffmpeg.exe'
  const media = path.join(profile, 'fixture.mp4')
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x192:rate=24:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-y', media], { windowsHide: true })
  const url = `minimax-media://local?path=${encodeURIComponent(media)}`
  const root = { id: 'root-fixture', provider: 'minimax', mediaType: 'video', prompt: 'Source shot', createdAt: 1, status: 'completed', outputUrl: url, localOutputPath: media, width: 320, height: 192, duration: 2, mode: 'text', progress: 100 }
  const beats = [
    { id: 'one', name: 'Walk forward', prompt: 'Walk forward', duration: 2, frameTime: 0, cameraOverride: '', continuityBreak: false, replacements: {}, sourceMode: 'original' },
    { id: 'two', name: 'Open the door', prompt: 'Open the door', duration: 2, frameTime: 0, cameraOverride: '', continuityBreak: false, replacements: {}, sourceMode: 'previous' },
  ]
  const script = readContinuationScript(JSON.stringify({ version: 1, id: 'ui-script', videoName: 'Morning scene', sourceJobId: root.id, method: 'last', beats }))
  const makeTake = (beat, id, parent, createdAt) => ({ ...root, id, createdAt, prompt: beat.prompt, segmentOutputUrl: url, segmentOutputPath: media, assemblyTiming: { trimFrames: 0, blendFrames: 0, hardCut: true, segmentDuration: 2 }, continuation: { scriptId: script.id, beatId: beat.id, sourceJobId: parent.id, beatSignature: takeSignature(script, beat, parent), deliveredDuration: 2 } })
  const takeA = makeTake(beats[0], 'take-a', root, 2)
  const takeB = makeTake(beats[0], 'take-b', root, 3)
  const childTake = makeTake(beats[1], 'child-take', takeA, 4)
  const jobs = [takeB, takeA, childTake, root]
  const target = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(item => item.type === 'page' && item.url.startsWith('http://127.0.0.1:5173/')), 'Electron renderer')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject) })
  const errors = []
  socket.on('message', data => {
    const message = JSON.parse(String(data))
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text)
    if (!message.id || !pending.has(message.id)) return
    const request = pending.get(message.id); pending.delete(message.id)
    if (message.error) request.reject(new Error(message.error.message)); else request.resolve(message.result)
  })
  await send('Runtime.enable')
  await send('Page.enable')
  await until(() => evaluate(`Boolean(document.querySelector('.sidebar'))`), 'sidebar')
  assert.ok(await evaluate(`Boolean(window.minimax.assembleContinuation && window.minimax.validateH3Latent)`), 'New typed preload operations exist')
  await evaluate(`(async () => { const settings = await window.minimax.getSettings(); await window.minimax.saveSettings({ ...settings, outputDirectory: ${JSON.stringify(profile)} }); return true })()`)
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('minimax.jobs', ${JSON.stringify(JSON.stringify(jobs))}); localStorage.setItem('oyama.continue.script.v2', ${JSON.stringify(JSON.stringify(script))});` })
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/' })
  await delay(1500)

  await until(() => evaluate(`Boolean(document.querySelector('.sidebar')) && localStorage.getItem('minimax.jobs')?.includes('root-fixture')`), 'reloaded fixture')
  await navigate('Continue video')
  await until(() => evaluate(`Boolean(document.querySelector('main .continue-heading'))`), 'Continue')
  assert.ok(await evaluate(`document.querySelector('.continue-layout .h3-take-review') !== null`), 'Persistent review column is present')
  await until(() => evaluate(`document.querySelector('.h3-review-player video')?.readyState >= 1`), 'fixture playback')
  const screenshots = process.env.H3_SCREENSHOT_DIR || path.join(os.tmpdir(), 'oyama-h3-review-screenshots')
  fs.mkdirSync(screenshots, { recursive: true })
  for (const [width, height] of [[1480, 940], [860, 620]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await delay(250)
    const layout = await evaluate(`(() => { const editor = document.querySelector('.continue-editor').getBoundingClientRect(); const review = document.querySelector('.continue-review-column').getBoundingClientRect(); return { overflow: document.documentElement.scrollWidth > innerWidth, editor: editor.toJSON(), review: review.toJSON(), grid: getComputedStyle(document.querySelector('.continue-layout')).gridTemplateColumns }; })()`)
    const earlyCapture = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(screenshots, `continue-${width}.png`), Buffer.from(earlyCapture.data, 'base64'))
    assert.equal(layout.overflow, false, `Continue fits ${width} × ${height}: ${JSON.stringify(layout)}`)
    assert.ok(layout.review.x >= layout.editor.right - 1, 'Review remains beside editor: ' + JSON.stringify(layout))
    const capture = await send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(screenshots, `continue-${width}.png`), Buffer.from(capture.data, 'base64'))
  }
  assert.ok(await click('.continue-outline-toggle', 'Beat outline'))
  await until(() => evaluate(`document.querySelector('.continue-script-sidebar').getAttribute('role') === 'dialog'`), 'outline drawer')
  assert.ok(await evaluate(`document.querySelector('.continue-script-sidebar').contains(document.activeElement)`), 'Drawer receives keyboard focus')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await until(() => evaluate(`!document.querySelector('.continue-workspace').classList.contains('outline-open')`), 'Escape closes drawer')
  assert.ok(await evaluate(`document.activeElement === document.querySelector('.continue-outline-toggle')`), 'Drawer returns focus')
  await evaluate(`document.querySelectorAll('.h3-take-cards button')[1].click()`)
  assert.ok(await click('.h3-take-review button', 'Accept take'))
  await until(() => evaluate(`JSON.parse(localStorage.getItem('oyama.continue.script.v2')).acceptedJobIds.one === 'take-a'`), 'take A acceptance')
  await evaluate(`document.querySelectorAll('.continue-branch-strip>div button')[2].click()`)
  assert.ok(await click('.h3-take-review button', 'Accept take'))
  await until(() => evaluate(`JSON.parse(localStorage.getItem('oyama.continue.script.v2')).acceptedJobIds.two === 'child-take'`), 'child acceptance')
  assert.ok(await click('.continue-delivery button', 'Assemble'))
  await until(() => evaluate(`Boolean(JSON.parse(localStorage.getItem('oyama.continue.script.v2')).assembly?.path)`), 'native branch assembly')
  assert.ok(await click('.h3-review-toolbar button', 'Sequence'))
  await until(() => evaluate(`document.querySelector('.h3-review-player video')?.readyState >= 1`), 'assembled branch playback')
  assert.ok(await evaluate(`Math.abs(document.querySelector('.h3-review-player video').duration - 6) < .1`), 'IPC assembles individual accepted clips')
  assert.ok(await click('.h3-review-toolbar button', 'Clip'))
  await evaluate(`document.querySelector('[aria-label="Expand review"]').focus(); document.querySelector('[aria-label="Expand review"]').click()`)
  await until(() => evaluate(`document.querySelector('.h3-take-review').getAttribute('role') === 'dialog'`), 'expanded review')
  assert.ok(await evaluate(`document.querySelector('.h3-take-review').contains(document.activeElement)`), 'Expanded review receives focus')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await until(() => evaluate(`document.activeElement?.getAttribute('aria-label') === 'Expand review'`), 'review returns focus')
  await evaluate(`document.querySelectorAll('.continue-branch-strip>div button')[1].click()`)
  await until(() => evaluate(`document.querySelector('[aria-label="Beat name"]')?.value === 'Walk forward'`), 'return to first beat')
  await evaluate(`document.querySelectorAll('.h3-take-cards button')[0].click()`)
  await delay(150)
  await click('.h3-take-review button', 'Accept take')
  await until(() => evaluate(`JSON.parse(localStorage.getItem('oyama.continue.script.v2')).acceptedJobIds.one === 'take-b'`), 'replacement acceptance')
  assert.ok(await evaluate(`document.querySelector('.continue-branch-strip').textContent.includes('Stale')`), 'Child is marked stale')
  assert.ok(await evaluate(`[...document.querySelectorAll('.continue-delivery button')].find(button => button.textContent.includes('Assemble'))?.disabled`), 'Stale branch cannot export')
  assert.ok(await evaluate(`[...document.querySelectorAll('.h3-review-toolbar button')].find(button => button.textContent === 'Sequence')?.disabled`), 'Replacing a parent invalidates the previously assembled branch')
  // Compare two playable clips at the same position.
  await evaluate(`const compare = document.querySelector('.h3-ab-controls select'); compare.value = 'take-a'; compare.dispatchEvent(new Event('change', { bubbles: true }));`)
  await until(() => evaluate(`document.querySelector('.h3-review-player video')?.readyState >= 1`), 'playable take')
  await evaluate(`document.querySelector('.h3-review-player video').currentTime = .8`)
  await delay(100)
  await click('.h3-ab-controls button', 'show B')
  await delay(200)
  assert.ok(await evaluate(`Math.abs(document.querySelector('.h3-review-player video').currentTime - .8) < .15`), 'A/B preserves playback position')
  await evaluate(`document.querySelector('.h3-review-player video').dispatchEvent(new Event('waiting'))`)
  assert.ok(await evaluate(`document.querySelector('.h3-take-review').textContent.includes('Buffering video')`), 'Buffering feedback is readable')
  await evaluate(`document.querySelector('.h3-review-player video').dispatchEvent(new Event('canplay'))`)
  await evaluate(`document.querySelector('.h3-review-player video').dispatchEvent(new Event('error'))`)
  assert.ok(await evaluate(`document.querySelector('.h3-take-review').textContent.includes('could not be decoded')`), 'Decode failures explain recovery')
  await click('.h3-review-toolbar button', 'Refine')
  assert.ok(await evaluate(`document.querySelector('.h3-refinement-controls').textContent.includes('no compatible saved H3 latent')`), 'Older clip has truthful refinement recovery')
  await send('Emulation.setDeviceMetricsOverride', { width: 1480, height: 940, deviceScaleFactor: 1, mobile: false })
  await navigate('Video · MiniMax H3')
  await until(() => evaluate(`Boolean(document.querySelector('.video-workspace-shell'))`), 'Create')
  await click('.video-workspace-shell .workspace-section-tabs button', 'Result')
  await click('.video-result-history button', 'Source shot')
  await until(() => evaluate(`Boolean(document.querySelector('.video-preview-column .h3-take-review'))`), 'Create review UI')
  for (const [width, height] of [[1480, 940], [860, 620]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await delay(200)
    assert.ok(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), `Create fits ${width} × ${height}`)
    const capture = await send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(screenshots, `create-${width}.png`), Buffer.from(capture.data, 'base64'))
  }
  assert.deepEqual(errors, [], 'No uncaught Electron renderer exceptions')
  console.log(`PASS: Electron Create/Continue layouts, acceptance, stale descendants, A/B position, legacy refinement feedback and drawer focus. Screenshots: ${screenshots}`)
}
main().catch(error => { console.error(error); process.exitCode = 1 }).finally(async () => {
  socket?.close()
  child.kill()
  await delay(800)
  const relative = path.relative(path.resolve(os.tmpdir()), path.resolve(profile))
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
})
