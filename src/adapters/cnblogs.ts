import type {
  Adapter, Article, Capabilities, ValidationResult, AuthResult,
  ExistingRef, Asset, DraftRef, PublishResult, VerifyResult, RenderedPayload,
} from '../core/types.js';
import { getCredential } from '../auth/credentials.js';

/** MetaWeblog XML-RPC 客户端（用 fetch 直接发 XML，避免额外依赖） */
class MetaWeblogClient {
  constructor(private endpoint: string) {}

  private buildXml(method: string, params: unknown[]): string {
    const paramXml = params.map((p) => `<param><value>${toXmlValue(p)}</value></param>`).join('');
    return `<?xml version="1.0"?><methodCall><methodName>${method}</methodName><params>${paramXml}</params></methodCall>`;
  }

  async call<T>(method: string, params: unknown[]): Promise<T> {
    const body = this.buildXml(method, params);
    // 只有幂等调用才重试；newPost/editPost 重试可能造成重复草稿
    const idempotent = /^(blogger\.getUsersBlogs|metaWeblog\.get(Post|RecentPosts)|metaWeblog\.newMediaObject)$/.test(method);
    const attempts = idempotent ? 3 : 1;
    let lastErr: Error | undefined;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(this.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/xml' },
          body,
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const xml = await res.text();
        if (xml.includes('<fault>')) {
          const msg = xml.match(/<string>([\s\S]*?)<\/string>/)?.[1] ?? 'MetaWeblog 调用失败';
          throw new Error(`${method}: ${msg}`);
        }
        return parseValue<T>(xml);
      } catch (e) {
        lastErr = e as Error;
        // 业务 fault（鉴权/参数错误）重试无意义
        if (lastErr.message.includes('MetaWeblog 调用失败')) break;
        if (attempt < attempts - 1) {
          await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
        }
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error(`${method} 调用失败（已重试 ${attempts} 次）：${lastErr?.message ?? '未知错误'}`);
  }
}

function toXmlValue(value: unknown): string {
  if (value === null || value === undefined) return '<nil/>';
  if (typeof value === 'boolean') return `<boolean>${value ? 1 : 0}</boolean>`;
  if (typeof value === 'number') return `<int>${value}</int>`;
  if (typeof value === 'string') {
    return `<string><![CDATA[${value}]]></string>`;
  }
  if (Array.isArray(value)) {
    return `<array><data>${value.map((v) => `<value>${toXmlValue(v)}</value>`).join('')}</data></array>`;
  }
  if (typeof value === 'object') {
    const members = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `<member><name>${k}</name><value>${toXmlValue(v)}</value></member>`)
      .join('');
    return `<struct>${members}</struct>`;
  }
  return `<string>${String(value)}</string>`;
}

/** 极简 XML-RPC value 解析：够用即可（string/int/struct/array） */
function parseValue<T>(xml: string): T {
  const match = xml.match(/<methodResponse>[\s\S]*?<value>([\s\S]*?)<\/value>[\s\S]*?<\/methodResponse>/);
  if (!match) return undefined as T;
  const raw = match[1];
  const stringVal = raw.match(/<string>([\s\S]*?)<\/string>/)?.[1]
    ?? raw.match(/<!\[CDATA\[([\s\S]*?)\]\]>/)?.[1];
  if (stringVal !== undefined) return stringVal as T;
  const intVal = raw.match(/<(?:int|integer)>(-?\d+)<\/(?:int|integer)>/)?.[1];
  if (intVal !== undefined) return Number(intVal) as T;
  const booleanVal = raw.match(/<boolean>(\d)<\/boolean>/)?.[1];
  if (booleanVal !== undefined) return (booleanVal === '1') as T;
  // 复杂类型（struct/array）返回原始 XML 片段，调用方按需解析
  return raw as T;
}

export class CnblogsAdapter implements Adapter {
  readonly id = 'cnblogs' as const;
  readonly version = '1.0.0';

  readonly capabilities: Capabilities = {
    markdown: false, // 由渲染层预处理为 HTML 后提交，避免博客园 Markdown 方言差异
    math: false,
    mermaid: false,
    footnotes: false,
    taskList: true,
    authType: 'token',
    coverRatio: null,
    maxTitle: 100,
    maxSummary: 200,
    minSummary: 0,
    maxBody: 1_000_000,
    externalLinkOutsideBody: false,
  };

  private client(): MetaWeblogClient | null {
    const cred = getCredential('cnblogs');
    if (!cred?.blogName || !cred?.username || !cred?.token) return null;
    return new MetaWeblogClient(`https://rpc.cnblogs.com/metaweblog/${cred.blogName}`);
  }

