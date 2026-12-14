import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
let server
let browser
let base
let serveActualApp = false
let actualAppSource = ''

before(async () => {
  server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    if (path === '/') {
      const html = await readFile(resolve(root, 'command-centre/web/index.html'))
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(html)
      return
    }
    if (path === '/app.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' })
      res.end(serveActualApp ? actualAppSource : 'throw new Error("synthetic_startup_failure")')
      return
    }
    res.writeHead(200, { 'content-type': 'text/javascript' })
    res.end('')
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  base = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({ headless: true })
})

after(async () => {
  await browser?.close()
  await new Promise(done => server?.close(done))
})

test('Command Centre shows a diagnostic when an early deferred script throws', async () => {
  const page = await browser.newPage()
  await page.goto(base)
  await page.getByText('Workspace startup error').waitFor()
  const detail = await page.locator('#connectionText').innerText()
  assert.match(detail, /synthetic_startup_failure/)
  assert.equal(await page.locator('#connectionStatus').innerText(), 'STARTUP ERROR')
  await page.close()
  serveActualApp = false
})

test('Command Centre checks the existing session before optional workspace requests', async () => {
  const page = await browser.newPage()
  actualAppSource = await readFile(resolve(root, 'command-centre/web/app.js'), 'utf8')
  serveActualApp = true
  const apiCalls = []
  const browserErrors = []
  page.on('pageerror', error => browserErrors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') browserErrors.push(message.text()) })
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    apiCalls.push(path)
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'authentication_required' })
    })
  })
  const sessionRequest = page.waitForRequest(request => new URL(request.url()).pathname === '/api/me', { timeout: 10000 })
  await page.goto(base)
  try {
    await sessionRequest
  } catch (error) {
    assert.fail('expected /api/me; browser errors: ' + browserErrors.join(' | ') + '; observed API calls: ' + apiCalls.join(', ') + '; wait error: ' + error.message)
  }
  assert.ok(apiCalls.length > 0, 'expected the browser to request the session identity')
  assert.equal(apiCalls[0], '/api/me', 'session restoration must run before optional workspace requests')
  await page.close()
})
