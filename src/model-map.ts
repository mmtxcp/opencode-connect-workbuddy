import { Model, type Provider } from '@opencode/plugin'
import { imageDefaultFor } from './vendor/native-modality.ts'
import type { WorkBuddyUpstreamModel } from './vendor/upstream.ts'

function creditLabel(value: number | undefined): string | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined
  if (value === 0) return '免费'
  return `${Number(value.toFixed(2))}x`
}

export function mapModel(model: WorkBuddyUpstreamModel, providerID: Provider.ID): Model.Info {
  const id = Model.ID.make(model.id)
  const base = Model.Info.default(providerID, id)
  const supportsImages =
    model.multimodal === true ||
    imageDefaultFor({ id: model.id, supportsImages: model.supportsImages })
  const credit = creditLabel(model.creditMultiplier)
  return {
    ...base,
    name: credit ? `${model.name} · ${credit}` : model.name,
    limit: {
      context: model.contextWindow,
      output: model.maxTokens,
    },
    capabilities: {
      ...base.capabilities,
      tools: model.supportsToolCall ?? true,
      input: supportsImages ? ['text', 'image'] : ['text'],
      output: ['text'],
    },
    compatibility: {
      reasoningField: 'reasoning_content',
    },
  }
}

export function mapModels(
  models: readonly WorkBuddyUpstreamModel[],
  providerID: Provider.ID,
): Model.Info[] {
  return models.map(model => mapModel(model, providerID))
}
