/**
 * 真实素材渲染：用本机 Chrome 无头渲染 KaTeX / Mermaid 为 PNG。
 * 不再使用 1×1 占位图——渲染失败必须报错，不能静默降级成空白图。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { findChromePath } from '../auth/browser-login.js';

const require = createRequire(import.meta.url);
type Page = import('playwright-core').Page;

function resolvePackageFile(spec: string): string {
  try {
    return require.resolve(spec);
  } catch {
    // 打包后 require.resolve 可能失败，回退到工程根下的 node_modules
    const root = process.env.MDPUB_ROOT ? path.resolve(process.env.MDPUB_ROOT) : process.cwd();
    return path.join(root, 'node_modules', spec);
  }
}

/** KaTeX 的 CSS 里字体是相对路径，页面用 about:blank 时需要拦截到真实字体文件 */
async function prepareFonts(page: Page): Promise<string> {
  const katexJs = resolvePackageFile('katex/dist/katex.min.js');
  const katexCss = fs.readFileSync(path.join(path.dirname(katexJs), 'katex.min.css'), 'utf8')
    .replace(/url\(fonts\//g, 'url(https://mdpub.local/fonts/');
  const fontDir = path.join(path.dirname(katexJs), 'fonts');
  await page.route('**/mdpub.local/fonts/**', async (route) => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() ?? '');
    const file = path.join(fontDir, name);
    if (fs.existsSync(file) && file.startsWith(fontDir)) {
      await route.fulfill({ path: file, contentType: 'font/woff2' });
    } else {
      await route.abort();
    }
  });
  return katexCss;
}

async function withBrowser<T>(fn: (page: Page) => Promise<T>, scale = 2): Promise<T> {
  const chromePath = findChromePath();
  if (!chromePath) throw new Error('未找到本机 Chrome/Chromium，无法真实渲染公式/流程图');
  const pw = await import('playwright-core');
  const browser = await pw.chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-first-run', '--no-default-browser-check'],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1400, height: 900 },
      deviceScaleFactor: scale,
    });
    return await fn(page);
  } finally {
    await browser.close().catch(() => {});
  }
}

/** LaTeX → PNG（KaTeX 真实渲染） */
export async function renderMathPng(latex: string): Promise<Buffer> {
  if (!latex.trim()) throw new Error('公式源码为空，无法渲染');
  const katex = require('katex') as {
    renderToString: (src: string, opts: Record<string, unknown>) => string;
  };
  let html: string;
  try {
    html = katex.renderToString(latex, {
      displayMode: true,
      throwOnError: true,
      strict: false,
      trust: false,
      output: 'html',
    });
  } catch (e) {
    throw new Error(`KaTeX 解析公式失败：${(e as Error).message}。源码：${latex.slice(0, 80)}`);
  }
  return withBrowser(async (page) => {
    const css = await prepareFonts(page);
    await page.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head>
      <body style="margin:0;background:#fff"><div id="box" style="display:inline-block;padding:8px 12px;background:#fff">${html}</div></body></html>`,
    { waitUntil: 'load' });
    await page.locator('#box .katex').first().waitFor({ state: 'visible', timeout: 10000 });
    return await page.locator('#box').screenshot({ type: 'png' });
  });
}

/** Mermaid → PNG（本机 Chrome 渲染真实 SVG） */
export async function renderMermaidPng(source: string): Promise<Buffer> {
  if (!source.trim()) throw new Error('Mermaid 源码为空，无法渲染');
  const mermaidJs = resolvePackageFile('mermaid/dist/mermaid.min.js');
  if (!fs.existsSync(mermaidJs)) throw new Error(`未找到 Mermaid 运行时：${mermaidJs}`);
  return withBrowser(async (page) => {
    await page.setContent('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#fff"><div id="box" style="background:#fff;padding:12px"></div></body></html>');
    await page.addScriptTag({ path: mermaidJs });
    const ok = await page.evaluate(async (src: string) => {
      const lib = (window as unknown as {
        __esbuild_esm_mermaid_nm?: { mermaid?: {
          initialize: (o: Record<string, unknown>) => void;
          render: (id: string, text: string) => Promise<{ svg: string }>;
        } };
        mermaid?: {
          initialize: (o: Record<string, unknown>) => void;
          render: (id: string, text: string) => Promise<{ svg: string }>;
        };
      });
      const m = lib.mermaid ?? lib.__esbuild_esm_mermaid_nm?.mermaid;
      if (!m) throw new Error('Mermaid 运行时未加载');
      m.initialize({ startOnLoad: false, theme: 'default', securityLevel: 'loose' });
      const { svg } = await m.render('mdpub-diagram', src);
      const box = document.getElementById('box');
      if (!box) throw new Error('渲染容器不存在');
      box.innerHTML = svg;
      const svgEl = box.querySelector('svg');
      if (svgEl) {
        svgEl.style.maxWidth = '900px';
        svgEl.style.height = 'auto';
      }
      return true;
    }, source);
    if (!ok) throw new Error('Mermaid 渲染未返回 SVG');
    const svg = page.locator('#box svg').first();
    await svg.waitFor({ state: 'visible', timeout: 10000 });
    return await svg.screenshot({ type: 'png' });
  }, 1);
}
