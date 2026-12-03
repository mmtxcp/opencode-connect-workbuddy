export type Region = 'cn' | 'global'

export interface ResolvedOptions {
  regions: Region[]
  refreshMinutes: number
  authFile: Partial<Record<Region, string>>
  appExecutable?: string
  channelPerturbation: 'off' | 'failure' | 'always'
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

export function resolveOptions(raw: unknown): ResolvedOptions {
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
  }

  if (typeof input.appExecutable === 'string' && input.appExecutable.trim() !== '') {
    resolved.appExecutable = input.appExecutable.trim()
  }

  return resolved
}
