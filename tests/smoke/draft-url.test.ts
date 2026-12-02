import { describe, it, expect, vi, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const { tmp, dbPath, credPath, articlePath } = vi.hoisted(() => {
  const tmp = `/tmp/mdpub-draft-url-${process.pid}`;
  return {
    tmp,
    dbPath: `${tmp}/.data/mdpub.db`,
    credPath: `${tmp}/credentials.enc.json`,
    articlePath: `${tmp}/articles/draft-url.md`,
  };
});

vi.mock('../../src/core/paths.js', () => ({
  PROJECT_ROOT: tmp,
  ARTICLES_DIR: path.join(tmp, 'articles'),
  DATA_DIR: path.join(tmp, '.data'),
  CONFIG_DIR: path.join(tmp, 'config'),
  USER_CONFIG_DIR: tmp,
  DB_PATH: dbPath,
  CREDENTIALS_PATH: credPath,
}));

vi.mock('../../src/adapters/index.js', () => ({
  getAdapter: () => ({
    id: 'juejin',
    name: '稀土掘金',
    version: '1.0.0',
    implemented: true,
    capabilities: {
      markdown: false, math: true, mermaid: true, footnotes: false, taskList: false,
      authType: 'storageState', coverRatio: null, maxTitle: 100, maxSummary: 200,
      minSummary: 0, maxBody: 100000, externalLinkOutsideBody: false,
    },
    validate: () => ({ errors: [], warnings: [] }),
    createDraft: async () => ({
      id: 'draft-7', platform: 'juejin', dryRun: true,
      url: 'https://juejin.example.com/drafts/7',
    }),
    uploadAssets: async () => ({}),
  }),
}));

import { parseArticle } from '../../src/core/frontmatter.js';
import { runPipeline } from '../../src/core/pipeline.js';
import { getTasks } from '../../src/store/db.js';

describe('草稿 URL 持久化', () => {
  beforeAll(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(articlePath), { recursive: true });
    fs.writeFileSync(articlePath, '---\ntitle: 草稿 URL 测试\n---\n\n正文。\n', 'utf8');
  });

  it('把 createDraft 返回的 url 写入 tasks.draft_url', async () => {
    const { article } = parseArticle(articlePath);
    const result = await runPipeline(article, { dryRun: true, force: true, platforms: ['juejin'] });

    expect(getTasks(result.runId)[0].draftUrl).toBe('https://juejin.example.com/drafts/7');
  });
});
