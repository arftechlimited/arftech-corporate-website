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
      const relative = pathname === '/' || pathname === '/store' ? 'store.html' : pathname.replace(/^\/+/, '')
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

async function openStore({ multi = false, openCart = true } = {}) {
  const page = await browser.newPage()
  await page.route('https://catalogue-api.arftech.com.ng/**', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({products:[]})}))
  const savedAddress={recipient:'E2E Saved Address',email:'saved.e2e@example.invalid',phone:'08012345678',line1:'3 Test Road',city:'Abuja',state:'FCT',lga:'Abuja Municipal',postalCode:'',deliveryNote:''}
  await page.addInitScript(() => localStorage.setItem('arftech-guest-shipping-address-token','G'.repeat(43)))
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req=route.request(),path=new URL(req.url()).pathname,method=req.method()
    if(method==='OPTIONS') {
      await route.fulfill({status:204,headers:{
        'access-control-allow-origin':req.headers().origin || 'http://127.0.0.1',
        'access-control-allow-methods':'GET,POST,PUT,OPTIONS',
        'access-control-allow-headers':'authorization,content-type,x-guest-address-access,x-guest-order-access',
      }});return
    }
    if(path==='/api/store/checkout/status') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({guestEnabled:true,walletEnabled:true,available:true})});return
    }
    if(path==='/api/store/guest-address'&&method==='GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({address:savedAddress})});return
    }
    await route.fulfill({status:404,contentType:'application/json',body:'{"error":"unexpected_setup_request"}'})
  })
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({status:200,body:''}))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({status:200,body:''}))
  const catalogueLoaded = page.waitForResponse(response =>
    response.url().startsWith('https://catalogue-api.arftech.com.ng/'))
  const checkoutStatusLoaded = page.waitForResponse(response =>
    response.url().endsWith('/api/store/checkout/status'))
  await page.goto(base + '/store.html')
  await Promise.all([catalogueLoaded, checkoutStatusLoaded])
  await page.getByRole('heading',{name:'The product catalogue is temporarily unavailable.'}).waitFor()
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
  if (openCart) {
    await page.locator('.store-cart-launch').click()
    await page.locator('[data-continue-checkout]').click()
    await page.locator('[data-checkout-address-summary]').waitFor({state:'visible'})
  }
  return page
}