  validate(article: Article): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (article.title.length > this.capabilities.maxTitle) errors.push(`标题超过 ${this.capabilities.maxTitle} 字`);
    if (article.summary.length > this.capabilities.maxSummary) errors.push(`摘要超过 ${this.capabilities.maxSummary} 字`);
    return { errors, warnings };
  }

  async checkAuth(): Promise<AuthResult> {
    const client = this.client();
    if (!client) {
      return {
        ok: false,
        message: '博客园凭据未配置（需要 blogName / username / token）',
        recovery: 'mdpub login cnblogs --browser（推荐）或 --set key=value',
      };
    }
    try {
      const cred = getCredential('cnblogs')!;
      await client.call('blogger.getUsersBlogs', ['', cred.username, cred.token]);
      return { ok: true, message: '博客园 MetaWeblog 鉴权有效' };
    } catch (e) {
      return {
        ok: false,
        message: `博客园鉴权失败：${(e as Error).message}`,
        recovery: '请在博客园后台重新生成 MetaWeblog 访问令牌后执行 mdpub login cnblogs --browser',
      };
    }
  }

  async findExisting(article: Article): Promise<ExistingRef | null> {
    const client = this.client();
    if (!client) return null;
    try {
      const cred = getCredential('cnblogs')!;
      const postsXml = await client.call<string>('metaWeblog.getRecentPosts', [
        cred.blogName, cred.username, cred.token, 20,
      ]);
      // 精确解析 XML 中的 title 成员，避免子串匹配误杀
      const hit = extractTitles(postsXml).find((t) => t === article.title.trim());
      return hit ? { id: 'matched', title: hit, matchedBy: 'title' } : null;
    } catch {
      return null; // 查重失败不阻塞发布
    }
  }

  async uploadAssets(assets: Asset[]): Promise<Record<string, string>> {
    const client = this.client();
    if (!client || assets.length === 0) return {};
    const cred = getCredential('cnblogs')!;
    const result: Record<string, string> = {};
    const failures: string[] = [];
    for (const asset of assets) {
      try {
        const fs = await import('node:fs');
        const data = fs.readFileSync(asset.localPath).toString('base64');
        const xml = await client.call<string>('metaWeblog.newMediaObject', [
          cred.blogName, cred.username, cred.token,
          { name: `${asset.hash}.${extOf(asset.mimeType)}`, type: asset.mimeType, bits: data },
        ]);
        const url = xml.match(/<string>([\s\S]*?)<\/string>/)?.[1];
        if (!url) throw new Error('响应中未返回图片 URL');
        result[asset.hash] = url;
      } catch (e) {
        failures.push(`${asset.hash}：${(e as Error).message}`);
      }
    }
    if (failures.length > 0) {
      throw new Error(`博客园素材上传失败：${failures.join('；')}`);
    }
    return result;
  }

  async createDraft(payload: RenderedPayload, assetUrls: Record<string, string>, dryRun: boolean): Promise<DraftRef> {
    if (dryRun) {
      return {
        id: `dryrun-cnblogs-${payload.title.slice(0, 10)}`,
        platform: 'cnblogs',
        dryRun: true,
        note: `dry-run：将提交 ${payload.body.length} 字符 HTML，${Object.keys(assetUrls).length} 个素材`,
      };
    }
    const client = this.client();
    if (!client) throw new Error('博客园凭据未配置');
    const cred = getCredential('cnblogs')!;
    const categories = [payload.overrides.category ?? 'Markdown'];
    const post = {
      title: payload.title,
      description: payload.body,
      categories,
      dateCreated: new Date().toISOString(),
    };
    const id = await client.call<string>('metaWeblog.newPost', [
      cred.blogName, cred.username, cred.token, post, false, // publish=false → 草稿
    ]);
    return { id: String(id), platform: 'cnblogs', dryRun: false };
  }

  async publish(draftRef: DraftRef): Promise<PublishResult> {
    if (draftRef.dryRun) {
      return { id: draftRef.id, platform: 'cnblogs', status: 'dryrun', url: undefined };
    }
    const client = this.client();
    if (!client) throw new Error('博客园凭据未配置');
    const cred = getCredential('cnblogs')!;
    await client.call('metaWeblog.editPost', [
      draftRef.id, cred.username, cred.token, {}, true, // publish=true
    ]);
    return { id: draftRef.id, platform: 'cnblogs', status: 'published' };
  }

  async verify(ref: DraftRef | PublishResult): Promise<VerifyResult> {
    if ('dryRun' in ref && ref.dryRun) {
      return { ok: true, status: 'dryrun', message: 'dry-run 模式跳过回读' };
    }
    const client = this.client();
    if (!client) return { ok: false, status: 'unknown', message: '凭据未配置，无法回读' };
    try {
      const cred = getCredential('cnblogs')!;
      const result = await client.call<string>('metaWeblog.getPost', [
        ref.id, cred.username, cred.token,
      ]);
      return {
        ok: true,
        status: 'published',
        message: '博客园回读成功',
        url: result.match(/<string>(https?:\/\/[^<]+)<\/string>/)?.[1],
      };
    } catch (e) {
      return { ok: false, status: 'unknown', message: `回读失败：${(e as Error).message}` };
    }
  }
}

/** 从 getRecentPosts 的 XML 中精确提取所有 title（纯函数，便于测试） */
export function extractTitles(postsXml: string): string[] {
  const titles: string[] = [];
  const re = /<member>\s*<name>title<\/name>\s*<value>([\s\S]*?)<\/value>\s*<\/member>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(postsXml)) !== null) {
    const raw = m[1];
    const text = raw.match(/<!\[CDATA\[([\s\S]*?)\]\]>/)?.[1]
      ?? raw.match(/<string>([\s\S]*?)<\/string>/)?.[1]
      ?? '';
    const decoded = text
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .trim();
    if (decoded) titles.push(decoded);
  }
  return titles;
}

function extOf(mime: string): string {
  const map: Record<string, string> = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp',
  };
  return map[mime] ?? 'bin';
}
