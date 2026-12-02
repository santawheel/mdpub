# mdpub

一次写作，五处分发：把一份 Markdown 发布到博客园、稀土掘金、CSDN、知乎、微信公众号。

> 当前版本：v0.2.0。博客园走 MetaWeblog API 真实发表；掘金 / CSDN / 知乎 / 公众号在你自己的浏览器会话下自动建草稿并尝试发表，失败时明确降级为 `manual-required` 或 `failed`，不谎报 `published`。公式与流程图已接入真实渲染。CI 在 Node 22 / 24 双版本执行版本一致性、lint、类型检查、测试与构建。

## 形态

- **本机 Web 单页（默认入口）**：`mdpub web`，只绑 127.0.0.1，按需启动，闲置 10 分钟自动退出
- **MCP 快捷通道**：`mdpub mcp`，在 WorkBuddy 对话里直接调 core，不依赖 Web 服务
- **CLI 排错入口**：`validate` / `doctor` / `preview` / `run` / `confirm` / `status` / `sync` / `login`

三入口共用同一套 core 与 SQLite。

## 能力矩阵（务必先看）

| 平台 | 登录方式 | 建草稿 | 发表 | 素材 |
| --- | --- | --- | --- | --- |
| 博客园 | 浏览器引导抓 MetaWeblog 令牌（或手填） | MetaWeblog API | **工具可真实发表**（`confirm --live`） | 上传到博客园图床，失败即阻断 |
| 稀土掘金 | 浏览器引导存 `storageState` | Playwright 编辑器 | 会话自动发表，明确回读成功才标 `published` | 编辑器上传，失败即阻断 |
| CSDN | 浏览器引导存 `storageState` | Playwright 编辑器 | 会话自动发表，明确回读成功才标 `published` | 编辑器上传，失败即阻断 |
| 知乎 | 浏览器引导存 `storageState` | Playwright 编辑器 | 会话自动发表，明确回读成功才标 `published` | 编辑器上传，失败即阻断 |
| 微信公众号 | 管理员扫码存后台会话 | Playwright 草稿箱 | 后台会话自动发表（best-effort），失败降级为 `manual-required` | 编辑器上传 + 封面 + 阅读原文 |

四家浏览器平台的自动发表依赖平台当前页面结构，属于脆弱自动化；平台改版或风控变化会导致失败，需要更新 `config/adapters.json` 的选择器。工具**绝不谎报 published**：没有明确成功信号就不标已发表。

## 安全红线

1. 只操作你自己的账号，不做互动自动化，不替你过验证码 / 风控。
2. 同一篇文章在同一平台只发一次：文章级文件锁 + 平台侧精确查重 + 状态机迁移校验。
3. `run` 与 `confirm` 默认 dry-run；dry-run **不发任何网络请求**，素材用本地 data URI 内联预览。
4. 演练运行永远不能真实确认；真实发表必须显式选择真实模式。博客园走 API，其余四家走会话自动发表；遇到验证码、风控或回读失败立即失败并给出恢复动作，不做绕过。
5. 凭据 AES-256-GCM 加密，主密钥优先存系统钥匙串；文件仅存本机 `~/.mdpub/credentials.enc.json`，不进 git、不经过第三方服务器。
6. Web 只绑回环地址，所有写操作要求 CSRF token 与同源校验。

## 快速开始

```bash
cd /Users/workspace/ai_workspace/mdpub
pnpm build

# 默认入口：本机 Web 发布台
node dist/cli/index.js web          # 打开 http://127.0.0.1:4317

# 或 CLI（默认演练，不碰网络）
node dist/cli/index.js platforms
node dist/cli/index.js validate demo.md -p cnblogs
node dist/cli/index.js run demo.md -p cnblogs          # dry-run 演练
node dist/cli/index.js preview <runId>                 # 确认单：核对每平台将发什么
node dist/cli/index.js confirm <runId>                 # 演练确认
node dist/cli/index.js status <runId>
node dist/cli/index.js doctor --deep                   # 用真实登录态验证选择器是否失效

# 首次登录（推荐）：弹浏览器引导登录，自动抓取凭据
node dist/cli/index.js login cnblogs --browser
node dist/cli/index.js login juejin --browser
# Web 用户：侧栏「平台登录 → 连接」

# 手动兜底
node dist/cli/index.js login cnblogs --set blogName=我的博客 --set username=xxx --set token=xxx

# 真正发布：显式 --live（需已配置有效凭据）
node dist/cli/index.js run demo.md -p cnblogs --live
node dist/cli/index.js confirm <runId> --live
```

