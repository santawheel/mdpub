/**
 * 本机 Web 单页服务入口（默认入口）。
 * 只绑 127.0.0.1，按需启动，闲置自动退出。
 */
import { WebServer } from './server.js';

export const WEB_DEFAULT_PORT = 4317;

/** 闲置 10 分钟自动退出 */
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;

export async function startWeb(options: {
  port?: number;
  noBrowser?: boolean;
  keepAlive?: boolean;
} = {}): Promise<WebServer> {
  const server = new WebServer({
    port: options.port ?? WEB_DEFAULT_PORT,
    host: '127.0.0.1',
    idleTimeout: options.keepAlive ? 0 : IDLE_TIMEOUT_MS,
    openBrowser: !options.noBrowser,
  });
  await server.start();
  return server;
}

export { WebServer } from './server.js';

/** 作为独立进程运行时自动启动 */
if (process.argv[1] && /web\/index\.(js|ts)$/.test(process.argv[1])) {
  const portArg = process.argv.find((a) => a.startsWith('--port='));
  const port = portArg ? Number(portArg.split('=')[1]) : WEB_DEFAULT_PORT;
  startWeb({ port }).catch((e) => {
    console.error('Web 服务启动失败：', e);
    process.exit(1);
  });
}
