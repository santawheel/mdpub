/** CSDN 适配器：复用 storageState，浏览器操作个人博客后台建草稿 */
import type { Capabilities } from '../core/types.js';
import { BrowserAdapter, type BrowserAdapterConfig } from './browser-base.js';

const capabilities: Capabilities = {
  markdown: true,        // CSDN 编辑器支持 Markdown 模式
  math: false,
  mermaid: false,
  footnotes: false,
  taskList: true,
  authType: 'storageState',
  coverRatio: null,
  maxTitle: 100,
  maxSummary: 200,
  minSummary: 0,
  maxBody: 1_000_000,
  externalLinkOutsideBody: false,
};

const config: BrowserAdapterConfig = {
  platform: 'csdn',
  name: 'CSDN',
  version: '1.0.0',
  capabilities,
  editorUrl: 'https://mp.csdn.net/mp_blog/creation/editor',
  readySelectors: ['.article-bar__title-display', '#edEditor'],
  titleSelectors: ['input[placeholder*="标题"]', '.article-bar__title input', 'input.title'],
  bodySelectors: ['#edEditor .CodeMirror textarea', '#edEditor textarea', '.CodeMirror textarea'],
  saveSelectors: ['button:has-text("保存草稿")', 'button:has-text("存草稿")', '.btn-save'],
  bodyMode: 'markdown',
  activateTitle: true,   // 标题 input 初始 hidden，需先点击 display 激活
  mouseClick: true,      // Vue 不响应 JS click()，用真实鼠标坐标
  removeMask: '.mark-mask-box-div', // 遮罩层拦截点击
  tagsSelectors: { input: ['input[placeholder*="标签"]', '.el-tag input'], commitKey: 'Enter' },
  summarySelectors: ['textarea[placeholder*="摘要"]'],
  savedTextHint: '草稿',
  // 以下发布选择器为首次推导值，需用真实账号 + doctor 校准 [待验证]
  publishSelectors: ['button:has-text("发布文章")', 'button:has-text("发布")'],
  publishedUrlPattern: /blog\.csdn\.net\/.*\/article\/details\/\d+/,
  publishedTextHint: '发布成功',
  uploadInputSelectors: ['input[type=file]', '.el-upload input[type=file]'], // [待验证]
};

export const CSDN_CONFIG = config;
export class CsdnAdapter extends BrowserAdapter {
  constructor() { super(config); }
}
