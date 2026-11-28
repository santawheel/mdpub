/**
 * 凭据加密主密钥：优先存系统钥匙串（macOS Keychain / Linux secret-tool），
 * 同机其他进程无法直接读取；不可用时回退到机器派生密钥并明确提示。
 *
 * 旧版本用 hostname + 固定盐派生，任何同机进程都能解密。这里读取旧凭据时
 * 会自动迁移到新密钥，历史文件无需用户手动处理。
 */
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const SERVICE = 'mdpub.master.key';
const ACCOUNT = 'mdpub';
const warned = new Set<string>();

function warnOnce(msg: string): void {
  if (warned.has(msg)) return;
  warned.add(msg);
  console.warn(`[mdpub] 安全提示：${msg}`);
}

/** 旧版派生方式（仅用于迁移历史凭据，及显式 MDPUB_CREDENTIAL_STORE=file） */
export function legacySecret(salt: Buffer): Buffer {
  return crypto.scryptSync(`mdpub:${os.hostname()}`, salt, 32);
}

function keychainRead(): string | null {
  if (process.platform === 'darwin') {
    try {
      const out = execFileSync('security',
        ['find-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 });
      const hex = out.trim();
      return /^[0-9a-f]{64}$/i.test(hex) ? hex : null;
    } catch {
      return null;
    }
  }
  if (process.platform === 'linux') {
    try {
      const out = execFileSync('secret-tool', ['lookup', 'service', SERVICE, 'account', ACCOUNT],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 });
      const hex = out.trim();
      return /^[0-9a-f]{64}$/i.test(hex) ? hex : null;
    } catch {
      return null;
    }
  }
  return null;
}

function keychainWrite(hex: string): boolean {
  if (process.platform === 'darwin') {
    try {
      execFileSync('security', [
        'add-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w', hex, '-U',
      ], { stdio: 'ignore', timeout: 5000 });
      return true;
    } catch {
      return false;
    }
  }
  if (process.platform === 'linux') {
    try {
      execFileSync('secret-tool', ['store', 'service', SERVICE, 'account', ACCOUNT],
        { input: hex, stdio: ['pipe', 'ignore', 'ignore'], timeout: 5000 });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/** 取 32 字节主密钥。salt 用于把主密钥绑到本次加密（不等同于口令派生） */
export function getMasterKey(salt: Buffer): Buffer {
  if (process.env.MDPUB_CREDENTIAL_STORE === 'file') return legacySecret(salt);

  const stored = keychainRead();
  if (stored) {
    // 把随机主密钥与本次 salt 混合，保持 AES-GCM 每次加密的独立性
    return crypto.createHash('sha256').update(Buffer.from(stored, 'hex')).update(salt).digest();
  }
  const fresh = crypto.randomBytes(32);
  if (keychainWrite(fresh.toString('hex'))) {
    return crypto.createHash('sha256').update(fresh).update(salt).digest();
  }
  warnOnce('系统钥匙串不可用，凭据改用机器标识派生加密（防护强度较低）。建议安装系统钥匙串服务后重新登录。');
  return legacySecret(salt);
}
