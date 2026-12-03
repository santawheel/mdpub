/**
 * 浏览器适配器共享基类：掘金/CSDN/知乎等无开放发布 API 的平台，
 * 复用引导登录保存的 storageState，通过 Playwright 操作创作者后台建草稿。
 *
 * 设计原则（与 browser-login 一致）：
 * - 只到草稿，不自动发表：发表是人为决策，尤其涉及粉丝触达/风控。
 * - 选择器集中配置 + 多套 fallback；平台改版后只需改配置。
 * - 页面操作封装为可单测的纯函数；失败信息明确，必要时保留窗口人工兜底。
 * - 不自动过验证码/风控。
 */
import type {
  Adapter, Article, Capabilities, ValidationResult, AuthResult,
  ExistingRef, Asset, DraftRef, PublishResult, VerifyResult, RenderedPayload, PlatformId,
} from '../core/types.js';
import { getCredential } from '../auth/credentials.js';
import { findChromePath } from '../auth/browser-login.js';
import { applyConfigOverrides } from './config-overrides.js';
import { getAuthCache, setAuthCache } from '../auth/auth-cache.js';

type Browser = import('playwright-core').Browser;
type Page = import('playwright-core').Page;

const AUTH_CACHE_MS = 5 * 60 * 1000;

type UploadResponseLike = {
  url: () => string;
  status?: () => number;
  request?: () => { method?: () => string; resourceType?: () => string };
};

export function isUploadResponse(resp: UploadResponseLike, pattern?: RegExp): boolean {
  const req = resp.request?.();
  if ((req?.method?.() ?? '').toUpperCase() !== 'POST') return false;
  if (!['xhr', 'fetch'].includes((req?.resourceType?.() ?? '').toLowerCase())) return false;
  const status = resp.status?.() ?? 200;
  if (status < 200 || status >= 300) return false;
  if (pattern) {
    pattern.lastIndex = 0;
    if (!pattern.test(resp.url())) return false;
  }
  return true;
}

