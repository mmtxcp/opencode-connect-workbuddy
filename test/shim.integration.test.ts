import { afterEach, describe, expect, it } from 'vitest'
import { WorkBuddyCatalog } from '../src/vendor/catalog.ts'
import { createWorkBuddyShim, type WorkBuddyShim } from '../src/vendor/shim.ts'
import type { WorkBuddyChatResult } from '../src/vendor/upstream.ts'
import { sseReasoning, sseText, sseTool, sseTruncated } from './mock-upstream.ts'

const CREDENTIAL = {
  accessToken: 'access',
  refreshToken: 'refresh',
  expiresAtMs: Date.now() + 86_400_000,
  domain: 'www.codebuddy.cn',
  uid: 'uid-test',
  uin: '100000000001',
  source: 'desktop',
  filePath: '/tmp/auth-test.info',
}

let shim: WorkBuddyShim | undefined

afterEach(async () => {
  await shim?.close()
  shim = undefined
})

async function start(result: WorkBuddyChatResult): Promise<Response> {
  shim = createWorkBuddyShim({
    store: {
      resolve: async () => CREDENTIAL,
      credentialFor: async () => CREDENTIAL,
    } as never,
    catalog: new WorkBuddyCatalog('cn'),
    client: { chatStream: async () => result } as never,
  })
  await shim.ready
  return fetch(`${shim.baseUrl()}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${shim.token()}`,
    },
    body: JSON.stringify({
      model: 'hy3',
      stream: true,
      messages: [{ role: 'user', content: 'hi' }],
    }),
  })
}

function ok(body: string): WorkBuddyChatResult {
  return {
    ok: true,
    response: new Response(body, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    }),
  }
}

describe('shim integration', () => {
  it('forwards a text stream', async () => {
    const res = await start(ok(sseText()))
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('hello')
  })

  it('reassembles a tool call split across frames', async () => {
    const wire = await (await start(ok(sseTool()))).text()
    expect(wire).toContain('tool_calls')
    expect(wire).toContain('get_weather')
    const frames = wire
      .split('\n\n')
      .filter(Boolean)
      .map(line => line.replace(/^data: /, ''))
      .filter(payload => payload !== '[DONE]')
      .map(payload => JSON.parse(payload) as {
        choices?: Array<{ delta?: { tool_calls?: Array<{ function?: { arguments?: string } }> } }>
      })
    const args = frames
      .flatMap(frame => frame.choices?.[0]?.delta?.tool_calls ?? [])
      .map(call => call.function?.arguments ?? '')
      .join('')
    expect(args).toBe('{"city":"Paris"}')
  })

  it('forwards reasoning_content', async () => {
    const wire = await (await start(ok(sseReasoning()))).text()
    expect(wire).toContain('reasoning_content')
    expect(wire).toContain('thinking')
  })

  it('ends a truncated upstream stream instead of hanging', async () => {
    const res = await start(ok(sseTruncated()))
    const wire = await Promise.race([
      res.text(),
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('client hung')), 5000),
      ),
    ])
    expect(wire).toContain('partial')
  })

  it('maps upstream 401 to an OpenAI error', async () => {
    const res = await start({ ok: false, status: 401, kind: 'gateway_auth', message: 'unauthorized' })
    expect(res.status).toBe(401)
    const body = (await res.json()) as { error?: { message?: string } }
    expect(body.error).toBeDefined()
  })

  it('maps upstream 429 to an OpenAI error', async () => {
    const res = await start({ ok: false, status: 429, kind: 'soft_rate', message: 'too many requests' })
    expect(res.status).toBe(429)
    const body = (await res.json()) as { error?: { message?: string } }
    expect(body.error).toBeDefined()
  })
})
