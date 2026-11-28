# mdpub

一次写作，五处分发：把一份 Markdown 发布到博客园、稀土掘金、CSDN、知乎、微信公众号。

> 当前进度：v0.1.0 —— 主干链路 + **五平台适配器全部注册**：博客园走 MetaWeblog API；掘金/CSDN/知乎/公众号走浏览器自动化建草稿（登录态复用 `--browser` 引导登录）。已完成三轮功能测试 + 适配器回归与状态诚实性回归，29 项测试通过。

## 形态

- **本机 Web 单页（默认入口）**：`mdpub web`，只绑 127.0.0.1，按需启动，闲置 10 分钟自动退出
- **MCP 快捷通道**：`mdpub mcp`，在 WorkBuddy 对话里说一句话触发，直接调 core，不依赖 Web 服务
- **CLI 排错入口**：`validate` / `doctor` / `run` / `confirm` / `status` / `sync` / `login`

三个入口共用同一套 core 与 SQLite，MCP 和 CLI 不依赖 Web 服务是否运行。

## 安全红线

1. 只操作你自己的账号，不做互动自动化。
2. 同一篇文章在同一平台只发一次（本地状态锁 + 平台侧查重）。
3. 发布前必须有一次人工确认；不提供全自动直发。
4. **`run` 与 `confirm` 默认都是 dry-run 演练**，只有显式 `--live` / `dryRun:false` 才会调用平台真实接口。
5. 掘金/CSDN/知乎/公众号最后一步永远由你在后台人工点击；工具只送草稿，confirm 标记为 `manual-required`，绝不谎报已发布。
6. 凭据经 AES-256-GCM 加密后仅存本机 `~/.mdpub/credentials.enc.json`，不进 git、不经过第三方服务器。

## 快速开始

```bash
cd /Users/workspace/ai_workspace/mdpub
pnpm build

# 默认入口：本机 Web 发布台
node dist/cli/index.js web          # 或 node dist/web/index.js

# 或 CLI（默认演练，不碰网络）
node dist/cli/index.js platforms
node dist/cli/index.js validate demo.md -p cnblogs
node dist/cli/index.js run demo.md -p cnblogs          # dry-run 演练
node dist/cli/index.js confirm <runId>                 # 演练确认
node dist/cli/index.js status <runId>
node dist/cli/index.js doctor

# 首次登录（推荐）：弹浏览器引导登录，自动抓取凭据，免手填
node dist/cli/index.js login cnblogs --browser
node dist/cli/index.js login juejin --browser
# Web 用户：侧栏「平台登录 → 连接」，同样弹浏览器引导登录

# 手动填凭据（兜底，可重复 --set）
node dist/cli/index.js login cnblogs --set blogName=我的博客 --set username=xxx --set token=xxx

# 真正发布：显式 --live（需已配置有效凭据）
node dist/cli/index.js run demo.md -p cnblogs --live
node dist/cli/index.js confirm <runId> --live
```

Web 发布台默认全程演练；勾选工具栏「真实模式」后，生成草稿与确认发布才会调用平台接口，且确认前仍有 `window.confirm` 二次拦截。

### 平台登录（浏览器引导）

凭据配置不用手抄 token/Cookie：点「连接」后会弹出本机浏览器窗口，你亲自扫码或账密登录，工具检测到登录成功后自动抓取会话加密保存到本机。

- 掘金 / CSDN / 知乎 / 公众号：登录后导出 `storageState`（Cookie + localStorage）。公众号仅保存会话用于建草稿，**发表仍需人工**。
- 博客园：登录后自动进入设置页，尝试勾选「允许 MetaWeblog 客户端访问」并从页面抠出访问令牌与博客名；若页面改版导致抓取失败，会保留浏览器窗口并提示手动兜底。
- 工具**不会替你过验证码 / 风控**（那是确认操作者是人，脚本硬闯会害账号）。需要本机装有 Chrome / Chromium；依赖 `playwright-core`，不下载浏览器内核。
- 若引导失败，可用 `login <platform> --set` 手动填字段兜底；Web 侧栏底部也有「手动填凭据」入口。

> 依赖已随工程提供 `node_modules`。本环境一次性安装全部包会触发 I/O 限制，如需重装请分批 `pnpm add`。数据库使用 Node 内置的 `node:sqlite`，需 Node 22.5+ 或 24+，**无原生模块、不受 Node 版本切换影响**（早期版本的 `better-sqlite3` 曾因 ABI 不匹配在换 Node 后崩溃，已移除）。v22 运行时会打印一条 `ExperimentalWarning`，可忽略。

