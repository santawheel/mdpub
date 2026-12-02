/** 知乎适配器：复用 storageState，浏览器操作专栏写作页存草稿 */
import type { Capabilities } from '../core/types.js';
import { BrowserAdapter, type BrowserAdapterConfig } from './browser-base.js';

const capabilities: Capabilities = {
  markdown: false,       // 知乎 Draft.js 富文本，正文以 HTML 粘贴
  math: true,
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
  platform: 'zhihu',
  name: '知乎',
  version: '1.0.0',
  capabilities,
  editorUrl: 'https://zhuanlan.zhihu.com/write',
  readySelectors: ['textarea[placeholder*="标题"]', '.DraftEditor-root'],
  titleSelectors: ['textarea[placeholder*="标题"]', 'input[placeholder*="标题"]'],
  bodySelectors: ['.DraftEditor-root [contenteditable="true"]', '.DraftEditor-editorContainer'],
  saveSelectors: ['button:has-text("草稿")', 'button:has-text("存草稿")'],
  bodyMode: 'html-clipboard',
  tagsSelectors: { input: ['input[placeholder*="话题"]', '.TopicSelector input'], commitKey: 'Enter' },
  savedTextHint: '草稿',
  // 以下发布选择器为首次推导值，需用真实账号 + doctor 校准 [待验证]
  publishSelectors: ['button:has-text("发布")', 'button:has-text("发表")'],
  publishedUrlPattern: /zhuanlan\.zhihu\.com\/p\/\d+/,
  publishedTextHint: '发布成功',
  uploadInputSelectors: ['input[type=file]', '.UploadPicture input[type=file]'], // [待验证]
};

export const ZHIHU_CONFIG = config;
export class ZhihuAdapter extends BrowserAdapter {
  constructor() { super(config); }
}
