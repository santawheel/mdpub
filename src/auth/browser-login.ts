/**
 * 浏览器引导登录：有头浏览器打开平台登录页，用户手动登录（扫码/账密），
 * 工具检测登录成功后导出会话凭据（storageState）加密保存。
 *
 * 设计原则：
 * - 不代替用户过验证码 / 风控（那是"确认操作者是人"的边界，脚本硬闯会害账号）。
 * - 平台改版导致选择器失效时，保留浏览器窗口并给出明确提示，转人工兜底。
 * - playwright-core 动态加载，普通命令不引入浏览器依赖。
 */
import fs from 'node:fs';
import type { PlatformId } from '../core/types.js';
import { setCredential } from './credentials.js';

export interface LoginStatus {
  platform: PlatformId;
  state: 'starting' | 'waiting' | 'success' | 'failed' | 'cancelled';
  message: string;
  detail?: string;
}

export interface LoginGuideConfig {
  /** 登录页 URL */
  loginUrl: string;
  /** 成功判定：URL 命中这些正则之一（且已离开登录页） */
  successUrl?: RegExp[];
  /** 成功判定：出现这些 cookie 之一 */
  successCookies?: string[];
  /** 登录页 URL 特征（用于确认仍在等待） */
  loginUrlHint: RegExp;
  hint: string;
}

const CONFIG: Record<PlatformId, LoginGuideConfig> = {
  juejin: {
    loginUrl: 'https://juejin.cn/login',
    successCookies: ['sessionid', 'sessionid_ss'],
    loginUrlHint: /juejin\.cn\/login/,
    hint: '在弹出的浏览器里扫码或手机号登录掘金，登录后窗口会自动关闭。',
  },
  csdn: {
    loginUrl: 'https://passport.csdn.net/login',
    successUrl: [/(passport\..csdn\.net\/login|juejin)/],
    successCookies: ['UserName', 'user_token', 'SESSION'],
    loginUrlHint: /passport\..csdn\.net\/login/,
    hint: '在弹出的浏览器里扫码或账密登录 CSDN，登录后窗口会自动关闭。',
  },
  zhihu: {
    loginUrl: 'https://www.zhihu.com/signin',
    successCookies: ['z_c0'],
    loginUrlHint: /zhihu\.com\/signin/,
    hint: '在弹出的浏览器里扫码登录知乎，登录后窗口会自动关闭。',
  },
  wechat: {
    loginUrl: 'https://mp.weixin.qq.com/',
    successUrl: [/\/cgi-bin\/home/],
    successCookies: ['slave_sid', 'slave_user'],
    loginUrlHint: /mp\.weixin\.qq\.com\/?$/,
    hint: '在弹出的浏览器里用管理员微信扫码登录公众号后台；只保存会话用于建草稿，发表仍需人工。',
  },
};

export function getLoginHint(platform: PlatformId): string {
  return CONFIG[platform]?.hint ?? '请在弹出的浏览器中完成登录。';
}

