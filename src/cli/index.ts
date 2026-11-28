import { Command } from 'commander';
import chalk from 'chalk';
import { parseArticle, articleHash, writeBackPublished } from '../core/frontmatter.js';
import { resolveArticlePath, DATA_DIR } from '../core/paths.js';
import { runPipeline } from '../core/pipeline.js';
import { confirmRun } from '../core/confirm.js';
import { loadManifest, manifestToViewModel } from '../core/manifest.js';
import { getAdapter, implementedPlatforms } from '../adapters/index.js';
import { getRun, getTasks } from '../store/db.js';
import { setCredential, getCredential } from '../auth/credentials.js';
import { ALL_PLATFORMS, type PlatformId } from '../core/types.js';
import { VERSION } from '../version.js';

const program = new Command();

program
  .name('mdpub')
  .description('一次写作，五处分发：Markdown 统一发布工具')
  .version(VERSION);

type Action = (...args: any[]) => void | Promise<void>;

function report(e: unknown): void {
  console.error(chalk.red(`错误：${(e as Error).message}`));
  process.exitCode = 1;
}

/** 统一错误出口：把校验/文件错误收敛成一行提示，不向用户抛 stack trace */
function safe(fn: Action): Action {
  return (...args: any[]) => {
    try {
      const r = fn(...args);
      if (r && typeof (r as Promise<void>).catch === 'function') {
        (r as Promise<void>).catch(report);
      }
    } catch (e) {
      report(e);
    }
  };
}

function collectSet(value: string, prev: string[]): string[] {
  return [...prev, value];
}

/** 校验命令 */
program
  .command('validate <file>')
  .description('校验文章的 frontmatter 与各平台字段约束')
  .option('-p, --platforms <list>', '逗号分隔的平台', 'all')
  .action(safe((file: string, opts: { platforms: string }) => {
    const { article, warnings } = parseArticle(resolveArticlePath(file));
    const platforms = parsePlatforms(opts.platforms);
    console.log(chalk.bold(`\n文章：${article.title}`));
    console.log(`路径：${article.sourcePath}`);
    console.log(`内容哈希：${articleHash(article).slice(0, 16)}…`);
    console.log(`摘要：${article.summary.slice(0, 60)}${article.summary.length > 60 ? '…' : ''}`);
    console.log(`标签：${article.tags.join(', ') || '(无)'}`);
    for (const w of warnings) console.log(chalk.yellow(`  ⚠ ${w}`));

    let hasError = false;
    for (const platform of platforms) {
      const adapter = getAdapter(platform);
      if (!adapter) {
        console.log(chalk.gray(`  ○ ${platform}: 适配器未实现`));
        continue;
      }
      const result = adapter.validate(article);
      if (result.errors.length) {
        hasError = true;
        console.log(chalk.red(`  ✗ ${platform}: ${result.errors.join('; ')}`));
      } else {
        console.log(chalk.green(`  ✓ ${platform}: 通过`));
      }
      for (const w of result.warnings) console.log(chalk.yellow(`    ⚠ ${w}`));
    }
    if (hasError) process.exitCode = 1;
  }));

