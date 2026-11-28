import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import type { PlatformId } from '../core/types.js';
import { CREDENTIALS_PATH } from '../core/paths.js';

/** 凭据存储格式：使用机器绑定的 AES-256-GCM 加密，密钥由机器标识派生 */
interface EncryptedStore {
  version: 1;
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

export type CredentialMap = Partial<Record<PlatformId, Record<string, string>>>;

function machineSecret(salt: Buffer): Buffer {
  // 用 hostname + 固定应用盐派生；不追求对抗攻击者，只防明文泄露进 git/备份
  const host = os.hostname();
  return crypto.scryptSync(`mdpub:${host}`, salt, 32);
}

function readStore(): EncryptedStore | null {
  if (!fs.existsSync(CREDENTIALS_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf8')) as EncryptedStore;
  } catch {
    return null;
  }
}

export function loadCredentials(): CredentialMap {
  const store = readStore();
  if (!store) return {};
  try {
    const salt = Buffer.from(store.salt, 'hex');
    const key = machineSecret(salt);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(store.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(store.tag, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(store.ciphertext, 'hex')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8')) as CredentialMap;
  } catch {
    return {};
  }
}

export function saveCredentials(creds: CredentialMap): void {
  const salt = crypto.randomBytes(16);
  const key = machineSecret(salt);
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
}

export function setCredential(platform: PlatformId, values: Record<string, string>): void {
  const creds = loadCredentials();
  creds[platform] = { ...(creds[platform] ?? {}), ...values };
  saveCredentials(creds);
}

/** 真正移除某平台的凭据。setCredential 是合并语义，传 {} 不会删除已有字段。 */
export function clearCredential(platform: PlatformId): void {
  const creds = loadCredentials();
  delete creds[platform];
  saveCredentials(creds);
}

export function getCredential(platform: PlatformId): Record<string, string> | null {
  return loadCredentials()[platform] ?? null;
}

export function hasCredential(platform: PlatformId): boolean {
  const cred = getCredential(platform);
  // 清空凭据会留下 {}，必须按实际字段判断，否则「清除凭据」后仍显示已配置
  return !!cred && Object.values(cred).some((v) => typeof v === 'string' && v.length > 0);
}
