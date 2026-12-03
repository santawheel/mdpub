import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseArticle, articleHash } from '../core/frontmatter.js';
import { resolveArticlePath, ARTICLES_DIR } from '../core/paths.js';
import { runPipeline, makeRunId } from '../core/pipeline.js';
import { publishAll } from '../core/publish.js';
import { confirmRun } from '../core/confirm.js';
import { loadManifest, manifestToViewModel } from '../core/manifest.js';
import { createRun, getRun, getTasks, updateRunStatus, forceFailTask } from '../store/db.js';
import { getAdapter, implementedPlatforms } from '../adapters/index.js';
import { setCredential, clearCredential, hasCredential, getCredentialStatus } from '../auth/credentials.js';
import { guideLogin, getLoginHint, type LoginStatus } from '../auth/browser-login.js';
import { ALL_PLATFORMS, type PlatformId } from '../core/types.js';
import { renderPreviewHtml } from '../core/render.js';
import { renderPage } from './page.js';

export async function platformAuthStatus(platform: PlatformId): Promise<{
  authStatus: 'valid' | 'invalid' | 'unknown';
  message: string;
  recovery?: string;
}> {
  const credentialStatus = getCredentialStatus();
  if (credentialStatus.corrupted) {
    return {
      authStatus: 'unknown',
      message: credentialStatus.message ?? '凭据损坏',
      recovery: '请重新登录或清除凭据',
    };
  }
  const adapter = getAdapter(platform);
  if (!adapter) return { authStatus: 'unknown', message: '适配器未实现' };
  if (!adapter.checkAuth) return { authStatus: 'unknown', message: '该平台不支持鉴权检查' };
  const auth = await adapter.checkAuth();
  return {
    authStatus: auth.ok ? 'valid' : 'invalid',
    message: auth.message,
    recovery: auth.recovery,
  };
}

export interface WebServerOptions {
  port: number;
  host?: string;
  /** 闲置多少毫秒后自动退出（0 表示不自动退出） */
  idleTimeout?: number;
  /** 启动后自动打开浏览器 */
  openBrowser?: boolean;
}

interface ApiResult {
  ok: boolean;
  data?: unknown;
  error?: string;
  status?: number;
}

/** 本机 Web 单页服务：只绑回环地址，按需启动，闲置自动退出 */
export class WebServer {
  private server: http.Server | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private activeTasks = 0;
  /** 每次启动生成随机 CSRF token：任意本机网页无法跨域触发真实发布/清凭据 */
  private csrfToken = crypto.randomBytes(24).toString('hex');
  private loginJobs = new Map<string, LoginStatus | { platform: PlatformId; state: 'idle'; message: string }>();

  constructor(private options: WebServerOptions) {}

