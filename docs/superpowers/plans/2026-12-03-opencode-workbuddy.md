# opencode-workbuddy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an OpenCode v2 plugin that exposes a locally signed-in WorkBuddy desktop account as two OpenAI-compatible providers, `workbuddy` and `workbuddy-global`, visible in both OpenCode and OpenChamber.

**Architecture:** Port the DSH-independent core from `dsh-connect-workbuddy` (credentials, catalog, upstream client, loopback shim) into `src/vendor/`. Add a thin adapter that starts one shim per region and registers providers through `ctx.provider.transform`, refreshing the catalog on a timer.

**Tech Stack:** TypeScript ESM, Node >= 22, OpenCode 2.4.3 plugin API, Vitest, `node:http`.

**Spec:** `docs/superpowers/specs/2026-12-03-opencode-workbuddy-design.md`

## Global Constraints

- Node.js `>=22`, ESM only (`"type": "module"`).
- `tsc --noEmit` must pass with `strict: true`.
- Never write to the WorkBuddy auth file.
- Never log or assert-print tokens, phone numbers, nicknames, or raw auth file contents.
- Log prefix is exactly `opencode-workbuddy:`.
- Provider IDs are exactly `workbuddy` and `workbuddy-global`.
- Both shims bind `127.0.0.1` only, on random ports, each with its own random bearer.
- `src/vendor/**` keeps the upstream copyright headers and is never edited for behavior; changes belong in our own files.
- Project root: `D:\source\opensource\workspace\opencode-workbuddy`.
- Reference sources are at `C:\Users\Administrator\AppData\Local\Temp\opencode\ref-workbuddy`.
- Platform priority: Windows first.

## Review Focus

- A machine with no WorkBuddy install must not crash or hang; both regions simply stay unregistered with one explanatory log line.
- An encrypted credential on a machine without the desktop app must produce an actionable error, never a ciphertext dump.
- The upstream SSE stream ending mid-frame must terminate the client response with a diagnosable error instead of hanging.
- Tool calls split across SSE frames must be reassembled into complete OpenAI `tool_calls`, not emitted as fragments.
- An upstream roster that parses to an empty list must not register an empty provider or crash; the previous roster or fallback stays.

---

### Task 1: Skeleton and M0 spike

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `.gitignore`
- Create: `src/index.ts` (temporary spike)
- Create: `.opencode/opencode.jsonc`
- Create: `docs/spike-m0.md`
- Test: none (manual spike)

**Interfaces:**
- Consumes: nothing.
- Produces: a working package skeleton and the three M0 answers recorded in `docs/spike-m0.md`:
  1. Can a local plugin start a `node:http` server that stays alive?
  2. Does `ctx.provider.transform` register a provider visible in `opencode run` and OpenChamber?
  3. Does `settings.apiKey` reach the request as `Authorization: Bearer`?

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "opencode-workbuddy",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "doctor": "node scripts/doctor.mjs"
  },
  "devDependencies": {
    "typescript": "^5.9.3",
    "vitest": "^4.1.8",
    "@types/node": "^22.20.0"
  }
}
```

- [ ] **Step 2: Check whether `@opencode/plugin` exists on npm**

Run: `npm view @opencode/plugin version`
Expected: a version. If it fails, record that in `docs/spike-m0.md` and create `src/types/opencode-plugin.d.ts` with the minimal declarations used by the spike; do not invent extra API.

- [ ] **Step 3: Install and create `tsconfig.json`**

Run: `npm install`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "strict": true,
    "skipLibCheck": true,
    "types": ["node"],
    "verbatimModuleSyntax": true
  },
  "include": ["src/**/*.ts", "test/**/*.ts", "scripts/**/*.mjs"]
}
```

Create `.gitignore`:

```
node_modules/
*.log
```

- [ ] **Step 4: Write the spike plugin in `src/index.ts`**

