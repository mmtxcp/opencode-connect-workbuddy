import { describe, expect, it, vi } from 'vitest'
import { setup } from '../src/index.ts'

function fakeCtx() {
  const added: any[] = []
  return {
    added,
    ctx: {
      options: {},
      provider: {
        transform: async (fn: (e: any) => void) => fn({ add: (p: any) => added.push(p) }),
        reload: vi.fn(),
      },
      log: { warn: vi.fn(), error: vi.fn() },
    },
  }
}

function fakeStack(region: 'cn' | 'global', models?: any[]) {
  const close = vi.fn(async () => {})
  return {
    region,
    providerID: region === 'cn' ? 'workbuddy' : 'workbuddy-global',
    shim: {
      ready: Promise.resolve(),
      baseUrl: () => `http://127.0.0.1:${region === 'cn' ? 4001 : 4002}`,
      token: () => `token-${region}`,
      close,
    },
    refresh: async () => true,
    models: () => models ?? [{ id: 'm', name: 'M', contextWindow: 1000, maxTokens: 100 }],
    usable: () => true,
    close,
  }
}

describe('plugin setup', () => {
  it('registers both providers with independent shim urls and tokens', async () => {
    const { ctx, added } = fakeCtx()
    const cleanup = await setup(ctx as never, {
      createRegionStack: (async (region: 'cn' | 'global') => fakeStack(region)) as never,
    })
    expect(added.map(p => p.info.name)).toEqual(['WorkBuddy', 'WorkBuddy Global'])
    expect(added[0].info.settings.baseURL).toBe('http://127.0.0.1:4001/v1')
    expect(added[1].info.settings.baseURL).toBe('http://127.0.0.1:4002/v1')
    expect(added[0].info.settings.apiKey).not.toBe(added[1].info.settings.apiKey)
    await cleanup()
  })

  it('skips a region whose stack fails to start', async () => {
    const { ctx, added } = fakeCtx()
    const cleanup = await setup(ctx as never, {
      createRegionStack: (async (region: 'cn' | 'global') => {
        if (region === 'global') throw new Error('no app')
        return fakeStack(region)
      }) as never,
    })
    expect(added.map(p => p.info.name)).toEqual(['WorkBuddy'])
    await cleanup()
  })

  it('does not register a region with an empty model list', async () => {
    const { ctx, added } = fakeCtx()
    const cleanup = await setup(ctx as never, {
      createRegionStack: (async (region: 'cn' | 'global') => fakeStack(region, [])) as never,
    })
    expect(added).toEqual([])
    await cleanup()
  })

  it('cleanup closes every stack', async () => {
    const { ctx } = fakeCtx()
    const stacks = [fakeStack('cn'), fakeStack('global')]
    const cleanup = await setup(ctx as never, {
      createRegionStack: (async (region: 'cn' | 'global') => stacks[region === 'cn' ? 0 : 1]) as never,
    })
    await cleanup()
    expect(stacks[0].close).toHaveBeenCalled()
    expect(stacks[1].close).toHaveBeenCalled()
  })

  it('rebuilds provider entries whenever the transform replays', async () => {
    const { ctx, added } = fakeCtx()
    const transforms: Array<(editor: any) => void> = []
    ctx.provider.transform = async (fn: any) => {
      transforms.push(fn)
      fn({ add: (provider: any) => added.push(provider) })
    }
    let roster = [{ id: 'a', name: 'A', contextWindow: 1000, maxTokens: 100 }]
    const stack = { ...fakeStack('cn'), models: () => roster }
    const cleanup = await setup(ctx as never, {
      createRegionStack: (async () => stack) as never,
    })
    expect(added[0].models[0].id).toBe('a')

    roster = [{ id: 'b', name: 'B', contextWindow: 1000, maxTokens: 100 }]
    added.length = 0
    transforms[0]({ add: (provider: any) => added.push(provider) })

    expect(added[0].models[0].id).toBe('b')
    await cleanup()
  })
})
