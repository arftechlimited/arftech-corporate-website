import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'}
let server
let browser
let base

before(async () => {
  server = createServer(async (req,res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url,'http://localhost').pathname)
      const relative = pathname === '/' ? 'store.html' : pathname.replace(/^\/+/, '')
      const file = resolve(root,relative)
      if (!file.startsWith(root + sep) && file !== root) { res.writeHead(403);res.end();return }
      const bytes = await readFile(file)
      res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'})
      res.end(bytes)
    } catch { res.writeHead(404);res.end('Not found') }
  })
  await new Promise(resolveListen => server.listen(0,'127.0.0.1',resolveListen))
  base = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({headless:true})
})

after(async () => {
  await browser?.close()
  await new Promise(resolveClose => server?.close(resolveClose))
})

async function openStore({ multi = false } = {}) {
  const page = await browser.newPage()
  await page.route('https://catalogue-api.arftech.com.ng/**', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({products:[]})}))
  await page.route('https://api.arftech.com.ng/api/store/checkout/status', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({guestEnabled:true,walletEnabled:true,available:true})}))
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({status:200,body:''}))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({status:200,body:''}))
  const catalogueLoaded = page.waitForResponse(response =>
    response.url().startsWith('https://catalogue-api.arftech.com.ng/'))
  await page.goto(base + '/store.html')
  await catalogueLoaded
  await page.getByRole('heading',{name:'The product catalogue is temporarily unavailable.'}).waitFor()
  await page.waitForFunction(() => {
    const guest = document.querySelector('[data-guest-checkout]')
    return guest instanceof HTMLButtonElement && !guest.disabled
  })
  await page.evaluate((multi) => {
    const root=document.querySelector('#store-products')
    const addCard=(id,name,price,stock) => {
      const card=document.createElement('article')
      card.className='store-product-card'
      card.innerHTML='<h3>'+name+'</h3><button class="store-pay-button" data-checkout-id="'+id+'" data-checkout-name="'+name+'" data-checkout-price="'+price+'" data-checkout-stock="'+stock+'">Add to cart</button><button class="store-pay-button store-direct-pay-button" data-checkout-direct-id="'+id+'" data-checkout-name="'+name+'" data-checkout-price="'+price+'" data-checkout-stock="'+stock+'">Checkout direct</button>'
      root.append(card)
    }
    addCard('22222222-2222-4222-8222-222222222222','Browser E2E Product',100,5)
    if (multi) addCard('33333333-3333-4333-8333-333333333333','Second E2E Product',150,4)
  }, multi)
  await page.locator('[data-checkout-id="22222222-2222-4222-8222-222222222222"]').click()
  if (multi) await page.locator('[data-checkout-id="33333333-3333-4333-8333-333333333333"]').click()
  await page.locator('.store-cart-launch').click()
  return page
}

