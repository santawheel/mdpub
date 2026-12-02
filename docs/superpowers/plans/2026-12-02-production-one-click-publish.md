# 生产级一键发布 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 mdpub 从「演练草稿 + 四平台人工发表」改造成「五个平台有真实回执的一键发布工具」，同时让演练、重复确认、素材失败和平台改版都能明确失败并给出恢复动作。

**Architecture:** 状态与锁先在 DB/core 层收口（`dry_run` 持久化、CAS 迁移、confirm 加锁、`publishAll` 编排），再让适配器具备真实发表、凭据实测和素材上传能力，最后把异步任务与自检接到 Web。每个任务单独可测，测试先用 mock 适配器/Playwright 页面钉住接口，人工账号冒烟留在交付阶段。

**Tech Stack:** Node 22.5+ 内置 `node:sqlite`、TypeScript、Playwright-core、KaTeX/Mermaid + 本机 Chrome、unified/remark、tsup、vitest。

**Spec:** `docs/superpowers/specs/2026-12-02-production-one-click-publish-design.md`

## Global Constraints

- Node 版本下限：22.5；引擎声明保持 `>=22.5`。
- 运行时依赖只新增 `remark-stringify`；不引入浏览器内核下载，继续使用本机 Chrome。
- 不做验证码绕过、不做风控绕过、不做互动自动化；遇到验证页面一律 `failed` 并提示人工处理。
- 公众号通过管理员后台会话自动发表是 best-effort；仍不得伪造 `published`，回读失败就降级。
- `published` 只能由「平台明确成功信号 + 回读成功」产生；`manual-required` 必须对应真实存在的草稿。
- Web 只绑 `127.0.0.1`；所有写接口保留 CSRF token 与同源校验。
- 默认 dry-run；`run.dry_run=true` 的 run 永不真实确认。
- 已 `published` 的任务永不被 force 回退。
- 30 分钟锁过期阈值（`STALE_MS`）不变，但长任务要有心跳。
- 2MB 素材阈值不变，但不再静默跳过：真实模式阻断，演练模式给出警告。
- 状态字面量沿用 `planned / rendering / drafted / awaiting_confirm / publishing / verifying / published / manual-required / failed / skipped`。

## Review Focus

- 演练 run 被勾选真实模式确认：必须服务端拒绝，Web 同时禁用真实模式；测试在 Task 3 和 Task 9。
- 同一 run 重复点确认：第二次不得调用任何平台接口；测试在 Task 3。
- 图片或公式上传失败：对应平台必须 `failed`，正文不得出现本地相对路径；测试在 Task 7。
- 代码块里出现 `$`：不得被当成公式替换；测试在 Task 8。
- 平台改版导致发布/上传选择器缺失：`doctor` 必须报出缺失项，发布必须明确失败而非假装成功；测试在 Task 5 和 Task 6。

---

### Task 0: 固化现有 UI 升级基线

**Files:**
- Modify: `src/web/page.ts`

**Interfaces:**
- Consumes: 无
- Produces: 已通过类型检查和构建的单页基线，后续 Web 任务在此基础上接线

- [ ] **Step 1: 验证当前 UI 改动可编译**

Run: `cd /Users/workspace/ai_workspace/mdpub && NODE_OPTIONS= pnpm typecheck && NODE_OPTIONS= pnpm build`
Expected: 两条命令退出码 0。

- [ ] **Step 2: 提交基线**

```bash
git add src/web/page.ts
git commit -m "feat: 升级本机发布台界面与交互"
```

---

### Task 1: 数据模型与 CAS 迁移

**Files:**
- Modify: `src/core/types.ts`
- Modify: `src/store/db.ts`
- Test: `tests/smoke/db-schema.test.ts`（新建）