test('browser E2E: multi-product guest Paystack checkout quotes once and requires acceptance', async () => {
  const page = await openStore({multi:true,openCart:false})
  await page.locator('[data-checkout-id="22222222-2222-4222-8222-222222222222"]').click()
  const calls=[]
  let quoteAccepted=false
  const orderId='11111111-1111-4111-8111-111111111111'
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req=route.request(), url=new URL(req.url()), path=url.pathname, method=req.method()
    calls.push({path,method,body:req.postDataJSON?.()})
    if(method==='OPTIONS') {
      await route.fulfill({status:204,headers:{
        'access-control-allow-origin':req.headers().origin || 'http://127.0.0.1',
        'access-control-allow-methods':'GET,POST,OPTIONS',
        'access-control-allow-headers':'authorization,content-type,x-guest-order-access,x-guest-address-access',
      }});return
    }
    if(path==='/api/store/guest-address'&&method==='GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({address:{recipient:'E2E Saved Address',email:'saved.e2e@example.invalid',phone:'08012345678',line1:'3 Test Road',city:'Abuja',state:'FCT',lga:'Abuja Municipal'}})});return
    }
    if(path==='/api/store/guest-checkout'&&method==='POST') {
      await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({order:{id:orderId,order_number:'ARF-E2E-GUEST',subtotal_kobo:35000}})});return
    }
    if(path==='/api/store/guest-orders/'+orderId+'/delivery-quote/automatic'&&method==='POST') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{id:orderId,delivery_quote_status:'quoted',delivery_quote_amount_kobo:300000}})});return
    }
    if(path==='/api/store/guest-orders/'+orderId&&method==='GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{
        id:orderId,subtotal_kobo:35000,delivery_quote_status:quoteAccepted?'accepted':'quoted',
        delivery_quote_amount_kobo:300000,delivery_total_kobo:300000,grand_total_kobo:quoteAccepted?335000:35000,
        delivery_quote_provider:'ARFTECH',delivery_quote_expires_at:'2099-01-01T00:00:00.000Z'
      }})});return
    }
    if(path==='/api/store/guest-orders/'+orderId&&method==='POST') {
      quoteAccepted=true
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{id:orderId,delivery_quote_status:'accepted',grand_total_kobo:335000}})});return
    }
    if(path==='/api/store/guest-orders/'+orderId+'/paystack/initialize'&&method==='POST') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({payment:{authorization_url:'https://checkout.paystack.com/guest-e2e'}})});return
    }
    await route.fulfill({status:404,contentType:'application/json',body:'{"error":"unexpected_test_request"}'})
  })
  await page.locator('.store-cart-launch').click()
  await page.locator('[data-continue-checkout]').click()
  await page.locator('[data-checkout-address-summary]').waitFor({state:'visible'})
  await page.locator('[data-accept-quote]').waitFor({state:'visible'})
  assert.match(await page.locator('[data-order-totals]').innerText(),/₦3,350\.00/)
  await page.route('https://checkout.paystack.com/**', route => route.fulfill({status:200,contentType:'text/html',body:'Paystack test checkout'}))
  await page.locator('[data-accept-quote]').click()
  await page.locator('[data-final-paystack]').click()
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
  const pageErrors=[]
  page.on('pageerror',error=>pageErrors.push(error.message))
  const orderId='44444444-4444-4444-8444-444444444444'
  const token='A'.repeat(43)
  await page.addInitScript(({id,access}) => {
    localStorage.setItem('arftech-guest-order-'+id,access)
  }, {id:orderId,access:token})
  await page.route('https://catalogue-api.arftech.com.ng/**', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({products:[]})}))
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({status:200,body:''}))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({status:200,body:''}))
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method()
    if(method==='OPTIONS') {
      await route.fulfill({status:204,headers:{
        'access-control-allow-origin':req.headers().origin || 'http://127.0.0.1',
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
  await page.waitForTimeout(1000)
  if (!(await page.locator('.store-checkout-dialog:not(.store-wallet-confirm-dialog)').evaluate(el=>el.open))) throw new Error('Paystack receipt modal did not open. Page errors: '+pageErrors.join(' | '))
  await page.locator('[data-receipt-panel]').waitFor({state:'visible'})
  await page.getByText(/Payment successful/).waitFor({timeout:5000})
  assert.match(await page.locator('[data-receipt-content]').innerText(),/ARF-STORE-0001/)
  assert.match(await page.locator('[data-receipt-content]').innerText(),/₦2,105\.00/)
  assert.equal(new URL(page.url()).searchParams.has('store_order'),false)
  await page.close()
})

test('browser E2E: Wallet payment requires explicit confirmation and renders a downloadable receipt', async () => {
  const page = await openStore({openCart:false})
  const pageErrors=[]
  page.on('pageerror',error=>pageErrors.push(error.message))
  const calls=[]
  const orderId='33333333-3333-4333-8333-333333333333'
  let quoteAccepted=false
  let walletPaid=false
  let authMockHit=false
  await page.route(/^https:\/\/esm\.sh\/@neondatabase\/auth@latest\?bundle$/, route => {
    authMockHit=true
    return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/javascript',body:'export function createInternalNeonAuth(){return {getJWTToken:async()=>"e2e-customer-token",adapter:{getSession:async()=>({data:{user:{id:"e2e-customer",name:"E2E Customer",email:"e2e.customer@example.invalid"}}})}}} export function createAuthClient(){return {getJWTToken:async()=>"e2e-customer-token",getSession:async()=>({data:{user:{id:"e2e-customer",email:"e2e.customer@example.invalid"}}})}}'})
  })
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method()
    calls.push({path,method,body:req.postDataJSON?.(),authorization:req.headers()['authorization'],guest:req.headers()['x-guest-order-access']})
    if(method==='OPTIONS') {
      await route.fulfill({status:204,headers:{
        'access-control-allow-origin':req.headers().origin || 'http://127.0.0.1',
        'access-control-allow-methods':'GET,POST,OPTIONS',
        'access-control-allow-headers':'authorization,content-type,x-guest-order-access,x-guest-address-access',
      }});return
    }
    if(path==='/api/store/guest-address'&&method==='GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({address:{recipient:'E2E Saved Address',email:'saved.e2e@example.invalid',phone:'08012345678',line1:'3 Test Road',city:'Abuja',state:'FCT',lga:'Abuja Municipal'}})});return
    }
    if(path==='/api/store/guest-checkout'&&method==='POST') {
      await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({order:{id:orderId,order_number:'ARF-E2E-SHARED',subtotal_kobo:10000}})});return
    }
    if(path===`/api/store/guest-orders/${orderId}/delivery-quote/automatic`&&method==='POST') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{id:orderId,delivery_quote_status:'quoted',delivery_quote_amount_kobo:2500}})});return
    }
    if(path===`/api/store/guest-orders/${orderId}`&&method==='GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{
        id:orderId,order_number:'ARF-E2E-SHARED',subtotal_kobo:10000,delivery_total_kobo:2500,
        grand_total_kobo:quoteAccepted?12500:10000,delivery_quote_status:quoteAccepted?'accepted':'quoted',
        delivery_quote_amount_kobo:2500,delivery_quote_expires_at:'2099-01-01T00:00:00.000Z'
      }})});return
    }
    if(path===`/api/store/guest-orders/${orderId}`&&method==='POST') {
      quoteAccepted=true
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{id:orderId,delivery_quote_status:'accepted',grand_total_kobo:12500}})});return
    }
    if(path===`/api/customer/orders/${orderId}/store-checkout`&&method==='GET') {
      if(!walletPaid) {
        await route.fulfill({status:404,contentType:'application/json',body:'{"error":"customer_order_not_found"}'});return
      }
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{
        id:orderId,order_number:'ARF-E2E-SHARED',payment_status:'paid',payment_method:'wallet',
        payment_reference:'arftech-store-wallet:test-reference',payment_amount_kobo:12500,
        subtotal_kobo:10000,delivery_total_kobo:2500,grand_total_kobo:12500,
        stock_commit_status:'reconciliation_required',
        items:[{product_name:'E2E Store Product',quantity:1,line_total_kobo:10000}]
      }})});return
    }
    if(path==='/api/customer/orders/ARF-E2E-SHARED/store-checkout'&&method==='GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{
        id:orderId,order_number:'ARF-E2E-SHARED',payment_status:'paid',payment_method:'wallet',
        payment_reference:'arftech-store-wallet:test-reference',payment_amount_kobo:12500,
        subtotal_kobo:10000,delivery_total_kobo:2500,grand_total_kobo:12500,
        stock_commit_status:'reconciliation_required',
        items:[{product_name:'E2E Store Product',quantity:1,line_total_kobo:10000}]
      }})});return
    }
    if(path===`/api/customer/wallet`&&method==='GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({wallet:{balance_kobo:'50000'}})});return
    }
    if(path===`/api/customer/orders/${orderId}/wallet/claim-guest`&&method==='POST') {
      assert.equal(req.headers()['authorization'],'Bearer e2e-customer-token')
      assert.equal(req.headers()['x-guest-order-access']?.length,43)
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({order:{
        id:orderId,order_number:'ARF-E2E-SHARED',payment_method:'wallet',
        grand_total_kobo:12500,delivery_quote_status:'accepted'
      }})});return
    }
    if(path===`/api/customer/orders/${orderId}/wallet/confirm`&&method==='POST') {
      walletPaid=true
      await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({payment:{status:'paid',stockSettlement:'reconciliation_required'}})});return
    }
    await route.fulfill({status:404,contentType:'application/json',body:'{"error":"unexpected_test_request"}'})
  })
  await page.locator('.store-cart-launch').click()
  await page.locator('[data-continue-checkout]').click()
  await page.locator('[data-checkout-address-summary]').waitFor({state:'visible'})
  await page.locator('[data-accept-quote]').waitFor({state:'visible'})
  await page.locator('[data-accept-quote]').click()
  await page.locator('[data-final-wallet]').waitFor({state:'visible'})
  assert.match(await page.locator('[data-order-totals]').innerText(),/₦125\.00/)
  await page.locator('[data-final-wallet]').click()
  await page.waitForTimeout(1000)
  const walletDialog=page.locator('.store-wallet-confirm-dialog')
  const walletDialogCount=await walletDialog.count()
  if (!authMockHit) throw new Error('Neon auth test mock was not matched. Page URL: '+page.url()+'; page errors: '+pageErrors.join(' | '))
  if (walletDialogCount!==1) {
    const pageState=await page.evaluate(() => ({
      title:document.title,
      checkoutStatus:document.querySelector('.store-checkout-status')?.textContent || '(missing)',
      paymentStatus:document.querySelector('[data-final-payment-status]')?.textContent || '(missing)',
      bodyText:document.body.innerText.slice(0,2500)
    }))
    throw new Error('Wallet confirmation dialog was not created. Page URL: '+page.url()+'; Page state: '+JSON.stringify(pageState)+'; API calls: '+JSON.stringify(calls)+'; page errors: '+pageErrors.join(' | '))
  }
  if (!(await walletDialog.evaluate(el=>el.open))) throw new Error('Wallet confirmation dialog exists but is not open. Page URL: '+page.url()+'; API calls: '+JSON.stringify(calls)+'; page errors: '+pageErrors.join(' | '))
  await page.locator('.store-wallet-confirm-dialog').waitFor({state:'visible'})
  assert.match(await page.locator('[data-wallet-confirm-summary]').innerText(),/₦125\.00/)
  assert.match(await page.locator('[data-wallet-confirm-summary]').innerText(),/₦500\.00/)
  await page.locator('[data-wallet-cancel]').last().click()
  assert.equal(calls.some(x=>x.path.endsWith('/wallet/confirm')),false,'Cancel must never debit the Wallet')
  assert.equal(calls.some(x=>x.path.endsWith('/wallet/claim-guest')),false,'Cancel must not claim the order for Wallet payment')
  await page.locator('[data-final-wallet]').click()
  await page.locator('[data-wallet-confirm]').click()
  await page.locator('[data-receipt-status]').waitFor({state:'visible',timeout:5000})
  assert.match(await page.locator('[data-receipt-status]').innerText(),/Wallet payment confirmed/)
  await page.locator('[data-receipt-download]').waitFor({state:'visible'})
  assert.match(await page.locator('[data-receipt-content]').innerText(),/ARF-E2E-SHARED/)
  assert.match(await page.locator('[data-receipt-content]').innerText(),/ARFTECH Digital Wallet/)
  assert.match(await page.locator('[data-receipt-status]').innerText(),/reconciliation_required/)
  const downloadPromise=page.waitForEvent('download')
  await page.locator('[data-receipt-download]').click()
  const download=await downloadPromise
  assert.match(download.suggestedFilename(),/ARFTECH-Receipt-ARF-E2E-SHARED\.pdf/)
  await page.goto(base+'/store.html?wallet_receipt=ARF-E2E-SHARED')
  await page.locator('[data-receipt-panel]').waitFor({state:'visible'})
  assert.match(await page.locator('[data-receipt-content]').innerText(),/ARF-E2E-SHARED/)
  assert.equal(new URL(page.url()).searchParams.has('wallet_receipt'),false)
  assert.ok(calls.some(x=>x.path==='/api/store/guest-checkout'&&x.method==='POST'))
  assert.ok(calls.some(x=>x.path.endsWith('/wallet/claim-guest')&&x.method==='POST'))
  const confirmation=calls.find(x=>x.path.endsWith('/wallet/confirm'))
  assert.ok(confirmation)
  assert.equal(confirmation.body.confirm,true)
  assert.equal(confirmation.authorization,'Bearer e2e-customer-token')
  assert.equal(calls.filter(x=>x.path.endsWith('/wallet/confirm')).length,1,'Wallet payment must be submitted once')
  assert.equal(calls.some(x=>x.path==='/api/customer/orders'&&x.method==='POST'),false,'Wallet choice must not create a second order')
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
  const checkoutStatusLoaded = page.waitForResponse(response =>
    response.url().endsWith('/api/store/checkout/status'))
  await page.goto(base + '/store.html')
  await Promise.all([catalogueLoaded, checkoutStatusLoaded])
  await page.getByRole('heading',{name:'The product catalogue is temporarily unavailable.'}).waitFor()
  await page.evaluate(() => {
    const root=document.querySelector('#store-products')
    const card=document.createElement('article')
    card.className='store-product-card'
    card.innerHTML='<h3>Direct Product</h3><button class="store-pay-button" data-checkout-id="22222222-2222-4222-8222-222222222222" data-checkout-name="Direct Product" data-checkout-price="100" data-checkout-stock="5">Add to cart</button><button class="store-pay-button store-direct-pay-button" data-checkout-direct-id="22222222-2222-4222-8222-222222222222" data-checkout-name="Direct Product" data-checkout-price="100" data-checkout-stock="5">Checkout direct</button>'
    root.append(card)
  })
  await page.locator('[data-checkout-direct-id]').click()
  await page.locator('[data-continue-checkout]').click()
  await page.locator('[data-quote-panel]').waitFor({state:'visible'})
  assert.match(await page.locator('[data-checkout-product]').innerText(),/Direct Product/)
  assert.equal(await page.locator('.store-cart-launch').innerText(),'Cart (0)')
  assert.equal(await page.locator('[data-guest-form]').count(),0)
  await page.close()
})