test('browser E2E: multi-product guest Paystack checkout quotes once and requires acceptance', async () => {
  const page = await openStore({multi:true})
  const calls=[]
  const orderId='11111111-1111-4111-8111-111111111111'
  await page.locator('[data-cart-plus="22222222-2222-4222-8222-222222222222"]').click()
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req=route.request(), url=new URL(req.url()), path=url.pathname, method=req.method()
    calls.push({path,method,body:req.postDataJSON?.()})
    if(method==='OPTIONS') {
      await route.fulfill({status:204,headers:{
        'access-control-allow-origin':'http://127.0.0.1',
        'access-control-allow-methods':'GET,POST,OPTIONS',
        'access-control-allow-headers':'authorization,content-type,x-guest-order-access',
      }});return
    }
    if(path==='/api/store/guest-checkout'&&method==='POST') {
      await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({order:{id:orderId,order_number:'ARF-E2E-GUEST',subtotal_kobo:35000}})});return
    }
    if(path==='/api/store/guest-orders/'+orderId+'/delivery-quote/automatic'&&method==='POST') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{id:orderId,delivery_quote_status:'quoted',delivery_quote_amount_kobo:300000}})});return
    }
    if(path==='/api/store/guest-orders/'+orderId&&method==='GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{id:orderId,subtotal_kobo:35000,delivery_quote_status:'quoted',delivery_quote_amount_kobo:300000,delivery_quote_provider:'ARFTECH',delivery_quote_expires_at:'2099-01-01T00:00:00.000Z'}})});return
    }
    if(path==='/api/store/guest-orders/'+orderId&&method==='POST') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{id:orderId,delivery_quote_status:'accepted',grand_total_kobo:335000}})});return
    }
    if(path==='/api/store/guest-orders/'+orderId+'/paystack/initialize'&&method==='POST') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({payment:{authorization_url:'https://checkout.paystack.com/guest-e2e'}})});return
    }
    await route.fulfill({status:404,contentType:'application/json',body:'{"error":"unexpected_test_request"}'})
  })
  await page.locator('[data-guest-checkout]').click()
  await page.locator('[data-guest-form] input[name="fullName"]').fill('Guest E2E')
  await page.locator('[data-guest-form] input[name="phone"]').fill('08012345678')
  await page.locator('[data-guest-form] input[name="email"]').fill('guest-e2e@example.invalid')
  await page.locator('[data-guest-form] input[name="address"]').fill('2 Test Road')
  await page.locator('[data-guest-form] input[name="city"]').fill('Abuja')
  await page.locator('[data-guest-form] select[name="state"]').selectOption('FCT')
  await page.locator('[data-guest-form] select[name="lga"]').selectOption('Abuja Municipal')
  await page.locator('[data-guest-form] button[type="submit"]').click()
  await page.locator('[data-guest-normal]').click()
  await page.locator('[data-accept-quote]').waitFor({state:'visible'})
  assert.match(await page.locator('[data-order-totals]').innerText(),/₦3,350\.00/)
  await page.route('https://checkout.paystack.com/**', route => route.fulfill({status:200,contentType:'text/html',body:'Paystack test checkout'}))
  await page.locator('[data-accept-quote]').click()
  await page.waitForURL(/checkout\.paystack\.com/)
  const checkoutCall=calls.find(x=>x.path==='/api/store/guest-checkout'&&x.method==='POST')
  assert.ok(checkoutCall)
  assert.ok(calls.some(x=>x.path.endsWith('/paystack/initialize')&&x.method==='POST'))
  assert.equal(checkoutCall.body.paymentMethod,'paystack')
  assert.equal(checkoutCall.body.items.length,2)
  assert.deepEqual(checkoutCall.body.items.map(item=>item.quantity),[2,1])
  assert.equal('amount_kobo' in checkoutCall.body,false)
  await page.close()
})
test('browser E2E: Paystack return verifies payment and renders the guest receipt', async () => {
  const page = await browser.newPage()
  const orderId='44444444-4444-4444-8444-444444444444'
  const token='A'.repeat(43)
  await page.addInitScript(({id,access}) => {
    sessionStorage.setItem('arftech-guest-order-'+id,access)
  }, {id:orderId,access:token})
  await page.route('https://catalogue-api.arftech.com.ng/**', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({products:[]})}))
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({status:200,body:''}))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({status:200,body:''}))
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method()
    if(method==='OPTIONS') {
      await route.fulfill({status:204,headers:{
        'access-control-allow-origin':'http://127.0.0.1',
        'access-control-allow-methods':'GET,POST,OPTIONS',
        'access-control-allow-headers':'authorization,content-type,x-guest-order-access',
      }});return
    }
    if(path==='/api/store/guest-orders/'+orderId+'/paystack/verify'&&method==='POST') {
      assert.equal(req.headers()['x-guest-order-access'],token)
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({orderId,payment:'committed',message:'Payment verified and stock committed.'})});return
    }
    if(path==='/api/store/guest-orders/'+orderId&&method==='GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{
        id:orderId,order_number:'ARF-STORE-0001',payment_status:'paid',stock_commit_status:'committed',
        subtotal_kobo:10000,delivery_total_kobo:200500,grand_total_kobo:210500,
        items:[{product_name:'4Tree Booster',quantity:2,line_total_kobo:10000}],
      }})});return
    }
    await route.fulfill({status:404,contentType:'application/json',body:'{"error":"unexpected_test_request"}'})
  })
  await page.goto(base+'/store.html?store_order='+orderId+'&reference=paystack-test-reference')
  await page.locator('[data-receipt-panel]').waitFor({state:'visible'})
  await page.getByText(/Payment successful/).waitFor({timeout:5000})
  assert.match(await page.locator('[data-receipt-content]').innerText(),/ARF-STORE-0001/)
  assert.match(await page.locator('[data-receipt-content]').innerText(),/₦2,105\.00/)
  assert.equal(new URL(page.url()).searchParams.has('store_order'),false)
  await page.close()
})

