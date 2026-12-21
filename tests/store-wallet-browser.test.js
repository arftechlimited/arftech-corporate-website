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

test('Authenticated customer name and wallet balance share the existing compact row', async () => {
  const page = await browser.newPage()
  const calls = []
  await page.route('https://esm.sh/@neondatabase/auth@latest?bundle', route => route.fulfill({
    status:200, contentType:'application/javascript',
    body:'export function createInternalNeonAuth(){return {getJWTToken:async()=>"wallet-e2e-token",adapter:{getSession:async()=>({data:{user:{name:"Ada Customer"}}})}}}'
  }))
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req=route.request(), url=new URL(req.url())
    calls.push({path:url.pathname,method:req.method(),authorization:req.headers()['authorization']})
    await route.fulfill({
      status:200,
      headers:{'access-control-allow-origin':req.headers().origin || '*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'},
      contentType:'application/json',
      body:JSON.stringify({wallet:{balance_kobo:1250000,currency:'NGN'}})
    })
  })
  await page.route('https://catalogue-api.arftech.com.ng/**', route => route.fulfill({status:200,contentType:'application/json',body:'{"products":[]}'}))
  await page.goto(base+'/store.html')
  const wallet=page.locator('[data-store-wallet]')
  await wallet.waitFor({state:'visible'})
  await page.waitForFunction(() => document.querySelector('[data-store-wallet-balance]')?.textContent.includes('12,500'))
  assert.equal(await wallet.locator('[data-store-wallet-customer]').innerText(),'Ada Customer')
  assert.equal(await wallet.evaluate(el => { const controls = el.closest('.store-sticky-controls'); const toolbar = controls?.querySelector('.store-toolbar'); return Boolean(toolbar && (toolbar.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)); }), true)
  assert.equal(await page.locator('#store-result-count').evaluate(el => el.parentElement.classList.contains('store-results-heading') && el.closest('.store-toolbar') !== null), true)
  assert.match(await wallet.locator('[data-store-wallet-balance]').innerText(),/₦12,500\.00/)
  const layout=await wallet.evaluate(el=>({height:el.getBoundingClientRect().height,display:getComputedStyle(el).display,justify:getComputedStyle(el).justifyContent}))
  assert.equal(layout.display,'flex')
  assert.equal(layout.justify,'space-between')
  await wallet.getByRole('link',{name:'Add money to wallet'}).click()
  assert.equal(await page.locator('.store-wallet-dialog').evaluate(el=>el.open),true)
  assert.equal(calls.some(call=>call.path==='/api/customer/wallet/fund'),false)
  assert.ok(calls.some(call=>call.path==='/api/customer/wallet' && call.authorization==='Bearer wallet-e2e-token'))
  await page.close()
})

test('Guest sees no customer name and existing sign-in wallet state', async () => {
  const page = await browser.newPage()
  await page.route('https://esm.sh/@neondatabase/auth@latest?bundle', route => route.fulfill({
    status:200, contentType:'application/javascript',
    body:'export function createInternalNeonAuth(){return {getJWTToken:async()=>"",adapter:{getSession:async()=>({data:{user:null}})}}}'
  }))
  await page.route('https://catalogue-api.arftech.com.ng/**', route => route.fulfill({status:200,contentType:'application/json',body:'{"products":[]}'}))
  await page.goto(base+'/store.html')
  const wallet=page.locator('[data-store-wallet]')
  await wallet.waitFor({state:'visible'})
  await page.waitForFunction(() => document.querySelector('[data-store-wallet-balance]')?.textContent.includes('Sign in'))
  assert.equal(await wallet.locator('[data-store-wallet-customer]').isHidden(),true)
  await page.close()
})

test('Signed-in customer keeps their name and sees unavailable state when wallet API fails', async () => {
  const page = await browser.newPage()
  await page.route('https://esm.sh/@neondatabase/auth@latest?bundle', route => route.fulfill({
    status:200, contentType:'application/javascript',
    body:'export function createInternalNeonAuth(){return {getJWTToken:async()=>"wallet-e2e-token",adapter:{getSession:async()=>({data:{user:{name:"Ada Customer"}}})}}}'
  }))
  await page.route('https://api.arftech.com.ng/**', route => route.fulfill({
    status:500,
    contentType:'application/json',
    body:'{"error":"customer_wallet_unavailable","message":"Wallet service is temporarily unavailable."}'
  }))
  await page.route('https://catalogue-api.arftech.com.ng/**', route => route.fulfill({status:200,contentType:'application/json',body:'{"products":[]}'}))
  await page.goto(base+'/store.html')
  const wallet=page.locator('[data-store-wallet]')
  await wallet.waitFor({state:'visible'})
  await page.waitForFunction(() => document.querySelector('[data-store-wallet]')?.dataset.walletState === 'unavailable')
  assert.equal(await wallet.locator('[data-store-wallet-customer]').innerText(),'Ada Customer')
  assert.equal(await wallet.locator('[data-store-wallet-balance]').innerText(),'Balance unavailable')
  assert.equal(await wallet.getAttribute('data-wallet-state'),'unavailable')
  await page.close()
})

test('Wallet balance still loads when optional session profile lookup hangs', async () => {
  const page = await browser.newPage()
  await page.route('https://esm.sh/@neondatabase/auth@latest?bundle', route => route.fulfill({
    status:200, contentType:'application/javascript',
    body:'export function createInternalNeonAuth(){return {getJWTToken:async()=>"wallet-e2e-token",adapter:{getSession:async()=>new Promise(()=>{})}}}'
  }))
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req=route.request()
    await route.fulfill({
      status:200,
      headers:{'access-control-allow-origin':req.headers().origin || '*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'},
      contentType:'application/json',
      body:JSON.stringify({wallet:{balance_kobo:875000,currency:'NGN'}})
    })
  })
  await page.route('https://catalogue-api.arftech.com.ng/**', route => route.fulfill({status:200,contentType:'application/json',body:'{"products":[]}'}))
  await page.goto(base+'/store.html')
  const wallet=page.locator('[data-store-wallet]')
  await wallet.waitFor({state:'visible'})
  await page.waitForFunction(() => document.querySelector('[data-store-wallet-balance]')?.textContent.includes('8,750'))
  assert.equal(await wallet.locator('[data-store-wallet-customer]').isHidden(),true)
  assert.equal(await wallet.getAttribute('data-wallet-state'),'ready')
  await page.close()
})
