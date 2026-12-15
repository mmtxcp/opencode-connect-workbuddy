import type { ResolvedOptions, Region } from './options.ts'
import { WorkBuddyCatalog } from './vendor/catalog.ts'
import { WorkBuddyCredentialStore, type WorkBuddyCredential } from './vendor/auth.ts'
import { createWorkBuddyShim } from './vendor/shim.ts'
import { WorkBuddyUpstreamClient, type WorkBuddyUpstreamModel } from './vendor/upstream.ts'

export interface RegionLogger {
  warn(message: string): void
  error(message: string): void
}

interface StackShim {
  ready: Promise<void>
  baseUrl(): string
  token(): string
  close(): Promise<void>
}

export interface RegionStack {
  region: Region
  providerID: 'workbuddy' | 'workbuddy-global'
  shim: StackShim
  refresh(): Promise<boolean>
  models(): readonly WorkBuddyUpstreamModel[]
  usable(): boolean
  close(): Promise<void>
}

export interface StackDeps {
  createClient?: (region: Region) => any
  createStore?: (region: Region, client: any) => any
  createCatalog?: (region: Region) => any
}

function providerIDOf(region: Region): RegionStack['providerID'] {
  return region === 'cn' ? 'workbuddy' : 'workbuddy-global'
}

export async function createRegionStack(
  region: Region,
  options: ResolvedOptions,
  logger: RegionLogger,
  deps: StackDeps = {},
): Promise<RegionStack> {
  const client =
    deps.createClient?.(region) ??
    new WorkBuddyUpstreamClient(
      message => logger.warn(`opencode-workbuddy: ${message}`),
      {},
      {},
    )

  const store =
    deps.createStore?.(region, client) ??
    new WorkBuddyCredentialStore({
      region,
      ...(options.authFile[region] ? { desktopPath: options.authFile[region] } : {}),
      refresh: (credential: WorkBuddyCredential) => client.refreshToken(credential),
    })

  const catalog = deps.createCatalog?.(region) ?? new WorkBuddyCatalog(region)

  const shim = createWorkBuddyShim({
    store,
    client,
    catalog,
    logger,
    channelPerturbation: options.channelPerturbation,
    ...(options.listenPorts[region] === undefined ? {} : { port: options.listenPorts[region] }),
    ...(options.apiToken === undefined ? {} : { token: options.apiToken }),
  })

  await shim.ready

  let usable = false

  return {
    region,
    providerID: providerIDOf(region),
    shim,
    models: () => catalog.current(),
    usable: () => usable,
    async refresh() {
      let credential: WorkBuddyCredential
      try {
        credential = await store.resolve()
      } catch (error) {
        usable = false
        logger.warn(
          `opencode-workbuddy: ${region} has no usable sign-in: ${error instanceof Error ? error.message : String(error)}`,
        )
        return false
      }
      try {
        const read = await client.fetchModels(credential)
        if (!read.models || read.models.length === 0) {
          logger.warn(
            `opencode-workbuddy: ${region} returned an empty model list; keeping the previous roster`,
          )
          return false
        }
        catalog.set(read.models, 'upstream', read.degraded)
        usable = true
        return true
      } catch (error) {
        logger.warn(
          `opencode-workbuddy: ${region} model refresh failed: ${error instanceof Error ? error.message : String(error)}`,
        )
        return false
      }
    },
    close: () => shim.close(),
  }
}
