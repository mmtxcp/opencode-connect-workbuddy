import { isEncryptedCredentialError, WorkBuddyCredentialStore, type WorkBuddyCredential } from './vendor/auth.ts'
import { WorkBuddyCatalog } from './vendor/catalog.ts'
import { WorkBuddyUpstreamClient } from './vendor/upstream.ts'
import type { Region, ResolvedOptions } from './options.ts'

export interface DoctorDeps {
  createClient?: (region: Region) => any
  createStore?: (region: Region, client: any) => any
}

function shortError(error: unknown): string {
  if (isEncryptedCredentialError(error)) return 'sign-in is encrypted'
  const text = error instanceof Error ? error.message : String(error)
  return text.split('\n')[0]?.slice(0, 160) ?? 'unknown error'
}

export async function runDoctor(
  options: ResolvedOptions,
  deps: DoctorDeps = {},
): Promise<string[]> {
  const lines: string[] = []

  for (const region of options.regions) {
    const client =
      deps.createClient?.(region) ??
      new WorkBuddyUpstreamClient(() => undefined, {}, {})
    const store =
      deps.createStore?.(region, client) ??
      new WorkBuddyCredentialStore({
        region,
        ...(options.authFile[region] ? { desktopPath: options.authFile[region] } : {}),
        refresh: (credential: WorkBuddyCredential) => client.refreshToken(credential),
      })
    const fallback = new WorkBuddyCatalog(region)

    try {
      const credential = await store.resolve()
      const read = await client.fetchModels(credential)
      const models = read.models ?? []
      const first = models[0]?.id ?? '-'
      const last = models[models.length - 1]?.id ?? '-'
      lines.push(
        `region ${region}: auth=found refresh=ok models=${models.length} first=${first} last=${last}`,
      )
    } catch (error) {
      if (isEncryptedCredentialError(error)) {
        lines.push(`region ${region}: auth=encrypted refresh=skipped reason=sign-in is encrypted`)
        lines.push('  install the WorkBuddy desktop app, or set WORKBUDDY_APP_EXECUTABLE to its executable')
      } else {
        lines.push(`region ${region}: auth=missing refresh=skipped reason=${shortError(error)}`)
        lines.push(`  fallback model count: ${fallback.current().length}; sign in to the WorkBuddy desktop app`)
      }
    }
  }

  return lines
}