It must:
- `Plugin.define({ id: 'workbuddy', setup })`.
- Start `http.createServer` on `127.0.0.1:0`.
- Serve `GET /v1/models` → `{"object":"list","data":[{"id":"fake","object":"model"}]}`.
- Serve `POST /v1/chat/completions` → a single SSE `data: {"choices":[{"delta":{"content":"pong"}}]}\n\n` then `data: [DONE]`.
- Register provider `workbuddy` with `baseURL: http://127.0.0.1:<port>/v1` and `apiKey: 'spike-token'`.
- Log the assigned port and every received `Authorization` header.
- Return a cleanup that closes the server.

- [ ] **Step 5: Load the spike only for this project**

Create `.opencode/opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/to/opencode-workbuddy"]
}
```

Use the real absolute path. Do not edit the global `~/.config/opencode/opencode.jsonc` for the spike.

- [ ] **Step 6: Run the spike**

Run from the project directory:

```bash
opencode run --model workbuddy/fake "ping"
```

Expected: the run completes with `pong`, the log shows the shim port and `Authorization: Bearer spike-token`, and `opencode run` accepted the model reference.

- [ ] **Step 7: Verify in OpenChamber**

Open the project in OpenChamber, open the model picker, and confirm `workbuddy/fake` is listed. Record yes/no.

- [ ] **Step 8: Record M0 answers**

Write `docs/spike-m0.md` with three headings matching the Interfaces questions, each with the observed result, OpenCode version (`opencode --version`), and any deviation (for example, API key delivered via `settings.apiKey` vs needing `env`).

- [ ] **Step 9: Commit**

```bash
git add package.json package-lock.json tsconfig.json .gitignore src/index.ts .opencode/opencode.jsonc docs/spike-m0.md
git commit -m "chore: skeleton and M0 spike"
```

---

### Task 2: Port the vendor core

**Files:**
- Create: `src/vendor/*.ts` (26 files listed below)
- Create: `THIRD_PARTY_NOTICES.md`
- Test: `test/vendor-smoke.test.ts`

**Interfaces:**
- Consumes: reference sources.
- Produces: `createWorkBuddyShim(options: WorkBuddyShimOptions): WorkBuddyShim` where `WorkBuddyShim` has `ready: Promise<void>`, `baseUrl(): string`, `token(): string`, `close(): Promise<void>`; `WorkBuddyCredentialStore`; `WorkBuddyCatalog`; `WorkBuddyUpstreamClient`.

- [ ] **Step 1: Copy exactly these 26 files**

From `C:\Users\Administrator\AppData\Local\Temp\opencode\ref-workbuddy\src` to `src/vendor`:

```
at-rest.ts auth.ts body-report.ts busy.ts catalog.ts cn-gateway.ts
credit-timing.ts device-id.ts device-profile.ts device-salt.ts
device-token.ts dsml-recovery.ts host-environment.ts host-peers.ts
image-gen.ts loopback.ts native-modality.ts off-thinking.ts promo.ts
queue.ts shim.ts temp-files.ts turing-sdk.ts upstream.ts video-gen.ts
windows-acl.ts
```

Do not copy `adapter.ts`, `index.ts`, `web-status.ts`, `channel-continue.ts`, or anything under `src/client/` — those depend on DSH or pi-ai.

- [ ] **Step 2: Verify no non-relative, non-`node:` imports remain**

Run:

```bash
rg "from ['\"](?!\.|node:)" src/vendor
```

Expected: no matches. If a match appears, the file belongs to the DSH side and must not have been copied; remove it and check its importer.

- [ ] **Step 3: Typecheck**

Run: `npm run typecheck`
Expected: PASS. Fix only import paths or type-only issues; do not change vendor behavior.

- [ ] **Step 4: Write the smoke test**

`test/vendor-smoke.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { createWorkBuddyShim } from '../src/vendor/shim.ts'
import { WorkBuddyCatalog } from '../src/vendor/catalog.ts'

describe('vendor shim', () => {
  it('starts, serves models, and closes', async () => {
    const shim = createWorkBuddyShim({
      store: { resolve: async () => { throw new Error('no credential') } } as never,
      client: { chatStream: async () => { throw new Error('unused') } } as never,
      catalog: new WorkBuddyCatalog('cn'),
    })
    await shim.ready
    const res = await fetch(`${shim.baseUrl()}/v1/models`, {
      headers: { Authorization: `Bearer ${shim.token()}` },
    })
    expect(res.status).toBe(200)
    const body = await res.json() as { data: Array<{ id: string }> }
    expect(body.data.length).toBeGreaterThan(0)
    await shim.close()
  })
})
```

