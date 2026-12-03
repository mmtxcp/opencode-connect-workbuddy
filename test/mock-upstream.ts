function frame(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`
}

const STOP = frame({ id: 'c1', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })
const DONE = 'data: [DONE]\n\n'

export function sseText(): string {
  return [
    frame({ id: 'c1', choices: [{ index: 0, delta: { role: 'assistant', content: 'hello' }, finish_reason: null }] }),
    STOP,
    DONE,
  ].join('')
}

export function sseTool(): string {
  return [
    frame({
      id: 'c1',
      choices: [{
        index: 0,
        delta: {
          tool_calls: [{
            index: 0,
            id: 'call_1',
            type: 'function',
            function: { name: 'get_weather', arguments: '' },
          }],
        },
        finish_reason: null,
      }],
    }),
    frame({
      id: 'c1',
      choices: [{
        index: 0,
        delta: { tool_calls: [{ index: 0, function: { arguments: '{"city":"Paris"}' } }] },
        finish_reason: null,
      }],
    }),
    frame({ id: 'c1', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }),
    DONE,
  ].join('')
}

export function sseReasoning(): string {
  return [
    frame({ id: 'c1', choices: [{ index: 0, delta: { reasoning_content: 'thinking' }, finish_reason: null }] }),
    frame({ id: 'c1', choices: [{ index: 0, delta: { content: 'answer' }, finish_reason: null }] }),
    STOP,
    DONE,
  ].join('')
}

export function sseTruncated(): string {
  return frame({ id: 'c1', choices: [{ index: 0, delta: { content: 'partial' }, finish_reason: null }] })
}