**Interfaces:**
- Consumes: 现有 `TaskStatus`、`RunRecord`、`TaskRecord`
- Produces:
  - `RunRecord.dryRun: boolean`、`RunRecord.confirmedAt?: string`
  - `TaskRecord.attempt: number`、`TaskRecord.superseded: boolean`、`TaskRecord.draftUrl?: string`
  - `DraftRef.url?: string`
  - `TaskUpdate` 增加 `draftUrl?: string`、`attempt?: number`、`superseded?: boolean`
  - `createRun(runId: string, articlePath: string, articleHash: string, platforms: PlatformId[], dryRun: boolean): void`
  - `transitionTask(runId: string, platform: PlatformId, from: TaskStatus, to: TaskStatus, fields?: TaskUpdate): boolean`
  - `getActiveTasksByArticle(articlePath: string): TaskRecord[]`

- [ ] **Step 1: 写失败测试**

```ts
it('旧库缺列时自动补齐默认值', () => {
  // 建一个只有旧列的临时 runs/tasks 表，调用 getDb() 后断言新列存在且 dry_run=0
});

it('transitionTask 只在状态匹配时更新', () => {
  createRun('r1', '/a.md', 'h', ['cnblogs'], true);
  expect(transitionTask('r1', 'cnblogs', 'planned', 'rendering')).toBe(true);
  expect(transitionTask('r1', 'cnblogs', 'planned', 'drafted')).toBe(false);
});

it('getActiveTasksByArticle 按文章路径找出未完结任务', () => {
  // 建两个 run：一个 /a.md 处于 awaiting_confirm，一个 /b.md 处于 published
  // 断言只返回 /a.md 的任务
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/db-schema.test.ts`
Expected: FAIL，提示函数或字段不存在。

- [ ] **Step 3: 实现迁移与函数**

在 `src/store/db.ts` 加条件 `ALTER TABLE`（先 `PRAGMA table_info` 判断列是否存在），把 `dry_run` 默认 0、`confirmed_at` 默认 NULL、`attempt` 默认 0、`superseded` 默认 0、`draft_url` 默认 NULL 补进旧库。`transitionTask` 用 `UPDATE ... WHERE run_id=? AND platform=? AND status=?` 并返回 `changes > 0`。`getActiveTasksByArticle` 联表 `runs`，筛 `article_path=?` 且状态在 `drafted/awaiting_confirm/publishing`。

- [ ] **Step 4: 运行测试确认通过**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/db-schema.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/core/types.ts src/store/db.ts tests/smoke/db-schema.test.ts
git commit -m "feat: 持久化 run 模式并加入 CAS 状态迁移"
```

---

### Task 2: runPipeline 使用真实锁定状态与 force

**Files:**
- Modify: `src/core/pipeline.ts`
- Test: `tests/smoke/pipeline-force.test.ts`（新建）

**Interfaces:**
- Consumes: `createRun(..., dryRun)`、`getActiveTasksByArticle`、`transitionTask`
- Produces: `runPipeline(article: Article, options: RunOptions): Promise<RunResult>` 签名不变，但 `dryRun` 写入 run，force 跨 run 生效

- [ ] **Step 1: 写失败测试**

```ts
it('非 force 时跳过同一文章已锁定的平台', async () => {
  // 先建 /a.md 的 awaiting_confirm 任务，再 runPipeline(force:false, platforms:['cnblogs'])
  // 断言 results.cnblogs.status 不是 drafted/awaiting_confirm
});

it('force 时把旧任务标记 superseded 并继续', async () => {
  // 同上但 force:true，断言 getActiveTasksByArticle('/a.md') 里旧任务 superseded=true
});

