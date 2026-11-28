/**
 * MCP Server（快捷通道）。
 * 用 JSON-RPC over stdio 暴露与 CLI 同名的工具：validate / doctor / run / confirm / status。
 * 不依赖本机 Web 服务是否运行，直接调用 core。
 */
import readline from 'node:readline';
import { parseArticle } from '../core/frontmatter.js';
import { resolveArticlePath } from '../core/paths.js';
import { runPipeline } from '../core/pipeline.js';
import { confirmRun } from '../core/confirm.js';
import { loadManifest, manifestToViewModel } from '../core/manifest.js';
import { getAdapter, implementedPlatforms } from '../adapters/index.js';
import { getRun, getTasks } from '../store/db.js';
import { ALL_PLATFORMS, type PlatformId } from '../core/types.js';
import { VERSION } from '../version.js';

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: ToolDefinition[] = [
  {
    name: 'mdpub_validate',
    description: '校验文章的 frontmatter 与各平台字段约束',
    inputSchema: {
      type: 'object',
      properties: { file: { type: 'string', description: '文章文件名或路径' } },
      required: ['file'],
    },
  },
  {
    name: 'mdpub_doctor',
    description: '检查各平台登录态与适配器版本',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'mdpub_run',
    description: '把文章渲染并生成五平台草稿（默认 dry-run 演练）',
    inputSchema: {
      type: 'object',
      properties: {
        file: { type: 'string' },
        platforms: { type: 'array', items: { type: 'string' }, description: '平台列表，默认 all' },
        dryRun: { type: 'boolean', default: true },
      },
      required: ['file'],
    },
  },
  {
    name: 'mdpub_confirm',
    description: '确认发布（默认演练；dryRun=false 才真实发表，公众号自动跳过）',
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string' },
        platforms: { type: 'array', items: { type: 'string' }, description: '平台列表，默认 all' },
        dryRun: { type: 'boolean', default: true },
      },
      required: ['runId'],
    },
  },
  {
    name: 'mdpub_preview',
    description: '查看某次运行的确认单：每个平台将发表的标题/摘要/正文快照',
    inputSchema: {
      type: 'object',
      properties: { runId: { type: 'string' } },
      required: ['runId'],
    },
  },
  {
    name: 'mdpub_status',
    description: '查询某次运行的各平台状态与回执',
    inputSchema: {
      type: 'object',
      properties: { runId: { type: 'string' } },
      required: ['runId'],
    },
  },
];

function normalizePlatforms(value: unknown): PlatformId[] {
  if (!Array.isArray(value)) return ALL_PLATFORMS;
  return (value as string[]).filter((p) => ALL_PLATFORMS.includes(p as PlatformId)) as PlatformId[];
}

export async function callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'mdpub_validate': {
      if (!args.file || typeof args.file !== 'string') return { error: '缺少 file 参数' };
      const { article, warnings } = parseArticle(resolveArticlePath(args.file));
      const validations: Record<string, unknown> = {};
      for (const p of ALL_PLATFORMS) {
        const adapter = getAdapter(p);
        validations[p] = adapter ? adapter.validate(article) : { errors: [], warnings: ['适配器未实现'] };
      }
      return { title: article.title, summary: article.summary, warnings, validations };
    }
    case 'mdpub_doctor': {
      const result: Record<string, unknown> = {};
      for (const p of ALL_PLATFORMS) {
        const adapter = getAdapter(p);
        result[p] = adapter
          ? { version: adapter.version, auth: await adapter.checkAuth() }
          : { implemented: false };
      }
      return result;
    }
    case 'mdpub_run': {
      if (!args.file || typeof args.file !== 'string') return { error: '缺少 file 参数' };
      const { article } = parseArticle(resolveArticlePath(args.file));
      const result = await runPipeline(article, {
        platforms: normalizePlatforms(args.platforms),
        dryRun: args.dryRun !== false,
        force: false,
      });
      return { runId: result.runId, results: result.results };
    }
    case 'mdpub_confirm': {
      if (!args.runId || typeof args.runId !== 'string') return { error: '缺少 runId 参数' };
      return confirmRun(args.runId, normalizePlatforms(args.platforms), args.dryRun !== false);
    }
    case 'mdpub_preview': {
      if (!args.runId || typeof args.runId !== 'string') return { error: '缺少 runId 参数' };
      const manifest = loadManifest(args.runId);
      if (!manifest) return { error: '该运行的 manifest 不存在' };
      return manifestToViewModel(manifest);
    }
    case 'mdpub_status': {
      const runId = args.runId as string;
      if (!runId) return { error: '缺少 runId 参数' };
      const run = getRun(runId);
      if (!run) return { error: '运行不存在' };
      return { run, tasks: getTasks(runId) };
    }
    default:
      return { error: `未知工具：${name}` };
  }
}

/** 启动 stdio JSON-RPC 服务 */
export function startMcp(): void {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    let request: { jsonrpc?: string; id?: number; method?: string; params?: Record<string, unknown> };
    try {
      request = JSON.parse(line);
    } catch {
      return;
    }
    const respond = (result: unknown, error?: { code: number; message: string }) => {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: request.id ?? null,
        ...(error ? { error } : { result }),
      }) + '\n');
    };

    try {
      switch (request.method) {
        case 'tools/list':
          respond({ tools: MCP_TOOLS });
          break;
        case 'tools/call': {
          const params = request.params ?? {};
          const result = await callTool(params.name as string, (params.arguments ?? {}) as Record<string, unknown>);
          respond({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] });
          break;
        }
        case 'initialize':
          respond({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'mdpub', version: VERSION } });
          break;
        default:
          respond(null, { code: -32601, message: `未知方法：${request.method}` });
      }
    } catch (e) {
      respond(null, { code: -32000, message: (e as Error).message });
    }
  });
}

// 作为独立进程运行时自动启动
if (process.argv[1] && process.argv[1].includes('mcp')) {
  startMcp();
}

export { implementedPlatforms };
