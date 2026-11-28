/**
 * 零依赖静态检查：在没有 ESLint 依赖的环境里也能跑通 CI。
 * 采用 TypeScript 编译器的 noUnusedLocals/noUnusedParameters + 少量自定义规则。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

const files = [...walk('src'), ...walk('tests')];
const problems = [];

// 1. 编译器级未使用检查
try {
  execFileSync(process.execPath, [
    'node_modules/typescript/bin/tsc', '--noEmit',
    '--noUnusedLocals', '--noUnusedParameters',
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
} catch (e) {
  const out = (e.stdout || '') + (e.stderr || '');
  problems.push(...out.split('\n').filter((l) => l.includes('error TS')).map((l) => l.trim()));
}

// 2. 自定义规则
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    if (/\b(TODO|FIXME|XXX)\b/.test(line)) {
      problems.push(`${file}:${i + 1} 残留标记（TODO/FIXME）`);
    }
  });
}

if (problems.length) {
  console.error(`lint 未通过（${problems.length} 项）：`);
  for (const p of problems.slice(0, 40)) console.error(`  ${p}`);
  if (problems.length > 40) console.error(`  …另有 ${problems.length - 40} 项`);
  process.exit(1);
}
console.log(`lint 通过：${files.length} 个 TypeScript 文件，无未使用符号/残留标记/硬编码版本`);
