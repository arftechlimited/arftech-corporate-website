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

test('Command Centre requests the existing session before optional workspace requests', async () => {
  const page = await browser.newPage()
  actualAppSource = await readFile(resolve(root, 'command-centre/web/app.js'), 'utf8')
  serveActualApp = true
  const requests = []
  const browserErrors = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.pathname.startsWith('/api/')) requests.push(url.pathname)
  })
  page.on('pageerror', error => browserErrors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') browserErrors.push(message.text()) })
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/api/')) {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'authentication_required' })
      })
      return
    }
    await route.continue()
  })
  await page.goto(base)
  await page.waitForTimeout(500)
  assert.ok(requests.includes('/api/me'),
    'expected /api/me; browser errors: ' + browserErrors.join(' | ') + '; observed API calls: ' + requests.join(', '))
  assert.equal(requests[0], '/api/me',
    'session restoration must run before optional workspace requests; observed: ' + requests.join(', '))
  await page.close()
})