export function parseUploadResponse(body: string): string | undefined {
  const imageUrl = /https?:\/\/[^\s"'<>\\]+\.(?:png|jpe?g|gif|webp|bmp)(?:\?[^\s"'<>]*)?/i;
  const direct = body.trim();
  if (imageUrl.test(direct)) return direct.match(imageUrl)?.[0];
  try {
    const parsed: unknown = JSON.parse(direct);
    const collect = (value: unknown): string | undefined => {
      if (typeof value === 'string') return imageUrl.test(value) ? value.match(imageUrl)?.[0] : undefined;
      if (Array.isArray(value)) {
        for (const item of value) {
          const found = collect(item);
          if (found) return found;
        }
      } else if (value && typeof value === 'object') {
        for (const nested of Object.values(value as Record<string, unknown>)) {
          const found = collect(nested);
          if (found) return found;
        }
      }
      return undefined;
    };
    return collect(parsed);
  } catch {
    return undefined;
  }
}
/** 正文注入策略 */
export type BodyMode = 'markdown' | 'html-clipboard' | 'html-text';

export interface BrowserAdapterConfig {
  platform: PlatformId;
  name: string;
  version: string;
  capabilities: Capabilities;
  /** 新建文章编辑器 URL */
  editorUrl: string;
  /** 标题输入框选择器（按顺序尝试） */
  titleSelectors: string[];
  /** 正文可编辑区选择器 */
  bodySelectors: string[];
  /** 保存草稿按钮选择器 */
  saveSelectors: string[];
  /** 正文注入方式 */
  bodyMode: BodyMode;
  /** 页面就绪标志：这些选择器全部出现才认为编辑器加载完成 */
  readySelectors: string[];
  /** 保存成功的 URL 特征（可选） */
  savedUrlPattern?: RegExp;
  /** 保存成功的页面文本特征（可选） */
  savedTextHint?: string;
  /** 从草稿 URL 提取真实草稿 ID 的正则，第一个捕获组为 ID */
  draftUrlPattern?: RegExp;
  /** 是否需要点击激活标题（CSDN 隐藏 input） */
  activateTitle?: boolean;
  /** 是否用真实鼠标坐标点击（Vue 不响应 JS click） */
  mouseClick?: boolean;
  /** 是否移除遮罩层（CSDN mark-mask-box-div） */
  removeMask?: string;
  tagsSelectors?: { input: string[]; commitKey?: string };
  summarySelectors?: string[];
  /** 发布按钮选择器（按顺序尝试） */
  publishSelectors?: string[];
  /** 二次确认弹窗按钮 */
  confirmSelectors?: string[];
  /** 发布成功的 URL 特征 */
  publishedUrlPattern?: RegExp;
  /** 发布成功的页面文本特征 */
  publishedTextHint?: string;
  /** 编辑器文件上传控件选择器 */
  uploadInputSelectors?: string[];
  /** 上传结果 URL 特征；未配置时按常见图片扩展名判断 */
  uploadUrlPattern?: RegExp;
  /** 「阅读原文」输入框选择器 */
  externalLinkSelectors?: string[];
  /** 封面上传控件选择器 */
  coverInputSelectors?: string[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 从页面文本判断是否已保存草稿（纯函数，便于测试） */
export function detectSaved(text: string, hint?: string): boolean {
  if (!hint) return false;
  return text.includes(hint);
}

/** 把第一个命中的选择器转成可用 locator；全部失败返回 null */
async function firstLocator(page: Page, selectors: string[]) {
  for (const sel of selectors) {
    try {
      const loc = page.locator(sel).first();
      if (await loc.count()) return loc;
    } catch { /* 试下一个 */ }
  }
  return null;
}

/**
 * 依次用每个选择器做短超时真实点击，命中即返回；全部失败返回 null。
 * firstLocator 只能确认元素存在，无法发现"存在但点击卡死"的情况
 * （如 CodeMirror 的隐藏 textarea，点击会卡到默认 30s 超时），
 * 所以需要点击的元素必须真实点一下才知道能不能用。
 */
async function clickFirstWorkable(page: Page, selectors: string[], timeoutMs = 8000) {
  for (const sel of selectors) {
    const loc = page.locator(sel).first();
    try {
      await loc.click({ timeout: timeoutMs });
      return { locator: loc, selector: sel };
    } catch { /* 点不动，试下一个选择器 */ }
  }
  return null;
}

export class BrowserAdapter implements Adapter {
  readonly id: PlatformId;
  readonly version: string;
  readonly capabilities: Capabilities;
  private cfg: BrowserAdapterConfig;

  constructor(cfg: BrowserAdapterConfig) {
    this.cfg = applyConfigOverrides(cfg);
    this.id = cfg.platform;
    this.version = cfg.version;
    this.capabilities = cfg.capabilities;
  }

  /** 当前生效的选择器配置（自检报告用它，便于用户复制修改） */
  getConfig(): BrowserAdapterConfig {
    return this.cfg;
  }

  validate(article: Article): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const c = this.capabilities;
    if (article.title.length > c.maxTitle) errors.push(`标题超过 ${c.maxTitle} 字`);
    if (article.summary.length > c.maxSummary) errors.push(`摘要超过 ${c.maxSummary} 字`);
    if (!article.tags.length) warnings.push('未设置标签，部分平台推荐 2-4 个标签');
    return { errors, warnings };
  }

  async checkAuth(): Promise<AuthResult> {
    const cached = getAuthCache(this.cfg.platform);
    if (cached && cached.validUntil > Date.now()) {
      return { ...cached.result, message: `${cached.result.message}（缓存）` };
    }
    const cred = getCredential(this.cfg.platform);
    const recovery = `mdpub login ${this.cfg.platform} --browser`;
    if (!cred?.storageState) {
      return { ok: false, message: `${this.cfg.name} 未登录（缺少 storageState）`, recovery };
    }
    let storageState: unknown;
    try {
      storageState = JSON.parse(cred.storageState);
      const cookies = (storageState as { cookies?: unknown[] }).cookies ?? [];
      if (!cookies.length) throw new Error('会话为空');
    } catch (e) {
      return { ok: false, message: `${this.cfg.name} 会话凭据损坏：${(e as Error).message}`, recovery };
    }
    const chromePath = findChromePath();
    if (!chromePath) {
      return { ok: false, message: `${this.cfg.name} 鉴权检查失败：未找到本机 Chrome/Chromium`, recovery };
    }
    const pw = await import('playwright-core');
    const browser = await pw.chromium.launch({
      executablePath: chromePath,
      headless: true,
      args: ['--no-first-run', '--no-default-browser-check'],
    });
    try {
      const context = await browser.newContext({ storageState: storageState as never });
      const page = await context.newPage();
      await page.goto(this.cfg.editorUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
      // 公众号等平台会话失效时先跳 loginpage 再落回后台首页，最终 URL 不含 login，
      // 仅查 URL 会误判；必须等重定向落定后确认编辑器就绪元素真实出现才算有效
      try { await page.waitForLoadState('load', { timeout: 8000 }); } catch { /* 慢加载不致命 */ }
      await new Promise((r) => setTimeout(r, 1200));
      const url = page.url();
      if (/login|signin|passport|loginpage/i.test(url)) {
        return { ok: false, message: `${this.cfg.name} 会话已失效（跳转到登录页）`, recovery };
      }
      let ready = false;
      for (const sel of this.cfg.readySelectors) {
        try {
          await page.locator(sel).first().waitFor({ state: 'visible', timeout: 6000 });
          ready = true;
          break;
        } catch { /* 试下一个就绪标志 */ }
      }
      if (!ready) {
        return { ok: false, message: `${this.cfg.name} 会话已失效或编辑器加载失败（最终落在 ${page.url()}）`, recovery };
      }
      const result: AuthResult = {
        ok: true,
        message: `${this.cfg.name} 会话实测有效`,
        recovery,
        validUntil: Date.now() + AUTH_CACHE_MS,
      };
      setAuthCache(this.cfg.platform, result.validUntil!, result);
      return result;
    } catch (e) {
      return { ok: false, message: `${this.cfg.name} 鉴权检查失败：${(e as Error).message}`, recovery };
    } finally {
      await browser.close().catch(() => {});
    }
  }

  /**
   * 适配器自检：用已保存的登录态打开编辑器，逐个验证选择器是否命中。
   * 只读不发布，可在真实账号上安全执行；登录态失效或页面改版会给出明确原因。
   */
  async selfCheck(): Promise<{
    platform: PlatformId;
    ok: boolean;
    url: string;
    matched: Record<string, string[]>;
    missing: string[];
    reason?: string;
  }> {
    const auth = await this.checkAuth();
    if (!auth.ok) {
      return { platform: this.id, ok: false, url: '', matched: {}, missing: [], reason: auth.message };
    }
    const chromePath = findChromePath();
    if (!chromePath) {
      return { platform: this.id, ok: false, url: '', matched: {}, missing: [], reason: '未找到本机 Chrome/Chromium' };
    }
    const cred = getCredential(this.id)!;
    const pw = await import('playwright-core');
    const browser = await pw.chromium.launch({
      executablePath: chromePath,
      headless: true,
      args: ['--no-first-run', '--no-default-browser-check'],
    });
    try {
      const context = await browser.newContext({ storageState: JSON.parse(cred.storageState) });
      const page = await context.newPage();
      await page.goto(this.cfg.editorUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
      const missing: string[] = [];
      for (const sel of this.cfg.readySelectors) {
        try {
          await page.locator(sel).first().waitFor({ state: 'visible', timeout: 10000 });
        } catch {
          missing.push(`就绪标志：${sel}`);
        }
      }
      const url = page.url();
      const loginExpired = /login|signin|passport|loginpage/i.test(url);
      const matched: Record<string, string[]> = {};
      const groups: Array<[string, string[]]> = [
        ['标题', this.cfg.titleSelectors],
        ['正文', this.cfg.bodySelectors],
        ['保存按钮', this.cfg.saveSelectors],
        ['发布按钮', this.cfg.publishSelectors ?? []],
      ];
      if (this.cfg.confirmSelectors?.length) groups.push(['确认弹窗', this.cfg.confirmSelectors]);
      for (const [name, selectors] of groups) {
        matched[name] = [];
        for (const sel of selectors) {
          try {
            if (await page.locator(sel).count()) matched[name].push(sel);
          } catch { /* 非法选择器视为未命中 */ }
        }
        if (matched[name].length === 0) missing.push(`${name}：${selectors.join(' / ')}`);
      }
      return {
        platform: this.id,
        ok: !loginExpired && missing.length === 0,
        url,
        matched,
        missing,
        ...(loginExpired ? { reason: `登录态已失效（跳转到 ${url}），请执行 mdpub login ${this.id} --browser` } : {}),
      };
    } catch (e) {
      return { platform: this.id, ok: false, url: '', matched: {}, missing: [], reason: (e as Error).message };
    } finally {
      await browser.close().catch(() => {});
    }
  }

  async findExisting(_article: Article): Promise<ExistingRef | null> {
    // 浏览器平台做标题级查重成本高且易误判，交给用户人工在草稿箱核对；不阻塞发布
    return null;
  }

  async uploadAssets(assets: Asset[], _article: Article): Promise<Record<string, string>> {
    if (assets.length === 0) return {};
    const selectors = this.cfg.uploadInputSelectors ?? [];
    if (!selectors.length) {
      throw new Error(`${this.cfg.name} 未配置 uploadInputSelectors，无法上传素材`);
    }
    const cred = getCredential(this.cfg.platform);
    if (!cred?.storageState) throw new Error(`${this.cfg.name} 未登录，无法上传素材`);
    const chromePath = findChromePath();
    if (!chromePath) throw new Error('未找到本机 Chrome/Chromium，无法上传素材');
    const pw = await import('playwright-core');
    const browser = await pw.chromium.launch({
      executablePath: chromePath, headless: true,
      args: ['--no-first-run', '--no-default-browser-check'],
    });
    try {
      const context = await browser.newContext({ storageState: JSON.parse(cred.storageState) });
      const page = await context.newPage();
      await page.goto(this.cfg.editorUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const input = await firstLocator(page, selectors);
      if (!input) {
        throw new Error(`${this.cfg.name} 找不到素材上传控件（尝试：${selectors.join(', ')}）`);
      }
      const result: Record<string, string> = {};
      const failures: string[] = [];
      for (const asset of assets) {
        try {
          const responsePromise = page.waitForResponse(
            (resp) => isUploadResponse(resp as UploadResponseLike, this.cfg.uploadUrlPattern),
            { timeout: 30000 },
          );
          await input.setInputFiles(asset.localPath);
          const response = await responsePromise;
          const body = await response.text().catch(() => '');
          const url = parseUploadResponse(body) ?? parseUploadResponse(response.url());
          if (!url) throw new Error('上传响应中未解析到图片 URL');
          result[asset.hash] = url;
        } catch (e) {
          failures.push(`${asset.hash}：${(e as Error).message}`);
        }
      }
      if (failures.length > 0) {
        throw new Error(`${this.cfg.name} 素材上传失败：${failures.join('；')}`);
      }
      return result;
    } finally {
      await browser.close().catch(() => {});
    }
  }

  async createDraft(payload: RenderedPayload, _assetUrls: Record<string, string>, dryRun: boolean): Promise<DraftRef> {
    if (dryRun) {
      return {
        id: `dryrun-${this.cfg.platform}-${payload.title.slice(0, 10)}`,
        platform: this.cfg.platform,
        dryRun: true,
        note: `dry-run：将向 ${this.cfg.name} 编辑器写入 ${payload.body.length} 字符正文并保存草稿`,
      };
    }
    return this.doCreateDraft(payload);
  }

  private async doCreateDraft(payload: RenderedPayload): Promise<DraftRef> {
    const cred = getCredential(this.cfg.platform);
    if (!cred?.storageState) throw new Error(`${this.cfg.name} 未登录，请先执行 mdpub login ${this.cfg.platform} --browser`);
    const chromePath = findChromePath();
    if (!chromePath) throw new Error('未找到本机 Chrome/Chromium，无法执行浏览器发布');

    let pw: typeof import('playwright-core');
    try {
      pw = await import('playwright-core');
    } catch {
      throw new Error('缺少 playwright-core 依赖');
    }

    const browser: Browser = await pw.chromium.launch({
      executablePath: chromePath,
      headless: false,
      args: ['--no-first-run', '--no-default-browser-check'],
    });
    const context = await browser.newContext({ storageState: JSON.parse(cred.storageState) });
    const page = await context.newPage();
    let keepOpen = false;
    // 与登录引导一致：用户关窗要立即感知，不能卡在页面操作上还误报「窗口已保留」
    let closedByUser = false;
    const markClosed = () => { closedByUser = true; };
    browser.on('disconnected', markClosed);
    page.on('close', markClosed);

    try {
      await page.goto(this.cfg.editorUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });

      // 等待编辑器就绪：关键选择器全部出现（比固定 sleep 可靠）
      // 超时时先看是不是会话过期跳到了登录页，给出可执行的提示而非笼统超时
      try {
        for (const sel of this.cfg.readySelectors) {
          await page.locator(sel).first().waitFor({ state: 'visible', timeout: 30000 });
        }
      } catch (e) {
        const url = page.url();
        if (/login|signin|passport|loginpage/i.test(url)) {
          throw new Error(`${this.cfg.name} 登录态已失效（跳转到 ${url}），请重新执行 mdpub login ${this.cfg.platform} --browser`);
        }
        throw e;
      }
      if (this.cfg.removeMask) {
        await page.evaluate((maskSel) => {
          document.querySelectorAll(maskSel).forEach((el) => el.remove());
        }, this.cfg.removeMask).catch(() => {});
      }

      // 标题
      const titleLoc = await firstLocator(page, this.cfg.titleSelectors);
      if (!titleLoc) throw new Error(`找不到标题输入框（尝试：${this.cfg.titleSelectors.join(', ')}）`);
      if (this.cfg.activateTitle) {
        const disp = await firstLocator(page, ['.article-bar__title-display']);
        // 激活只是 best-effort：点不动不阻塞建草稿
        if (disp) await disp.click({ timeout: 8000 }).catch(() => {});
      }
      await titleLoc.fill(payload.title);

      // 正文：CodeMirror（掘金/CSDN）不接受 fill 的 value 赋值——
      // fill 会"成功"但编辑器视图仍是空的，必须走实例 API 或真实键盘输入
      if (this.cfg.bodyMode === 'markdown' || this.cfg.bodyMode === 'html-text') {
        const cmFilled = await this.fillCodeMirror(page, payload.body);
        if (!cmFilled) {
          const bodyClicked = await clickFirstWorkable(page, this.cfg.bodySelectors);
          if (!bodyClicked) throw new Error(`找不到可点击的正文编辑区（尝试：${this.cfg.bodySelectors.join(', ')}）`);
          try {
            await bodyClicked.locator.fill(payload.body, { timeout: 15000 });
          } catch {
            // fill 不可用时元素已聚焦，改用 insertText 逐字输入
            await page.keyboard.insertText(payload.body);
          }
        }
      } else {
        // 富文本：用剪贴板合成 text/html 粘贴，保留格式
        const bodyClicked = await clickFirstWorkable(page, this.cfg.bodySelectors);
        if (!bodyClicked) throw new Error(`找不到可点击的正文编辑区（尝试：${this.cfg.bodySelectors.join(', ')}）`);
        await pasteHtml(page, payload.body);
      }

      // 标签（可选）
      if (this.cfg.tagsSelectors && payload.tags.length) {
        const tagInput = await firstLocator(page, this.cfg.tagsSelectors.input);
        if (tagInput) {
          for (const tag of payload.tags.slice(0, 5)) {
            await tagInput.fill(tag).catch(() => {});
            await page.keyboard.press(this.cfg.tagsSelectors.commitKey ?? 'Enter').catch(() => {});
            await sleep(200);
          }
        }
      }

      // 摘要（可选）
      if (this.cfg.summarySelectors && payload.summary) {
        const summaryLoc = await firstLocator(page, this.cfg.summarySelectors);
        if (summaryLoc) await summaryLoc.fill(payload.summary).catch(() => {});
      }

      // 阅读原文与封面：字段存在但控件缺失时必须显式失败，不能静默丢弃
      if (payload.externalLink) {
        const selectors = this.cfg.externalLinkSelectors ?? [];
        if (!selectors.length) throw new Error(`${this.cfg.name} 未配置 externalLinkSelectors，无法写入阅读原文`);
        const linkLoc = await firstLocator(page, selectors);
        if (!linkLoc) throw new Error(`${this.cfg.name} 找不到阅读原文输入框（尝试：${selectors.join(', ')}）`);
        await linkLoc.fill(payload.externalLink);
      }
      if (payload.coverPath) {
        const selectors = this.cfg.coverInputSelectors ?? [];
        if (!selectors.length) throw new Error(`${this.cfg.name} 未配置 coverInputSelectors，无法上传封面`);
        const coverLoc = await firstLocator(page, selectors);
        if (!coverLoc) throw new Error(`${this.cfg.name} 找不到封面上传控件（尝试：${selectors.join(', ')}）`);
        await coverLoc.setInputFiles(payload.coverPath);
      }

      // 保存草稿
      const saveLoc = await firstLocator(page, this.cfg.saveSelectors);
      if (!saveLoc) throw new Error(`找不到保存草稿按钮（尝试：${this.cfg.saveSelectors.join(', ')}）`);
      if (this.cfg.mouseClick) {
        const box = await saveLoc.boundingBox();
        if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        else await saveLoc.click({ force: true });
      } else {
        await saveLoc.click();
      }
      await sleep(3000);

      // 结果判定：URL 特征 / 页面文本特征；都没有则以"无异常即认为已保存"
      const url = page.url();
      const text = await page.locator('body').innerText().catch(() => '');
      const urlOk = this.cfg.savedUrlPattern ? this.cfg.savedUrlPattern.test(url) : false;
      const textOk = detectSaved(text, this.cfg.savedTextHint);
      const customId = this.cfg.draftUrlPattern ? url.match(this.cfg.draftUrlPattern)?.[1] : undefined;
      const draftId = customId ?? url.match(/\/(?:p|article|drafts?)\/(\d+)/)?.[1] ?? `browser-${this.cfg.platform}-${Date.now()}`;

      return {
        id: draftId,
        platform: this.cfg.platform,
        dryRun: false,
        url,
        note: `已在 ${this.cfg.name} 编辑器保存草稿（URL：${url}${urlOk || textOk ? '，已确认保存信号' : '，未捕获明确保存信号，请在草稿箱核对'}）`,
      };
    } catch (e) {
      const raw = (e as Error).message ?? '';
      // 关窗事件可能比异常晚到一瞬，给极短窗口让事件落地
      if (!closedByUser && !page.isClosed() && browser.isConnected()) await sleep(200);
      const windowGone = closedByUser || page.isClosed() || !browser.isConnected()
        || /target closed|browser has been closed|page has been closed|session closed/i.test(raw);
      // 只有窗口还在时才保留供人工补完；窗口已关却不开 browser.close 会泄漏进程
      keepOpen = !windowGone;
      const tail = windowGone ? '浏览器窗口已关闭。' : '浏览器窗口已保留，可手动检查/补完。';
      throw new Error(`${this.cfg.name} 建草稿失败：${raw}。${tail}`);
    } finally {
      if (!keepOpen) await browser.close().catch(() => {});
    }
  }

  async publish(draftRef: DraftRef): Promise<PublishResult> {
    const selectors = this.cfg.publishSelectors ?? [];
    if (!selectors.length) {
      return {
        id: draftRef.id, platform: this.cfg.platform, status: 'manual-required',
        message: '未配置发布按钮选择器，请在 config/adapters.json 补 publishSelectors',
      };
    }
    const cred = getCredential(this.cfg.platform);
    if (!cred?.storageState) throw new Error(`${this.cfg.name} 未登录，请先执行 mdpub login ${this.cfg.platform} --browser`);
    const chromePath = findChromePath();
    if (!chromePath) throw new Error('未找到本机 Chrome/Chromium，无法自动发表');
    const pw = await import('playwright-core');
    const browser = await pw.chromium.launch({
      executablePath: chromePath,
      headless: true,
      args: ['--no-first-run', '--no-default-browser-check'],
    });
    try {
      const context = await browser.newContext({ storageState: JSON.parse(cred.storageState) });
      const page = await context.newPage();
      await page.goto(draftRef.url ?? this.cfg.editorUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      if (/login|signin|passport/i.test(page.url())) {
        throw new Error(`${this.cfg.name} 登录态已失效，请重新执行 mdpub login ${this.cfg.platform} --browser`);
      }
      const publishLoc = await firstLocator(page, selectors);
      if (!publishLoc) {
        return {
          id: draftRef.id, platform: this.cfg.platform, status: 'manual-required',
          message: `未找到发布按钮（尝试：${selectors.join(', ')}）`,
        };
      }
      await publishLoc.click();
      for (const selector of this.cfg.confirmSelectors ?? []) {
        const confirmLoc = await firstLocator(page, [selector]);
        if (confirmLoc) await confirmLoc.click();
      }
      await sleep(1500);
      const url = page.url();
      if (/login|signin|passport/i.test(url)) {
        throw new Error(`${this.cfg.name} 登录态已失效（发布后跳转到 ${url}），请重新执行 mdpub login ${this.cfg.platform} --browser`);
      }
      const text = await page.locator('body').innerText().catch(() => '');
      if (/验证码|风控|安全验证/.test(text)) {
        throw new Error(`${this.cfg.name} 发布遇到验证页面，请人工处理（工具不做绕过）`);
      }
      const urlOk = this.cfg.publishedUrlPattern?.test(url) ?? false;
      const textOk = detectSaved(text, this.cfg.publishedTextHint);
      if (!urlOk && !textOk) {
        return {
          id: draftRef.id, platform: this.cfg.platform, url, status: 'manual-required',
          message: '未捕获明确发布成功信号，请到平台后台核对',
        };
      }
      return {
        id: draftRef.id, platform: this.cfg.platform, url, status: 'published',
        message: `${this.cfg.name} 已发表`,
      };
    } catch (e) {
      const msg = (e as Error).message;
      if (/登录态已失效|验证页面/.test(msg)) throw new Error(msg);
      throw new Error(`${this.cfg.name} 自动发表失败：${msg}`);
    } finally {
      await browser.close().catch(() => {});
    }
  }

  async verify(ref: DraftRef | PublishResult): Promise<VerifyResult> {
    if ('dryRun' in ref && ref.dryRun) return { ok: true, status: 'dryrun', message: 'dry-run 跳过回读' };
    if ('status' in ref && ref.status === 'published') {
      if (!ref.url) {
        return { ok: false, status: 'failed', message: `${this.cfg.name} 发布回执缺少 URL，无法回读确认` };
      }
      const cred = getCredential(this.cfg.platform);
      if (!cred?.storageState) return { ok: false, status: 'failed', message: '回读发表页缺少登录态' };
      const chromePath = findChromePath();
      if (!chromePath) return { ok: false, status: 'failed', message: '回读发表页未找到本机 Chrome' };
      const pw = await import('playwright-core');
      const browser = await pw.chromium.launch({
        executablePath: chromePath, headless: true,
        args: ['--no-first-run', '--no-default-browser-check'],
      });
      try {
        const context = await browser.newContext({ storageState: JSON.parse(cred.storageState) });
        const page = await context.newPage();
        await page.goto(ref.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        const text = await page.locator('body').innerText().catch(() => '');
        const ok = (this.cfg.publishedUrlPattern?.test(page.url()) ?? false)
          || detectSaved(text, this.cfg.publishedTextHint);
        return {
          ok,
          url: page.url(),
          status: ok ? 'published' : 'failed',
          message: ok ? `${this.cfg.name} 回读确认已发表` : `${this.cfg.name} 回读未确认发表状态`,
        };
      } finally {
        await browser.close().catch(() => {});
      }
    }
    return { ok: true, status: 'draft', message: `${this.cfg.name} 草稿已写入，请在平台草稿箱人工核对后发表` };
  }

  /**
   * CodeMirror 正文写入（掘金/CSDN 编辑器）。
   * 隐藏 textarea 的点击会卡死、fill 的 value 赋值会被编辑器无视，
   * 所以优先用 CM5 实例 API（包装节点上挂有 CodeMirror 属性）；
   * 失败再降级为点击容器聚焦 + 真实键盘输入。
   * @returns true 表示页面存在 CodeMirror 且内容已写入；false 表示不是 CodeMirror 页面
   */
  private async fillCodeMirror(page: Page, body: string): Promise<boolean> {
    let hasCm = false;
    try { hasCm = (await page.locator('.CodeMirror').first().count()) > 0; } catch { return false; }
    if (!hasCm) return false;
    const viaApi = await page.evaluate((text) => {
      const el = document.querySelector('.CodeMirror') as unknown as
        { CodeMirror?: { setValue: (v: string) => void; getValue: () => string } } | null;
      if (el?.CodeMirror) {
        el.CodeMirror.setValue(text);
        return el.CodeMirror.getValue().length > 0;
      }
      return false;
    }, body).catch(() => false);
    if (viaApi) return true;
    // 兜底：点击容器聚焦后用真实键盘输入
    const clicked = await clickFirstWorkable(page, ['.CodeMirror'], 5000);
    if (!clicked) return false;
    await page.keyboard.insertText(body);
    return true;
  }
}

/** 富文本粘贴：合成 ClipboardEvent 的 text/html */
async function pasteHtml(page: Page, html: string): Promise<void> {
  await page.evaluate((content) => {
    const dt = new DataTransfer();
    dt.setData('text/html', content);
    dt.setData('text/plain', content.replace(/<[^>]+>/g, ''));
    const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    document.activeElement?.dispatchEvent(evt);
  }, html);
}
