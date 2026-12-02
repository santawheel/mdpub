# mdpub 生产级一键发布设计

> 日期：2026-12-02
> 状态：设计已确认，尚未实施
> 适用对象：维护 `mdpub` 本机发布台的开发者，环境为 Node 22.5+ 与本机 Chrome
> 不适用场景：要求全部平台走官方开放接口、或不愿承担平台前端改版后的选择器维护成本
> 前置阅读：`README.md`、`src/core/types.ts`、`src/adapters/browser-base.ts`

## 这份设计要把 mdpub 从哪一步带到哪一步

当前 `mdpub` 能写文章、校验、生成草稿，也能在博客园真实发表。但从用户视角看，它还没法当日常发布工具用：演练生成的草稿被拿去真实确认会失败，四家浏览器平台会把根本没创建的草稿标成「待人工发表」，任务卡住只能去命令行恢复。

这份设计要把它带到这个位置：用户选中文章，点一次「一键发布」，一次运行（run，即一次发布任务）里五个平台各自的回执都是真的——`published` 代表平台确实收到了文章，`manual-required` 代表草稿确实存在于平台后台，`failed` 代表明确失败并给出下一步动作。

用户已确认的两个边界：
- 公众号走管理员后台会话自动发表，不做验证码或风控绕过；遇到验证页面就失败并提示人工处理。
- 采用「全量正确性重构」路线：自动发表、图片上传、语法树渲染、封面与外链、Web 与服务端测试一起做。

## 现状：接口都在，断的是状态语义

[实测验证] 2026-12-02 只读排查：`src/web/page.ts` 调用的 12 个 `/api/*` 应用程序接口（API，Application Programming Interface）在 `src/web/server.ts` 中都有实现，字段名也对得上。所以「按钮点了没反应」不是主因。

[实测验证] 2026-12-02 运行 `pnpm test`：清空集成开发环境（IDE，Integrated Development Environment）注入的 `NODE_OPTIONS` 后 39/39 通过；`pnpm build` 与 `pnpm check:version` 通过。默认环境下 IDE 的删除拦截垫片（shim，运行时替换代码行为的机制）会让锁文件删不掉，这是环境问题，不是代码缺陷。

[分析判断] 真正阻断生产使用的是下面几条，都指向同一件事：系统把「打算做」和「做成了」混在一起。

| 现象 | 代码依据 | 后果 |
| --- | --- | --- |
| `dryRun` 没进 run 记录 | `runs` 表无该字段，`confirmRun()` 只看 `draftId` | 演练的 `dryrun-cnblogs-*` 被拿去 `metaWeblog.editPost`，必失败 |
| 四平台 `publish()` 固定返回 `manual-required` | `src/adapters/browser-base.ts:339` | 没创建的草稿被标成「草稿已存入后台」 |
| `confirmRun()` 没有文章锁 | `src/core/confirm.ts:18` | 重复点确认可能两次进入 `publishing` |
| `updateTask()` 先读再写 | `src/store/db.ts:184` | 状态迁移不是原子操作 |
| `ConfirmResult.ok` 恒为 `true` | `src/core/confirm.ts:130` | 平台全失败时日志仍显示「流程完成」 |
| `checkAuth()` 只判断会话 JSON（JavaScript 对象简谱，一种数据格式）非空 | `src/adapters/browser-base.ts:103` | 会话 Cookie（浏览器保存的小型身份凭据）过期仍显示「已连接」 |

## 演练（dry-run）和真实发布必须在不同运行里彻底分开

[分析判断] 演练和真实发布不能靠一个复选框切换，因为它们产生的是两种不同性质的运行。演练产物只能看，不能确认。

改动落在三层：

1. `runs` 表加 `dry_run`、`confirmed_at`；`tasks` 表加 `attempt`、`superseded`、`draft_url`。用条件 `ALTER TABLE` 迁移，旧库照常打开。[待验证]
2. `runPipeline()` 把 `dryRun` 写入 run；`force=true` 时只允许 `drafted`、`awaiting_confirm`、`manual-required`、`failed` 回到 `planned`，`published` 永不回退，旧草稿标 `superseded`。
3. `/api/confirm` 服务端硬校验：`run.dry_run=true` 且请求 `dryRun=false` 时直接拒绝。Web 端对演练 run 禁用真实模式，并显示「演练草稿，不可真发」。

`force` 的含义要说清：它不是「再发一次」，而是「放弃这次未完成的草稿，用当前文章重新跑一遍」。已经 `published` 的任务不会被 force 覆盖，避免重复发表。

## 确认（confirm）必须变成幂等的原子操作，否则重复点击会重复发表

[分析判断] 当前文章锁只包住 `runPipeline()`，`confirmRun()` 裸奔。状态检查与更新分离，两个请求同时进来时都可能看到 `awaiting_confirm`，然后都调 `editPost`。