test('browser E2E: enquiry-only and unavailable products never show checkout controls', async () => {
  const page = await browser.newPage()
  const products = [
    {id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'Enquiry-only product',price:null,stockQuantity:0,paymentEnabled:true,category:'Agriculture',description:'Enquiry-only catalogue item'},
    {id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',name:'Price but no stock',price:'250.00',stockQuantity:0,paymentEnabled:true,category:'Agriculture',description:'Temporarily unavailable item'},
    {id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',name:'Stock but no price',price:null,stockQuantity:5,paymentEnabled:true,category:'Agriculture',description:'Enquiry-only item'},
    {id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',name:'Purchasable product',price:'100.00',stockQuantity:3,paymentEnabled:true,category:'Agriculture',description:'Available for checkout',dispatchLocations:[{state:'Federal Capital Territory',city:'Gwagwalada',stockLocation:'Zuba',stockQuantity:3}]},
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
    assert.equal(await card(name).locator('.store-product-share-inline').count(),1, name + ' must retain Share')
    assert.equal(await card(name).locator('.store-card-stock-row').count(),1, name + ' must retain the stock row')
    assert.equal(await card(name).locator('.store-cart-icon-button').count(),1, name + ' must retain a consistently placed basket control')
    assert.equal(await card(name).locator('.store-cart-icon-button').isDisabled(),true, name + ' must disable basket when not purchasable')
  }
  assert.equal(await card('Enquiry-only product').locator('.store-card-stock').count(),1,
    'enquiry-only products must still show the explicit stock state')
  assert.equal(await card('Purchasable product').locator('.store-cart-icon-button').count(),1,
    'purchasable products must offer the basket icon')
  assert.equal(await card('Purchasable product').locator('.store-product-share-inline[data-share-id]').count(),1,
    'purchasable products must show the compact Share icon beside the product title')
  assert.equal(await card('Purchasable product').locator('.store-product-actions').count(),0,
    'basket and Share controls must not reserve a separate bottom action row')
  const stockRow=card('Purchasable product').locator('.store-card-stock-row')
  assert.equal(await stockRow.locator('.store-cart-icon-button').count(),1,
    'basket icon must sit inside the available-stock row')
  const stockBox=await stockRow.locator('.store-card-stock').boundingBox()
  const basketBox=await stockRow.locator('.store-cart-icon-button').boundingBox()
  assert.ok(Math.abs((stockBox.y+stockBox.height/2)-(basketBox.y+basketBox.height/2))<=3,
    'basket icon must be vertically aligned with the stock line')
  const shareBox=await card('Purchasable product').locator('.store-product-share-inline').boundingBox()
  const titleBox=await card('Purchasable product').locator('.store-product-title-row').boundingBox()
  assert.ok(shareBox && titleBox && shareBox.x >= titleBox.x && shareBox.y >= titleBox.y,
    'Share icon must sit in the product title row, clear of image badges')
  const productImageLocator=card('Purchasable product').locator('.store-product-main-image')
  if(await productImageLocator.count()){
    const imageFrame=await card('Purchasable product').locator('.store-product-image').boundingBox()
    const productImage=await productImageLocator.boundingBox()
    const imageFit=await productImageLocator.evaluate(el=>getComputedStyle(el).objectFit)
    assert.ok(imageFrame && productImage && Math.abs(imageFrame.width-productImage.width)<=1.5,
      'product image must use the full available frame width')
    assert.equal(imageFit,'contain','product image must remain fully visible without cropping')
  }
  assert.equal(await card('Purchasable product').locator('.store-direct-pay-button').count(),1,
    'purchasable products must offer direct Checkout')
  assert.equal(await card('Purchasable product').locator('[data-checkout-id]').count(),1)
  assert.equal(await card('Purchasable product').locator('[data-checkout-direct-id]').count(),1)
  assert.equal(await card('Purchasable product').locator('.store-enquire-button').count(),1)
  await page.close()
})

test('browser E2E: catalogue purchase controls remain visible while checkout is paused, but payment stays blocked', async () => {
  const page = await browser.newPage()
  const products = [{
    id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'Available but checkout paused',
    price:'100.00',stockQuantity:8,paymentEnabled:true,category:'Agriculture',
    description:'A published product with stock and price',
    dispatchLocations:[{state:'Federal Capital Territory',city:'Gwagwalada',stockLocation:'Zuba',stockQuantity:8}]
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
  assert.equal(await card.locator('.store-cart-icon-button').count(),1,
    'catalogue-approved products retain the basket action')
  assert.equal(await card.locator('.store-product-share-inline[data-share-id]').count(),1,
    'catalogue-approved products retain the title-row Share action')
  assert.equal(await card.locator('.store-card-stock-row .store-cart-icon-button').count(),1,
    'basket action remains beside available stock')
  assert.equal(await card.locator('.store-direct-pay-button').count(),1,
    'catalogue-approved products retain direct Checkout')
  assert.equal(await card.locator('.store-enquire-button').count(),1)
  await card.locator('[data-checkout-id]').click()
  const feedback=page.locator('.store-cart-feedback.is-visible')
  await feedback.waitFor()
  assert.match(await feedback.textContent(),/Added to basket.*Available but checkout paused/,
    'basket tap must visibly confirm the selected product')
  const cartButton=page.locator('.store-cart-launch')
  await cartButton.waitFor()
  assert.equal(await cartButton.textContent(),'Cart (1)',
    'customers may build a cart while checkout is temporarily paused')
  assert.equal(await cartButton.isDisabled(),true,
    'cart cannot proceed until the platform confirms checkout availability')
  await card.locator('[data-checkout-direct-id]').click()
  assert.equal(await page.locator('.store-checkout-dialog:not(.store-wallet-confirm-dialog)').evaluate(el => el.open),false,
    'direct checkout must not create or open an order while the platform switch is off')
  await page.close()
})


test('browser E2E: guest saves a reusable shipping address and checkout shows the saved summary', async () => {
  const page = await browser.newPage()
  const calls=[]
  let savedAddress=null
  await page.route('https://catalogue-api.arftech.com.ng/**', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({products:[]})}))
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({status:200,body:''}))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({status:200,body:''}))
  await page.route('https://esm.sh/@neondatabase/auth@latest?bundle', route =>
    route.fulfill({status:503,contentType:'text/plain',body:'Guest checkout does not require customer authentication'}))
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method()
    if(method==='OPTIONS') {
      await route.fulfill({status:204,headers:{
        'access-control-allow-origin':req.headers().origin || 'http://127.0.0.1',
        'access-control-allow-methods':'GET,POST,PUT,OPTIONS',
        'access-control-allow-headers':'authorization,content-type,x-guest-address-access,x-guest-order-access',
      }});return
    }
    if(path==='/api/store/checkout/status') {
      await route.fulfill({status:200,contentType:'application/json',body:'{"guestEnabled":true,"walletEnabled":true,"available":true}'});return
    }
    if(path==='/api/store/guest-address') {
      calls.push({method,token:req.headers()['x-guest-address-access'],body:req.postDataJSON?.()})
      if(method==='GET') await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({address:savedAddress})})
      else if(method==='PUT') { savedAddress=req.postDataJSON(); await route.fulfill({status:200,contentType:'application/json',body:'{"saved":true,"expires_in_days":180}'}) }
      else await route.fulfill({status:405,contentType:'application/json',body:'{"error":"method_not_allowed"}'})
      return
    }
    await route.fulfill({status:404,contentType:'application/json',body:'{"error":"unexpected_test_request"}'})
  })
  await page.goto(base+'/store.html')
  await page.getByRole('button',{name:'Update your shipping address'}).click()
  await page.waitForFunction(() => document.querySelector('[data-address-status]')?.textContent.includes('Your saved address is ready.'))
  await page.locator('[data-saved-address-form] input[name="recipient"]').fill('Guest E2E')
  await page.locator('[data-saved-address-form] input[name="email"]').fill('guest.e2e@example.com')
  await page.locator('[data-saved-address-form] input[name="phone"]').fill('08012345678')
  await page.locator('[data-saved-address-form] input[name="line1"]').fill('12 Guest Road')
  await page.locator('[data-saved-address-form] input[name="city"]').fill('Abuja')
  await page.locator('[data-saved-address-form] select[name="state"]').selectOption('FCT')
  await page.locator('[data-saved-address-form] select[name="lga"]').selectOption('Abuja Municipal')
  await page.locator('[data-saved-address-form] button[type="submit"]').click()
  await page.waitForFunction(() => document.querySelector('[data-address-status]')?.textContent.includes('Your shipping address has been saved.'))
  assert.equal(calls.some(x=>x.method==='PUT'),true,'guest address save must send a PUT request')
  assert.equal(savedAddress.recipient,'Guest E2E')
  assert.equal(calls.find(x=>x.method==='PUT').token.length,43)
  assert.equal(calls.find(x=>x.method==='GET').token,calls.find(x=>x.method==='PUT').token)
  await page.evaluate(() => {
    const root=document.querySelector('#store-products')
    const card=document.createElement('article')
    card.className='store-product-card'
    card.innerHTML='<h3>Saved Address Test Product</h3><button class="store-pay-button" data-checkout-id="88888888-8888-4888-8888-888888888888" data-checkout-name="Saved Address Test Product" data-checkout-price="100" data-checkout-stock="5">Add to cart</button>'
    root.append(card)
  })
  await page.locator('[data-checkout-id="88888888-8888-4888-8888-888888888888"]').click()
  await page.locator('.store-cart-launch').click()
  await page.locator('[data-continue-checkout]').click()
  await page.locator('[data-quote-panel]').waitFor({state:'visible'})
  await page.locator('[data-checkout-address-summary]').waitFor({state:'visible'})
  assert.match(await page.locator('[data-checkout-address-text]').innerText(),/Guest E2E.*12 Guest Road/)
  assert.equal(await page.locator('[data-guest-form]').count(),0)
  await page.locator('[data-checkout-edit-address]').click()
  await page.locator('[data-saved-address-form] input[name="line1"]').fill('18 Updated Guest Road')
  await page.locator('[data-saved-address-form] button[type="submit"]').click()
  await page.waitForFunction(() => document.querySelector('[data-checkout-address-text]')?.textContent.includes('18 Updated Guest Road'))
  assert.match(await page.locator('[data-checkout-address-text]').innerText(),/18 Updated Guest Road/)
  await page.locator('[data-quote-status]').waitFor({state:'visible'})
  assert.match(await page.locator('[data-quote-status]').innerText(),/previous address.*cannot be used/i)
  assert.equal(await page.locator('[data-accept-quote]').isVisible(),false)
  assert.equal(await page.locator('[data-final-payment]').isVisible(),false)
  await page.close()
})