- [ ] **Step 5: Run the smoke test**

Run: `npx vitest run test/vendor-smoke.test.ts`
Expected: PASS. If `createWorkBuddyShim` requires more option fields at runtime, supply the minimum and record the requirement in the test.

- [ ] **Step 6: Write `THIRD_PARTY_NOTICES.md`**

State that `src/vendor/**` is derived from `dingminhua/dsh-connect-workbuddy`, MIT, Copyright (c) 2026 LaoDing, with the source URL and the list of ported files. Include the MIT license text.

- [ ] **Step 7: Commit**

```bash
git add src/vendor THIRD_PARTY_NOTICES.md test/vendor-smoke.test.ts
git commit -m "feat: vendor WorkBuddy core modules"
```

---

### Task 3: Model mapping

**Files:**
- Create: `src/model-map.ts`
- Test: `test/model-map.test.ts`

**Interfaces:**
- Consumes: `WorkBuddyUpstreamModel` from `src/vendor/upstream.ts`; `Model` / `Provider` from `@opencode/plugin`.
- Produces:

```ts
import type { Model, Provider } from '@opencode/plugin'
import type { WorkBuddyUpstreamModel } from './vendor/upstream.ts'

export function mapModel(model: WorkBuddyUpstreamModel, providerID: Provider.ID): Model.Info
export function mapModels(
  models: readonly WorkBuddyUpstreamModel[],
  providerID: Provider.ID,
): Model.Info[]
```

- [ ] **Step 1: Write the failing tests**

`test/model-map.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { Provider } from '@opencode/plugin'
import { mapModels } from '../src/model-map.ts'

const providerID = Provider.ID.make('workbuddy')
const base = { id: 'glm-5.3', name: 'GLM-5.3', contextWindow: 1_000_000, maxTokens: 48_000 }

describe('mapModels', () => {
  it('maps limits and reasoning field', () => {
    const [m] = mapModels([base] as never, providerID)
    expect(m.limit).toEqual({ context: 1_000_000, output: 48_000 })
    expect(m.compatibility?.reasoningField).toBe('reasoning_content')
  })
  it('defaults tools to true and input to text only', () => {
    const [m] = mapModels([base] as never, providerID)
    expect(m.capabilities.tools).toBe(true)
    expect(m.capabilities.input).toEqual(['text'])
  })
  it('adds image input only when multimodal is true', () => {
    const [m] = mapModels([{ ...base, multimodal: true }] as never, providerID)
    expect(m.capabilities.input).toEqual(['text', 'image'])
  })
  it('honors supportsToolCall false', () => {
    const [m] = mapModels([{ ...base, supportsToolCall: false }] as never, providerID)
    expect(m.capabilities.tools).toBe(false)
  })
  it('returns an empty array for an empty roster', () => {
    expect(mapModels([], providerID)).toEqual([])
  })
})
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run test/model-map.test.ts`
Expected: FAIL — cannot resolve `../src/model-map.ts`.

- [ ] **Step 3: Implement `src/model-map.ts`** with the signatures above. Use `model.multimodal === true` and `model.supportsToolCall ?? true`.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run test/model-map.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/model-map.ts test/model-map.test.ts
git commit -m "feat: map WorkBuddy models to OpenCode model info"
```

---

### Task 4: Plugin options

**Files:**
- Create: `src/options.ts`
- Test: `test/options.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:

```ts
export type Region = 'cn' | 'global'
export interface ResolvedOptions {
  regions: Region[]
  refreshMinutes: number
  authFile: Partial<Record<Region, string>>
  appExecutable?: string
  channelPerturbation: 'off' | 'failure' | 'always'
}
export function resolveOptions(raw: unknown): ResolvedOptions
```

