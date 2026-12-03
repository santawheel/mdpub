# Changelog

## 0.3.0（2026-12-03）

移除博客园平台，只保留掘金 / CSDN / 知乎 / 微信公众号四家浏览器会话平台。

### 移除
- 删除 `cnblogs` 适配器（MetaWeblog XML-RPC）、登录引导抓取逻辑与 `xmlrpc` 依赖；`PlatformId` 收窄为四平台。
- Web / CLI 登录提示、凭据表单、确认单文案同步移除博客园入口。

### 修复
- 浏览器适配器正文注入改为逐选择器短超时点击 + `insertText` 兜底：掘金 CodeMirror 隐藏 textarea 点不动时不再卡死 30 秒；CSDN 标题激活点击降级为 best-effort。

## 0.2.0（2026-11-28）

生产化加固版本，覆盖内容真实性、数据安全、状态诚实性与工程化。

### 内容真实性
- KaTeX / Mermaid 改为本机 Chrome 无头**真实渲染 PNG**，失败即拒绝发布，不再使用 1×1 占位图。
- dry-run 改为零网络副作用：跳过平台查重与素材上传，改用本地 data URI 内联预览。
- MetaWeblog 调用加 15 秒超时与幂等请求退避重试；博客园查重改为精确解析 XML 标题。

### 安全与状态
- 凭据加密主密钥优先存入系统钥匙串（macOS Keychain / Linux secret-tool），旧凭据无感迁移。
- 素材 URL 缓存增加 30 天有效期，过期强制重传，避免永久使用失效图床链接。
- 状态机迁移表在数据库层强制校验，杜绝跳跃迁移；文章级文件锁防止并发重复建草稿。

### 可信流程
- 新增确认单预览：Web 弹窗 / `mdpub preview` / MCP `mdpub_preview`，发表前核对每平台正文快照。
- Web 新增运行历史，刷新页面后可恢复 runId 继续确认。
- `doctor --deep` 用已保存登录态只读打开编辑器，逐项验证选择器并输出报告；选择器支持 `config/adapters.json` 外置覆盖。

### 工程化
- 新增 GitHub Actions（Node 22 / 24 双版本：版本一致性、lint、typecheck、测试、构建）。
- 新增零依赖 lint 与版本一致性检查脚本。
- Web 增加 CSRF token 与 Origin 校验，阻止本机其他网页静调发布接口。
- 凭据字段定义统一（浏览器平台统一使用 `storageState`），版本集中到 `src/version.ts`。

## 0.1.0
- 主干链路、博客园 MetaWeblog 适配器、本机 Web / CLI / MCP 三入口。
- 五平台适配器注册、浏览器引导登录、两阶段发布与状态诚实性修复。