test('browser E2E: signed-in customer can select and update a saved address-book entry', async () => {
  const page = await browser.newPage()
  const first = {id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',recipient:'Customer One',email:'one@example.com',phone:'08011111111',line1:'1 First Road',city:'Abuja',state:'FCT',lga:'Abuja Municipal',postalCode:'',deliveryNote:'',isDefault:true}
  const second = {id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',recipient:'Customer Two',email:'two@example.com',phone:'08022222222',line1:'2 Second Road',city:'Kano',state:'Kano',lga:'Kano Municipal',postalCode:'',deliveryNote:'',isDefault:false}
  let addresses=[first,second]
  const calls=[]
  await page.route('https://catalogue-api.arftech.com.ng/**', route =>
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({products:[]})}))
  await page.route('https://esm.sh/@neondatabase/auth@latest?bundle', route =>
    route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:'export function createInternalNeonAuth(){return {getJWTToken:async()=>"customer-e2e-token"}}'}))
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method()
    if(method==='OPTIONS') {
      await route.fulfill({status:204,headers:{
        'access-control-allow-origin':req.headers().origin || 'http://127.0.0.1',
        'access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS',
        'access-control-allow-headers':'authorization,content-type,x-guest-address-access,x-guest-order-access',
      }});return
    }
    if(path==='/api/store/checkout/status') {
      await route.fulfill({status:200,contentType:'application/json',body:'{"guestEnabled":true,"walletEnabled":true,"available":true}'});return
    }
    if(path==='/api/customer/shipping-addresses') {
      calls.push({method,authorization:req.headers().authorization,body:req.postDataJSON?.()})
      if(method==='GET') {
        await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({addresses})});return
      }
      if(method==='POST') {
        const address={...req.postDataJSON().address,id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',isDefault:true}
        addresses=[{...address},...addresses.map(item=>({...item,isDefault:false}))]
        await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({address})});return
      }
    }
    const match=path.match(/^\/api\/customer\/shipping-addresses\/([0-9a-f-]{36})$/i)
    if(match && method==='PATCH') {
      const body=req.postDataJSON(),id=match[1]
      addresses=addresses.map(item=>item.id===id?{...item,...body.address,isDefault:body.isDefault===true}:({...item,isDefault:false}))
      const address=addresses.find(item=>item.id===id)
      calls.push({method,authorization:req.headers().authorization,body})
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({address})});return
    }
    await route.fulfill({status:404,contentType:'application/json',body:'{"error":"unexpected_customer_address_request"}'})
  })
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({status:200,body:''}))
  await page.route('https://fonts.gstatic.com/**', route => route.fulfill({status:200,body:''}))
  await page.goto(base+'/store.html')
  await page.getByRole('button',{name:'Update your shipping address'}).click()
  const selector=page.locator('[data-saved-address-form] select[name="savedAddressId"]')
  await selector.waitFor()
  await page.waitForFunction(() => document.querySelectorAll('[data-saved-address-form] select[name="savedAddressId"] option').length===3)
  await selector.selectOption(second.id)
  assert.equal(await page.locator('[data-saved-address-form] input[name="recipient"]').inputValue(),'Customer Two')
  await page.locator('[data-saved-address-form] input[name="line1"]').fill('22 Updated Second Road')
  await page.locator('[data-saved-address-form] button[type="submit"]').click()
  await page.waitForFunction(() => !document.querySelector('.store-address-dialog')?.open)
  assert.equal(calls.some(call=>call.method==='PATCH' && call.authorization==='Bearer customer-e2e-token'),true)
  assert.equal(addresses.find(item=>item.id===second.id).line1,'22 Updated Second Road')
  assert.equal(addresses.find(item=>item.id===second.id).isDefault,true)
  await page.close()
})


