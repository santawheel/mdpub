import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { parseArticle, articleHash } from '../core/frontmatter.js';
import { resolveArticlePath, ARTICLES_DIR, PROJECT_ROOT } from '../core/paths.js';
import { runPipeline } from '../core/pipeline.js';
import { confirmRun } from '../core/confirm.js';
import { getRun, getTasks } from '../store/db.js';
import { getAdapter, implementedPlatforms } from '../adapters/index.js';
import { setCredential, getCredential } from '../auth/credentials.js';
import { ALL_PLATFORMS, type PlatformId } from '../core/types.js';
import { renderPage } from './page.js';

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
}

/** 本机 Web 单页服务：只绑回环地址，按需启动，闲置自动退出 */
export class WebServer {
  private server: http.Server | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private activeTasks = 0;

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
      res.end(renderPage());
      return;
    }

    if (url.pathname.startsWith('/api/')) {
      try {
        const result = await this.handleApi(req, url);
        const status = result.ok ? 200 : (result.error?.startsWith('未知接口') ? 404 : 400);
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

    // 列出文章
    if (pathname === '/api/articles' && req.method === 'GET') {
      const files = fs.readdirSync(ARTICLES_DIR).filter((f) => f.endsWith('.md'));
      return {
        ok: true,
        data: files.map((f) => {
          const full = path.join(ARTICLES_DIR, f);
          const stat = fs.statSync(full);
          return { name: f, path: full, size: stat.size, modifiedAt: stat.mtime.toISOString() };
        }),
      };
    }

    // 读取文章内容
    if (pathname === '/api/article' && req.method === 'GET') {
      const name = url.searchParams.get('name');
      if (!name) return { ok: false, error: '缺少 name 参数' };
      const full = path.join(ARTICLES_DIR, path.basename(name));
      const content = fs.readFileSync(full, 'utf8');
      return { ok: true, data: { name, content } };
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

    // 运行列表（字段名与 /api/status 统一为 camelCase）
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
        })),
      };
    }

    // 运行状态
    if (pathname === '/api/status' && req.method === 'GET') {
      const runId = url.searchParams.get('runId');
      if (!runId) return { ok: false, error: '缺少 runId' };
      const run = getRun(runId);
      if (!run) return { ok: false, error: '运行不存在' };
      return { ok: true, data: { run, tasks: getTasks(runId) } };
    }

    // 确认发布（两阶段）：与 CLI / MCP 共用 core 实现
    if (pathname === '/api/confirm' && req.method === 'POST') {
      const body = await readJson<{ runId?: string; platforms?: PlatformId[]; dryRun?: boolean }>(req);
      this.activeTasks++;
      try {
        const result = await confirmRun(body.runId ?? '', body.platforms ?? [], body.dryRun !== false);
        return { ok: result.ok, data: result.results, error: result.error };
      } finally {
        this.activeTasks--;
      }
    }

    // 平台列表与鉴权状态
    if (pathname === '/api/platforms' && req.method === 'GET') {
      const platforms = [];
      for (const p of ALL_PLATFORMS) {
        const adapter = getAdapter(p);
        const cred = getCredential(p);
        platforms.push({
          id: p,
          implemented: implementedPlatforms().includes(p),
          version: adapter?.version,
          hasCredential: !!cred,
          capabilities: adapter?.capabilities,
        });
      }
      return { ok: true, data: platforms };
    }

    // 设置凭据
    if (pathname === '/api/credential' && req.method === 'POST') {
      const body = await readJson<{ platform: PlatformId; values: Record<string, string> }>(req);
      setCredential(body.platform, body.values);
      return { ok: true, data: { platform: body.platform } };
    }

    return { ok: false, error: `未知接口：${pathname}` };
  }
}

function readJson<T>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}') as T);
      } catch (e) {
        reject(e);
      }
    });
  });
}
