import type { TaskStatus } from './types.js';

/** 合法状态迁移表（唯一真源，db 层更新状态时强制校验） */
export const TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  planned: ['rendering', 'skipped', 'failed'],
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
