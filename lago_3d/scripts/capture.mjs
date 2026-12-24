// Captura screenshots WebGL headless de dist/ usando Brave + CDP nativo do Node 24.
// Uso: node scripts/capture.mjs [outDir] [shots...]
// Ex: node scripts/capture.mjs /tmp/lago-shots pier shore aerial waterfall underwater sunset dawn night

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const distDir = path.join(projectRoot, 'dist');
const outDir = path.resolve(process.argv[2] || path.join(projectRoot, '.shots'));
const requestedShots = process.argv.slice(3);

fs.mkdirSync(outDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
      const rel = reqUrl === '/' ? 'index.html' : reqUrl.replace(/^\/+/, '');
      const fullPath = path.join(distDir, rel);
      if (!fullPath.startsWith(distDir) || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function findBrowser() {
  for (const bin of ['/run/current-system/sw/bin/brave', 'brave', 'chromium', 'google-chrome']) {
    try {
      if (bin.startsWith('/') && fs.existsSync(bin)) return bin;
    } catch {
      // ignore
    }
  }
  return 'brave';
}

function waitForPort(port, timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const poll = async () => {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/list`);
        if (res.ok) {
          const targets = await res.json();
          const page = targets.find((t) => t.type === 'page') || targets[0];
          if (page?.webSocketDebuggerUrl) {
            resolve(page.webSocketDebuggerUrl);
            return;
          }
        }
      } catch {
        // retry
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error('Timed out waiting for Brave CDP port'));
        return;
      }
      setTimeout(poll, 200);
    };
    poll();
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  async screenshot(filePath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
  }

  close() {
    this.ws.close();
  }
}

const SHOT_DEFS = {
  pier: { time: 'morning', cam: 'pier', hud: true },
  pier_clean: { time: 'morning', cam: 'pier', hud: false },
  shore: { time: 'morning', cam: 'shore', hud: false },
  aerial: { time: 'morning', cam: 'aerial', hud: false },
  waterfall: { time: 'morning', cam: 'waterfall', hud: false },
  underwater: { time: 'morning', cam: 'underwater', hud: false },
  dawn: { time: 'dawn', cam: 'pier', hud: false },
  sunset: { time: 'sunset', cam: 'pier', hud: false },
  night: { time: 'night', cam: 'pier', hud: false },
  boat_closeup: {
    time: 'morning',
    customCam: { pos: [5.4, 1.55, 22.8], target: [11.6, 0.45, 18.2], fov: 44 },
    hud: false,
  },
  ripple_closeup: {
    time: 'morning',
    customCam: { pos: [-3.5, 2.2, 22.0], target: [2.2, 0.0, 9.5], fov: 45 },
    ripple: [2.2, 11.2, 1.45],
    hud: false,
  },
  cabin_closeup: {
    time: 'sunset',
    customCam: { pos: [17.5, 4.2, -3.5], target: [35.5, 3.0, -16.8], fov: 46 },
    hud: false,
  },
};

const shotsToTake = requestedShots.length
  ? requestedShots
  : ['pier', 'shore', 'aerial', 'waterfall', 'underwater', 'dawn', 'sunset', 'night', 'boat_closeup'];

const debugPort = 9222 + Math.floor(Math.random() * 500);
const userDataDir = `/tmp/brave-lago-profile-${process.pid}`;
const { server, url } = await startStaticServer();
const browserPath = findBrowser();

const child = spawn(
  browserPath,
  [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    '--window-size=1280,720',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu-sandbox',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--hide-scrollbars',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] }
);

let browserStderr = '';
child.stderr.on('data', (chunk) => {
  browserStderr += String(chunk);
});

const consoleErrors = [];
let cdp;

try {
  const wsUrl = await waitForPort(debugPort, 20000);
  cdp = new CDPClient(wsUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await cdp.send('Page.navigate', { url });

  // Aguarda inicialização do WebGL e primeiro frame.
  let ready = false;
  const startWait = Date.now();
  while (Date.now() - startWait < 60000) {
    try {
      ready = await cdp.eval('Boolean(window.__LAKE_DEBUG__ && window.__LAKE_DEBUG__.ready)');
      if (ready) break;
    } catch {
      // loading
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  if (!ready) {
    throw new Error('Scene failed to reach ready state within 60s');
  }

  // Coleta logs de console/erro.
  for (const ev of cdp.events) {
    if (ev.method === 'Runtime.consoleAPICalled' && (ev.params.type === 'error' || ev.params.type === 'warning')) {
      consoleErrors.push(`[console.${ev.params.type}] ${ev.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    } else if (ev.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(`[exception] ${ev.params.exceptionDetails.text}`);
    } else if (ev.method === 'Log.entryAdded' && ev.params.entry.level === 'error') {
      consoleErrors.push(`[log.error] ${ev.params.entry.text}`);
    }
  }

  // Pausa rAF após o primeiro frame para captura determinística sem fila na GPU/SwiftShader.
  await cdp.eval('window.__LAKE_DEBUG__.setAutoLoop?.(false); window.__LAKE_DEBUG__.setQuality("high"); window.__LAKE_DEBUG__.step(4, 0.08);');
  const info = await cdp.eval('window.__LAKE_DEBUG__.info');
  const stats = await cdp.eval('window.__LAKE_DEBUG__.sceneStats()');
  console.log('SCENE_INFO:', JSON.stringify(info));
  console.log('SCENE_STATS:', JSON.stringify(stats));

  for (const shotName of shotsToTake) {
    const def = SHOT_DEFS[shotName];
    if (!def) {
      console.warn(`Unknown shot: ${shotName}`);
      continue;
    }
    const expr = `
      window.__LAKE_DEBUG__.setHudVisible(${Boolean(def.hud)});
      window.__LAKE_DEBUG__.setTimePreset(${JSON.stringify(def.time)});
      ${
        def.customCam
          ? `window.__LAKE_DEBUG__.setCamera(${JSON.stringify(def.customCam.pos)}, ${JSON.stringify(def.customCam.target)}, ${def.customCam.fov || 46});`
          : `window.__LAKE_DEBUG__.setCameraPreset(${JSON.stringify(def.cam)});`
      }
      ${def.ripple ? `window.__LAKE_DEBUG__.addRipple(${def.ripple[0]}, ${def.ripple[1]}, ${def.ripple[2]}); window.__LAKE_DEBUG__.step(10, 0.06);` : `window.__LAKE_DEBUG__.step(2, 0.06);`}
      true;
    `;
    await cdp.eval(expr);
    await new Promise((r) => setTimeout(r, 120));
    const filePath = path.join(outDir, `${shotName}.png`);
    await cdp.screenshot(filePath);
    console.log(`SAVED: ${filePath}`);
  }

  // Verifica novos erros durante renderização.
  const lateErrors = [];
  for (const ev of cdp.events) {
    if (ev.method === 'Runtime.exceptionThrown') lateErrors.push(ev.params.exceptionDetails.text);
  }
  const uniqueErrors = [...new Set([...consoleErrors, ...lateErrors])];
  console.log(`ERROR_COUNT: ${uniqueErrors.length}`);
  for (const err of uniqueErrors) console.log('BROWSER_MSG:', err);
} finally {
  cdp?.close();
  try {
    child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    if (!child.killed) child.kill('SIGKILL');
  } catch {
    // ignore
  }
  server.closeAllConnections?.();
  server.close();
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
  if (browserStderr.includes('ERROR') && browserStderr.length < 2000) {
    console.log('STDERR_NOTE:', browserStderr.trim());
  }
}
process.exit(process.exitCode || 0);