test('browser E2E: customer Store stays in a phone-width layout from compact phones to wide displays', async () => {
  const page = await openStore({openCart:false})
  for (const width of [320, 360, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({width,height:900})
    const metrics = await page.evaluate(() => ({
      mode: document.documentElement.dataset.arftechAppMode,
      viewport: document.querySelector('meta[name="viewport"]')?.content || '',
      bodyWidth: Math.round(document.body.getBoundingClientRect().width),
      bodyMaxWidth: getComputedStyle(document.body).maxWidth,
      documentWidth: document.documentElement.clientWidth,
      documentScrollWidth: document.documentElement.scrollWidth,
      productColumns: getComputedStyle(document.querySelector('.store-product-grid')).gridTemplateColumns
    }))
    assert.equal(metrics.mode,'mobile', 'mobile mode should remain active at viewport '+width)
    assert.match(metrics.viewport,/width=device-width.*viewport-fit=cover/)
    assert.equal(metrics.bodyMaxWidth,'520px')
    assert.ok(metrics.bodyWidth <= Math.min(width,520)+1, 'app width must fit viewport '+width)
    assert.ok(metrics.documentScrollWidth <= metrics.documentWidth+1, 'no horizontal page overflow at viewport '+width)
    assert.equal(metrics.productColumns.split(' ').length,2, 'Store keeps a two-column product layout at viewport '+width)
  }
  await page.close()
})


test('browser E2E: product minimum order above 100 is accepted by checkout preparation', async () => {
  const page = await openStore({openCart:false})
  const direct = page.locator('[data-checkout-direct-id="22222222-2222-4222-8222-222222222222"]')
  await direct.evaluate(button => {
    button.dataset.checkoutStock = '200'
    button.dataset.checkoutMinimum = '101'
    button.dataset.checkoutMaximum = '150'
  })
  await page.route('https://api.arftech.com.ng/**', async route => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (path === '/api/store/guest-address' && req.method() === 'GET') {
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({address:{
        recipient:'E2E Saved Address',email:'saved.e2e@example.invalid',phone:'08012345678',
        line1:'3 Test Road',city:'Abuja',state:'FCT',lga:'Abuja Municipal'
      }})})
      return
    }
    if (path === '/api/store/guest-checkout' && req.method() === 'POST') {
      await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({
        order:{id:'99999999-9999-4999-8999-999999999999',order_number:'ARF-E2E-LARGE-MIN',subtotal_kobo:1010000}
      })})
      return
    }
    if (path.endsWith('/delivery-quote/automatic')) {
      await route.fulfill({status:200,contentType:'application/json',body:'{}'})
      return
    }
    await route.fulfill({status:404,contentType:'application/json',body:'{"error":"unexpected_test_request"}'})
  })
  const checkoutRequest = page.waitForRequest(request =>
    new URL(request.url()).pathname === '/api/store/guest-checkout' && request.method() === 'POST',
    {timeout:5000})
  await direct.click()
  await page.locator('[data-continue-checkout]').click()
  const submitted = await checkoutRequest
  assert.deepEqual(submitted.postDataJSON().items,[{productId:'22222222-2222-4222-8222-222222222222',quantity:101}])
  await page.close()
})