test('browser E2E: authenticated Wallet validates balance and pays in one checkout-page action', async () => {
  const page = await openStore()
  const calls=[]
  const orderId='33333333-3333-4333-8333-333333333333'
  await page.route('https://esm.sh/@neondatabase/auth@latest?bundle', route =>
    route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/javascript',body:'export function createInternalNeonAuth(){return {getJWTToken:async()=>"e2e-customer-token"}}'}))
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method()
    calls.push({path,method,body:req.postDataJSON?.(),authorization:req.headers()['authorization']})
    if(method==='OPTIONS') {
      await route.fulfill({status:204,headers:{
        'access-control-allow-origin':'http://127.0.0.1',
        'access-control-allow-methods':'GET,POST,OPTIONS',
        'access-control-allow-headers':'authorization,content-type',
      }});return
    }
    if(path==='/api/store/products/22222222-2222-4222-8222-222222222222/locations'&&method==='GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({locations:[{id:'44444444-4444-4444-8444-444444444444',state:'FCT',city:'Abuja',dispatchPoint:'Abuja warehouse',unitPrice:100,stockQuantity:5}]})});return
    }
    if(path==='/api/customer/orders'&&method==='POST') {
      await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({order:{id:orderId,order_number:'ARF-E2E-WALLET',subtotal_kobo:10000}})});return
    }
    if(path===`/api/customer/orders/${orderId}/delivery-address`&&method==='POST') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{id:orderId}})});return
    }
    if(path===`/api/customer/orders/${orderId}/delivery-quote/automatic`&&method==='POST') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{id:orderId,delivery_quote_status:'quoted',delivery_quote_amount_kobo:2500}})});return
    }
    if(path===`/api/customer/orders/${orderId}/store-checkout`&&method==='GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{id:orderId,subtotal_kobo:10000,delivery_quote_status:'quoted',delivery_quote_amount_kobo:2500,delivery_quote_provider:'Test Courier',delivery_quote_expires_at:'2099-01-01T00:00:00.000Z'}})});return
    }
    if(path===`/api/customer/orders/${orderId}/delivery-quote/accept`&&method==='POST') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{id:orderId,grand_total_kobo:12500}})});return
    }
    if(path==='/api/customer/wallet'&&method==='GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({wallet:{balance_kobo:'50000'}})});return
    }
    if(path===`/api/customer/orders/${orderId}/wallet/confirm`&&method==='POST') {
      await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({payment:{status:'paid',stockSettlement:'committed'}})});return
    }
    await route.fulfill({status:404,contentType:'application/json',body:'{"error":"unexpected_test_request"}'})
  })
  await page.locator('[data-wallet-checkout]').click()
  await page.locator('[data-wallet-form] input[name="fullName"]').fill('Wallet E2E')
  await page.locator('[data-wallet-form] input[name="phone"]').fill('08012345678')
  await page.locator('[data-wallet-form] input[name="email"]').fill('wallet-e2e@example.invalid')
  await page.locator('[data-wallet-form] input[name="street"]').fill('3 Test Road')
  await page.locator('[data-wallet-form] input[name="city"]').fill('Abuja')
  await page.locator('[data-wallet-form] select[name="state"]').selectOption('FCT')
  await page.locator('[data-wallet-form] select[name="lga"]').selectOption('Abuja Municipal')
  assert.equal(await page.locator('[data-wallet-location]').count(),0,'Wallet checkout must not ask customers to choose a dispatch location')
  await page.locator('[data-wallet-form] button[type="submit"]').click()
  await page.locator('[data-wallet-accept]').waitFor({state:'visible'})
  const automaticQuote=calls.find(x=>x.path.endsWith('/delivery-quote/automatic')&&x.method==='POST')
  assert.ok(automaticQuote,'Wallet checkout must request its delivery quote automatically after delivery details are submitted')
  assert.equal(automaticQuote.body.serviceLevel,'normal')
  assert.match(await page.locator('[data-wallet-totals]').innerText(),/₦125\.00/)
  await page.locator('[data-wallet-accept]').click()
  await page.getByText(/Payment successful/).waitFor({timeout:5000}).catch(async () => {
    const currentStatus = await page.locator('.store-checkout-status').innerText();
    throw new Error('Wallet checkout did not complete. Status: ' + currentStatus + '; API calls: ' + JSON.stringify(calls));
  })
  await page.locator('[data-wallet-confirm]').waitFor({state:'visible'})
  assert.match(await page.locator('[data-wallet-balance]').innerText(),/₦500\.00/)
  assert.equal(await page.locator('[data-wallet-pay]').count(),0)
  const confirmation=calls.find(x=>x.path.endsWith('/wallet/confirm'))
  assert.ok(confirmation)
  assert.equal(confirmation.body.confirm,true)
  assert.equal(confirmation.authorization,'Bearer e2e-customer-token')
  await page.close()
})