it('dryRun 写入 run 记录', async () => {
  // runPipeline(..., dryRun:true) 后 getRun(runId).dryRun === true
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/pipeline-force.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现**

把 `createRun(runId, article.sourcePath, hash, options.platforms, options.dryRun)`。替换现有「新 run 的 task 锁定检查」为 `getActiveTasksByArticle(article.sourcePath)`：无 force 且命中锁定平台则跳过；force 时对这些任务写 `superseded:true` 并更新状态为 `failed`（错误写「被 force 重跑取代」）。平台状态更新尽量走 `transitionTask`，保留 `updateTask` 给非状态字段。

- [ ] **Step 4: 运行测试确认通过**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/pipeline-force.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/core/pipeline.ts tests/smoke/pipeline-force.test.ts
git commit -m "fix: 让 force 真正处理跨 run 锁定任务"
```

---

### Task 3: confirm 幂等、加锁与结果诚实

**Files:**
- Modify: `src/core/confirm.ts`
- Modify: `src/core/types.ts`（`ConfirmResult`）
- Modify: `src/core/lock.ts`
- Test: `tests/smoke/confirm-idempotency.test.ts`（新建）

**Interfaces:**
- Consumes: `withArticleLock`、`transitionTask`、`getRun`
- Produces:
  - `ConfirmResult.summary: { published: number; manualRequired: number; failed: number; skipped: number; dryrun: number }`
  - `ConfirmResult.allSucceeded: boolean`
  - `confirmRun(runId, platforms, dryRun)` 拒绝演练 run 的真实确认

- [ ] **Step 1: 写失败测试**

```ts
it('拒绝演练 run 的真实确认', async () => {
  const r = await confirmRun('dry-run-id', ['cnblogs'], false);
  expect(r.ok).toBe(false);
  expect(r.error).toContain('演练');
});

it('重复确认只调用一次 adapter.publish', async () => {
  // mock getAdapter，publish 计数
  await confirmRun('r1', ['cnblogs'], false);
  await confirmRun('r1', ['cnblogs'], false);
  expect(publishCalls).toBe(1);
});

it('全部失败时 allSucceeded 为 false', async () => {
  // mock publish 抛错，断言 summary.failed === 1 且 allSucceeded === false
});

it('长任务期间心跳刷新锁时间戳', async () => {
  // 模拟超过 30 分钟的时间推进，断言锁未被判为 stale
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/confirm-idempotency.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现**

把函数体包进 `withArticleLock(run.articlePath, ...)`。`lock.ts` 在持锁期间每 60 秒刷新一次锁文件时间戳，避免 30 分钟过期误判。前置校验 `getRun(runId).dryRun && !dryRun` 时返回错误。`published` 或 `manual-required` 的任务直接返回已存回执，不调用 adapter。状态迁移用 `transitionTask`。移除 `platform === 'wechat'` 的硬编码跳过，交给 adapter。返回时计算 `summary` 与 `allSucceeded`；`ok` 仍只表示请求执行完成。

- [ ] **Step 4: 运行测试确认通过**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/confirm-idempotency.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/core/confirm.ts src/core/types.ts src/core/lock.ts tests/smoke/confirm-idempotency.test.ts
git commit -m "feat: confirm 加锁、幂等并拒绝演练 run 真发"
```

---

### Task 4: publishAll 编排

**Files:**
- Create: `src/core/publish.ts`
- Test: `tests/smoke/publish-all.test.ts`（新建）

**Interfaces:**
- Consumes: `runPipeline`、`confirmRun`
- Produces:
  - `publishAll(article: Article, platforms: PlatformId[], options: { force?: boolean }): Promise<{ runId: string; results: ConfirmResult['results']; summary: ConfirmResult['summary']; allSucceeded: boolean }>`

- [ ] **Step 1: 写失败测试**

```ts
it('先 runPipeline 再 confirmRun，且 confirm 用 dryRun=false', async () => {
  // vi.mock 两个函数，断言调用顺序和参数
});

it('runPipeline 失败时不调用 confirmRun', async () => {
  // runPipeline mock 抛错，断言 confirmRun 未调用
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/publish-all.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现**

`publishAll` 顺序调用 `runPipeline(article, { platforms, dryRun: false, force: options.force ?? false })` 与 `confirmRun(result.runId, platforms, false)`，原样返回 runId、results、summary、allSucceeded。不在这里重复加锁，交给底层两个函数。

- [ ] **Step 4: 运行测试确认通过**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/publish-all.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/core/publish.ts tests/smoke/publish-all.test.ts
git commit -m "feat: 增加 publishAll 一键发布编排"
```

---

### Task 5: 凭据有效性实测

**Files:**
- Modify: `src/adapters/browser-base.ts`
- Modify: `src/adapters/cnblogs.ts`
- Modify: `src/auth/credentials.ts`
- Modify: `src/web/server.ts`
- Test: `tests/smoke/auth-check.test.ts`（新建）

**Interfaces:**
- Consumes: `getCredential`、`selfCheck`
- Produces:
  - `checkAuth()` 结果含 `validUntil?: number`，5 分钟内复用
  - `getCredentialStatus(platform): { corrupted: boolean; message?: string }`
  - `/api/platforms` 每项含 `authStatus: 'valid'|'invalid'|'unknown'`、`message`、`recovery`

- [ ] **Step 1: 写失败测试**

```ts
it('博客园 checkAuth 传入真实 username 和 token', async () => {
  // mock MetaWeblogClient.call，断言 getUsersBlogs 参数不是空字符串
});

it('浏览器 checkAuth 检测到跳登录页返回失效', async () => {
  // mock 页面 url 为 /login，断言 ok=false 且 recovery 指向 mdpub login
});

it('凭据解密失败返回 corrupted 状态', async () => {
  // mock 损坏的 credentials.enc.json，断言 getCredentialStatus().corrupted === true
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/auth-check.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现**

浏览器 `checkAuth()` 复用 `selfCheck()` 的无头登录检测，成功结果缓存 5 分钟（300000ms）。博客园 `checkAuth()` 用 `getCredential('cnblogs')` 的 `username/token` 调 `getUsersBlogs`。`loadCredentials()` 记录解密失败状态，`getCredentialStatus()` 暴露给 `/api/platforms`。

- [ ] **Step 4: 运行测试确认通过**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/auth-check.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/adapters/browser-base.ts src/adapters/cnblogs.ts src/auth/credentials.ts src/web/server.ts tests/smoke/auth-check.test.ts
git commit -m "feat: 凭据校验从有字段升级到实测可用"
```

---

### Task 6: 浏览器平台自动发表与自检扩展

**Files:**
- Modify: `src/adapters/browser-base.ts`
- Modify: `src/adapters/juejin.ts`
- Modify: `src/adapters/csdn.ts`
- Modify: `src/adapters/zhihu.ts`
- Modify: `src/adapters/wechat.ts`
- Modify: `src/adapters/config-overrides.ts`
- Test: `tests/smoke/browser-publish.test.ts`（新建）

**Interfaces:**
- Consumes: `BrowserAdapterConfig`、`firstLocator`、Playwright-core
- Produces:
  - `BrowserAdapterConfig` 新增 `publishSelectors`、`confirmSelectors?`、`publishedUrlPattern`、`publishedTextHint?`、`draftUrlPattern`
  - `createDraft()` 返回 `DraftRef.url`
  - `publish(draftRef)` 实现真实发表
  - `selfCheck()` 报告发布按钮与确认弹窗选择器命中情况

- [ ] **Step 1: 写失败测试**

```ts
it('命中发布成功信号时返回 published', async () => {
  // mock page.url() 匹配 publishedUrlPattern，断言 publish().status === 'published'
});

it('未命中成功信号时返回 manual-required 并说明原因', async () => {
  // mock 页面无成功信号，断言 status === 'manual-required' 且 message 含「未捕获」
});

it('跳登录页时返回 failed 且给出 recovery', async () => {
  // mock url 为 /login，断言 status === 'failed'
});

it('公众号点击二次确认弹窗', async () => {
  // mock WechatAdapter，断言 confirmSelectors 被调用
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/browser-publish.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现**

`publish()` 用 `storageState` 重新打开 `draftRef.url`，点 `publishSelectors`，如有 `confirmSelectors` 再点确认，然后检查 `publishedUrlPattern` 或 `publishedTextHint`。命中才返回 `published`；跳登录或出现验证码/风控页面返回 `failed`；其余返回 `manual-required`。`verify()` 用同一会话回读发布页标题或状态，回读不了不标 `published`。`createDraft()` 从保存后 URL 提取真实地址写进 `DraftRef.url`，公众号同时用 `payload.externalLink` 填「阅读原文」，用 `coverInputSelectors` 上传 `payload.coverPath`。四平台配置文件补 `publishSelectors` 与 `published*`，具体值标 `[待验证]`，由 `doctor` 校准。`config-overrides.ts` 支持新字符串字段转 RegExp。

- [ ] **Step 4: 运行测试确认通过**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/browser-publish.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/adapters/ tests/smoke/browser-publish.test.ts
git commit -m "feat: 浏览器平台实现自动发表与发布选择器自检"
```

---

### Task 7: 素材上传失败即阻断

**Files:**
- Modify: `src/adapters/browser-base.ts`
- Modify: `src/adapters/cnblogs.ts`
- Modify: `src/assets/prerender.ts`
- Modify: `src/core/pipeline.ts`
- Test: `tests/smoke/assets-upload.test.ts`（新建）

**Interfaces:**
- Consumes: `Asset`、`setInputFiles`、`resolveAssetUrls`
- Produces:
  - `findOversizedAssets(assets: Asset[]): Asset[]`
  - `uploadAssets()` 失败时抛错，不再返回空映射
  - `pipeline` 在真实模式遇到超大素材时抛错

- [ ] **Step 1: 写失败测试**

```ts
it('上传控件未命中时 uploadAssets 抛错', async () => {
  // mock page 无 uploadInputSelectors，断言 rejects.toThrow(/上传/)
});

it('博客园单个素材上传失败时抛出汇总错误', async () => {
  // mock newMediaObject 抛错，断言错误含素材 hash
});

it('findOversizedAssets 找出大于 2MB 的素材', async () => {
  // 构造 2MB+ buffer，断言返回该资产
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/assets-upload.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现**

浏览器 `uploadAssets()` 用 `uploadInputSelectors` 找上传控件、`setInputFiles` 上传本地 PNG，等待响应捕获 URL；任一失败抛错。博客园收集失败项后抛汇总错误。`prerender.ts` 新增 `findOversizedAssets()`；`pipeline` 在 `!options.dryRun` 时若非空则抛错，在 dry-run 时写警告日志。

- [ ] **Step 4: 运行测试确认通过**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/assets-upload.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/adapters/ src/assets/prerender.ts src/core/pipeline.ts tests/smoke/assets-upload.test.ts
git commit -m "feat: 素材上传失败阻断发布"
```

---

### Task 8: AST 渲染、外链与封面

**Files:**
- Modify: `src/core/render.ts`
- Modify: `src/core/types.ts`
- Modify: `package.json`
- Test: `tests/smoke/render-ast.test.ts`（新建）

**Interfaces:**
- Consumes: `Article`、`assetUrls`、`assetHashMap`
- Produces:
  - `RenderedPayload.externalLink?: string`
  - `buildPayload()` 填 `coverPath` 与 `externalLink`
  - `renderMarkdown()` 基于 unified AST

- [ ] **Step 1: 写失败测试**

```ts
it('代码块里的美元符号不被替换成公式', async () => {
  const md = renderMarkdown(article('```js\nconst x = "$1";\n```'), {}, new Map());
  expect(md).toContain('$1');
});

it('公众号外链写入 externalLink，正文只保留文字', async () => {
  const p = await buildPayload(article('[文档](https://example.com)'), 'wechat', { markdown: false, externalLinkOutsideBody: true }, {}, new Map(), []);
  expect(p.externalLink).toBe('https://example.com');
  expect(p.body).not.toContain('#');
});

it('coverPath 从 article.cover 解析为绝对路径', async () => {
  // 断言 buildPayload 返回的 coverPath 以 / 开头
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/render-ast.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现**

`pnpm add remark-stringify`。`renderMarkdown` 改用 unified + `remark-stringify`，只在 `text` 节点替换公式。`buildPayload` 把原文链接收集到 `externalLink` 并把节点文字保留，不再写 `url='#'`；`coverPath` 用 `path.resolve(article.sourcePath, '..', article.cover)`。

- [ ] **Step 4: 运行测试确认通过**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/render-ast.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add package.json pnpm-lock.yaml src/core/render.ts src/core/types.ts tests/smoke/render-ast.test.ts
git commit -m "feat: 渲染改用 AST 并补齐外链与封面"
```

---

### Task 9: Web API 异步发布与自检

**Files:**
- Modify: `src/web/server.ts`
- Test: `tests/smoke/web-api.test.ts`（新建）

**Interfaces:**
- Consumes: `publishAll`、各适配器 `selfCheck`、`confirmRun`
- Produces:
  - `POST /api/publish { name, platforms, force? } -> { runId }`
  - `POST /api/doctor { platforms? } -> { data: Array<{platform, ok, matched, missing, authStatus}> }`
  - `/api/confirm` 对 `dry_run=true` 的 run + `dryRun=false` 请求返回 400
  - `/api/platforms` 每项含 `authStatus/message/recovery`
  - `readJson()` 限制 1MB 请求体

- [ ] **Step 1: 写失败测试**

```ts
it('publish 返回 runId 并后台执行', async () => {
  // 起临时 WebServer，POST /api/publish，断言返回 runId 且随后 getRun 存在
});

it('doctor 返回选择器命中与鉴权状态', async () => {
  // mock selfCheck，断言响应结构
});

it('confirm 拒绝演练 run 的真实模式', async () => {
  // 建 dry run，POST /api/confirm dryRun:false，断言状态 400
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/web-api.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现**

新增两个接口；`/api/publish` 用 `void publishAll(...)` 后台执行并把 `activeTasks` 正确加减；`/api/doctor` 遍历适配器 `selfCheck()`。`readJson()` 累计超过 1MB 就 reject。保留 CSRF 与同源校验。

- [ ] **Step 4: 运行测试确认通过**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/web-api.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/web/server.ts tests/smoke/web-api.test.ts
git commit -m "feat: Web 增加异步发布与自检接口"
```

---

### Task 10: Web UI 接线与真实状态展示

**Files:**
- Modify: `src/web/page.ts`
- Test: `tests/smoke/page-structure.test.ts`（新建）

**Interfaces:**
- Consumes: `/api/publish`、`/api/doctor`、`summary`、`authStatus`
- Produces: 新按钮 `btn-publish-all`、`btn-force`、`btn-doctor`；清除凭据按钮 `cred-clear`；run 模式徽标 `run-mode`

- [ ] **Step 1: 写失败测试**

```ts
it('页面包含一键发布、强制重跑、自检与模式徽标', () => {
  const html = renderPage('token');
  for (const id of ['btn-publish-all', 'btn-force', 'btn-doctor', 'cred-clear', 'run-mode']) {
    expect(html).toContain('id="' + id + '"');
  }
  const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  expect(new Set(ids).size).toBe(ids.length);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/page-structure.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现**

加「一键发布」主按钮调用 `/api/publish` 并轮询 `/api/status`；演练 run 禁用真实模式并显示模式徽标；锁定状态显示「强制重跑」；侧栏加自检面板展示 `matched/missing/authStatus`；凭据行加清除按钮；结果区按 `summary` 与逐平台状态分色显示。

- [ ] **Step 4: 运行测试确认通过**

Run: `NODE_OPTIONS= pnpm exec vitest run tests/smoke/page-structure.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/web/page.ts tests/smoke/page-structure.test.ts
git commit -m "feat: Web 接线一键发布、自检与真实状态"
```

---

### Task 11: 全量回归与文档收口

**Files:**
- Modify: `README.md`
- Test: 全量测试与构建

**Interfaces:**
- Consumes: 前 10 个任务的全部产出
- Produces: 可交付分支与更新后的能力矩阵

- [ ] **Step 1: 跑全量检查**

Run: `NODE_OPTIONS= pnpm typecheck && NODE_OPTIONS= pnpm test && NODE_OPTIONS= pnpm build && NODE_OPTIONS= pnpm check:version`
Expected: 四条命令退出码 0，测试数不少于原有 39 项加新增测试。

- [ ] **Step 2: 更新 README**

把能力矩阵改为「博客园 API 真发；掘金/CSDN/知乎/公众号后台会话自动发表，失败即明确报错」；补充「一键发布」「强制重跑」「自检」入口；保留不做验证码/风控绕过的边界说明。

- [ ] **Step 3: 提交**

```bash
git add README.md
git commit -m "docs: 更新生产级发布能力与边界"
```