test('browser E2E: product price stays left while Checkout stays separated at the right', async () => {
  const page = await openStore({openCart:false})
  await page.setViewportSize({width:360,height:900})
  await page.evaluate(() => {
    const card=document.createElement('article')
    card.className='store-product-card'
    card.innerHTML='<div class="store-product-copy"><div class="store-product-bottom"><div class="store-product-price-delivery"><span class="store-product-price">₦1,250,000.00</span><button class="store-pay-button store-direct-pay-button" type="button">Checkout</button></div></div></div>'
    document.querySelector('#store-products').append(card)
  })
  const row=page.locator('.store-product-price-delivery').last()
  const price=row.locator('.store-product-price')
  const checkout=row.locator('.store-direct-pay-button')
  const layout=await row.evaluate(el => {
    const price=el.querySelector('.store-product-price').getBoundingClientRect()
    const button=el.querySelector('.store-direct-pay-button').getBoundingClientRect()
    const row=el.getBoundingClientRect()
    return {priceLeft:price.left,priceRight:price.right,buttonLeft:button.left,buttonRight:button.right,rowRight:row.right,priceText:el.querySelector('.store-product-price').textContent}
  })
  assert.ok(layout.priceLeft < layout.buttonLeft,'price must remain on the left of Checkout')
  assert.ok(layout.buttonLeft-layout.priceRight >= 4,'Checkout must have a visible gap from the price')
  assert.ok(Math.abs(layout.buttonRight-layout.rowRight) <= 1,'Checkout must stay pinned to the far right edge')
  assert.equal(layout.priceText,'₦1,250,000.00','long prices must remain intact')
  assert.ok(await checkout.isVisible())
  await page.close()
})


