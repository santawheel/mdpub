import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

/**
 * 工程根目录。
 * 打包后 dist/ 与源码 src/ 层级不同，不能用 import.meta.dirname 推算；
 * 统一从当前工作目录（CLI / Web 均从工程根启动）或环境变量获取。
 */
function findProjectRoot(): string {
  if (process.env.MDPUB_ROOT) return path.resolve(process.env.MDPUB_ROOT);
  return process.cwd();
}

/** 工程根目录 */
export const PROJECT_ROOT = findProjectRoot();

/** 文章目录 */
export const ARTICLES_DIR = path.join(PROJECT_ROOT, 'articles');

/** 配置目录 */
export const CONFIG_DIR = path.join(PROJECT_ROOT, 'config');

/** 数据目录（SQLite、manifest、日志） */
export const DATA_DIR = path.join(PROJECT_ROOT, '.data');

/** 用户级配置目录（凭据加密文件放这里，不进 git） */
export const USER_CONFIG_DIR = path.join(os.homedir(), '.mdpub');

export const DB_PATH = path.join(DATA_DIR, 'mdpub.db');
export const CREDENTIALS_PATH = path.join(USER_CONFIG_DIR, 'credentials.enc.json');

export function ensureDirs(): void {
  for (const dir of [ARTICLES_DIR, CONFIG_DIR, DATA_DIR, USER_CONFIG_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/** 解析文章路径：接受绝对路径或相对 articles/ 的路径 */
export function resolveArticlePath(input: string): string {
  if (path.isAbsolute(input)) return input;
  // 先尝试直接作为路径（相对于 cwd）
  const direct = path.resolve(input);
  if (fs.existsSync(direct)) return direct;
  // 再尝试 articles/ 下
  return path.join(ARTICLES_DIR, input);
}