Web 主按钮是「一键发布」：真实建草稿并自动确认，返回 runId 后轮询每个平台的真实状态。高级流程仍保留「生成草稿 → 确认单弹窗逐平台核对 → 勾选真实模式 → 确认发布」。锁定任务可用「强制重跑」，平台改版后点「自检」查看缺失选择器与鉴权状态；侧栏「运行历史」可恢复 runId，刷新页面不会丢。

## 平台登录（浏览器引导）

点「连接」后弹出本机浏览器窗口，你亲自扫码或账密登录，工具检测到登录成功后自动抓取会话加密保存。

- 掘金 / CSDN / 知乎 / 公众号：导出 `storageState`（Cookie + localStorage）。
- 博客园：登录后自动进入设置页，尝试勾选「允许 MetaWeblog 客户端访问」并抓取令牌与博客名；抓取失败会提示手动兜底。
- 若引导失败，可用 `login <platform> --set` 手动填字段；Web 侧栏底部也有「手动填凭据」入口（浏览器平台统一填 `storageState` JSON），并可下拉选择平台清除凭据。
- Web 平台状态会区分「已验证 / 已失效 / 未配置 / 待验证」，凭据失效时给出重新登录或清除凭据的恢复动作。

**平台改版自检**：`doctor --deep` 或 Web「自检」无头打开各平台编辑器，逐项验证标题/正文/保存、发布按钮、二次确认与素材上传选择器是否命中，并报告鉴权状态。报告写到 `.data/selfcheck/<platform>.json`。若失效，编辑 `config/adapters.json` 覆盖选择器，无需改代码：

```json
{
  "juejin": {
    "titleSelectors": ["input[placeholder*='标题']", "textarea[placeholder*='标题']"],
    "bodySelectors": [".CodeMirror", "textarea[placeholder*='正文']"]
  }
}
```

`version` 字段接受字符串，加载时自动转 RegExp。改完重跑 `doctor --deep` 验证。

> 本环境一次性 `pnpm install` 全部包会触发 I/O 限制，如需重装请分批 `pnpm add`。数据库使用 Node 内置 `node:sqlite`，需 Node 22.5+ 或 24+，无原生模块、不受 Node 版本切换影响。公式/流程图渲染使用本机 Chrome + `katex` / `mermaid`，无需下载浏览器内核。

## 命令面

| 命令 | 作用 |
| --- | --- |
| `validate <file> -p all` | 校验 frontmatter 与各平台字段约束 |
| `doctor [--deep]` | 检查登录态；`--deep` 用真实登录态验证选择器 |
| `login <platform> --browser` | 弹浏览器引导登录，自动抓取凭据（推荐） |
| `login <platform> --set k=v` | 查看 / 手动写入本地加密凭据（兜底） |
| `run <file> [-p ...] [--live] [--force]` | 解析 → 真实渲染素材 → 建草稿（默认演练；force 重跑锁定任务） |
| `preview <runId>` | 查看确认单：每平台标题/摘要/正文快照 |
| `confirm <runId> [--live]` | 第二阶段发表；拒绝用演练 run 真发，重复确认幂等 |
| `status <runId>` | 查看各平台状态、草稿 ID、URL、错误 |
| `sync <runId>` | 把已发布回执写回文章 frontmatter |
| `mcp` | 启动 stdio JSON-RPC MCP Server |
| `web -p 4317` | 启动本机 Web 单页 |