/** 找可用的 Chrome/Chromium 可执行文件 */
export function findChromePath(): string | undefined {
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  for (const p of candidates) if (fs.existsSync(p)) return p;
  return undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Browser = import('playwright-core').Browser;

/**
 * 执行引导登录。有头浏览器打开登录页，轮询检测成功信号，导出凭据并加密保存。
 * @param onStatus 状态回调，Web 端用于轮询展示
 * @param keepOpenOnFail 失败时是否保留浏览器窗口供人工兜底
 */
export async function guideLogin(
  platform: PlatformId,
  onStatus: (s: LoginStatus) => void = () => {},
  opts: { keepOpenOnFail?: boolean; timeoutMs?: number } = {},
): Promise<LoginStatus> {
  const cfg = CONFIG[platform];
  if (!cfg) return { platform, state: 'failed', message: `不支持的平台：${platform}` };

  let pw: typeof import('playwright-core');
  try {
    pw = await import('playwright-core');
  } catch {
    return { platform, state: 'failed', message: '缺少 playwright-core 依赖，请先执行 pnpm add playwright-core' };
  }

  const chromePath = findChromePath();
  if (!chromePath) {
    return { platform, state: 'failed', message: '未找到本机 Chrome/Chromium 浏览器，请安装 Google Chrome 后重试。' };
  }

  onStatus({ platform, state: 'starting', message: '正在打开浏览器…' });
  let browser: Browser;
  try {
    browser = await pw.chromium.launch({
      executablePath: chromePath,
      headless: false,
      args: ['--no-first-run', '--no-default-browser-check'],
    });
  } catch (e) {
    return { platform, state: 'failed', message: `浏览器启动失败：${(e as Error).message}` };
  }

  const context = await browser.newContext();
  const page = await context.newPage();
  // 用户主动关闭窗口 / 断开连接时立即结束任务，不再傻等超时
  let closedByUser = false;
  const markClosed = () => { closedByUser = true; };
  browser.on('disconnected', markClosed);
  page.on('close', markClosed);
  // 允许通过环境变量覆盖超时（便于自动化测试；正常用户保持 5 分钟）
  const envTimeout = Number(process.env.MDPUB_LOGIN_TIMEOUT_MS);
  const timeoutMs = opts.timeoutMs ?? (Number.isFinite(envTimeout) && envTimeout > 0 ? envTimeout : 5 * 60 * 1000);
  const deadline = Date.now() + timeoutMs;
  let keepOpen = false;

  try {
    onStatus({ platform, state: 'waiting', message: '请在弹出的浏览器中完成登录…', detail: cfg.hint });
    await page.goto(cfg.loginUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

    // 轮询检测登录成功（不自动过验证码 / 风控）
    let loggedIn = false;
    while (Date.now() < deadline) {
      // 窗口被用户关闭 → 立即取消
      if (closedByUser || page.isClosed() || !browser.isConnected()) break;
      const url = page.url();
      const cookies = await context.cookies().catch(() => []);
      const names = new Set(cookies.map((c) => c.name));
      const hasCookie = (cfg.successCookies ?? []).some((n) => names.has(n));
      const urlHit = (cfg.successUrl ?? []).some((re) => re.test(url));
      const leftLogin = !cfg.loginUrlHint.test(url);
      if (hasCookie || (urlHit && leftLogin)) {
        loggedIn = true;
        break;
      }
      await sleep(1000);
    }

    // 窗口关闭优先于超时判定，返回明确的取消态
    if (!loggedIn && (closedByUser || page.isClosed() || !browser.isConnected())) {
      const msg = '登录窗口已关闭，已取消本次登录';
      onStatus({ platform, state: 'cancelled', message: msg });
      return { platform, state: 'cancelled', message: msg };
    }

    if (!loggedIn) {
      keepOpen = opts.keepOpenOnFail ?? false;
      const mins = Math.round(timeoutMs / 60000 * 10) / 10;
      const msg = `等待登录超时（${mins} 分钟）。若你已登录但未被检测到，可能平台改版导致识别信号失效。`;
      onStatus({ platform, state: 'failed', message: msg, detail: '浏览器窗口已关闭，请重新点击连接重试。' });
      return { platform, state: 'failed', message: msg };
    }

    onStatus({ platform, state: 'waiting', message: '检测到登录成功，正在保存凭据…' });
    await sleep(800); // 等 cookie 稳定
    if (closedByUser || page.isClosed() || !browser.isConnected()) {
      const msg = '登录窗口已关闭，已取消本次登录';
      onStatus({ platform, state: 'cancelled', message: msg });
      return { platform, state: 'cancelled', message: msg };
    }

    const state = await context.storageState();
    setCredential(platform, { storageState: JSON.stringify(state), loggedInAt: new Date().toISOString() });

    const msg = `${platform} 凭据已加密保存到本机`;
    onStatus({ platform, state: 'success', message: msg });
    return { platform, state: 'success', message: msg };
  } catch (e) {
    const raw = (e as Error).message ?? '';
    // 关窗事件可能比异常晚到一瞬，给个极短窗口让 disconnected/close 事件落地
    if (!closedByUser && !page.isClosed() && browser.isConnected()) await sleep(300);
    // 窗口关闭导致的 Playwright 异常归为「用户取消」，而非真正的失败
    if (
      closedByUser || page.isClosed() || !browser.isConnected()
      || /target closed|browser has been closed|page has been closed|session closed|ERR_ABORTED|navigation.*(abort|fail)/i.test(raw)
    ) {
      const msg = '登录窗口已关闭，已取消本次登录';
      onStatus({ platform, state: 'cancelled', message: msg });
      return { platform, state: 'cancelled', message: msg };
    }
    const msg = `引导登录出错：${raw}`;
    onStatus({ platform, state: 'failed', message: msg });
    return { platform, state: 'failed', message: msg };
  } finally {
    if (!keepOpen) await browser.close().catch(() => {});
  }
}