/** 环境检查 */
program
  .command('doctor')
  .description('检查各平台登录态、适配器版本（--deep 用真实登录态验证选择器）')
  .option('-p, --platforms <list>', '逗号分隔的平台', 'all')
  .option('--deep', '无头浏览器打开各平台编辑器，验证选择器是否仍然命中（只读不发布）')
  .action(safe(async (opts: { platforms: string; deep?: boolean }) => {
    console.log(chalk.bold('\nmdpub doctor · 平台能力检查\n'));
    for (const platform of parsePlatforms(opts.platforms)) {
      const adapter = getAdapter(platform);
      if (!adapter) {
        console.log(`${chalk.gray('○')} ${platform.padEnd(10)} 适配器未实现`);
        continue;
      }
      const cred = getCredential(platform);
      const auth = await adapter.checkAuth();
      const icon = auth.ok ? chalk.green('●') : chalk.red('●');
      console.log(`${icon} ${platform.padEnd(10)} v${adapter.version}  ${auth.message}`);
      if (!auth.ok && auth.recovery) console.log(`    恢复：${chalk.cyan(auth.recovery)}`);
      if (!cred) console.log(chalk.gray('    凭据未配置'));
    }

    if (!opts.deep) return;
    console.log(chalk.bold('\n深层自检（只读打开编辑器，不发布任何内容）\n'));
    const fs = await import('node:fs');
    const path = await import('node:path');
    const reportDir = path.join(DATA_DIR, 'selfcheck');
    fs.mkdirSync(reportDir, { recursive: true });
    for (const platform of parsePlatforms(opts.platforms)) {
      const adapter = getAdapter(platform);
      if (!adapter || !('selfCheck' in adapter)) continue;
      const check = await (adapter as unknown as {
        selfCheck: () => Promise<{ ok: boolean; url: string; matched: Record<string, string[]>; missing: string[]; reason?: string }>;
      }).selfCheck();
      const report = { ...check, checkedAt: new Date().toISOString() };
      fs.writeFileSync(path.join(reportDir, `${platform}.json`), JSON.stringify(report, null, 2), 'utf8');
      console.log(`${check.ok ? chalk.green('✓') : chalk.red('✗')} ${platform.padEnd(10)} ${check.ok ? '选择器全部命中' : (check.reason ?? `失效：${check.missing.join('；')}`)}`);
      console.log(chalk.gray(`    报告：${path.join(reportDir, platform + '.json')}`));
    }
  }));

/** 登录配置 */
program
  .command('login <platform>')
  .description('查看或配置某平台的本地加密凭据（推荐 --browser 引导登录）')
  .option('--set <kv>', '设置字段 key=value，可重复', collectSet, [])
  .option('--browser', '打开本机浏览器引导登录，自动抓取凭据（免手填）')
  .action(safe(async (platform: string, opts: { set: string[]; browser?: boolean }) => {
    if (!ALL_PLATFORMS.includes(platform as PlatformId)) {
      throw new Error(`未知平台：${platform}`);
    }
    const hints: Record<PlatformId, string[]> = {
      cnblogs: ['blogName（博客名）', 'username（MetaWeblog 登录名）', 'token（访问令牌）'],
      // 浏览器平台统一读 storageState；旧版 cookie/path/appId 提示已废弃
      juejin: ['storageState（浏览器会话 JSON）'],
      csdn: ['storageState（浏览器会话 JSON）'],
      zhihu: ['storageState（浏览器会话 JSON）'],
      wechat: ['storageState（浏览器会话 JSON）'],
    };
    const id = platform as PlatformId;

    if (opts.browser) {
      const { guideLogin, getLoginHint } = await import('../auth/browser-login.js');
      console.log(chalk.bold(`\n浏览器引导登录：${platform}\n`));
      console.log(chalk.gray(getLoginHint(id)));
      console.log(chalk.yellow('• 请在弹出的浏览器窗口中完成登录；脚本不会替你输入验证码或过风控。\n'));
      const result = await guideLogin(id, (s) => {
        if (s.state === 'waiting') console.log(chalk.cyan(`  … ${s.message}`));
      });
      if (result.state === 'success') console.log(chalk.green(`\n✓ ${result.message}`));
      else {
        console.log(chalk.red(`\n✗ ${result.message}`));
        if (result.detail) console.log(chalk.yellow(`  ${result.detail}`));
        process.exitCode = 1;
      }
      return;
    }

    if (opts.set.length === 0) {
      const cred = getCredential(id);
      console.log(chalk.bold(`\n配置 ${platform} 凭据\n`));
      console.log(chalk.cyan(`推荐：mdpub login ${platform} --browser （弹浏览器登录，自动抓取，免手填）\n`));
      console.log('手动字段（兜底）：');
      for (const h of hints[id]) console.log(`  - ${h}`);
      console.log(`当前：${cred ? chalk.green(`已配置 ${Object.keys(cred).join(', ')}`) : chalk.yellow('尚未配置')}`);
      console.log(chalk.gray('\n凭据经 AES-256-GCM 加密后仅存本机 ~/.mdpub/credentials.enc.json'));
      console.log(chalk.cyan('\n用法：mdpub login <platform> --browser  或  --set key=value [--set key2=value2]'));
      return;
    }
    const values: Record<string, string> = {};
    for (const kv of opts.set) {
      const i = kv.indexOf('=');
      if (i < 1) throw new Error(`凭据格式错误：${kv}（应为 key=value）`);
      values[kv.slice(0, i)] = kv.slice(i + 1);
    }
    setCredential(id, values);
    console.log(chalk.green(`已加密保存 ${platform} 凭据字段：${Object.keys(values).join(', ')}`));
  }));

