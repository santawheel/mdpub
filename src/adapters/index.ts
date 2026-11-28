import type { Adapter, PlatformId } from '../core/types.js';
import { CnblogsAdapter } from './cnblogs.js';

const registry: Partial<Record<PlatformId, Adapter>> = {
  cnblogs: new CnblogsAdapter(),
};

export function getAdapter(platform: PlatformId): Adapter | null {
  return registry[platform] ?? null;
}

export function listAdapters(): Adapter[] {
  return Object.values(registry).filter((a): a is Adapter => a !== null);
}

export function implementedPlatforms(): PlatformId[] {
  return Object.keys(registry) as PlatformId[];
}
