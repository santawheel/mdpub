import { defineConfig } from 'tsup';

// esbuild 会把 `node:sqlite` 改写成裸 `sqlite`，导致运行时 ERR_MODULE_NOT_FOUND。
// 用 onResolve 插件把它还原成带 node: 前缀的内置模块。
const preserveNodeBuiltins = {
  name: 'preserve-node-builtins',
  setup(build: { onResolve: (filter: RegExp, cb: (args: { path: string }) => { path: string; external: boolean } | undefined) => void }) {
    build.onResolve({ filter: /^sqlite$/ }, () => ({ path: 'node:sqlite', external: true }));
  },
};

export default defineConfig({
  entry: {
    'cli/index': 'src/cli/index.ts',
    'mcp/index': 'src/mcp/index.ts',
    'web/index': 'src/web/index.ts',
  },
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  splitting: true,
  banner: { js: '#!/usr/bin/env node' },
  external: ['better-sqlite3', 'node:sqlite', 'playwright-core'],
  esbuildPlugins: [preserveNodeBuiltins],
});
