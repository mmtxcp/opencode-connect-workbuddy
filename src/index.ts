import { appendFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { Model, Plugin, Provider } from '@opencode/plugin'

const PROBE = 'C:/Users/Administrator/AppData/Local/Temp/opencode/workbuddy-spike-auth.log'

export default Plugin.define({
  id: 'workbuddy',
  async setup(ctx) {
    const server = createServer((req, res) => {
      appendFileSync(
        PROBE,
        `${req.method} ${req.url} auth=${req.headers.authorization ?? 'missing'}\n`,
      )
      console.log(
        'opencode-workbuddy: spike request',
        req.method,
        req.url,
        'auth=',
        req.headers.authorization ? 'present' : 'missing',
      )
      if (req.method === 'GET' && req.url === '/v1/models') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ object: 'list', data: [{ id: 'fake', object: 'model' }] }))
        return
      }
      if (req.method === 'POST' && req.url === '/v1/chat/completions') {
        req.resume()
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        })
        res.write(
          'data: {"id":"spike","object":"chat.completion.chunk","created":0,"model":"fake","choices":[{"index":0,"delta":{"role":"assistant","content":"pong"},"finish_reason":null}]}\n\n',
        )
        res.write(
          'data: {"id":"spike","object":"chat.completion.chunk","created":0,"model":"fake","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n',
        )
        res.write('data: [DONE]\n\n')
        res.end()
        return
      }
      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'not found' } }))
    })

    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : 0
    console.log(`opencode-workbuddy: spike shim on http://127.0.0.1:${port}/v1`)

    const providerID = Provider.ID.make('workbuddy')
    const modelID = Model.ID.make('fake')
    await ctx.provider.transform(editor => {
      editor.add({
        info: {
          ...Provider.Info.empty(providerID),
          name: 'WorkBuddy',
          activation: 'enabled',
          package: '@opencode/ai/providers/openai-compatible',
          settings: {
            baseURL: `http://127.0.0.1:${port}/v1`,
            apiKey: 'spike-token',
          },
        },
        models: [{ ...Model.Info.default(providerID, modelID), name: 'Fake' }],
      })
    })

    return async () => {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  },
})