- [ ] **Step 1: Write the failing tests**

`test/options.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { resolveOptions } from '../src/options.ts'

describe('resolveOptions', () => {
  it('defaults to both regions, 5 minutes, failure perturbation', () => {
    expect(resolveOptions(undefined)).toEqual({
      regions: ['cn', 'global'], refreshMinutes: 5, authFile: {}, channelPerturbation: 'failure',
    })
  })
  it('clamps refreshMinutes to at least 1', () => {
    expect(resolveOptions({ refreshMinutes: 0 }).refreshMinutes).toBe(1)
  })
  it('drops unknown regions', () => {
    expect(resolveOptions({ regions: ['cn', 'mars'] }).regions).toEqual(['cn'])
  })
  it('rejects an empty region list by falling back to both', () => {
    expect(resolveOptions({ regions: [] }).regions).toEqual(['cn', 'global'])
  })
  it('keeps an explicit authFile per region', () => {
    expect(resolveOptions({ authFile: { cn: 'C:/a.json' } }).authFile).toEqual({ cn: 'C:/a.json' })
  })
})
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run test/options.test.ts`
Expected: FAIL — cannot resolve `../src/options.ts`.

- [ ] **Step 3: Implement `src/options.ts`** against the tests. Ignore unknown keys.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run test/options.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/options.ts test/options.test.ts
git commit -m "feat: resolve plugin options"
```

---

### Task 5: Per-region runtime stacks

**Files:**
- Create: `src/runtime.ts`
- Test: `test/runtime.test.ts`

**Interfaces:**
- Consumes: vendor classes; `ResolvedOptions`; `Region`.
- Produces:

```ts
import type { WorkBuddyUpstreamModel } from './vendor/upstream.ts'

export interface RegionStack {
  region: Region
  providerID: 'workbuddy' | 'workbuddy-global'
  shim: { ready: Promise<void>; baseUrl(): string; token(): string; close(): Promise<void> }
  refresh(): Promise<boolean>
  models(): readonly WorkBuddyUpstreamModel[]
  close(): Promise<void>
}
export interface StackDeps {
  createClient?: (region: Region) => any
  createStore?: (region: Region, client: any) => any
  createCatalog?: (region: Region) => any
}
export async function createRegionStack(
  region: Region, options: ResolvedOptions, logger: { warn(m: string): void; error(m: string): void }, deps?: StackDeps,
): Promise<RegionStack>
```

`createRegionStack` builds `client → store → catalog → shim`, awaits `shim.ready`, and resolves. `models()` returns `catalog.current()`. `refresh()` calls `store.resolve()`, then `client.fetchModels(credential)`; if `read.models` is empty it logs and returns `false` without touching the catalog; otherwise it calls `catalog.set(read.models, 'upstream', read.degraded)` and returns `true`. Any failure logs and returns `false` without throwing. When `options.authFile[region]` is set, it is passed to the store as `desktopPath`.

- [ ] **Step 1: Write the failing tests**

`test/runtime.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest'
import { createRegionStack } from '../src/runtime.ts'
import { resolveOptions } from '../src/options.ts'

const logger = { warn: vi.fn(), error: vi.fn() }

