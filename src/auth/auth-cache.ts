import type { AuthResult, PlatformId } from '../core/types.js';

const cache = new Map<PlatformId, { validUntil: number; result: AuthResult }>();

export function getAuthCache(platform: PlatformId) {
  return cache.get(platform);
}

export function setAuthCache(platform: PlatformId, validUntil: number, result: AuthResult) {
  cache.set(platform, { validUntil, result });
}

export function clearAuthCache(platform?: PlatformId) {
  if (platform) cache.delete(platform);
  else cache.clear();
}
