import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import type { PlatformId } from '../core/types.js';
import { CREDENTIALS_PATH } from '../core/paths.js';
import { getMasterKey, legacySecret } from './master-key.js';
import { clearAuthCache } from './auth-cache.js';

/** 凭据存储格式：使用机器绑定的 AES-256-GCM 加密，密钥由机器标识派生 */
interface EncryptedStore {
  version: 1;
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

export type CredentialMap = Partial<Record<PlatformId, Record<string, string>>>;

let credentialError: string | null = null;

function readStore(): EncryptedStore | null {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    credentialError = null;
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf8')) as EncryptedStore;
  } catch {
    credentialError = '凭据损坏：文件格式错误，请重新登录';
    return null;
  }
}

function decryptWith(store: EncryptedStore, key: Buffer): string | null {
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(store.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(store.tag, 'hex'));
    return Buffer.concat([
      decipher.update(Buffer.from(store.ciphertext, 'hex')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}

export function loadCredentials(): CredentialMap {
  const store = readStore();
  if (!store) return {};
  const salt = Buffer.from(store.salt, 'hex');
  // 优先用系统钥匙串里的主密钥；失败则尝试旧版机器派生密钥并自动迁移
  const plain = decryptWith(store, getMasterKey(salt));
  if (plain !== null) {
    try {
      const creds = JSON.parse(plain) as CredentialMap;
      credentialError = null;
      return creds;
    } catch {
      credentialError = '凭据内容损坏，请重新登录';
      return {};
    }
  }
  const legacy = decryptWith(store, legacySecret(salt));
  if (legacy === null) {
    credentialError = '凭据解密失败，请重新登录';
    return {};
  }
  try {
    const creds = JSON.parse(legacy) as CredentialMap;
    saveCredentials(creds); // 用新主密钥重写，完成无感迁移
    credentialError = null;
    return creds;
  } catch {
    credentialError = '凭据内容损坏，请重新登录';
    return {};
  }
}

export function getCredentialStatus(): { corrupted: boolean; message?: string } {
  loadCredentials();
  return credentialError ? { corrupted: true, message: credentialError } : { corrupted: false };
}

export function saveCredentials(creds: CredentialMap): void {
  const salt = crypto.randomBytes(16);
  const key = getMasterKey(salt);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(creds), 'utf8'),
    cipher.final(),
  ]);
  const store: EncryptedStore = {
    version: 1,
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    tag: cipher.getAuthTag().toString('hex'),
    ciphertext: encrypted.toString('hex'),
  };
  fs.mkdirSync(path.dirname(CREDENTIALS_PATH), { recursive: true });
  fs.writeFileSync(CREDENTIALS_PATH, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
  credentialError = null;
}

export function setCredential(platform: PlatformId, values: Record<string, string>): void {
  const creds = loadCredentials();
  creds[platform] = { ...(creds[platform] ?? {}), ...values };
  saveCredentials(creds);
  clearAuthCache(platform);
}

/** 真正移除某平台的凭据。setCredential 是合并语义，传 {} 不会删除已有字段。 */
export function clearCredential(platform: PlatformId): void {
  const creds = loadCredentials();
  delete creds[platform];
  saveCredentials(creds);
  clearAuthCache(platform);
}

export function getCredential(platform: PlatformId): Record<string, string> | null {
  return loadCredentials()[platform] ?? null;
}

export function hasCredential(platform: PlatformId): boolean {
  const cred = getCredential(platform);
  // 清空凭据会留下 {}，必须按实际字段判断，否则「清除凭据」后仍显示已配置
  return !!cred && Object.values(cred).some((v) => typeof v === 'string' && v.length > 0);
}
