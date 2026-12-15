import { createServer } from 'node:http'
import { describe, expect, it, vi } from 'vitest'
import { createRegionStack } from '../src/runtime.ts'
import { resolveOptions } from '../src/options.ts'

const logger = { warn: vi.fn(), error: vi.fn() }

function fakeDeps(roster: unknown[]) {
  const catalog = {
    set: vi.fn(),
    current: () => roster,
    hasLiveRoster: () => true,
    setRegionUsable: vi.fn(),
  }
  return {
    catalog,
    deps: {
      createCatalog: () => catalog,
      createStore: () => ({ resolve: async () => ({ token: 't' }) }),
      createClient: () => ({
        fetchModels: async () => ({ models: roster, degraded: undefined }),
        refreshToken: async () => ({ kind: 'refreshed', credential: {} }),
        chatStream: async () => {
          throw new Error('unused')
        },
      }),
    },
  }
}

describe('createRegionStack', () => {
  it('gives each region its own shim port and token', async () => {
    const { deps } = fakeDeps([{ id: 'm', name: 'M', contextWindow: 1000, maxTokens: 100 }])
    const a = await createRegionStack('cn', resolveOptions({}), logger, deps)
    const b = await createRegionStack('global', resolveOptions({}), logger, deps)
    expect(a.shim.baseUrl()).not.toBe(b.shim.baseUrl())
    expect(a.shim.token()).not.toBe(b.shim.token())
    await a.close()
    await b.close()
  })

  it('refresh writes the roster into the catalog', async () => {
    const { deps, catalog } = fakeDeps([{ id: 'm', name: 'M', contextWindow: 1000, maxTokens: 100 }])
    const stack = await createRegionStack('cn', resolveOptions({}), logger, deps)
    expect(stack.usable()).toBe(false)
    expect(await stack.refresh()).toBe(true)
    expect(stack.usable()).toBe(true)
    expect(catalog.set).toHaveBeenCalled()
    await stack.close()
  })

  it('refresh returns false instead of throwing when resolution fails', async () => {
    const { deps } = fakeDeps([])
    deps.createStore = () => ({
      resolve: async () => {
        throw new Error('no credential')
      },
    })
    const stack = await createRegionStack('cn', resolveOptions({}), logger, deps)
    expect(await stack.refresh()).toBe(false)
    expect(stack.usable()).toBe(false)
    expect(logger.warn).toHaveBeenCalled()
    await stack.close()
  })

  it('uses a configured port and apiToken when provided', async () => {
    const probe = createServer()
    await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve))
    const port = (probe.address() as { port: number }).port
    await new Promise<void>(resolve => probe.close(() => resolve()))

    const { deps } = fakeDeps([{ id: 'm', name: 'M', contextWindow: 1000, maxTokens: 100 }])
    const stack = await createRegionStack(
      'cn',
      resolveOptions(
        { regions: ['cn'], listenPorts: { cn: port }, apiToken: 'fixed-key' },
        {},
      ),
      logger,
      deps,
    )
    expect(stack.shim.baseUrl()).toBe(`http://127.0.0.1:${port}`)
    expect(stack.shim.token()).toBe('fixed-key')
    await stack.close()
  })

  it('falls back to a random port when the fixed port is already taken', async () => {
    const blocker = createServer()
    await new Promise<void>(resolve => blocker.listen(0, '127.0.0.1', resolve))
    const taken = (blocker.address() as { port: number }).port
    logger.warn.mockClear()
    try {
      const { deps } = fakeDeps([{ id: 'm', name: 'M', contextWindow: 1000, maxTokens: 100 }])
      const stack = await createRegionStack(
        'cn',
        resolveOptions({ regions: ['cn'], listenPorts: { cn: taken } }, {}),
        logger,
        deps,
      )
      expect(stack.shim.baseUrl()).not.toBe(`http://127.0.0.1:${taken}`)
      expect(stack.shim.baseUrl()).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
      expect(logger.warn).toHaveBeenCalled()
      expect(await stack.refresh()).toBe(true)
      expect(stack.usable()).toBe(true)
      await stack.close()
    } finally {
      await new Promise<void>(resolve => blocker.close(() => resolve()))
    }
  })

  it('refresh keeps the previous roster when the upstream returns an empty list', async () => {
    const { deps, catalog } = fakeDeps([])
    deps.createClient = () => ({
      fetchModels: async () => ({ models: [], degraded: undefined }),
      refreshToken: async () => ({ kind: 'refreshed', credential: {} }),
      chatStream: async () => {
        throw new Error('unused')
      },
    })
    const stack = await createRegionStack('cn', resolveOptions({}), logger, deps)
    expect(await stack.refresh()).toBe(false)
    expect(catalog.set).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalled()
    await stack.close()
  })
})
