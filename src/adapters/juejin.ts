/** 稀土掘金适配器：复用 storageState 登录态，浏览器操作创作者后台建草稿 */
import type { Capabilities } from '../core/types.js';
import { BrowserAdapter, type BrowserAdapterConfig } from './browser-base.js';

const capabilities: Capabilities = {
  markdown: true,        // 掘金编辑器原生 Markdown（GFM）
  math: true,            // 掘金渲染层支持 LaTeX
  mermaid: true,         // 掘金支持 mermaid 代码块
  footnotes: true,
  taskList: true,
  authType: 'storageState',
  coverRatio: null,
  maxTitle: 50,
  maxSummary: 150,
  minSummary: 0,
  maxBody: 1_000_000,
  externalLinkOutsideBody: false,
};

const config: BrowserAdapterConfig = {
  platform: 'juejin',
  name: '稀土掘金',
  version: '1.0.0',
  capabilities,
  editorUrl: 'https://juejin.cn/editor/drafts/new',
  readySelectors: ['input.title-input', '.CodeMirror'],
  titleSelectors: ['input.title-input', 'input[placeholder*="标题"]'],
  bodySelectors: ['.CodeMirror textarea', '.CodeMirror', '[contenteditable="true"]'],
  saveSelectors: ['button:has-text("保存草稿")', '.save-draft', 'button:has-text("草稿")'],
  bodyMode: 'markdown',
  tagsSelectors: { input: ['input[placeholder*="标签"]', '.tag-input input'], commitKey: 'Enter' },
  summarySelectors: ['textarea[placeholder*="摘要"]', '.summary-input textarea'],
  savedTextHint: '草稿',
  // 以下发布选择器为首次推导值，需用真实账号 + doctor 校准 [待验证]
  publishSelectors: ['button:has-text("发布")', 'button:has-text("发布文章")'],
  publishedUrlPattern: /juejin\.cn\/article\/\d+/,
  publishedTextHint: '发布成功',
  uploadInputSelectors: ['input[type=file]', '.upload-wrapper input[type=file]'], // [待验证]
};

// 导出配置供测试检查选择器集中管理
export const JUEJIN_CONFIG = config;
export class JuejinAdapter extends BrowserAdapter {
  constructor() { super(config); }
}
