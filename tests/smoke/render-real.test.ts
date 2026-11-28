import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { findChromePath } from '../../src/auth/browser-login.js';
import { renderMathPng, renderMermaidPng } from '../../src/assets/diagram.js';

const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const hasChrome = !!findChromePath();

describe.skipIf(!hasChrome)('素材真实渲染（本机 Chrome）', () => {
  it('KaTeX 公式生成真实 PNG，而非 1×1 占位图', async () => {
    const buf = await renderMathPng('E = mc^2');
    expect(buf.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
    expect(buf.length).toBeGreaterThan(1000);
  }, 30000);

  it('Mermaid 图生成真实 PNG', async () => {
    const buf = await renderMermaidPng('graph TD;\n  A-->B;\n  B-->C;');
    expect(buf.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
    expect(buf.length).toBeGreaterThan(1000);
  }, 30000);

  it('非法公式抛错，不让空白图混进文章', async () => {
    await expect(renderMathPng('\\frac{1}{')).rejects.toThrow(/KaTeX|失败/);
  }, 30000);
});
