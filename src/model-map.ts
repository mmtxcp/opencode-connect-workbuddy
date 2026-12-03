import { Model, type Provider } from '@opencode/plugin'
import { imageDefaultFor } from './vendor/native-modality.ts'
import type { WorkBuddyUpstreamModel } from './vendor/upstream.ts'

export function mapModel(model: WorkBuddyUpstreamModel, providerID: Provider.ID): Model.Info {
  const id = Model.ID.make(model.id)
  const base = Model.Info.default(providerID, id)
  const supportsImages =
    model.multimodal === true ||
    model.supportsImages === true ||
    imageDefaultFor({ id: model.id, supportsImages: model.supportsImages })
  return {
    ...base,
    name: model.name,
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