## 命令面

| 命令 | 作用 |
| --- | --- |
| `validate <file> -p all` | 校验 frontmatter 与各平台字段约束 |
| `doctor` | 检查适配器版本与登录态 |
| `login <platform> --browser` | 弹浏览器引导登录，自动抓取凭据（推荐） |
| `login <platform> --set k=v` | 查看 / 手动写入本地加密凭据（兜底） |
| `run <file> [-p ...] [--live]` | 解析 → 渲染 → 素材 → 建草稿（默认演练） |
| `confirm <runId> [--live]` | 第二阶段发表（默认演练；浏览器平台只到草稿，人工发表） |
| `status <runId>` | 查看各平台状态、草稿 ID、URL、错误 |
| `sync <runId>` | 把已发布回执写回文章 frontmatter |
| `mcp` | 启动 stdio JSON-RPC MCP Server |
| `web -p 4317` | 启动本机 Web 单页 |

MCP 暴露 5 个工具：`mdpub_validate / mdpub_doctor / mdpub_run / mdpub_confirm / mdpub_status`。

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

- 按内容哈希登记素材，公式与 Mermaid 按「类型 + 源码」语义哈希（避免占位图内容相同被合并）
- LaTeX / Mermaid 预渲染为 PNG 占位，并在 HTML 与原生 Markdown 两种渲染目标中替换成对应图床 URL
- 同一素材按平台分别上传到各自图床，URL 跨 run 缓存
- 封面推断会校验图片真实存在；缺失则不设封面并给出警告

真实发表成功后 `confirm --live` 才会把 `published: { 平台: { id, url, at } }` 写回 frontmatter；草稿型平台只标 `manual-required`，不写回假台账。

## 目录结构

```
src/
  core/          解析校验、渲染、状态机、manifest、调度、confirm
  adapters/      cnblogs（MetaWeblog）+ juejin/csdn/zhihu/wechat（浏览器草稿）
                 browser-base.ts 为浏览器适配器共享基类，选择器集中配置便于改版后修复
  assets/        素材清单、语义键、预渲染、URL 缓存
  auth/          凭据加密
  store/         SQLite 状态存储
  cli/           CLI 排错入口
  mcp/           MCP Server
  web/           本机 Web 单页
articles/        你的文章
tests/smoke/     冒烟 + 三轮功能测试回归用例
```

## 验证

```bash
pnpm typecheck       # 类型检查
pnpm test            # vitest：12 项（4 冒烟 + 8 回归）
pnpm build           # tsup 打包
```

三轮功能测试覆盖：CLI 命令面与校验边界、dry-run 主干与 manifest、Web 全部 API 与异常入参、MCP 协议、三入口一致性、渲染层素材替换、凭据加密往返。修复项已固化为 `tests/smoke/regression.test.ts`。

## 推送到 GitHub

远端：`https://github.com/santawheel/mdpub.git`（main 分支）。

本机 keychain 缓存的是另一个 GitHub 账号，直接 `git push` 会 403。用仓库自带脚本推送（token 临时从 gh 读取，不落盘、不回显）：

```bash
./scripts/push.sh
```

前提：已安装 GitHub CLI 且 `santawheel` 账号已登录（`gh auth login`）。可用 `GH_ACCOUNT` 环境变量覆盖账号。

## 已知限制

- **浏览器适配器只到草稿**：掘金/CSDN/知乎/公众号靠 Playwright 操作后台存草稿，不自动发表（发表是人为决策，且能避开风控）。平台前端改版后选择器可能失效——选择器集中在各适配器配置文件，失败且窗口仍在时会保留供人工兜底，用户关窗则立即结束不残留进程；需按新页面更新选择器。
- **浏览器适配器未经真实账号端到端实测**：dry-run 与接口契约已测试覆盖，但真实建草稿需你自己的登录态，请在 Web 里先小范围验证（发一篇测试草稿）。
- **公众号**无开放的第三方自动发表 API（AppID/AppSecret 仅认证号可用、需 IP 白名单），故走后台会话存草稿，`confirm` 永远跳过发表。
- 博客园的 MetaWeblog 令牌抓取依赖当前设置页结构，改版后需更新 `parseCnblogsCredentials` 正则。
- LaTeX 与 Mermaid 目前生成 1×1 占位 PNG，尚未接真实 KaTeX CLI / mermaid-cli。
- 真实发布需要先 `login --browser` 登录对应平台；演练模式无需任何凭据、不发网络请求。
- 状态机迁移表已定义，pipeline 尚未强制校验每一次迁移。
