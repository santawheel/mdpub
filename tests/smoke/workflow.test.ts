import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const { tmp } = vi.hoisted(() => ({ tmp: `/tmp/mdpub-workflow-${process.pid}` }));

vi.mock('../../src/core/paths.js', () => ({
  PROJECT_ROOT: tmp,
  DATA_DIR: `${tmp}/.data`,
  CREDENTIALS_PATH: `${tmp}/credentials.enc.json`,
}));

import { manifestToViewModel } from '../../src/core/manifest.js';
import { applyConfigOverrides } from '../../src/adapters/config-overrides.js';
import { VERSION } from '../../src/version.js';

const baseCfg = {
  platform: 'juejin' as const,
  name: '稀土掘金',
  version: '1.0.0',
  capabilities: {} as never,
  editorUrl: 'https://juejin.cn/editor/drafts/new',
  titleSelectors: ['input[placeholder*="标题"]'],
  bodySelectors: ['.CodeMirror'],
  saveSelectors: ['button:has-text("保存")'],
  bodyMode: 'markdown' as const,
  readySelectors: ['.CodeMirror'],
};

describe('确认单与外置配置', () => {
  it('manifestToViewModel 输出每平台标题/摘要/正文快照', () => {
    const vm = manifestToViewModel({
      runId: 'run_test',
      articlePath: '/tmp/a.md',
      articleHash: 'h',
      createdAt: '2026-01-01T00:00:00.000Z',
      platforms: ['juejin'],
      payloads: {
        juejin: {
          platform: 'juejin', title: '标题', summary: '摘要', body: '正文',
          tags: [], overrides: {}, assetHashes: [], rendererVersion: '1.1.0',
        },
      },
      assetUrls: {},
      adapterVersions: { juejin: '1.0.0' },
    });
    expect(vm.runId).toBe('run_test');
    expect(vm.platforms[0]).toMatchObject({ id: 'juejin', title: '标题', summary: '摘要', body: '正文', adapterVersion: '1.0.0' });
  });

  it('config/adapters.json 覆盖选择器，savedUrlPattern 字符串转正则', () => {
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'config', 'adapters.json'), JSON.stringify({
      juejin: {
        titleSelectors: ['#new-title'],
        savedUrlPattern: '/p/\\d+',
      },
    }));
    const cfg = applyConfigOverrides(baseCfg);
    expect(cfg.titleSelectors).toEqual(['#new-title']);
    expect(cfg.bodySelectors).toEqual(baseCfg.bodySelectors); // 未覆盖项保留
    expect(cfg.savedUrlPattern?.test('https://juejin.cn/p/123')).toBe(true);
  });

  it('版本唯一真源与 package.json 一致', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
    expect(VERSION).toBe(pkg.version);
  });
});
