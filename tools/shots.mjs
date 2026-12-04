// Take the four staging screenshots: serve game/ on an ephemeral port,
// drive headless Chrome over CDP, wait for each ?shot= scene to raise
// window.__ready, and capture a 1280x720 JPEG. Any shot over 256 KiB is
// retaken at lower quality (down to 60) until it fits the gate cap.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const gameRoot = join(root, 'game');
const shotsDir = join(root, 'screenshots');
const MAX_BYTES = 262144;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

function serveGame() {
  return new Promise((resolveServer) => {
    const server = createServer(async (request, response) => {
      try {
        const url = new URL(request.url ?? '/', 'http://localhost');
        let pathname = decodeURIComponent(url.pathname);
        if (pathname.endsWith('/')) pathname += 'index.html';
        const file = resolve(join(gameRoot, normalize(pathname)));
        if (file !== gameRoot && !file.startsWith(gameRoot + sep)) {
          response.writeHead(403).end();
          return;
        }
        const body = await readFile(file);
        response.writeHead(200, {
          'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
          'content-length': body.length,
          'cache-control': 'no-store',
        });
        response.end(body);
      } catch {
        response.writeHead(404).end();
      }
    });
    server.listen(0, '127.0.0.1', () => resolveServer(server));
  });
}

async function launchChrome(userDataDir) {
  await rm(join(userDataDir, 'DevToolsActivePort'), { force: true });
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--window-size=1280,720',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  const portFile = join(userDataDir, 'DevToolsActivePort');
  for (let i = 0; i < 100; i += 1) {
    try {
      const text = await readFile(portFile, 'utf8');
      const [port, wsPath] = text.trim().split('\n');
      return { chrome, wsUrl: `ws://127.0.0.1:${port}${wsPath}` };
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error('Chrome did not publish DevToolsActivePort');
}

function connectCdp(wsUrl) {
  return new Promise((resolveCdp, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    const listeners = new Map();
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve: res, reject: rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(`${msg.error.message} (${msg.error.code})`));
        else res(msg.result);
      } else if (msg.method && listeners.has(msg.method)) {
        for (const fn of listeners.get(msg.method)) fn(msg.params, msg.sessionId);
      }
    });
    ws.addEventListener('error', reject);
    ws.addEventListener('open', () => {
      resolveCdp({
        send(method, params = {}, sessionId = undefined) {
          const id = nextId;
          nextId += 1;
          return new Promise((res, rej) => {
            pending.set(id, { resolve: res, reject: rej });
            ws.send(JSON.stringify({ id, method, params, sessionId }));
          });
        },
        on(method, fn) {
          if (!listeners.has(method)) listeners.set(method, []);
          listeners.get(method).push(fn);
        },
        close() {
          ws.close();
        },
      });
    });
  });
}

async function waitReady(cdp, sessionId) {
  for (let i = 0; i < 120; i += 1) {
    const result = await cdp.send('Runtime.evaluate', {
      expression: 'window.__ready === true',
      returnByValue: true,
    }, sessionId);
    if (result.result.value === true) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('window.__ready never became true');
}

async function capture(cdp, sessionId, quality) {
  const shot = await cdp.send('Page.captureScreenshot', {
    format: 'jpeg',
    quality,
    clip: { x: 0, y: 0, width: 1280, height: 720, scale: 1 },
    captureBeyondViewport: false,
    fromSurface: true,
  }, sessionId);
  return Buffer.from(shot.data, 'base64');
}

const server = await serveGame();
const port = server.address().port;
const userDataDir = join(root, '..', 'driftwarden-01-work', 'chrome-shots');
await mkdir(userDataDir, { recursive: true });
await mkdir(shotsDir, { recursive: true });
const { chrome, wsUrl } = await launchChrome(userDataDir);
const cdp = await connectCdp(wsUrl);
let failures = 0;
try {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
  }, sessionId);
  const entries = JSON.parse(await readFile(join(root, 'shots.json'), 'utf8'));
  for (const entry of entries) {
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/${entry.query}` }, sessionId);
    await waitReady(cdp, sessionId);
    let quality = 82;
    let buffer = await capture(cdp, sessionId, quality);
    while (buffer.length > MAX_BYTES && quality > 60) {
      quality -= 6;
      buffer = await capture(cdp, sessionId, quality);
    }
    const file = join(shotsDir, entry.name);
    await writeFile(file, buffer);
    const size = (await stat(file)).size;
    const ok = size <= MAX_BYTES;
    if (!ok) failures += 1;
    console.log(`${entry.name}: ${size} bytes (q${quality}) ${ok ? 'OK' : 'OVER 256KiB'}`);
  }
} finally {
  cdp.close();
  chrome.kill('SIGTERM');
  server.close();
}
if (failures > 0) {
  console.error('SHOTS_FAIL');
  process.exitCode = 1;
} else {
  console.log('SHOTS_OK');
}