方案：
- `confirmRun()` 整体套 `withArticleLock(run.articlePath, ...)`，锁在确认完成后释放。
- DB 新增 `transitionTask(runId, platform, from, to, fields)`：用 `UPDATE tasks SET ... WHERE run_id=? AND platform=? AND status=?` 并检查 `changes`。这是比较并交换（Compare-and-Swap，简称 CAS），比先读后写可靠。
- `ConfirmResult` 保留 `ok` 表示请求执行成功，另加 `summary`（`published / manualRequired / failed / skipped / dryrun` 的计数）和 `allSucceeded`。Web 用 `allSucceeded` 决定提示语，而不是用 `ok`。
- `lock.ts` 加心跳续期：长浏览器操作期间定期写时间戳，避免 30 分钟过期（30 分钟是现有 `STALE_MS`，含义是「超过就当死锁」，局限是长任务会被误伤）被误判。

幂等（Idempotency）在这里的具体标准是：同一个 runId 连续点两次「确认发布」，第二次返回「已处理过」而不调用任何平台接口。

## 浏览器平台只有拿到明确发布信号才算已发表（published）

[分析判断] 当前 `publish()` 返回 `manual-required` 是为了不撒谎，但代价是永远不能自动发。要自动发，就必须有可验证的成功信号，而不是「点了按钮没报错」。

`BrowserAdapterConfig` 增加这些字段（选择器的具体值先用现有草稿选择器规律推导，标 `[待验证]`，靠 `doctor` 面板校准）：

| 字段 | 作用 |
| --- | --- |
| `publishSelectors` | 发布按钮，按顺序尝试 |
| `confirmSelectors` | 二次确认弹窗按钮，公众号和掘金需要 |
| `publishedUrlPattern` / `publishedTextHint` | 明确成功信号，二者至少命中一个 |
| `draftUrlPattern` | 从保存后的统一资源定位符（URL，即网页地址）提取真实草稿地址 |
| `uploadInputSelectors` | 文件上传控件 |
| `coverInputSelectors` | 封面上传控件 |

`createDraft()` 返回真实 `url` 并存进 `tasks.draft_url`；`publish()` 重新打开该地址，点发布并处理确认弹窗。只有成功信号命中才返回 `published`，否则返回 `manual-required` 并写明「未捕获成功信号，请到后台核对」。登录失效、验证码、风控页面一律 `failed`，提示「需人工处理」，不做绕过。

`verify()` 用同一个会话回读发布页标题或状态；回读不了就不标 `published`。公众号发布按钮可能触发「群发」确认，单独配置 `confirmSelectors`。

## 凭据必须验证到能用，而不是只验证有字段

[分析判断] 现在网页端（Web）上的「已连接」只表示加密文件里有非空字符串，用户在会话 Cookie（浏览器保存的小型身份凭据）过期后仍以为一切正常，直到真发才失败。

- 浏览器平台 `checkAuth()` 从「解析 storageState（存储状态，即 Cookie 与 localStorage〔浏览器本地存储〕快照）非空」升级为无头打开编辑器、检测是否跳转登录页；结果缓存 5 分钟，避免每次点击都开浏览器。
- 博客园 `checkAuth()` 修正为带上真实 `username` 与 `token` 调 `blogger.getUsersBlogs`。现在的实现传空字符串，检查结论不可信。
- `/api/platforms` 返回 `authStatus`（`valid / invalid / unknown`）、`message`、`recovery`；Web 显示「已验证 / 已失效 / 未配置」。
- 凭据解密失败时不再静默返回空对象，改为返回明确的「凭据损坏，请重新登录」。
- Web 补上清除凭据与登录提示入口，对应已经存在的 `/api/credential DELETE` 和 `/api/login/hint`。

## 素材传不上去就要阻断，不能留本地路径

[分析判断] 含本地图片或公式的文章，现在会在多数平台出现断图。比起「发出去但图坏了」，日常发布工具应该宁可停在这里。

- 四平台 `uploadAssets()` 用编辑器文件上传控件上传图片和公式 PNG（便携式网络图形，一种无损图片格式），拿到 URL 后替换正文。上传失败直接抛错，不返回空映射。
- 博客园 `uploadAssets()` 现在吞掉单个素材异常，改为收集失败项并抛出汇总错误。
- 预渲染超过 2MB 的素材不再静默跳过：在校验阶段给警告，在真实发布阶段阻断。2MB 是现有 `prerender.ts` 的跳过阈值，含义是「防止本地图过大拖慢渲染」，局限是平台实际限制可能不同。

## 渲染要在语法树上改，不能在字符串上赌

[分析判断] `renderMarkdown()` 用正则替换 `$$...$$`，代码块里的美元符号会被当成公式，正文会被改坏。超文本标记语言（HTML，HyperText Markup Language）渲染已经走统一语法树（unified），Markdown 这边要补齐。

