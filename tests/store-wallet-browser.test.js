import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css'}
let server, browser, base

before(async () => {
  server = createServer(async (req,res) => {
    try {
      const path = decodeURIComponent(new URL(req.url,'http://localhost').pathname)
      const file = resolve(root, path === '/' ? 'store.html' : path.replace(/^\/+/, ''))
      if (!file.startsWith(root + sep)) { res.writeHead(403); res.end(); return }
      const bytes = await readFile(file)
      res.writeHead(200, {'content-type':types[extname(file)] || 'application/octet-stream'})
      res.end(bytes)
    } catch { res.writeHead(404); res.end('Not found') }
  })
  await new Promise(resolveListen => server.listen(0,'127.0.0.1',resolveListen))
  base = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({headless:true})
})

after(async () => {
  await browser?.close()
  await new Promise(resolveClose => server?.close(resolveClose))
})

test('Store count is moved to collection heading and wallet sits in a separate row without initiating payment', async () => {
  const page = await browser.newPage()
  const calls = []
  await page.route('https://esm.sh/@neondatabase/auth@latest?bundle', route => route.fulfill({
    status:200, contentType:'application/javascript',
    body:'export function createAuthClient(){return {getJWTToken:async()=>"wallet-e2e-token"}}'
  }))
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req=route.request(), url=new URL(req.url())
    calls.push({path:url.pathname,method:req.method(),authorization:req.headers()['authorization']})
    await route.fulfill({
      status:200,
      headers:{'access-control-allow-origin':req.headers().origin || '*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'},
      contentType:'application/json',
      body:JSON.stringify({wallet:{balance:12500,currency:'NGN'}})
    })
  })
  await page.route('https://catalogue-api.arftech.com.ng/**', route => route.fulfill({status:200,contentType:'application/json',body:'{"products":[]}'}))
  await page.goto(base+'/store.html')
  const wallet=page.locator('[data-store-wallet]')
  await wallet.waitFor({state:'visible'})
  await page.waitForFunction(() => document.querySelector('[data-store-wallet-balance]')?.textContent.includes('12,500'))
  assert.equal(await wallet.evaluate(el => el.previousElementSibling?.classList.contains('store-toolbar')), true,
    'wallet must occupy a separate row immediately below the catalogue toolbar')
  assert.equal(await page.locator('#store-result-count').evaluate(el => el.parentElement.classList.contains('store-section-heading')), true,
    'product count must move out of the sorting toolbar into the collection heading')
  assert.match(await wallet.locator('[data-store-wallet-balance]').innerText(),/Wallet:.*12,500/)
  await wallet.getByRole('link',{name:'Add money'}).click()
  assert.equal(await page.locator('.store-wallet-dialog').evaluate(el=>el.open),true,
    'Add money should open the Store funding dialog for an authenticated customer')
  assert.equal(calls.some(call=>call.path==='/api/customer/wallet/fund'),false,
    'opening the dialog must not initialize or charge a payment')
  assert.ok(calls.some(call=>call.path==='/api/customer/wallet' && call.authorization==='Bearer wallet-e2e-token'))
  await page.close()
})
