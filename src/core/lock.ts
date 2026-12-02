/**
 * 文章级互斥锁：同一篇文章同时只能有一个 run，避免连点两次生成两套平台草稿。
 * 用文件锁而非进程内 Set，CLI / Web / MCP 多入口同样生效。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './paths.js';

const LOCK_DIR = path.join(DATA_DIR, 'locks');
const STALE_MS = 30 * 60 * 1000;

function lockFile(articlePath: string): string {
  const key = crypto.createHash('sha256').update(path.resolve(articlePath)).digest('hex').slice(0, 24);
  return path.join(LOCK_DIR, `${key}.lock`);
}

function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function writeLockStamp(file: string): void {
  fs.writeFileSync(file, `pid=${process.pid} at=${new Date().toISOString()}`);
}

export async function withArticleLock<T>(articlePath: string, fn: () => Promise<T>): Promise<T> {
  fs.mkdirSync(LOCK_DIR, { recursive: true });
  const file = lockFile(articlePath);
  const acquire = (): number | null => {
    try {
      return fs.openSync(file, 'wx');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') return null;
      throw e;
    }
  };

  let fd = acquire();
  while (fd === null) {
    let stale = false;
    try {
      const content = fs.readFileSync(file, 'utf8');
      const ts = Date.parse(content.match(/at=(\S+)/)?.[1] ?? '');
      const pid = Number(content.match(/pid=(\d+)/)?.[1]);
      stale = !Number.isFinite(ts) || Date.now() - ts > STALE_MS || !pidAlive(pid);
    } catch {
      stale = true; // 锁文件读不到，视为损坏可清理
    }
    if (!stale) {
      throw new Error(`文章正在处理中，请等待当前任务结束后重试：${path.basename(articlePath)}`);
    }
    try { fs.unlinkSync(file); } catch { /* 已被其他进程清理 */ }
    fd = acquire();
  }

  let heartbeat: ReturnType<typeof setInterval> | undefined;
  try {
    writeLockStamp(file);
    heartbeat = setInterval(() => {
      try { writeLockStamp(file); } catch { /* 锁文件已被清理 */ }
    }, 60 * 1000);
    heartbeat.unref?.();
    return await fn();
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    try { fs.closeSync(fd); } catch { /* ignore */ }
    try { fs.unlinkSync(file); } catch { /* ignore */ }
  }
}