function fakeDeps(roster: unknown[]) {
  const catalog = { set: vi.fn(), current: () => roster, hasLiveRoster: () => true, setRegionUsable: vi.fn() }
  return {
    catalog,
    deps: {
      createCatalog: () => catalog,
      createStore: () => ({ resolve: async () => ({ token: 't' }) }),
      createClient: () => ({
        fetchModels: async () => ({ models: roster, degraded: undefined }),
        refreshToken: async () => ({ kind: 'refreshed', credential: {} }),
        chatStream: async () => { throw new Error('unused') },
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
    await a.close(); await b.close()
  })
  it('refresh writes the roster into the catalog', async () => {
    const { deps, catalog } = fakeDeps([{ id: 'm', name: 'M', contextWindow: 1000, maxTokens: 100 }])
    const stack = await createRegionStack('cn', resolveOptions({}), logger, deps)
    expect(await stack.refresh()).toBe(true)
    expect(catalog.set).toHaveBeenCalled()
    await stack.close()
  })
  it('refresh returns false instead of throwing when resolution fails', async () => {
    const { deps } = fakeDeps([])
    deps.createStore = () => ({ resolve: async () => { throw new Error('no credential') } })
    const stack = await createRegionStack('cn', resolveOptions({}), logger, deps)
    expect(await stack.refresh()).toBe(false)
    expect(logger.warn).toHaveBeenCalled()
    await stack.close()
  })
  it('refresh keeps the previous roster when the upstream returns an empty list', async () => {
    const { deps, catalog } = fakeDeps([])
    deps.createClient = () => ({
      fetchModels: async () => ({ models: [], degraded: undefined }),
      refreshToken: async () => ({ kind: 'refreshed', credential: {} }),
      chatStream: async () => { throw new Error('unused') },
    })
    const stack = await createRegionStack('cn', resolveOptions({}), logger, deps)
    expect(await stack.refresh()).toBe(false)
    expect(catalog.set).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalled()
    await stack.close()
  })
})
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run test/runtime.test.ts`
Expected: FAIL — cannot resolve `../src/runtime.ts`.

- [ ] **Step 3: Implement `src/runtime.ts`**

Default factories use the vendor classes exactly as the reference does:

```ts
const client = new WorkBuddyUpstreamClient(msg => logger.warn(`opencode-workbuddy: ${msg}`), {}, {})
const store = new WorkBuddyCredentialStore({
  region,
  ...(options.authFile[region] ? { desktopPath: options.authFile[region] } : {}),
  refresh: c => client.refreshToken(c),
})
const catalog = new WorkBuddyCatalog(region)
const shim = createWorkBuddyShim({ store, client, catalog, logger, channelPerturbation: options.channelPerturbation })
```

The third client argument may be `{}`; if the constructor requires values, copy the minimal object from the reference `index.ts` construction and record it in a comment.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run test/runtime.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/runtime.ts test/runtime.test.ts
git commit -m "feat: build per-region runtime stacks"
```

---

### Task 6: Plugin entry, registration, and refresh

**Files:**
- Modify: `src/index.ts` (replace the spike)
- Test: `test/plugin.test.ts`

**Interfaces:**
- Consumes: `createRegionStack`, `resolveOptions`, `mapModels`.
- Produces:

```ts
export interface SetupFactories {
  createRegionStack?: typeof createRegionStack
}
export async function setup(
  ctx: { options?: unknown; provider: { transform(fn: (e: any) => void): Promise<unknown>; reload(): Promise<unknown> }; log?: any },
  factories?: SetupFactories,
): Promise<() => Promise<void>>
export default Plugin.define({ id: 'workbuddy', setup: ctx => setup(ctx) })
```

`setup` behavior:

1. Resolve options.
2. If `options.appExecutable` is set, assign `process.env.WORKBUDDY_APP_EXECUTABLE` before any store is built.
3. For each region, call `createRegionStack`; on rejection log and skip that region.
4. `await Promise.all(stacks.map(s => s.shim.ready))`.
5. Skip any stack whose `models()` is empty (no local sign-in or unusable catalog); log one line naming the region.
6. Build provider entries: `id`, `name` (`WorkBuddy` / `WorkBuddy Global`), `activation: 'enabled'`, `package: '@opencode/ai/providers/openai-compatible'`, `settings: { baseURL: '<shim>/v1', apiKey: stack.shim.token() }`, `models: mapModels(stack.models())`.
7. Register via `ctx.provider.transform(editor => providers.forEach(p => editor.add(p)))`.
8. Timer every `refreshMinutes`: for each stack `await stack.refresh()`, rebuild entries from the stacks that still have models, `await ctx.provider.reload()`.
9. Cleanup clears the timer and closes all stacks.

- [ ] **Step 1: Write the failing tests**

`test/plugin.test.ts` uses a fake ctx and injected factory so no credential discovery runs:

```ts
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
})
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run test/plugin.test.ts`
Expected: FAIL — setup does not exist or the spike registers one provider.

- [ ] **Step 3: Implement `src/index.ts`**

Export `export async function setup(ctx, factories?)` and `export default Plugin.define({ id: 'workbuddy', setup: ctx => setup(ctx) })`. `factories.createRegionStack` defaults to the real `createRegionStack`. Build provider entries only from stacks whose `models().length > 0`, both at registration time and after each refresh. The refresh timer must call `unref()` when available so it never keeps the process alive. Log through `ctx.log?.warn ?? console.warn` with the `opencode-workbuddy:` prefix, so the plugin works whether or not this OpenCode build exposes a logger on the context.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run test/plugin.test.ts`
Expected: PASS. Cleanup must have been called; assert the timer is cleared by using fake timers if needed.

- [ ] **Step 5: Typecheck and full suite**

Run: `npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/index.ts test/plugin.test.ts
git commit -m "feat: register WorkBuddy providers in OpenCode"
```

---

### Task 7: Shim integration against a mock upstream

**Files:**
- Create: `test/mock-upstream.ts`
- Create: `test/shim.integration.test.ts`

**Interfaces:**
- Consumes: `createWorkBuddyShim`, a fake store/client pair.
- Produces: confidence that text, tool calls, reasoning, and error mapping work through the loopback API.

- [ ] **Step 1: Write `test/mock-upstream.ts`**

Export `startMockUpstream(mode: 'text' | 'tool' | 'reasoning' | 'truncated' | '401' | '429'): Promise<{ baseUrl: string; close(): Promise<void> }>`.

Each mode responds with `text/event-stream`:
- `text`: one delta `{"choices":[{"delta":{"content":"hello"}}]}`, then `[DONE]`.
- `tool`: two deltas that split one tool call (id + name in the first, arguments in the second), then `[DONE]`.
- `reasoning`: one delta with `reasoning_content`, one with `content`, then `[DONE]`.
- `truncated`: one complete frame, then a half-written frame and an immediate socket end, with no `[DONE]`.
- `401` / `429`: JSON error with the status.

- [ ] **Step 2: Write the failing integration tests**

`test/shim.integration.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { createWorkBuddyShim } from '../src/vendor/shim.ts'
import { WorkBuddyCatalog } from '../src/vendor/catalog.ts'
import { startMockUpstream } from './mock-upstream.ts'

async function shimFor(baseUrl: string) {
  return createWorkBuddyShim({
    store: { resolve: async () => ({ accessToken: 't', domain: 'workbuddy.ai' }) } as never,
    client: { chatStream: async () => ({ baseUrl }) } as never,
    catalog: new WorkBuddyCatalog('cn'),
  })
}
```

The exact fake shape must match what `shim.ts` calls; read the `store.resolve()` and `client.chatStream()` call sites before writing the fake, and keep the fake minimal.

Assertions:
- text mode → body contains `hello`
- tool mode → body contains one complete `tool_calls` entry with `name` and full `arguments`
- reasoning mode → body contains `reasoning_content`
- truncated mode → the client promise settles within 5 seconds (does not hang), with either a stream end or an error frame
- 401/429 → HTTP status matches and body is an OpenAI error object

- [ ] **Step 3: Run tests to verify failure**

Run: `npx vitest run test/shim.integration.test.ts`
Expected: FAIL for the unimplemented mock or fake shape.

- [ ] **Step 4: Implement enough fake upstream/client to pass**

Do not modify `src/vendor/**`. If the fake cannot satisfy the real client interface, wrap the mock as a `chatStream` implementation that returns the mock's stream in the shape `shim.ts` expects.

- [ ] **Step 5: Run tests to verify pass**

Run: `npx vitest run test/shim.integration.test.ts`
Expected: PASS (5–6 cases).

- [ ] **Step 6: Commit**

```bash
git add test/mock-upstream.ts test/shim.integration.test.ts
git commit -m "test: shim integration against mock upstream"
```

---

### Task 8: Doctor script

**Files:**
- Create: `scripts/doctor.mjs`
- Test: `test/doctor.test.ts`

**Interfaces:**
- Consumes: vendor auth/catalog/client.
- Produces: `node scripts/doctor.mjs` prints one block per region:

```
region cn: auth=found refresh=ok models=12 first=hy3 last=glm-5.3
region global: auth=missing refresh=skipped models=0
```

Exit code 0 even when regions are missing; exit code 1 only on an unexpected exception. Never print token values.

- [ ] **Step 1: Write the failing tests**

`test/doctor.test.ts` has two cases:

1. Run the script with a temp `HOME`/`APPDATA` pointing at an empty directory; assert the output contains `auth=missing` and no 20+ character token-like string.
2. Run the doctor logic with an injected store whose `resolve()` throws the vendor's encrypted-credential error; assert the output contains `desktop app` or `WORKBUDDY_APP_EXECUTABLE` and does not contain the ciphertext marker `$wbEncrypted`.

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run test/doctor.test.ts`
Expected: FAIL — script missing.

- [ ] **Step 3: Implement `scripts/doctor.mjs`** using the vendor modules through dynamic `import()`. Export a testable `runDoctor({ regions, logger })` from the script or a sibling `scripts/doctor-lib.mjs` so case 2 can inject a store. Catch every per-region error and render it as a one-line actionable reason: missing sign-in vs encrypted-without-app vs refresh failure.

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run test/doctor.test.ts && node scripts/doctor.mjs`
Expected: PASS; manual output shows both regions.

- [ ] **Step 5: Commit**

```bash
git add scripts/doctor.mjs test/doctor.test.ts
git commit -m "feat: add read-only doctor script"
```

---

### Task 9: Documentation and delivery

**Files:**
- Create: `README.md`
- Create: `LICENSE`
- Modify: `THIRD_PARTY_NOTICES.md`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: everything.
- Produces: an installable, reviewable repository.

- [ ] **Step 1: Write `README.md`**

Include, in this order:
1. What it does, in two sentences.
2. Risk warning: unofficial interface, possible account restriction or ban, no affiliation with Tencent/WorkBuddy.
3. Requirements: Node >= 22, WorkBuddy desktop app installed and signed in, OpenCode >= 2.4.3.
4. Install: add the absolute plugin path to `opencode.jsonc`, restart the OpenCode service.
5. Usage: `/models`, pick `workbuddy/*` or `workbuddy-global/*`; OpenChamber sees the same list.
6. Configuration table: `regions`, `refreshMinutes`, `authFile`, `appExecutable`, `channelPerturbation`.
7. Diagnostics: `node scripts/doctor.mjs`.
8. Known limitations: encrypted credentials need the app; upstream changes may break it; regions do not share credentials.
9. Verification status: state plainly that real-environment verification is pending until the user installs WorkBuddy, with the date placeholder replaced at that time.

- [ ] **Step 2: Add MIT `LICENSE`** for this project, separate from vendor notices.

- [ ] **Step 3: Extend `.gitignore`** with `node_modules/`, `*.log`, `.opencode/` if the spike config should not ship (decide and state in README).

- [ ] **Step 4: Documentation self-check**

Run:

```bash
rg -n "TBD|TODO|待定" README.md THIRD_PARTY_NOTICES.md
rg -n "sk-|Bearer [A-Za-z0-9]{20}" README.md THIRD_PARTY_NOTICES.md
```

Expected: no matches.

- [ ] **Step 5: Commit**

```bash
git add README.md LICENSE THIRD_PARTY_NOTICES.md .gitignore
git commit -m "docs: usage, risks, and third-party notices"
```

---

## Completion Gate

Before claiming the project done:

- [ ] `npm run typecheck` passes.
- [ ] `npm test` passes.
- [ ] `node scripts/doctor.mjs` runs and prints both regions without a token.
- [ ] `git status` is clean.
- [ ] `docs/spike-m0.md` records all three answers.
- [ ] Real-environment steps in the spec §8.4 remain explicitly marked pending until the user's machine has WorkBuddy installed and signed in.
