import type { Adapter, PlatformId } from '../core/types.js';
import { CnblogsAdapter } from './cnblogs.js';
import { JuejinAdapter } from './juejin.js';
import { CsdnAdapter } from './csdn.js';
import { ZhihuAdapter } from './zhihu.js';
import { WechatAdapter } from './wechat.js';

const registry: Partial<Record<PlatformId, Adapter>> = {
  cnblogs: new CnblogsAdapter(),
  juejin: new JuejinAdapter(),
  csdn: new CsdnAdapter(),
  zhihu: new ZhihuAdapter(),
  wechat: new WechatAdapter(),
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