/** 生成草稿（默认 dry-run 演练） */
program
  .command('run <file>')
  .description('解析、渲染、建草稿（默认 dry-run 演练，--live 才真实建草稿）')
  .option('-p, --platforms <list>', '逗号分隔的平台', 'all')
  .option('--dry-run', '演练模式（默认，显式声明可省略）', true)
  .option('--live', '调用真实接口创建草稿（仍需 confirm 才会发表）', false)
  .option('--force', '强制重跑已锁定任务', false)
  .action(safe(async (file: string, opts: { platforms: string; dryRun: boolean; live: boolean; force: boolean }) => {
    const dryRun = !opts.live;
    const { article, warnings } = parseArticle(resolveArticlePath(file));
    for (const w of warnings) console.log(chalk.yellow(`⚠ ${w}`));
    console.log(chalk.bold(`\n开始处理：${article.title}`));
    console.log(`模式：${dryRun ? chalk.yellow('dry-run 演练') : chalk.red('真实建草稿')}\n`);

    const result = await runPipeline(article, {
      dryRun,
      force: opts.force,
      platforms: parsePlatforms(opts.platforms),
    });

    console.log(chalk.bold(`\n运行 ID：${result.runId}`));
    for (const [platform, r] of Object.entries(result.results)) {
      const statusColor = r.status === 'failed' ? chalk.red : r.status === 'skipped' ? chalk.gray : chalk.green;
      console.log(`  ${statusColor(r.status.padEnd(16))} ${platform.padEnd(10)} ${r.message}`);
      if (r.url) console.log(chalk.gray(`    ${r.url}`));
    }
    console.log(chalk.gray(`\n下一步：mdpub confirm ${result.runId}（默认演练，--live 真实发表）`));
  }));

/** 确认发布（第二阶段） */
program
  .command('confirm <runId>')
  .description('确认发布（默认演练；--live 真实发表，公众号自动跳过）')
  .option('-p, --platforms <list>', '逗号分隔的平台', 'all')
  .option('--live', '真实发表（需已配置凭据）', false)
  .action(safe(async (runId: string, opts: { platforms: string; live: boolean }) => {
    const dryRun = !opts.live;
    console.log(chalk.bold(`\n确认运行：${runId}`));
    console.log(`模式：${dryRun ? chalk.yellow('dry-run 演练（不改动状态）') : chalk.red('真实发表')}`);
    const result = await confirmRun(runId, parsePlatforms(opts.platforms), dryRun);
    if (!result.ok) throw new Error(result.error ?? '确认失败');
    for (const [platform, r] of Object.entries(result.results)) {
      const c = r.status === 'failed' ? chalk.red : r.status === 'skipped' ? chalk.gray : chalk.green;
      console.log(`  ${c(r.status.padEnd(14))} ${platform.padEnd(10)} ${r.message}`);
      if (r.url) console.log(chalk.gray(`    ${r.url}`));
    }
  }));

/** 状态查询 */
program
  .command('status <runId>')
  .description('查看某次运行的各平台状态与回执')
  .action(safe((runId: string) => {
    const run = getRun(runId);
    if (!run) throw new Error(`运行不存在：${runId}`);
    console.log(chalk.bold(`\n运行：${runId}`));
    console.log(`文章：${run.articlePath}`);
    console.log(`状态：${run.status}  创建：${run.createdAt}`);
    console.log(chalk.bold('\n平台状态：'));
    for (const task of getTasks(runId)) {
      const statusColor = task.status === 'failed' ? chalk.red : task.status === 'skipped' ? chalk.gray : chalk.green;
      console.log(`  ${statusColor(task.status.padEnd(16))} ${task.platform.padEnd(10)} ${task.error ?? task.receipt ?? ''}`);
      if (task.draftId) console.log(chalk.gray(`    draft: ${task.draftId}`));
      if (task.url) console.log(chalk.gray(`    url: ${task.url}`));
    }
  }));

