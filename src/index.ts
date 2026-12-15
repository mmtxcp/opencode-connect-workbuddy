import { Plugin, Provider } from '@opencode/plugin'
import type { Context } from '@opencode/plugin/promise/plugin'
import { mapModels } from './model-map.ts'
import { resolveOptions } from './options.ts'
import { createRegionStack, type RegionStack } from './runtime.ts'

export interface SetupFactories {
  createRegionStack?: typeof createRegionStack
}

type PluginContext = Pick<Context, 'provider' | 'options'> & {
  log?: { warn?: (message: string) => void }
}

export async function setup(
  ctx: PluginContext,
  factories: SetupFactories = {},
): Promise<() => Promise<void>> {
  const options = resolveOptions(ctx.options)
  const log = (message: string) => {
    const line = `opencode-workbuddy: ${message}`
    if (ctx.log?.warn) ctx.log.warn(line)
    else console.warn(line)
  }

  if (options.appExecutable) {
    process.env.WORKBUDDY_APP_EXECUTABLE = options.appExecutable
  }

  const createStack = factories.createRegionStack ?? createRegionStack
  const stacks: RegionStack[] = []
  for (const region of options.regions) {
    try {
      const stack = await createStack(region, options, { warn: log, error: log })
      stacks.push(stack)
      await stack.refresh()
    } catch (error) {
      log(
        `${region} is unavailable: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  const buildProviders = () =>
    stacks
      .filter(stack => stack.usable() && stack.models().length > 0)
      .map(stack => {
        const providerID = Provider.ID.make(stack.providerID)
        return {
          info: {
            ...Provider.Info.empty(providerID),
            name: stack.region === 'cn' ? 'WorkBuddy' : 'WorkBuddy Global',
            activation: 'enabled' as const,
            package: '@opencode/ai/providers/openai-compatible',
            settings: {
              baseURL: `${stack.shim.baseUrl()}/v1`,
              apiKey: stack.shim.token(),
            },
          },
          models: mapModels(stack.models(), providerID),
        }
      })

  if (buildProviders().length === 0) {
    log('no region is signed in; no WorkBuddy provider was registered')
  }
  await ctx.provider.transform(editor => {
    for (const provider of buildProviders()) editor.add(provider)
  })
  for (const stack of stacks) {
    if (stack.usable()) log(`${stack.region} endpoint: ${stack.shim.baseUrl()}/v1`)
  }

  const timer = setInterval(async () => {
    let changed = false
    for (const stack of stacks) {
      changed = (await stack.refresh()) || changed
    }
    if (changed) await ctx.provider.reload()
  }, options.refreshMinutes * 60_000)
  timer.unref?.()

  return async () => {
    clearInterval(timer)
    await Promise.all(stacks.map(stack => stack.close().catch(() => undefined)))
  }
}

export default Plugin.define({
  id: 'workbuddy',
  setup: ctx => setup(ctx),
})
