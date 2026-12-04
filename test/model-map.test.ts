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

  it('does not trust the upstream flag alone for an undocumented model', () => {
    const [m] = mapModels([{ ...base, supportsImages: true }] as never, providerID)
    expect(m.capabilities.input).toEqual(['text'])
  })

  it('adds image input for a documented multimodal model without the flag', () => {
    const [m] = mapModels([{ ...base, id: 'glm-5v-turbo' }] as never, providerID)
    expect(m.capabilities.input).toEqual(['text', 'image'])
  })

  it('returns an empty array for an empty roster', () => {
    expect(mapModels([], providerID)).toEqual([])
  })

  it('appends the credit multiplier to the display name', () => {
    const [m] = mapModels([{ ...base, creditMultiplier: 0.29 }] as never, providerID)
    expect(m.name).toBe('GLM-5.3 · 0.29x')
  })

  it('marks a zero multiplier as free', () => {
    const [m] = mapModels([{ ...base, creditMultiplier: 0 }] as never, providerID)
    expect(m.name).toBe('GLM-5.3 · 免费')
  })

  it('keeps the plain name when the multiplier is absent', () => {
    const [m] = mapModels([base] as never, providerID)
    expect(m.name).toBe('GLM-5.3')
  })
})
