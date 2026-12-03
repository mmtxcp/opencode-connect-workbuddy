import { describe, expect, it } from 'vitest'
import { createWorkBuddyShim } from '../src/vendor/shim.ts'
import { WorkBuddyCatalog } from '../src/vendor/catalog.ts'

describe('vendor shim', () => {
  it('starts, serves models, and closes', async () => {
    const shim = createWorkBuddyShim({
      store: {
        resolve: async () => {
          throw new Error('no credential')
        },
      } as never,
      client: {
        chatStream: async () => {
          throw new Error('unused')
        },
      } as never,
      catalog: new WorkBuddyCatalog('cn'),
    })
    await shim.ready
    const res = await fetch(`${shim.baseUrl()}/v1/models`, {
      headers: { Authorization: `Bearer ${shim.token()}` },
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: Array<{ id: string }> }
    expect(body.data.length).toBeGreaterThan(0)
    await shim.close()
  })
})
