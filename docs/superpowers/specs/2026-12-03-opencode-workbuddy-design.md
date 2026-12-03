# opencode-workbuddy 设计规格

- 日期：2026-12-03
- 状态：已确认，待实现计划
- 参考项目：[dingminhua/dsh-connect-workbuddy](https://github.com/dingminhua/dsh-connect-workbuddy)（MIT）

## 1. 背景与目标

把本机已登录的 WorkBuddy 桌面端模型接入 OpenCode v2 及其 Web 前端 OpenChamber，表现为两个 OpenAI 兼容 provider：

- `workbuddy`：国内版
- `workbuddy-global`：国际版

用户只需要安装并登录 WorkBuddy 桌面 App，然后在 OpenCode 中选模型即可。OpenChamber 不需要单独实现——它读取同一个 OpenCode server 的 provider 列表。

## 2. 范围

### 2.1 第一版包含

1. 两个区域的凭据发现、读取、刷新。
2. 新版 Windows 加密凭据字段（AES-256-GCM 信封）的自动解密。
3. 上游模型目录拉取、缓存与定时刷新。
4. 两个 loopback OpenAI 兼容 shim：`/v1/models`、`/v1/chat/completions`（SSE、tool calls、reasoning）。
5. OpenCode provider 自动注册与刷新。
6. 最小诊断：日志与 `scripts/doctor.mjs`。该脚本只读，输出每个区域的 auth 文件发现情况、token 刷新是否成功、目录模型数量与首尾模型 ID，不输出 token。

### 2.2 第一版不包含

- 多账号池与自动换号
- 积分只读概览、每日签到、福利
- 生图、生视频
- 联网搜索注入
- CodeBuddy CLI 桥接
- 独立常驻守护进程
- OpenCode TUI / GUI 插件的自定义设置面板

## 3. 术语

| 术语 | 含义 |
| --- | --- |
| 区域 | `cn`（国内）或 `global`（国际） |
| shim | 只监听 `127.0.0.1` 的 OpenAI 兼容 HTTP 服务 |
| vendor | 从参考项目移植进 `src/vendor/` 的源码 |
| 目录 | WorkBuddy 上游返回的模型列表 |

## 4. 架构

```
WorkBuddy desktop auth file (read-only)
        │ encrypted fields -> app's own electron binding, key in memory
        ▼
WorkBuddyCredentialStore(vendor/auth.ts)
        │ resolve() / refresh
        ▼
WorkBuddyUpstreamClient(vendor/upstream.ts) ──► copilot.tencent.com / workbuddy.ai
        │ fetchModels / chatStream
        ▼
WorkBuddyCatalog(vendor/catalog.ts)
        │ current()
        ▼
createWorkBuddyShim(vendor/shim.ts)  ×2 （每区域一个）
   127.0.0.1:<random> + per-instance bearer
   GET  /v1/models
   POST /v1/chat/completions
        ▲
        │ baseURL + apiKey
OpenCode plugin adapter (src/index.ts, src/model-map.ts)
   ctx.provider.transform(...) + ctx.provider.reload()
        │
        ▼
OpenCode server ──► OpenChamber
```

### 4.1 为什么是两个 shim

`WorkBuddyShimOptions` 只接收单个 `store` / `client` / `catalog`（`vendor/shim.ts` 的接口），一个实例只能服务一个区域。`SHARED_SECRET` 定义在 `createWorkBuddyShim` 函数体内，所以每个实例自带独立的随机 bearer，多实例不共享密钥。

因此每个启用的区域各起一个 shim：

| provider | shim 实例 | 凭据 | 上游 |
| --- | --- | --- | --- |
| `workbuddy` | 实例 A | region=`cn` | `copilot.tencent.com` |
| `workbuddy-global` | 实例 B | region=`global` | `workbuddy.ai` / `codebuddy.ai` |

两个实例互不感知，端口各自随机。

## 5. 组件设计

### 5.1 区域与认证

- 区域由凭据登录域名决定：`workbuddy.ai` / `codebuddy.ai` → `global`，其余 → `cn`。该判断复用 `vendor/auth.ts`。
- 每个区域一个 `WorkBuddyCredentialStore`：
  ```ts
  new WorkBuddyCredentialStore({
    region,
    refresh: credential => client.refreshToken(credential),
  })
  ```
- 桌面 auth 文件只读。插件刷新得到的 token 写入 OpenCode 数据目录下的插件自有副本，按区域分文件，不写 WorkBuddy 文件。
- 加密字段：`resolveAtRestKey` 使用参考项目的方式，通过 `ELECTRON_RUN_AS_NODE` 调 WorkBuddy App 的原生绑定取回字段密钥。密钥只缓存在进程内存，不落盘、不进日志。
- App 路径覆盖优先级：插件选项 `appExecutable` > 环境变量 `WORKBUDDY_APP_EXECUTABLE` > 平台默认探测。
- auth 文件覆盖优先级：插件选项 `authFile` > 环境变量 `WORKBUDDY_AUTH_FILE` > 平台默认探测。

### 5.2 目录拉取与刷新

```
credential = await store.resolve()
read       = await client.fetchModels(credential)
catalog.set(read.models, 'upstream', read.degraded)
```

- 启动时对每个启用区域执行一次。
- 之后每 `refreshMinutes`（默认 5，最小 1）执行一次。
- 拉取失败时保留上一次目录；首次失败使用 `catalog` 自带 fallback，并在日志记录区域与错误原因。
- 区域没有任何本地登录时，`catalog.setRegionUsable(false)`，该区域不注册 provider。

### 5.3 Shim

直接复用 `createWorkBuddyShim`，不修改 vendor 代码。适配层只负责：

- 构造依赖并 `await shim.ready`
- 读取 `shim.baseUrl()` 与 `shim.token()`
- 在 cleanup 中 `await shim.close()`

安全边界沿用 vendor：仅回环绑定、随机端口、随机 bearer、Host/Origin/Content-Type/bearer 四重校验、body 上限、常量时间比较。

### 5.4 OpenCode 适配层

`src/index.ts` 使用 OpenCode v2 插件 API：

```ts
export default Plugin.define({
  id: 'workbuddy',
  async setup(ctx) { ... },
})
```

setup 步骤：

1. 解析选项，得到启用区域列表与配置。
2. 对每个区域构造 client / store / catalog / shim。
3. `await Promise.all(shims.map(s => s.ready))`。
4. 用第一份目录构造 provider 条目。
5. `ctx.provider.transform(editor => { for (const p of state.providers) editor.add(p) })`。
6. 启动定时刷新；每次刷新重建 `state.providers` 后调用 `ctx.provider.reload()`。
7. 返回 cleanup：清定时器、关闭全部 shim。

provider 条目结构：

```ts
{
  info: {
    ...Provider.Info.empty(Provider.ID.make('workbuddy')),
    name: 'WorkBuddy',
    activation: 'enabled',
    package: '@opencode/ai/providers/openai-compatible',
    settings: {
      baseURL: `${shim.baseUrl()}/v1`,
      apiKey: shim.token(),
    },
  },
  models,
}
```

`workbuddy-global` 同理。若 `ctx.provider.transform` 不接受运行时 `settings.apiKey`，M0 阶段改用 `env` + 运行时注入环境变量的方式，M0 的结论写入实现计划后再定稿。

### 5.5 模型映射

上游 `WorkBuddyUpstreamModel` → OpenCode `Model.Info`：

| OpenCode 字段 | 来源 |
| --- | --- |
| `id` | `model.id` |
| `name` | `model.name` |
| `limit.context` | `model.contextWindow` |
| `limit.output` | `model.maxTokens` |
| `capabilities.tools` | `model.supportsToolCall ?? true` |
| `capabilities.input` | `['text']`；`model.multimodal === true` 时追加 `'image'` |
| `capabilities.output` | `['text']` |
| `compatibility.reasoningField` | 固定 `'reasoning_content'` |
| `compatibility.maxTokensField` | 不设置，沿用 OpenAI 兼容默认 |

映射逻辑放在 `src/model-map.ts`，纯函数，输入 `WorkBuddyUpstreamModel[]`，输出 `Model.Info[]`，便于单元测试。

### 5.6 插件选项

```ts
interface WorkBuddyPluginOptions {
  regions?: Array<'cn' | 'global'>      // 默认 ['cn', 'global']
  refreshMinutes?: number               // 默认 5，最小 1
  authFile?: { cn?: string; global?: string }
  appExecutable?: string
  channelPerturbation?: 'off' | 'failure' | 'always'  // 透传 shim，默认 'failure'
}
```

未提供的选项使用上面的默认值。

## 6. 错误处理

| 情况 | 行为 |
| --- | --- |
| 区域无 auth 文件 | 该区域不注册 provider，日志说明“未发现 WorkBuddy 登录” |
| 凭据加密且无法解密 | 该区域不注册 provider，日志给出安装 App 或设置 `WORKBUDDY_APP_EXECUTABLE` 的提示 |
| token 刷新失败 | 保留旧 token 继续尝试；401 时由 shim 向客户端返回上游原因 |
| 目录拉取失败 | 保留旧目录；首次失败用 fallback；日志含区域与错误摘要 |
| shim 启动失败 | 该区域不注册 provider；其他区域不受影响 |
| 上游请求失败 | 由 vendor `upstream.ts` 分类，shim 映射为 HTTP 状态与 OpenAI 错误体 |

日志前缀统一为 `opencode-workbuddy:`。日志与错误中不得出现 token、手机号、昵称、完整 auth 文件内容。

## 7. 安全与隐私

- 只监听 `127.0.0.1`，端口随机。
- 每次进程启动生成独立 bearer；不复用、不持久化。
- 不写入 WorkBuddy 的 auth 文件。
- 不内置任何 WorkBuddy 字段密钥或凭据。
- 无遥测、无外部上报。
- vendor 目录保留参考项目的版权头与 MIT 许可；根目录 `THIRD_PARTY_NOTICES.md` 记录来源与许可证。
- README 显著位置写明：非官方接口、可能违反上游条款、存在账号受限或封禁风险。

## 8. 测试

### 8.1 单元

- `model-map.test.ts`：字段映射、`multimodal` 分支、缺省 `supportsToolCall`。
- 选项解析：默认值、区域过滤、`refreshMinutes` 下限。

### 8.2 集成

- 本地 mock 上游（Node HTTP，模拟 WorkBuddy SSE）。
- 启动一个 shim 实例，用 OpenAI 兼容客户端请求：
  - 普通文本流
  - tool call 流
  - `reasoning_content`
  - 上游 401 / 429 的错误映射
- 断言 shim 拒绝非回环 Host、错误 bearer、非 JSON POST。

### 8.3 插件层

- 用假 `ctx`（记录 `provider.transform` 与 `provider.reload` 调用）验证：
  - 注册了两个 provider
  - 模型数量与映射一致
  - cleanup 关闭 shim 与定时器

### 8.4 真实链路（依赖用户环境）

本机当前没有安装或登录 WorkBuddy，以下步骤在用户环境执行：

1. 安装并登录 WorkBuddy 桌面端。
2. 在 `opencode.jsonc` 中加载插件。
3. `opencode run --model workbuddy/<model> "ping"`。
4. 在 OpenChamber 的模型选择器中确认两个 provider 与模型列表。
5. 发一条带图片的消息，验证 `capabilities.input` 映射。

## 9. 里程碑

| 阶段 | 内容 | 完成标准 |
| --- | --- | --- |
| M0 | 可行性 spike | 确认三件事：本地插件能启动 `node:http` 服务；`ctx.provider.transform` 注册的 provider 能在 `opencode run` 与 OpenChamber 中出现；provider `settings.apiKey` 能被 OpenAI 兼容包接受 |
| M1 | vendor 移植 | vendor 文件齐全，`tsc --noEmit` 通过，无 DSH 依赖 |
| M2 | 适配层 + 测试 | 单元与 mock 集成测试全绿 |
| M3 | 真实环境验证 | 用户环境完成 8.4 的五步 |
| M4 | 文档与交付 | README、安装说明、THIRD_PARTY_NOTICES、风险提示齐全 |

M0 的结论可能调整 5.4 的 provider 注入口径，但不改变整体架构。

## 10. 风险与限制

1. WorkBuddy 上游是非官方接口，可能收紧限制或拒绝非官方客户端；插件可能随时失效。
2. 使用本插件可能违反上游服务条款，存在账号受限或封禁风险；README 必须明确提示。
3. 加密凭据解密依赖 App 内部实现与 Electron 绑定；App 升级可能破坏解密。
4. 两个区域的账号体系与端点不同，跨区域凭据不通用。
5. OpenCode 2.4.3 的插件 API 细节（provider 运行时 settings、模型刷新时机）以 M0 实测为准。
6. 本机无 WorkBuddy，M3 之前不能声称真实链路可用。

## 11. 验收标准

第一版完成需同时满足：

1. `tsc --noEmit` 与全部测试通过。
2. mock 环境下，shim 能正确处理文本流、tool call、reasoning 与三类错误。
3. 插件在 OpenCode v2 中注册两个 provider，模型字段映射正确。
4. OpenChamber 中无需额外配置即可看到同一批 provider 与模型。
5. 用户环境完成一次真实请求，并在 README 中记录验证日期与版本。
6. 仓库不含任何真实 token、账号、昵称或个人路径。

## 12. 许可

- 本项目：MIT。
- vendor 代码来自 `dingminhua/dsh-connect-workbuddy`（MIT，Copyright (c) 2026 LaoDing），保留原始版权头。
- 若移植代码还引用了其他 MIT 项目，按参考项目的 `THIRD_PARTY_NOTICES.md` 一并保留。