  private resetIdleTimer(): void {
    if (this.options.idleTimeout === 0) return;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.activeTasks === 0) {
        console.log('闲置超时，自动退出');
        this.close();
      } else {
        this.resetIdleTimer();
      }
    }, this.options.idleTimeout);
  }

  async start(): Promise<void> {
    const host = this.options.host ?? '127.0.0.1';
    this.server = http.createServer((req, res) => this.handle(req, res));

    // 端口被占用时自动向后寻找可用端口，避免直接抛 EADDRINUSE 崩溃
    let port = this.options.port;
    for (let attempt = 0; attempt < 20; attempt++) {
      const result = await new Promise<'ok' | 'busy'>((resolve, reject) => {
        const onError = (e: NodeJS.ErrnoException) => {
          this.server!.off('listening', onListening);
          if (e.code === 'EADDRINUSE') resolve('busy');
          else reject(e);
        };
        const onListening = () => {
          this.server!.off('error', onError);
          resolve('ok');
        };
        this.server!.once('error', onError);
        this.server!.once('listening', onListening);
        this.server!.listen(port, host);
      });
      if (result === 'ok') break;
      if (attempt === 0) console.log(`端口 ${port} 已被占用，正在寻找可用端口…`);
      port++;
    }
    this.options.port = port;

    const url = `http://${host}:${port}`;
    console.log('');
    console.log('  mdpub 发布台已启动');
    console.log(`  ${url}`);
    console.log('  在浏览器打开上面的地址即可使用（若未自动打开，请手动复制）');
    console.log('  服务只监听本机地址，闲置 10 分钟自动退出；按 Ctrl+C 停止');
    console.log('');
    this.resetIdleTimer();

    if (this.options.openBrowser !== false) {
      import('node:child_process').then(({ exec }) => {
        // macOS: open / Linux: xdg-open / Windows: start
        const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
        exec(`${cmd} "${url}"`, (err) => {
          if (err) console.log(`  自动打开浏览器失败，请手动访问 ${url}`);
        });
      });
    }
  }

  close(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.server) {
      this.server.close();
      this.server = null;
    }
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    this.resetIdleTimer();
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);

    if (url.pathname === '/' || url.pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderPage(this.csrfToken));
      return;
    }

    if (url.pathname.startsWith('/api/')) {
      try {
        const result = await this.handleApi(req, url);
        const status = result.status ?? (result.ok ? 200 : (result.error?.startsWith('未知接口') ? 404 : 400));
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(result));
      } catch (e) {
        // API 抛出的异常基本都是输入/文章问题（文件不存在、参数非法、平台未指定等），
        // 统一按 400 返回并带上原始 message，便于前端直接展示可执行提示。
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: (e as Error).message } satisfies ApiResult));
      }
      return;
    }

    res.writeHead(404);
    res.end('Not Found');
  }

  private async handleApi(req: http.IncomingMessage, url: URL): Promise<ApiResult> {
    const pathname = url.pathname;

    // 所有写操作要求同源页面携带的 CSRF token；阻止本机其他网页静调发布接口
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const token = req.headers['x-mdpub-token'];
      const origin = req.headers.origin;
      const host = req.headers.host;
      let sameOrigin = true;
      if (origin) {
        try { sameOrigin = new URL(origin).host === host; } catch { sameOrigin = false; }
      }
      if (token !== this.csrfToken || !sameOrigin) {
        return { ok: false, error: '安全校验失败：请刷新发布台页面后重试', status: 403 };
      }
    }

    // 列出文章（附带 frontmatter 标题与已发布平台，供列表展示发布状态）
    if (pathname === '/api/articles' && req.method === 'GET') {
      const files = fs.readdirSync(ARTICLES_DIR).filter((f) => f.endsWith('.md'));
      return {
        ok: true,
        data: files.map((f) => {
          const full = path.join(ARTICLES_DIR, f);
          const stat = fs.statSync(full);
          let title = f.replace(/\.md$/, '');
          let published: string[] = [];
          try {
            const { article } = parseArticle(full);
            if (article.title) title = article.title;
            published = Object.keys(article.published ?? {});
          } catch { /* frontmatter 解析失败时用文件名兜底 */ }
          return { name: f, path: full, size: stat.size, modifiedAt: stat.mtime.toISOString(), title, published };
        }),
      };
    }

    // 读取文章内容
    if (pathname === '/api/article' && req.method === 'GET') {
      const name = url.searchParams.get('name');
      if (!name) return { ok: false, error: '缺少 name 参数' };
      const full = path.join(ARTICLES_DIR, path.basename(name));
      const content = fs.readFileSync(full, 'utf8');
      let title = name.replace(/\.md$/, '');
      try {
        const parsed = parseArticle(full);
        if (parsed.article.title) title = parsed.article.title;
      } catch { /* frontmatter 解析失败时用文件名兜底 */ }
      return { ok: true, data: { name, content, title } };
    }

    // 保存文章
    if (pathname === '/api/article' && req.method === 'POST') {
      const body = await readJson<{ name?: string; content?: string }>(req);
      if (!body.name || typeof body.name !== 'string') return { ok: false, error: '缺少 name 参数' };
      if (!body.name.endsWith('.md')) return { ok: false, error: '文章名必须以 .md 结尾' };
      if (typeof body.content !== 'string') return { ok: false, error: '缺少 content 参数' };
      const full = path.join(ARTICLES_DIR, path.basename(body.name));
      fs.writeFileSync(full, body.content, 'utf8');
      return { ok: true, data: { name: body.name } };
    }

    // Markdown 预览渲染（前端放入 sandbox iframe 展示）
    if (pathname === '/api/render' && req.method === 'POST') {
      const body = await readJson<{ content?: string }>(req);
      if (typeof body.content !== 'string') return { ok: false, error: '缺少 content 参数' };
      const html = await renderPreviewHtml(stripFrontmatter(body.content));
      return { ok: true, data: { html } };
    }

    // 校验
    if (pathname === '/api/validate' && req.method === 'POST') {
      const body = await readJson<{ name?: string; platforms?: PlatformId[] }>(req);
      if (!body.name || typeof body.name !== 'string') return { ok: false, error: '缺少 name 参数' };
      const { article, warnings } = parseArticle(resolveArticlePath(body.name));
      const validations: Record<string, { errors: string[]; warnings: string[] }> = {};
      for (const p of body.platforms ?? []) {
        const adapter = getAdapter(p);
        validations[p] = adapter
          ? adapter.validate(article)
          : { errors: [], warnings: ['适配器未实现'] };
      }
      return { ok: true, data: { title: article.title, summary: article.summary, tags: article.tags, warnings, validations } };
    }

    // 运行（生成草稿）
    if (pathname === '/api/run' && req.method === 'POST') {
      const body = await readJson<{ name?: string; platforms?: PlatformId[]; dryRun?: boolean; force?: boolean }>(req);
      if (!body.name || typeof body.name !== 'string') return { ok: false, error: '缺少 name 参数' };
      this.activeTasks++;
      try {
        const { article } = parseArticle(resolveArticlePath(body.name));
        const result = await runPipeline(article, {
          platforms: body.platforms ?? [],
          dryRun: body.dryRun ?? true,
          force: body.force ?? false,
        });
        return { ok: true, data: { runId: result.runId, results: result.results, manifest: result.manifest } };
      } finally {
        this.activeTasks--;
      }
    }

    // 运行列表（字段名与 /api/status 统一为 camelCase；附带各平台任务摘要供历史列表展示）
    if (pathname === '/api/runs' && req.method === 'GET') {
      const db = (await import('../store/db.js')).getDb();
      const rows = db.prepare('SELECT * FROM runs ORDER BY created_at DESC LIMIT 50').all() as Record<string, unknown>[];
      return {
        ok: true,
        data: rows.map((r) => ({
          id: r.id,
          articlePath: r.article_path,
          articleHash: r.article_hash,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          status: r.status,
          note: r.note ?? undefined,
          dryRun: !!r.dry_run,
          platforms: getTasks(r.id as string)
            .filter((t) => !t.superseded)
            .map((t) => ({ platform: t.platform, status: t.status })),
        })),
      };
    }

    // 确认单预览：从 manifest 快照还原每个平台将发表的内容
    if (pathname === '/api/preview' && req.method === 'GET') {
      const runId = url.searchParams.get('runId');
      if (!runId) return { ok: false, error: '缺少 runId' };
      const manifest = loadManifest(runId);
      if (!manifest) return { ok: false, error: '该运行的 manifest 不存在' };
      return { ok: true, data: manifestToViewModel(manifest) };
    }

    // 运行状态
    if (pathname === '/api/status' && req.method === 'GET') {
      const runId = url.searchParams.get('runId');
      if (!runId) return { ok: false, error: '缺少 runId' };
      const run = getRun(runId);
      if (!run) return { ok: false, error: '运行不存在' };
      return { ok: true, data: { run, tasks: getTasks(runId) } };
    }

    // 一键发布：先返回 runId，后台真实跑草稿并确认，前端轮询 /api/status
    if (pathname === '/api/publish' && req.method === 'POST') {
      const body = await readJson<{ name?: string; platforms?: PlatformId[]; force?: boolean }>(req);
      if (!body.name || typeof body.name !== 'string') return { ok: false, error: '缺少 name 参数' };
      const platforms = body.platforms ?? [];
      if (platforms.length === 0) return { ok: false, error: '未指定平台' };
      const { article } = parseArticle(resolveArticlePath(body.name));
      const hash = articleHash(article);
      const runId = makeRunId(hash);
      try {
        createRun(runId, article.sourcePath, hash, platforms, false);
      } catch (e) {
        return { ok: false, error: `无法创建运行：${(e as Error).message}` };
      }
      this.activeTasks++;
      void publishAll(article, platforms, { force: body.force ?? false, runId })
        .catch((e) => {
          const message = (e as Error).message || '后台发布失败';
          updateRunStatus(runId, 'failed');
          for (const platform of platforms) {
            forceFailTask(runId, platform, message);
          }
          console.error(`[mdpub] 一键发布失败 ${runId}：${message}`);
        })
        .finally(() => { this.activeTasks--; });
      return { ok: true, data: { runId } };
    }

    // 失败平台重跑：默认取原 run 里 failed/manual-required/skipped 的平台，
    // 生成新 run（保持原 run 的 dryRun 模式，force 跳过状态锁）
    if (pathname === '/api/retry' && req.method === 'POST') {
      const body = await readJson<{ runId?: string; platforms?: PlatformId[] }>(req);
      const run = getRun(body.runId ?? '');
      if (!run) return { ok: false, error: '运行不存在' };
      const tasks = getTasks(run.id).filter((t) => !t.superseded);
      const failed = tasks
        .filter((t) => t.status === 'failed' || t.status === 'manual-required' || t.status === 'skipped')
        .map((t) => t.platform);
      const targets = (body.platforms?.length ? body.platforms : failed)
        .filter((p) => implementedPlatforms().includes(p));
      if (!targets.length) {
        return { ok: false, error: `没有可重跑的平台${failed.length ? `（此前失败：${failed.join(', ')}）` : ''}` };
      }
      this.activeTasks++;
      try {
        let article;
        try {
          article = parseArticle(run.articlePath).article;
        } catch {
          article = parseArticle(resolveArticlePath(path.basename(run.articlePath))).article;
        }
        const result = await runPipeline(article, { platforms: targets, dryRun: run.dryRun, force: true });
        return { ok: true, data: { runId: result.runId, results: result.results } };
      } finally {
        this.activeTasks--;
      }
    }

    // 自检：各平台选择器命中与鉴权状态
    if (pathname === '/api/doctor' && req.method === 'POST') {
      const body = await readJson<{ platforms?: PlatformId[] }>(req);
      const targets = body.platforms?.length ? body.platforms : ALL_PLATFORMS;
      const data = [];
      for (const p of targets) {
        const adapter = getAdapter(p);
        const auth = await platformAuthStatus(p);
        const selfCheck = (adapter as unknown as {
          selfCheck?: () => Promise<{ ok: boolean; url: string; matched: Record<string, string[]>; missing: string[] }>;
        }).selfCheck;
        const check = selfCheck
          ? await selfCheck.call(adapter)
          : { ok: false, url: '', matched: {}, missing: ['适配器不支持自检'] };
        data.push({
          platform: p,
          ok: check.ok && auth.authStatus === 'valid',
          url: check.url,
          matched: check.matched,
          missing: check.missing,
          authStatus: auth.authStatus,
          message: auth.message,
          recovery: auth.recovery,
        });
      }
      return { ok: true, data };
    }

    // 确认发布（两阶段）：与 CLI / MCP 共用 core 实现
    if (pathname === '/api/confirm' && req.method === 'POST') {
      const body = await readJson<{ runId?: string; platforms?: PlatformId[]; dryRun?: boolean }>(req);
      const run = getRun(body.runId ?? '');
      if (run?.dryRun && body.dryRun === false) {
        return {
          ok: false,
          error: '演练运行不能真实确认，请用真实模式重新生成草稿',
          status: 400,
        };
      }
      this.activeTasks++;
      try {
        const result = await confirmRun(body.runId ?? '', body.platforms ?? [], body.dryRun !== false);
        return { ok: result.ok, data: result.results, error: result.error };
      } finally {
        this.activeTasks--;
      }
    }

    // 平台列表与鉴权状态：各平台并行实测（逐个串行会让页面空等 20s+）
    if (pathname === '/api/platforms' && req.method === 'GET') {
      const implemented = implementedPlatforms();
      const auths = await Promise.all(ALL_PLATFORMS.map((p) => platformAuthStatus(p)));
      return {
        ok: true,
        data: ALL_PLATFORMS.map((p, i) => {
          const adapter = getAdapter(p);
          return {
            id: p,
            implemented: implemented.includes(p),
            version: adapter?.version,
            hasCredential: hasCredential(p),
            capabilities: adapter?.capabilities,
            authStatus: auths[i].authStatus,
            message: auths[i].message,
            recovery: auths[i].recovery,
          };
        }),
      };
    }

    // 设置凭据（手动兜底）
    if (pathname === '/api/credential' && req.method === 'POST') {
      const body = await readJson<{ platform: PlatformId; values: Record<string, string> }>(req);
      if (!body.platform || !ALL_PLATFORMS.includes(body.platform)) return { ok: false, error: '未知平台' };
      setCredential(body.platform, body.values ?? {});
      return { ok: true, data: { platform: body.platform } };
    }

    // 清除凭据
    if (pathname === '/api/credential' && req.method === 'DELETE') {
      const body = await readJson<{ platform: PlatformId }>(req);
      if (!body.platform || !ALL_PLATFORMS.includes(body.platform)) return { ok: false, error: '未知平台' };
      clearCredential(body.platform);
      return { ok: true, data: { platform: body.platform } };
    }

    // 平台登录引导提示
    if (pathname === '/api/login/hint' && req.method === 'GET') {
      const platform = url.searchParams.get('platform') as PlatformId;
      if (!ALL_PLATFORMS.includes(platform)) return { ok: false, error: '未知平台' };
      return { ok: true, data: { hint: getLoginHint(platform) } };
    }

    // 启动浏览器引导登录（有头浏览器在本机弹出，用户手动登录）
    if (pathname === '/api/login/start' && req.method === 'POST') {
      const body = await readJson<{ platform: PlatformId }>(req);
      if (!body.platform || !ALL_PLATFORMS.includes(body.platform)) return { ok: false, error: '未知平台' };
      const platform = body.platform;
      if (this.loginJobs.get(platform)?.state === 'waiting' || this.loginJobs.get(platform)?.state === 'starting') {
        return { ok: false, error: `${platform} 的登录引导正在进行中` };
      }
      this.loginJobs.set(platform, { platform, state: 'starting', message: '正在准备…' });
      this.activeTasks++;
      // 后台执行，不阻塞请求；状态写入 loginJobs 供前端轮询
      void guideLogin(platform, (s) => this.loginJobs.set(platform, s)).finally(() => {
        this.activeTasks--;
      });
      return { ok: true, data: { platform } };
    }

    // 轮询登录状态
    if (pathname === '/api/login/status' && req.method === 'GET') {
      const platform = url.searchParams.get('platform') as PlatformId;
      if (!ALL_PLATFORMS.includes(platform)) return { ok: false, error: '未知平台' };
      const job = this.loginJobs.get(platform) ?? { platform, state: 'idle' as const, message: '' };
      return { ok: true, data: job };
    }

    return { ok: false, error: `未知接口：${pathname}` };
  }
}

function readJson<T>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    let data = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        reject(new Error('请求体超过 1MB 限制'));
        req.destroy();
        return;
      }
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}') as T);
      } catch (e) {
        reject(e);
      }
    });
  });
}

/** 去掉 leading frontmatter，仅保留正文供预览渲染 */
function stripFrontmatter(content: string): string {
  const m = content.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  return m ? content.slice(m[0].length) : content;
}
