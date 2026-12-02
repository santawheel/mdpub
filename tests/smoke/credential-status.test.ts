import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const credPath = `/tmp/mdpub-cred-status-${process.pid}.json`;

vi.mock('../../src/core/paths.js', () => ({
  CREDENTIALS_PATH: credPath,
  PROJECT_ROOT: '/tmp',
  DATA_DIR: '/tmp',
  ARTICLES_DIR: '/tmp',
  CONFIG_DIR: '/tmp',
}));

process.env.MDPUB_CREDENTIAL_STORE = 'file';

describe('凭据损坏状态', () => {
  it('解密失败时返回 corrupted 而不是空凭据', async () => {
    fs.mkdirSync(path.dirname(credPath), { recursive: true });
    fs.writeFileSync(credPath, '{not json', 'utf8');

    const credentials = await import('../../src/auth/credentials.js');
    const status = credentials.getCredentialStatus();

    expect(status.corrupted).toBe(true);
    expect(status.message).toContain('凭据损坏');

    credentials.saveCredentials({});
    const repaired = credentials.getCredentialStatus();
    expect(repaired.corrupted).toBe(false);
    fs.rmSync(credPath, { force: true });
  });
});
