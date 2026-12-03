import { Model, type Provider } from '@opencode/plugin'
import type { WorkBuddyUpstreamModel } from './vendor/upstream.ts'

export function mapModel(model: WorkBuddyUpstreamModel, providerID: Provider.ID): Model.Info {
  const id = Model.ID.make(model.id)
  const base = Model.Info.default(providerID, id)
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
      input: model.multimodal === true ? ['text', 'image'] : ['text'],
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
