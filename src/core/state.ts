import type { TaskStatus, PlatformId } from './types.js';
import { LOCKED_STATUSES } from './types.js';
import { getTask } from '../store/db.js';

export { canTransition, assertTransition, TRANSITIONS } from './transitions.js';

/** 判断某平台任务是否被锁定（不可重跑） */
export function isLocked(runId: string, platform: PlatformId, force: boolean): boolean {
  if (force) return false;
  const task = getTask(runId, platform);
  if (!task) return false;
  return LOCKED_STATUSES.includes(task.status);
}
