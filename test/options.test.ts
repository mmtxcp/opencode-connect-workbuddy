import { describe, expect, it } from 'vitest'
import { resolveOptions } from '../src/options.ts'

describe('resolveOptions', () => {
  it('defaults to both regions, 5 minutes, failure perturbation', () => {
    expect(resolveOptions(undefined)).toEqual({
      regions: ['cn', 'global'],
      refreshMinutes: 5,
      authFile: {},
      channelPerturbation: 'failure',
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
