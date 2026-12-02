import { describe, it, expect, vi } from 'vitest';

const { tmp, articlePath } = vi.hoisted(() => {
  const tmp = `/tmp/mdpub-collect-math-${process.pid}`;
  return { tmp, articlePath: `${tmp}/articles/math.md` };
});

vi.mock('../../src/core/paths.js', () => ({
  PROJECT_ROOT: tmp,
  ARTICLES_DIR: `${tmp}/articles`,
  DATA_DIR: `${tmp}/.data`,
  CONFIG_DIR: `${tmp}/config`,
  USER_CONFIG_DIR: tmp,
}));

import fs from 'node:fs';
import path from 'node:path';
import { parseArticle } from '../../src/core/frontmatter.js';
import { collectAssets } from '../../src/assets/collect.js';

describe('公式收集与渲染识别一致', () => {
  it('不收集代码块和行内代码中的美元符号', () => {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(articlePath), { recursive: true });
    fs.writeFileSync(
      articlePath,
      '---\ntitle: 公式收集\n---\n\n```js\nconst x = "$1";\n```\n\n行内 `$2$`，正文 $3$。\n',
      'utf8',
    );
    const { article } = parseArticle(articlePath);
    const mathAssets = collectAssets(article).assets.filter((a) => a.kind === 'math');

    expect(mathAssets.map((a) => a.source)).toEqual(['3']);
  });
});
