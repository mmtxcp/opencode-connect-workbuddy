export type Region = 'cn' | 'global'

export interface ResolvedOptions {
  regions: Region[]
  refreshMinutes: number
  authFile: Partial<Record<Region, string>>
  appExecutable?: string
  channelPerturbation: 'off' | 'failure' | 'always'
  listenPorts: Partial<Record<Region, number>>
  apiToken?: string
}

const ALL_REGIONS: Region[] = ['cn', 'global']
const DEFAULT_REFRESH_MINUTES = 5
const MIN_REFRESH_MINUTES = 1

function isRegion(value: unknown): value is Region {
  return value === 'cn' || value === 'global'
}

function readAuthFile(value: unknown): Partial<Record<Region, string>> {
  if (!value || typeof value !== 'object') return {}
  const raw = value as Record<string, unknown>
  const result: Partial<Record<Region, string>> = {}
  for (const region of ALL_REGIONS) {
    const path = raw[region]
    if (typeof path === 'string' && path.trim() !== '') {
      result[region] = path.trim()
    }
  }
  return result
}

function readListenPorts(value: unknown): Partial<Record<Region, number>> {
  if (!value || typeof value !== 'object') return {}
  const raw = value as Record<string, unknown>
  const result: Partial<Record<Region, number>> = {}
  for (const region of ALL_REGIONS) {
    const port = raw[region]
    if (typeof port === 'number' && Number.isInteger(port) && port >= 1 && port <= 65535) {
      result[region] = port
    }
  }
  return result
}

export function resolveOptions(
  raw: unknown,
  env: Record<string, string | undefined> = process.env,
): ResolvedOptions {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}

  const selected = Array.isArray(input.regions)
    ? input.regions.filter(isRegion)
    : []
  const regions = selected.length > 0 ? [...new Set(selected)] : [...ALL_REGIONS]

  const minutes =
    typeof input.refreshMinutes === 'number' && Number.isFinite(input.refreshMinutes)
      ? Math.max(MIN_REFRESH_MINUTES, Math.floor(input.refreshMinutes))
      : DEFAULT_REFRESH_MINUTES

  const perturbation =
    input.channelPerturbation === 'off' ||
    input.channelPerturbation === 'always' ||
    input.channelPerturbation === 'failure'
      ? input.channelPerturbation
      : 'failure'

  const resolved: ResolvedOptions = {
    regions,
    refreshMinutes: minutes,
    authFile: readAuthFile(input.authFile),
    channelPerturbation: perturbation,
    listenPorts: readListenPorts(input.listenPorts),
  }

  if (typeof input.appExecutable === 'string' && input.appExecutable.trim() !== '') {
    resolved.appExecutable = input.appExecutable.trim()
  }

  const configuredToken = typeof input.apiToken === 'string' ? input.apiToken.trim() : ''
  const envToken = typeof env.WORKBUDDY_API_TOKEN === 'string' ? env.WORKBUDDY_API_TOKEN.trim() : ''
  if (configuredToken !== '') resolved.apiToken = configuredToken
  else if (envToken !== '') resolved.apiToken = envToken

  return resolved
}
