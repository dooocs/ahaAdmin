import assert from 'node:assert/strict'
import { test } from 'node:test'
import { callQaLlm, selectQaPromptTemplate } from '../src/composables/useQaLlm.ts'

test('manual QA uses the official DeepSeek Flash endpoint for an unconfigured template', async t => {
  const config = selectQaPromptTemplate([])
  const request = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.deepseek.com/chat/completions')
    assert.equal(init.redirect, 'error')
    assert.equal(init.headers.Authorization, 'Bearer test-key')
    const body = JSON.parse(init.body)
    assert.equal(body.model, 'deepseek-flash')
    assert.deepEqual(body.thinking, { type: 'disabled' })
    return Response.json({ choices: [{ message: { content: '{"push":true}' } }] })
  })
  assert.deepEqual((await callQaLlm('test', 'test-key', config)).parsed, { push: true })
  assert.equal(request.mock.callCount(), 1)
})

test('a stale template cannot send the DeepSeek key to a different provider', async t => {
  const request = t.mock.method(globalThis, 'fetch')
  const config = { ...selectQaPromptTemplate([]), model_base_url: 'https://other.example/v1' }
  await assert.rejects(callQaLlm('test', 'test-key', config), /DeepSeek 官方 API/)
  assert.equal(request.mock.callCount(), 0)
})
