/** 平台标识 */
export type PlatformId = 'cnblogs' | 'juejin' | 'csdn' | 'zhihu' | 'wechat';

export const ALL_PLATFORMS: PlatformId[] = ['cnblogs', 'juejin', 'csdn', 'zhihu', 'wechat'];

/** 平台能力声明——由适配器自行提供，核心不内置平台知识 */
export interface Capabilities {
  /** 是否原生支持 Markdown 正文 */
  markdown: boolean;
  /** 是否支持 LaTeX（false 则预渲染 PNG） */
  math: boolean;
  /** 是否支持内嵌 SVG/Mermaid（false 则预渲染 PNG） */
  mermaid: boolean;
  /** 是否支持脚注语法 */
  footnotes: boolean;
  /** 是否支持任务列表语法 */
  taskList: boolean;
  /** 鉴权类型 */
  authType: 'cookie' | 'storageState' | 'api' | 'browser' | 'token';
  /** 封面宽高比，如 900/383；null 表示无强制封面比例 */
  coverRatio: number | null;
  /** 标题最大长度 */
  maxTitle: number;
  /** 摘要最大长度 */
  maxSummary: number;
  /** 摘要最小长度（0 表示不强制） */
  minSummary: number;
  /** 正文纯文本最大长度 */
  maxBody: number;
  /** 是否必须在正文之外存放链接（公众号「阅读原文」） */
  externalLinkOutsideBody: boolean;
}

/** 平台特写字面量联合，便于 future 扩展 */
export interface PlatformOverrides {
  category?: string;
  tags?: string[];
  topics?: string[];
  author?: string;
  column?: string;
  cover?: string;
  [key: string]: unknown;
}

/** 发布后的回执，由 sync 写回 frontmatter */
export interface PublishedRef {
  id: string;
  url?: string;
  at: string;
  status?: string;
}

/** 文章输入：frontmatter + 正文 */
export interface Article {
  /** 源文件路径 */
  sourcePath: string;
  /** 标题 */
  title: string;
  /** 摘要 */
  summary: string;
  /** 标签 */
  tags: string[];
  /** 封面相对路径 */
  cover?: string;
  /** 作者 */
  author?: string;
  /** 原始 Markdown 正文 */
  body: string;
  /** 平台覆盖项 */
  platforms: Partial<Record<PlatformId, PlatformOverrides>>;
  /** 已发布回执 */
  published?: Partial<Record<PlatformId, PublishedRef>>;
  /** 原始 frontmatter（完整保留，便于回写） */
  rawFrontmatter: Record<string, unknown>;
}

/** 素材类型 */
export type AssetKind = 'image' | 'math' | 'mermaid';

/** 素材清单条目 */
export interface Asset {
  /** 内容哈希 sha256（不含扩展名） */
  hash: string;
  /** 素材类型 */
  kind: AssetKind;
  /** 本地绝对路径（原始文件或预渲染产物） */
  localPath: string;
  /** 原始 Markdown 中的引用（如 ./assets/arch.png 或 $$...$$） */
  originalRef: string;
  /** MIME 类型 */
  mimeType: string;
  /** 文件字节数 */
  size: number;
  /** 原始源码（math/mermaid），用于真实渲染；普通图片无此字段 */
  source?: string;
}

/** 素材清单 */
export interface AssetManifest {
  assets: Asset[];
}

/** 某平台渲染后的载荷 */
export interface RenderedPayload {
  platform: PlatformId;
  /** 正文（原生 Markdown 或 HTML，取决于 capabilities.markdown） */
  body: string;
  /** 标题 */
  title: string;
  /** 摘要 */
  summary: string;
  /** 封面本地路径（已按平台裁切/转换，如有） */
  coverPath?: string;
  /** 需要放到正文之外的原文链接（公众号「阅读原文」） */
  externalLink?: string;
  /** 标签 */
  tags: string[];
  /** 平台覆盖项合并后的结果 */
  overrides: PlatformOverrides;
  /** 该载荷用到的素材哈希列表 */
  assetHashes: string[];
  /** 渲染器版本，用于 manifest 快照 */
  rendererVersion: string;
}