test('browser E2E: direct checkout opens one selected product without changing the cart', async () => {
  const page = await browser.newPage()
  await page.route('https://catalogue-api.arftech.com.ng/**', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({products:[]})}))
  await page.route('https://api.arftech.com.ng/api/store/checkout/status', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({guestEnabled:true,walletEnabled:true,available:true})}))
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({status:200,body:''}))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({status:200,body:''}))
  const catalogueLoaded = page.waitForResponse(response =>
    response.url().startsWith('https://catalogue-api.arftech.com.ng/'))
  await page.goto(base + '/store.html')
  await catalogueLoaded
  await page.getByRole('heading',{name:'The product catalogue is temporarily unavailable.'}).waitFor()
  await page.waitForFunction(() => document.querySelector('[data-guest-checkout]')?.disabled === false)
  await page.evaluate(() => {
    const root=document.querySelector('#store-products')
    const card=document.createElement('article')
    card.className='store-product-card'
    card.innerHTML='<h3>Direct Product</h3><button class="store-pay-button" data-checkout-id="22222222-2222-4222-8222-222222222222" data-checkout-name="Direct Product" data-checkout-price="100" data-checkout-stock="5">Add to cart</button><button class="store-pay-button store-direct-pay-button" data-checkout-direct-id="22222222-2222-4222-8222-222222222222" data-checkout-name="Direct Product" data-checkout-price="100" data-checkout-stock="5">Checkout direct</button>'
    root.append(card)
  })
  await page.locator('[data-checkout-direct-id]').click()
  await page.locator('[data-checkout-choice-panel]').waitFor({state:'visible'})
  assert.match(await page.locator('[data-checkout-product]').innerText(),/Direct Product/)
  assert.equal(await page.locator('.store-cart-launch').innerText(),'Cart (0)')
  assert.equal(await page.locator('[data-guest-checkout]').isVisible(),true)
  await page.close()
})

test('browser E2E: enquiry-only and unavailable products never show checkout controls', async () => {
  const page = await browser.newPage()
  const products = [
    {id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'Enquiry-only product',price:null,stockQuantity:0,paymentEnabled:true,category:'Agriculture',description:'Enquiry-only catalogue item'},
    {id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',name:'Price but no stock',price:'250.00',stockQuantity:0,paymentEnabled:true,category:'Agriculture',description:'Temporarily unavailable item'},
    {id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',name:'Stock but no price',price:null,stockQuantity:5,paymentEnabled:true,category:'Agriculture',description:'Enquiry-only item'},
    {id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',name:'Purchasable product',price:'100.00',stockQuantity:3,paymentEnabled:true,category:'Agriculture',description:'Available for checkout'},
    {id:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',name:'Payment disabled product',price:'100.00',stockQuantity:3,paymentEnabled:false,category:'Agriculture',description:'Not enabled for online payment'},
  ]
  await page.route('https://catalogue-api.arftech.com.ng/**', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({products})}))
  await page.route('https://api.arftech.com.ng/api/store/checkout/status', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({guestEnabled:true,walletEnabled:true,available:true})}))
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({status:200,body:''}))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({status:200,body:''}))
  await page.goto(base + '/store.html')
  const card = name => page.locator('.store-product-card').filter({has:page.getByRole('heading',{name})})
  await page.getByRole('heading',{name:'Purchasable product'}).waitFor()
  for (const name of ['Enquiry-only product','Price but no stock','Stock but no price','Payment disabled product']) {
    assert.equal(await card(name).locator('.store-pay-button').count(),0, name + ' must not show a checkout button')
    assert.equal(await card(name).locator('.store-enquire-button').count(),1, name + ' must retain enquiry')
  }
  assert.equal(await card('Enquiry-only product').locator('.store-card-stock').count(),0,
    'enquiry-only products must not display invented zero-stock information')
  assert.equal(await card('Purchasable product').locator('.store-pay-button').count(),2,
    'purchasable products must offer Add to cart and direct Checkout')
  assert.equal(await card('Purchasable product').locator('[data-checkout-id]').count(),1)
  assert.equal(await card('Purchasable product').locator('[data-checkout-direct-id]').count(),1)
  assert.equal(await card('Purchasable product').locator('.store-enquire-button').count(),1)
  await page.close()
})

test('browser E2E: public checkout controls stay hidden while the platform release switch is off', async () => {
  const page = await browser.newPage()
  const products = [{
    id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'Available but checkout paused',
    price:'100.00',stockQuantity:8,paymentEnabled:true,category:'Agriculture',
    description:'A published product with stock and price'
  }]
  await page.route('https://catalogue-api.arftech.com.ng/**', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({products})}))
  await page.route('https://api.arftech.com.ng/api/store/checkout/status', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({guestEnabled:false,walletEnabled:false,available:false})}))
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({status:200,body:''}))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({status:200,body:''}))
  await page.goto(base + '/store.html')
  const card=page.locator('.store-product-card').filter({has:page.getByRole('heading',{name:'Available but checkout paused'})})
  await card.waitFor()
  assert.equal(await card.locator('.store-pay-button').count(),0)
  assert.equal(await card.locator('.store-enquire-button').count(),1)
  await page.close()
})
