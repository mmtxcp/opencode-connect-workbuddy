import { describe, expect, it } from 'vitest'
import { resolveOptions } from '../src/options.ts'

describe('resolveOptions', () => {
  it('defaults to both regions, 5 minutes, failure perturbation', () => {
    expect(resolveOptions(undefined, {})).toEqual({
      regions: ['cn', 'global'],
      refreshMinutes: 5,
      authFile: {},
      channelPerturbation: 'failure',
      listenPorts: {},
    })
  })

  it('parses only valid listen ports', () => {
    const resolved = resolveOptions(
      { listenPorts: { cn: 18765, global: 70000, mars: 1234 } },
      {},
    )
    expect(resolved.listenPorts).toEqual({ cn: 18765 })
  })

  it('uses apiToken from options, falling back to the environment', () => {
    expect(resolveOptions({ apiToken: 'opt' }, { WORKBUDDY_API_TOKEN: 'env' }).apiToken).toBe('opt')
    expect(resolveOptions({}, { WORKBUDDY_API_TOKEN: 'env' }).apiToken).toBe('env')
    expect(resolveOptions({}, {}).apiToken).toBeUndefined()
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