test('product detail Order now targets the direct checkout control, not Add to basket', async () => {
  const storeSource = await readFile(resolve(root,'store.js'),'utf8')
  assert.match(storeSource,/productRoot\.querySelector\('\[data-checkout-direct-id=/)
  assert.match(storeSource,/if\(checkoutButton&&!checkoutButton\.disabled\)\{detailsDialog\.close\(\);checkoutButton\.click\(\);\}/)
  assert.doesNotMatch(storeSource,/productRoot\.querySelector\('\[data-checkout-id=/)
  assert.match(storeSource,/if \(item\) \{ detailsDialog\.close\(\); openEnquiry\(item\); \}/)
})

test('product detail actions and information layout remain usable on mobile', async () => {
  const page = await openStore({openCart:false})
  await page.setViewportSize({width:360,height:820})
  await page.evaluate(() => {
    const dialog=document.querySelector('.store-details-dialog')
    const content=dialog.querySelector('.store-details-content')
    content.innerHTML='<div class="store-details-heading"><div class="store-details-title-copy"><span class="store-details-category">Agriculture</span><h2>4tree Fertilizer A4s Efficiency Enhancer</h2><p>Product overview for farmers and agricultural users.</p></div><div class="store-details-availability is-available">5 available · In stock</div></div><div class="store-details-order-facts"><section class="store-detail-fact"><span>ORDER QUANTITY</span><strong>Minimum 1 unit</strong><small>Maximum available stock</small></section><section class="store-detail-fact"><span>DISPATCH LOCATION</span><strong>Abuja Dispatch Centre — Zuba, Gwagwalada, FCT</strong><small>Confirmed at checkout.</small></section></div><div class="store-detail-section"><h3>Full product description</h3><p>Full product description.</p></div><div class="store-details-info-grid"><section class="store-detail-section"><h3>Key features</h3><ul><li>Feature detail</li></ul></section><section class="store-detail-section"><h3>Key benefits</h3><ul><li>Benefit detail</li></ul></section></div><div class="store-details-footer"><div class="store-details-price-block"><span>PRICE</span><strong>₦100</strong></div><div class="store-details-actions"><button class="store-pay-button store-detail-order-button">Order now</button><button class="store-enquire-button store-detail-enquire-button">Enquire ↗</button><button class="store-details-share-icon" aria-label="Share">↗</button></div><p class="store-details-action-note"></p></div>'
    dialog.showModal()
  })
  const layout=await page.locator('.store-details-dialog').evaluate(dialog => {
    const content=dialog.querySelector('.store-details-content').getBoundingClientRect()
    const actions=dialog.querySelector('.store-details-actions').getBoundingClientRect()
    const buttons=[...dialog.querySelectorAll('.store-detail-order-button,.store-detail-enquire-button,.store-details-share-icon')]
    return {dialogWidth:dialog.getBoundingClientRect().width,contentWidth:content.width,actionsRight:actions.right,buttons:buttons.map(button=>({visible:button.getBoundingClientRect().width>0,height:button.getBoundingClientRect().height})),scrollWidth:dialog.scrollWidth,clientWidth:dialog.clientWidth}
  })
  assert.ok(layout.dialogWidth<=360,'detail dialog must fit the phone viewport')
  assert.ok(layout.contentWidth<=layout.dialogWidth,'detail content must fit inside the dialog')
  assert.ok(layout.actionsRight<=layout.dialogWidth+1,'action row must not overflow the dialog')
  assert.ok(layout.buttons.every(button=>button.visible&&button.height>=36),'Order, Enquire and Share must remain usable')
  await page.close()
})


test('browser E2E: closing one direct-checkout review allows the next product checkout without refreshing', async () => {
  const page = await openStore({multi:true,openCart:false})
  const first = page.locator('[data-checkout-direct-id="22222222-2222-4222-8222-222222222222"]')
  const second = page.locator('[data-checkout-direct-id="33333333-3333-4333-8333-333333333333"]')
  await first.click()
  const dialog=page.locator('.store-checkout-dialog:not(.store-wallet-confirm-dialog)')
  await dialog.waitFor({state:'visible'})
  assert.match(await page.locator('[data-checkout-product]').textContent(),/Browser E2E Product/)
  await dialog.locator('.store-checkout-close').click()
  await dialog.waitFor({state:'hidden'})
  await second.click()
  await dialog.waitFor({state:'visible'})
  assert.match(await page.locator('[data-checkout-product]').textContent(),/Second E2E Product/,
    'the next direct checkout must use the newly selected product without a page refresh')
  await page.close()
})

test('completed paid receipt releases the local checkout lock for the next purchase', async () => {
  const source=await readFile(resolve(root,'store-checkout-ui.js'),'utf8')
  assert.match(source,/function releaseCompletedOrderForNextPurchase\(\) \{[\s\S]*?if \(state\.receiptOrder\?\.payment_status !== "paid"\) return false;[\s\S]*?state\.orderId = null;[\s\S]*?state\.cart = \[\];/)
  assert.match(source,/if \(state\.receiptOrder\?\.payment_status === "paid"\) \{\s*releaseCompletedOrderForNextPurchase\(\);/)
})


test('product cards rotate through their own catalogue images and support swipe and full-screen viewing', async () => {
  const source=await readFile(resolve(root,'store.js'),'utf8')
  const styles=await readFile(resolve(root,'store-marketplace-enhancements.css'),'utf8')
  assert.match(source,/data-product-images=/)
  assert.match(source,/setInterval\(\(\) => \{[\s\S]*?\}, 30000\)/)
  assert.match(source,/setupProductCardImageGestures\(\)/)
  assert.match(source,/function openProductImageViewer\(item, selectedIndex = 0\)/)
  assert.match(source,/swipedUntil/)
  assert.match(source,/document\.visibilityState !== "visible"/)
  assert.match(source,/map\(displayImageUrl\)/)
  assert.match(styles,/object-fit:contain!important/)
  assert.match(styles,/\.store-product-image-counter/)
  assert.match(styles,/\.store-media-nav/)
})