/** 素材 URL 映射：平台 -> 哈希 -> 远程 URL */
export type AssetUrlMap = Partial<Record<PlatformId, Record<string, string>>>;

/** 校验结果 */
export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

/** 运行状态机状态 */
export type TaskStatus =
  | 'planned'
  | 'rendering'
  | 'drafted'
  | 'awaiting_confirm'
  | 'publishing'
  | 'verifying'
  | 'published'
  /** 草稿已存入平台，发表需人工完成；绝不可误标为 published */
  | 'manual-required'
  | 'failed'
  | 'skipped';

/** 不允许重跑的锁定状态 */
export const LOCKED_STATUSES: TaskStatus[] = [
  'drafted',
  'awaiting_confirm',
  'publishing',
  'verifying',
  'published',
  'manual-required',
];

/** 数据库行：run */
export interface RunRecord {
  id: string;
  articlePath: string;
  articleHash: string;
  createdAt: string;
  updatedAt: string;
  status: string;
  note?: string;
  dryRun: boolean;
  confirmedAt?: string;
}

/** 数据库行：task（每个平台一条） */
export interface TaskRecord {
  id: number;
  runId: string;
  platform: PlatformId;
  status: TaskStatus;
  draftId?: string;
  draftUrl?: string;
  postId?: string;
  url?: string;
  error?: string;
  receipt?: string;
  adapterVersion?: string;
  rendererVersion?: string;
  attempt: number;
  superseded: boolean;
  createdAt: string;
  updatedAt: string;
}

/** 发布快照 */
export interface PublishManifest {
  runId: string;
  articlePath: string;
  articleHash: string;
  createdAt: string;
  platforms: PlatformId[];
  payloads: Partial<Record<PlatformId, RenderedPayload>>;
  assetUrls: AssetUrlMap;
  adapterVersions: Partial<Record<PlatformId, string>>;
}

/** 适配器接口 */
export interface Adapter {
  readonly id: PlatformId;
  readonly version: string;
  readonly capabilities: Capabilities;

  /** 校验文章在该平台是否满足字段约束 */
  validate(article: Article): ValidationResult;

  /** 检查登录态/凭据是否有效 */
  checkAuth(): Promise<AuthResult>;

  /** 平台侧查重：按标题或内容哈希回读，已存在则返回 */
  findExisting(article: Article): Promise<ExistingRef | null>;

  /** 上传素材到平台图床，返回 哈希->URL 映射 */
  uploadAssets(assets: Asset[], article: Article): Promise<Record<string, string>>;

  /** 创建草稿；dryRun 时不调真实接口，仅返回模拟回执 */
  createDraft(payload: RenderedPayload, assetUrls: Record<string, string>, dryRun: boolean): Promise<DraftRef>;

  /** 发布（公众号不实现） */
  publish?(draftRef: DraftRef): Promise<PublishResult>;

  /** 回读验证 */
  verify(ref: DraftRef | PublishResult): Promise<VerifyResult>;
}

export interface AuthResult {
  ok: boolean;
  message: string;
  /** 恢复动作，如重新登录命令 */
  recovery?: string;
  /** 鉴权缓存到期时间（毫秒时间戳） */
  validUntil?: number;
}

export interface ExistingRef {
  id: string;
  url?: string;
  title: string;
  matchedBy: 'title' | 'hash';
}

export interface DraftRef {
  id: string;
  platform: PlatformId;
  dryRun: boolean;
  url?: string;
  note?: string;
}

export interface PublishResult {
  id: string;
  platform: PlatformId;
  url?: string;
  status: string;
  message?: string;
}

export interface VerifyResult {
  ok: boolean;
  url?: string;
  status: string;
  message: string;
}
