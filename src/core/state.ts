import type { TaskStatus, PlatformId } from './types.js';
import { LOCKED_STATUSES } from './types.js';
import { getTask } from '../store/db.js';

/** 判断某平台任务是否被锁定（不可重跑） */
export function isLocked(runId: string, platform: PlatformId, force: boolean): boolean {
  if (force) return false;
  const task = getTask(runId, platform);
  if (!task) return false;
  return LOCKED_STATUSES.includes(task.status);
}

/** 合法状态迁移表 */
const TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  planned: ['rendering', 'skipped'],
  rendering: ['drafted', 'failed'],
  drafted: ['awaiting_confirm', 'failed'],
  awaiting_confirm: ['publishing', 'failed'],
  publishing: ['verifying', 'manual-required', 'failed'],
  verifying: ['published', 'manual-required', 'failed'],
  published: [],
  'manual-required': [],
  failed: ['planned'],
  skipped: ['planned'],
};

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTransition(from: TaskStatus, to: TaskStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`非法状态迁移：${from} → ${to}`);
  }
}
