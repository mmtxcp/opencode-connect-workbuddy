# opencode-workbuddy

把本机已登录的 WorkBuddy 桌面端模型接入 OpenCode v2 和 OpenChamber，表现为两个 OpenAI 兼容 provider：`workbuddy`（国内版）与 `workbuddy-global`（国际版）。

## 风险提示

- 本项目使用 WorkBuddy 客户端的非官方接口，与腾讯、WorkBuddy 官方均无关联，未获其授权或认可。
- 上游可能随时收紧限制，导致插件失效；使用本插件可能导致账号受限或封禁。
- 是否使用、如何使用，由你自行评估并承担后果；请优先使用官方 WorkBuddy 客户端。

## 环境要求

- Node.js 22 或更高（仅开发与 `doctor` 需要；运行插件由 OpenCode 自带运行时负责）。
- 已安装并登录 WorkBuddy 桌面端（国内版或国际版，至少一个）。
- OpenCode 2.4.3 或更高；OpenChamber 的模型列表来自同一个 OpenCode server。

## 安装

方式一（推荐，所有项目可用）：在全局 `~/.config/opencode/opencode.jsonc` 的 `plugins` 数组加入本目录的绝对路径。

```jsonc
{
  "plugins": ["D:/source/opensource/workspace/opencode-workbuddy"]
}
```

方式二（只对某个项目生效）：在该项目的 `.opencode/opencode.jsonc` 中做同样配置。

配置保存后 OpenCode 会自动重载；若没有生效，执行 `opencode service restart`。

开发本插件时需要先安装依赖并重新构建：

```bash
npm install
npm run build
```

仓库已包含构建好的 `dist/index.js`；**运行时不需要 `node_modules`**，也不会读取 `src/`。把插件目录复制到另一台机器时，目标机器仍需：安装并登录 WorkBuddy（或配置 `authFile`）、修改配置里的绝对路径、OpenCode 为 2.4.3+。

## 使用

```text
/models
```

选择 `workbuddy/*` 或 `workbuddy-global/*` 下的模型即可。OpenChamber 中看到的是同一份列表。

启动时插件会为每个已登录区域启动一个只监听 `127.0.0.1` 的本地转发服务，并把模型目录注册给 OpenCode。目录每 5 分钟刷新一次。

## 在其他 agent 中使用

默认情况下，本地转发服务只监听 `127.0.0.1` 的随机端口，API key 每次启动随机生成，只在 OpenCode 运行时存在。如果想让其他支持 OpenAI 兼容接口的 agent（脚本、其他 CLI 或客户端）稳定使用，配置固定端口与固定 API key：

```jsonc
{
  "plugins": [
    {
      "package": "D:/source/opensource/workspace/opencode-workbuddy",
      "options": {
        "listenPorts": { "cn": 18765, "global": 18766 },
        "apiToken": "请换成一个足够长的随机串"
      }
    }
  ]
}
```

也可以把 key 放在环境变量里，配置中不写 `apiToken`：`WORKBUDDY_API_TOKEN`。

其他 agent 侧的配置：

- `baseURL`：`http://127.0.0.1:18765/v1`（国内版）或 `http://127.0.0.1:18766/v1`（国际版）
- `apiKey`：上面的 `apiToken`
- `model`：使用 `GET /v1/models` 返回的模型 id（如 `glm-5.4`），**不要**带 `workbuddy/` 前缀；该前缀只在 OpenCode 内部使用

注意：

- 服务只监听回环地址，不要把端口暴露到公网。
- OpenCode 需要保持运行；插件关闭时本地服务随之关闭。
- 固定端口被占用时（例如另一个 OpenCode 实例已占用），该实例会回退到随机端口并记录警告；OpenCode 内部模型照常可用，但其他 agent 访问固定端口会连到占用它的那个实例。

## 配置

```jsonc
{
  "plugins": [
    {
      "package": "D:/source/opensource/workspace/opencode-workbuddy",
      "options": {
        "regions": ["cn", "global"],
        "refreshMinutes": 5,
        "authFile": { "cn": "C:/path/to/auth.json" },
        "appExecutable": "C:/Program Files/WorkBuddy/WorkBuddy.exe",
        "channelPerturbation": "failure"
      }
    }
  ]
}
```

| 选项 | 默认值 | 说明 |
| --- | --- | --- |
| `regions` | `["cn", "global"]` | 启用哪些区域；未登录的区域不会注册 provider |
| `refreshMinutes` | `5` | 模型目录刷新间隔，最小 1 分钟 |
| `authFile` | 自动探测 | 覆盖某个区域的 auth 文件路径 |
| `appExecutable` | 自动探测 | WorkBuddy 可执行文件路径，用于解密新版加密凭据 |
| `channelPerturbation` | `"failure"` | 上游渠道指纹规避策略，透传参考实现 |
| `listenPorts` | 随机端口 | 为区域固定回环端口，如 `{"cn": 18765}`；未配置的区域仍使用随机端口 |
| `apiToken` | 每次启动随机 | 固定 API key，所有区域共用；未配置时读取环境变量 `WORKBUDDY_API_TOKEN` |

环境变量 `WORKBUDDY_AUTH_FILE` 与 `WORKBUDDY_APP_EXECUTABLE` 也可作为兜底。

## 诊断

```bash
npm run doctor
```

输出示例：

```text
region cn: auth=found refresh=ok models=16 first=hy4std last=mimo-v2.6-pro
region global: auth=missing refresh=skipped reason=...
```

`doctor` 只读，不会输出 token、手机号或昵称。

## 已知限制

- 加密凭据需要本机安装 WorkBuddy 桌面端；插件不会写入 WorkBuddy 的 auth 文件，也不内置任何密钥。
- 国内版与国际版账号体系不同，凭据互不通用；两个区域可以同时在线。
- 图片输入只对参考实现中文档确认支持多模态的模型开启。上游返回的 `supportsImages` 只是刷新时的预填提示，不是运行时能力；对未知模型保守标为纯文本，避免附图被上游拒绝。
- 上游接口可能变更，模型目录、工具调用或推理字段可能随上游调整而失效。
- 第一版不包含账号池、积分、签到、生图/生视频与联网搜索。

## 验证状态

- 2026-12-03：国内版真实链路已验证。`opencode run --model workbuddy/hy4flash-free "Reply with exactly: ok"` 返回 `ok`；`opencode models` 列出 16 个国内版模型。
- 国际版：本机未登录，待登录后验证。
- OpenChamber：其内置 OpenCode server 版本与 CLI 一致（2.4.3），provider 注册路径相同；Electron 窗口内的目视确认待用户完成。

## 许可

本项目使用 MIT 许可。`src/vendor/**` 与 `dist/index.js` 包含来自以下项目的代码或衍生实现：`dingminhua/dsh-connect-workbuddy`、`corrinehu/dsh-workbuddy-connect`、`dingminhua/dsh-connect-trae`、`hawklithm/workbuddy2api`、`Sliverkiss/workbuddy2api`。各项目的版权行与 MIT 许可全文见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