MCP 暴露 6 个工具：`mdpub_validate / mdpub_doctor / mdpub_run / mdpub_preview / mdpub_confirm / mdpub_status`。

## 写作格式

在 `articles/` 下写 Markdown，只需写标题和正文，摘要/标签/封面可推断：

```yaml
---
title: 用 Markdown 打通五个发布平台
tags: [Python, 自动化, Markdown]
cover: ./assets/cover.png
platforms:
  cnblogs: { category: Markdown, author: 邓晓红 }
---
```

图片用相对路径引用（`![图](./assets/arch.png)`）。工具会：

- 按内容哈希登记素材；公式与 Mermaid 按「类型 + 源码」语义哈希，避免内容相同被误合并
- 用 KaTeX / Mermaid + 本机 Chrome **真实渲染 PNG**；解析或渲染失败直接拒绝发布，不使用空白占位图
- 同一素材按平台分别上传，URL 跨 run 缓存 30 天，过期强制重传
- dry-run 不上传素材，用本地 data URI 内联，方便在确认单里预览真实效果
- 封面推断会校验图片真实存在；缺失则不设封面并给出警告

超过 2MB 的图片/公式 PNG 在真实模式会阻断发布，演练模式只给警告；上传失败同样阻断，不再留下本地路径。公众号外链会写入「阅读原文」，正文保留文字；封面按平台入口上传。

真实发表并成功回读后才会把 `published: { 平台: { id, url, at } }` 写回 frontmatter；没有明确成功信号只标 `manual-required` 或 `failed`，不写回假台账。

## 目录结构

```
src/
  core/          解析校验、渲染、状态机、并发锁、manifest、调度、confirm
  adapters/      cnblogs（MetaWeblog）+ juejin/csdn/zhihu/wechat（浏览器会话自动发表）
                 browser-base.ts 共享基类，selfCheck 做选择器自检
  assets/        素材清单、语义键、KaTeX/Mermaid 真实渲染、URL 缓存
  auth/          凭据加密、系统钥匙串主密钥、浏览器引导登录
  store/         SQLite 状态存储
  cli/ / mcp/ / web/   三个入口
articles/        你的文章
config/          adapters.json（可选，覆盖平台选择器）
tests/smoke/     冒烟 / 回归 / 真实渲染 / 健壮性测试
scripts/         push / lint / 版本一致性检查
```

## 验证

```bash
pnpm check:version   # 版本唯一真源一致性
pnpm lint            # 零依赖静态检查（typecheck + 未使用符号 + 残留标记）
pnpm typecheck
pnpm test            # vitest：39 项（含本机 Chrome 真实渲染测试）
pnpm build
```

CI（`.github/workflows/ci.yml`）在 Node 22 / 24 双版本跑完以上全部步骤。`render-real.test.ts` 在没有 Chrome 的环境自动跳过，不影响 CI。

## 推送到 GitHub

远端：`https://github.com/santawheel/mdpub.git`（main 分支）。本机 keychain 缓存的是另一个 GitHub 账号，直接 `git push` 会 403，请用仓库自带脚本：

```bash
./scripts/push.sh
```

前提：已安装 GitHub CLI 且 `santawheel` 账号已登录（`gh auth login`）。

## 已知限制

- **浏览器适配器未经你的真实账号端到端实测**：dry-run、接口契约与选择器自检已覆盖，但真实建草稿需用你自己的登录态。请先用 `doctor --deep` 验证，再发一篇测试草稿。
- 平台前端改版后选择器可能失效；用 `doctor --deep` 定位，改 `config/adapters.json` 即可，无需发版。
- 公众号无开放的第三方自动发表 API（AppID/AppSecret 仅认证号可用且需 IP 白名单），走后台会话存草稿，`confirm` 永远跳过发表。
- 博客园 MetaWeblog 令牌抓取依赖当前设置页结构，改版后需更新 `parseCnblogsCredentials` 正则。
- 系统钥匙串不可用时（无桌面会话的服务环境），凭据加密回退到机器标识派生，防护强度较低，会给出提示。
