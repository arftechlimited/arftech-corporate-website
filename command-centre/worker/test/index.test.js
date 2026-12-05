import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src/index.js'

test('health endpoint is independent of upstream', async () => {
  const response = await worker.fetch(new Request('https://edge.example/__worker/health'), {})
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { status: 'ok', service: 'arftech-command-centre-edge', mode: 'bridge' })
})

test('missing upstream fails closed', async () => {
  const response = await worker.fetch(new Request('https://edge.example/api/health'), {})
  assert.equal(response.status, 503)
})

test('forwards method, query and request body', async () => {
  const originalFetch = globalThis.fetch
  let captured
  globalThis.fetch = async request => { captured = request; return new Response('ok') }
  try {
    const response = await worker.fetch(new Request('https://edge.example/internal/action?mode=read', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"safe":true}',
    }), { COMMAND_CENTRE_API_ORIGIN: 'https://command-api.example' })
    assert.equal(response.status, 200)
    assert.equal(captured.url, 'https://command-api.example/internal/action?mode=read')
    assert.equal(captured.method, 'POST')
    assert.deepEqual(await captured.json(), { safe: true })
  } finally { globalThis.fetch = originalFetch }
})