- `renderMarkdown` 改为 unified AST（抽象语法树，Abstract Syntax Tree）+ `remark-stringify` 序列化。需要新增 `remark-stringify` 依赖。
- 公式替换只发生在 `text` 节点，`code` 与 `inlineCode` 节点天然不会被碰。
- 公众号外链不再改成 `#`：原文 URL 存进 `RenderedPayload.externalLink`，正文只留文字，建草稿时写入「阅读原文」字段。
- `buildPayload()` 真正填 `coverPath`（从 `article.cover` 解析为本地绝对路径），公众号与博客园按各自入口上传封面。

## 网页端（Web）要把长任务变成可轮询的状态，而不是卡住请求

[分析判断] 浏览器自动发表会开有头窗口、等用户会话、点多次按钮，耗时可能超过 HTTP 请求的合理等待时间。阻塞式请求会让页面看起来卡死。

- 新增 `POST /api/publish`：接收文章名与平台，返回 `runId` 后立即在后台执行 `publishAll()`；前端轮询 `/api/status?runId=` 看进度。
- `publishAll()` 在同一文章锁内先真跑草稿，再确认发布，供「一键发布」按钮调用；原「生成草稿 / 确认发布」保留为高级入口。
- 新增 `POST /api/doctor`：跑各平台 `selfCheck()`，返回选择器命中和缺失项、鉴权状态；Web 侧栏提供「自检」面板。
- 结果区按 `published / manual-required / failed / skipped` 分色显示，每条失败都带原因与恢复动作；锁定状态显示「强制重跑」按钮。
- 保留现有 CSRF（跨站请求伪造，Cross-Site Request Forgery）校验与同源检查，给 `readJson()` 加请求体大小上限。

## 从 demo.md 到五个平台有真实回执的完整过程

**场景**：用户打开发布台，选中仓库里的 `articles/demo.md`，点「一键发布」。

**第 1 步：预检。** Web 调 `/api/platforms` 拿到五家的 `authStatus`。博客园是 `valid`，掘金是 `invalid`，其余 `valid`。前端阻止一键发布并只标出掘金，依据是该平台的无头编辑器检测跳到了登录页。

**第 2 步：重连。** 用户点掘金「重新连接」，浏览器弹出登录窗，保存新的 `storageState`。自检再次通过，`authStatus` 变成 `valid`。

**第 3 步：一键发布。** Web 调 `/api/publish`，服务端返回 `runId`，后台在同一文章锁内跑 `publishAll()`。前端轮询 `/api/status`，看到状态从 `planned` 到 `rendering`、`drafted`、`publishing`。

**第 4 步：素材上传。** 公式和 Mermaid 被渲染成 PNG，通过各平台上传控件拿到 URL；博客园走 `metaWeblog.newMediaObject`。任何一家上传失败，该平台任务变 `failed`，其他平台继续。

**第 5 步：确认与回读。** 四平台点发布并处理确认弹窗，博客园调 `metaWeblog.editPost`。每个平台都回读；只有命中明确成功信号才标 `published`。

**产出**：run 汇总显示 5 个平台里 4 个 `published`、1 个 `failed`，失败项写明「知乎上传控件未命中，请运行 doctor 并更新 config/adapters.json」。源 Markdown 的 `published` 字段只写回真正发表的四家。

[分析判断] 这条线里最关键的是第 1 步。没有它，用户会在第 5 步才发现凭据过期，而那时草稿已经创建、状态已经分叉，恢复成本最高。

## 发布链路信息不全或平台改版时怎么办

**症状：自检显示某平台选择器缺失。**

**怎么判断。** 这是平台前端改版，不是登录失效；登录失效会跳到 `/login` 或 `/signin`。

**怎么做。** 打开 `/api/doctor` 返回的缺失项，在 `config/adapters.json` 里补新选择器，重跑自检。不要在发布时临时猜选择器。

**症状：发布按钮点了，但没捕获到成功信号。**

**怎么判断。** 可能是二次确认弹窗没命中，也可能是平台弹了验证页面。两者都不要当成成功。

**怎么做。** 任务标 `manual-required`，写清「草稿可能已存在，请到后台核对」。如果页面出现验证码或风控提示，直接标 `failed`，提示人工处理；不做绕过。

**症状：同一个 run 重复点确认。**

**怎么判断。** CAS 迁移返回 0 行，说明状态已经不是 `awaiting_confirm`。

**怎么做。** 直接返回上次结果，不调用平台接口。这是幂等生效的表现。

**症状：文章被锁住，Web 一直显示处理中。**

**怎么判断。** 后台任务异常退出，锁文件还在；心跳时间戳不再更新。

**怎么做。** 用「强制重跑」把未发表的任务回退到 `planned`。已 `published` 的任务不会回退。