/** 确认单预览：发表前核对每个平台实际将提交的内容 */
program
  .command('preview <runId>')
  .description('查看某次运行的确认单（每平台标题/摘要/正文快照）')
  .action(safe((runId: string) => {
    const manifest = loadManifest(runId);
    if (!manifest) throw new Error(`该运行的 manifest 不存在：${runId}`);
    const vm = manifestToViewModel(manifest);
    console.log(chalk.bold(`\n确认单 · ${runId}`));
    console.log(`源文件：${vm.articlePath}\n`);
    for (const p of vm.platforms) {
      const auto = p.id === 'cnblogs';
      console.log(chalk.bold(`  ${p.id.padEnd(10)} ${p.title}`));
      console.log(chalk.gray(`    摘要：${p.summary.slice(0, 80) || '(空)'}`));
      console.log(chalk.gray(`    正文：${p.body.length} 字符 · ${auto ? '可真实发表' : '仅存草稿，需人工发表'}`));
      console.log(chalk.gray(`    适配器：v${p.adapterVersion || '?'}\n`));
    }
  }));

/** 把已发布回执写回 frontmatter */
program
  .command('sync <runId>')
  .description('把已发布链接写回文章 frontmatter')
  .action(safe((runId: string) => {
    const run = getRun(runId);
    if (!run) throw new Error(`运行不存在：${runId}`);
    const { article } = parseArticle(run.articlePath);
    let n = 0;
    for (const t of getTasks(runId)) {
      if (t.status === 'published') {
        article.published = article.published ?? {};
        article.published[t.platform] = {
          id: t.postId ?? t.draftId ?? '',
          url: t.url,
          at: t.updatedAt,
          status: 'published',
        };
        n++;
      }
    }
    if (n === 0) {
      console.log(chalk.yellow('没有已发布的任务可回写'));
      return;
    }
    writeBackPublished(article);
    console.log(chalk.green(`已回写 ${n} 个平台回执到 ${article.sourcePath}`));
  }));

/** 启动 MCP Server（快捷通道） */
program
  .command('mcp')
  .description('启动 MCP Server（stdio JSON-RPC，供 WorkBuddy 调用）')
  .action(safe(async () => {
    const { startMcp } = await import('../mcp/index.js');
    startMcp();
  }));

/** 启动本机 Web 单页（默认入口） */
program
  .command('web')
  .description('启动本机 Web 发布台（默认入口，闲置 10 分钟自动退出）')
  .option('-p, --port <port>', '端口', '4317')
  .option('--no-browser', '不自动打开浏览器')
  .option('--keep-alive', '不自动退出')
  .action(safe(async (opts: { port: string; browser: boolean; keepAlive: boolean }) => {
    const { startWeb } = await import('../web/index.js');
    await startWeb({
      port: Number(opts.port),
      noBrowser: opts.browser === false,
      keepAlive: opts.keepAlive,
    });
  }));

/** 列出已实现的适配器 */
program
  .command('platforms')
  .description('列出已实现的平台适配器')
  .action(() => {
    console.log(chalk.bold('\n已实现：'));
    for (const p of implementedPlatforms()) console.log(`  ✓ ${p}`);
    console.log(chalk.bold('\n计划中：'));
    for (const p of ALL_PLATFORMS.filter((p) => !implementedPlatforms().includes(p))) console.log(`  ○ ${p}`);
  });

function parsePlatforms(input: string): PlatformId[] {
  if (input === 'all') return ALL_PLATFORMS;
  return input.split(',').map((s) => s.trim() as PlatformId).filter((p) => ALL_PLATFORMS.includes(p));
}

program.parse();
