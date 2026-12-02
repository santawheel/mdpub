/**
 * 微信公众号适配器：复用后台会话 storageState，浏览器操作公众平台新建图文草稿。
 * 边界：只到草稿箱；发表/群发由管理员在后台人工完成（微信无开放的第三方自动发表 API，
 * 且 AppID/AppSecret 仅认证号可用、需 IP 白名单，个人号不可行）。
 */
import type { Capabilities } from '../core/types.js';
import { BrowserAdapter, type BrowserAdapterConfig } from './browser-base.js';

const capabilities: Capabilities = {
  markdown: false,       // 公众号富文本编辑器
  math: false,
  mermaid: false,
  footnotes: false,
  taskList: false,
  authType: 'storageState',
  coverRatio: 900 / 383,
  maxTitle: 64,
  maxSummary: 120,
  minSummary: 0,
  maxBody: 2_000_000,
  externalLinkOutsideBody: true, // 原文链接
};

const config: BrowserAdapterConfig = {
  platform: 'wechat',
  name: '微信公众号',
  version: '1.0.0',
  capabilities,
  // 新建图文素材页（登录后 mp.weixin.qq.com 后台）
  editorUrl: 'https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=77',
  readySelectors: ['#title', '.rich_media_content'],
  titleSelectors: ['#title', 'input[placeholder*="标题"]'],
  bodySelectors: ['.rich_media_content [contenteditable="true"]', '#editor_raw', '.rich_media_content'],
  saveSelectors: ['button:has-text("保存为草稿")', 'a:has-text("保存为草稿")', '#save'],
  bodyMode: 'html-clipboard',
  summarySelectors: ['textarea[placeholder*="摘要"]', '#digest'],
  savedTextHint: '草稿',
  // 以下发布选择器为首次推导值，需用真实账号 + doctor 校准 [待验证]
  publishSelectors: ['button:has-text("发表")', 'a:has-text("发表")'],
  confirmSelectors: ['button:has-text("确认")', 'button:has-text("确定")'],
  publishedTextHint: '发表成功',
  uploadInputSelectors: ['input[type=file]', '#upload input[type=file]'], // [待验证]
  externalLinkSelectors: ['#source_url', 'input[placeholder*="原文"]'], // [待验证]
  coverInputSelectors: ['#cover input[type=file]', '.cover input[type=file]'], // [待验证]
};

export const WECHAT_CONFIG = config;
export class WechatAdapter extends BrowserAdapter {
  constructor() { super(config); }
}