## 做错了长什么样

**把演练草稿拿去真实确认。**

第 1 天用户按默认演练生成草稿，看到确认单。第 2 天他勾选真实模式点确认，日志显示「流程完成」。第 3 天他去博客园后台，什么都没发布。第 7 天他发现四个平台的状态全是 `manual-required`，但草稿箱里也是空的。

转折点在第 2 天：当时把「确认单能打开」当成了「这个 run 可以真发」。正确的做法是服务端拒绝演练 run 的真实确认，并把 run 模式显示在确认单标题旁边。

**把没有成功信号当成发布成功。**

第 1 周浏览器自动化点了发布按钮，没报错。第 2 周状态写进 `published`，元数据头（frontmatter，文章顶部的 YAML 配置区）也回写了。第 4 周用户发现平台后台根本没有文章。第 8 周他不再信任这个工具的任何状态。

转折点在第 1 周：当时把「按钮点击没有异常」当成了「平台已接收」。正确的做法是要求 `publishedUrlPattern` 或 `publishedTextHint` 至少命中一个，并回读确认。

**素材上传失败还继续发。**

第 1 周文章里有 6 张本地图。第 2 周工具跳过 2MB 以上的图，正文保留了相对路径。第 4 周读者看到断图。第 12 周用户转而手工复制粘贴，不再用工具。

转折点在第 2 周：当时把「不阻塞发布」当成了「对用户友好」。正确的做法是上传失败就停在这些平台，明确告诉用户哪几张图没传上去。

## 数据库、核心与网页端的改动落在七处

| 类别 | 变更 |
| --- | --- |
| 数据库 | `runs` 加 `dry_run`、`confirmed_at`；`tasks` 加 `attempt`、`superseded`、`draft_url` |
| 核心 | `runPipeline` 持久化 dryRun 并支持 force 回退；`confirmRun` 加锁与 CAS；新增 `publishAll()` |
| 适配器 | `BrowserAdapter` 实现 `publish()`、素材上传、封面、外链；`checkAuth()` 实测登录态 |
| 渲染 | `renderMarkdown` 改 AST；`RenderedPayload` 加 `externalLink`，`coverPath` 真正填值 |
| Web API | 新增 `/api/publish`、`/api/doctor`；`/api/confirm` 拒绝演练 run 真发；`/api/platforms` 返回鉴权状态 |
| Web UI | 一键发布、强制重跑、自检面板、凭据清除、真实状态分色 |
| 依赖 | 新增 `remark-stringify` |

## 测试要覆盖六个层次

| 层 | 覆盖点 |
| --- | --- |
| 状态机与 DB | CAS 迁移、dry-run 隔离、confirm 幂等、force 不回退 `published` |
| 编排 | `publishAll()` 用模拟（mock）适配器验证顺序与失败隔离 |
| 适配器 | 模拟（mock）Playwright 页面验证发布按钮、二次确认、素材上传、公众号封面与原文链接、失败即报错 |
| 渲染 | 代码块里的 `$` 不被替换、外链不再是 `#`、`coverPath` 正确 |
| Web/server | 临时 `MDPUB_ROOT` 起服务，测 CSRF、接口字段、异步发布轮询、鉴权状态返回 |
| 人工冒烟 | 五个平台各用真实账号跑一篇测试草稿，记录选择器是否命中；不进 CI |

[待验证] 真实账号端到端发表尚未执行。实施完成后需要用户本人用自有账号逐个平台验证。

## 证据不足之处

- [待验证] 四平台发布按钮、确认弹窗、上传控件的具体选择器，当前只能按现有草稿选择器规律推导，必须靠 `doctor` 面板和真实账号校准。
- [待验证] 公众号后台自动发表是否触发风控、是否违反平台规则，没有官方确认；用户已确认接受这个风险。
- [待验证] 各平台图片大小与格式限制没有官方数据，2MB 沿用项目现有阈值，不代表平台真实上限。
- [分析判断] 「CAS + 文章锁能阻止重复发表」基于当前单进程 SQLite（嵌入式数据库）架构推导；多实例部署不在本项目范围内。

## 交付按五步走，验收看五个信号

1. 状态机与 DB：迁移、CAS、锁心跳、dry-run 隔离。
2. 适配器：自动发表、凭据校验、素材上传、封面与外链。
3. 渲染：AST 公式、外链、封面路径。
4. Web 与 API：一键发布、轮询、自检面板、结果分色。
5. 测试：按上表补齐，跑全量 `pnpm typecheck` / `pnpm test` / `pnpm build`。

验收标准：同一篇文章点两次一键发布，平台侧只出现一篇；演练 run 无法真实确认；失败平台的状态与平台后台一致；`pnpm test` 全绿；五个平台人工冒烟各有记录。
