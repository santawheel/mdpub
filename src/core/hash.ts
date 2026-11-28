import crypto from 'node:crypto';

/** 计算内容的 sha256 十六进制字符串 */
export function sha256(content: string | Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

/** 短哈希，用于 runId 等可读标识 */
export function shortHash(content: string | Buffer, length = 8): string {
  return sha256(content).slice(0, length);
}
