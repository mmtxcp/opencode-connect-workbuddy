# M0 Spike 结论

- 日期：2026-12-03
- 环境：Windows，OpenCode `2.4.3`，`@opencode/plugin` `2.4.4`，Node `22.x`
- 方式：项目级 `.opencode/opencode.jsonc` 加载本地插件，`opencode run --model workbuddy/fake "ping"`

## 1. 本地插件能否启动 `node:http` 服务

可以。`createServer(...).listen(0, '127.0.0.1')` 在 `setup` 内启动，进程持续服务；`opencode run` 结束后 cleanup 返回的关闭函数正常执行。

## 2. `ctx.provider.transform` 注册的 provider 能否被使用

可以。`Provider.Info.empty(Provider.ID.make('workbuddy'))` + `Model.Info.default(...)` 注册后，`opencode run --model workbuddy/fake` 直接可用，输出 `pong`。

**一个必须满足的协议细节**：shim 的 chat SSE 必须带 `finish_reason`。首版 spike 只发 `content` 与 `[DONE]`，OpenCode 判定为 "OpenAI Chat stream ended without finish_reason"，重试 11 次后失败。补上 `finish_reason: "stop"` 的尾帧后一次通过。正式实现的 `vendor/shim.ts` 已输出标准帧，此项只影响 spike。

## 3. `settings.apiKey` 能否送达请求

可以。`info.settings.apiKey = 'spike-token'` 后，shim 收到的请求头为：

```
POST /v1/chat/completions auth=Bearer spike-token
```

因此正式实现**不需要**改走环境变量注入，直接使用 `settings: { baseURL, apiKey }`。

## 附：OpenChamber 可见性

同一 OpenCode server 的 provider 列表由 OpenChamber 读取。`opencode run` 已确认注册成功。

补充事实：本机 OpenChamber Electron `2.8.2` 自带的 opencode server 位于
`%LOCALAPPDATA%\Programs\@openchamberelectron\resources\opencode-server`，
其 `manifest.json` 声明版本 `2.4.3`，与本机 CLI 一致，因此 V2 插件 API 在 OpenChamber 内同样可用。

OpenChamber 的模型选择器属于 Electron 主界面，`openchamber_web` 只能访问应用内的浏览器面板，无法直接目视该界面。此项留到 M3 与真实 WorkBuddy 一起验证；不阻塞实现。

