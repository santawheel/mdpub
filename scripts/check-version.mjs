import fs from 'node:fs';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const src = fs.readFileSync('src/version.ts', 'utf8');
const match = src.match(/export const VERSION = '([^']+)'/);
if (!match) {
  console.error('src/version.ts 未找到 VERSION 常量');
  process.exit(1);
}
if (match[1] !== pkg.version) {
  console.error(`版本不一致：package.json=${pkg.version}，src/version.ts=${match[1]}`);
  process.exit(1);
}
for (const file of ['src/cli/index.ts', 'src/mcp/index.ts']) {
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes("from '../version.js'")) {
    console.error(`${file} 未引用统一版本源`);
    process.exit(1);
  }
  if (/version:\s*['"]\d+\.\d+\.\d+['"]/.test(text) || /\.version\(['"]\d+\.\d+\.\d+['"]\)/.test(text)) {
    console.error(`${file} 存在硬编码版本，请改用 VERSION`);
    process.exit(1);
  }
}
console.log(`版本一致：${pkg.version}`);
