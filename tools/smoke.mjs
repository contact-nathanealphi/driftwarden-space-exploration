// Smoke test: load the game in headless Chrome and prove it plays — zero
// page errors, zero console errors, zero external network requests — then
// drive it like a player (ENTER to launch, click a site, ENTER to jump,
// SPACE to scan) and assert the published state actually changes.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const gameRoot = join(root, 'game');
const workDir = join(root, '..', 'driftwarden-01-work');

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

const failures = [];
function check(condition, message) {
  if (!condition) failures.push(message);
  console.log(`${condition ? 'ok' : 'FAIL'} — ${message}`);
}

const server = await serveGame();
const port = server.address().port;
const userDataDir = join(workDir, 'chrome-smoke');
await mkdir(userDataDir, { recursive: true });
const { chrome, wsUrl } = await launchChrome(userDataDir);
const cdp = await connectCdp(wsUrl);
const pageErrors = [];
const consoleErrors = [];
const externalRequests = [];

try {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
  }, sessionId);
  await cdp.send('Network.enable', {}, sessionId);
  await cdp.send('Log.enable', {}, sessionId);
  cdp.on('Runtime.exceptionThrown', (params) => {
    pageErrors.push(params.exceptionDetails?.text ?? 'exception');
  });
  cdp.on('Runtime.consoleAPICalled', (params) => {
    if (params.type === 'error') consoleErrors.push('console.error');
  });
  cdp.on('Log.entryAdded', (params) => {
    if (params.entry.level === 'error') consoleErrors.push(params.entry.text);
  });
  cdp.on('Network.requestWillBeSent', (params) => {
    const url = params.request.url;
    if (!url.startsWith(`http://127.0.0.1:${port}`) && !url.startsWith('data:') && !url.startsWith('blob:')) {
      externalRequests.push(url);
    }
  });

  const evaluate = async (expression) => {
    const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true }, sessionId);
    return result.result.value;
  };
  const state = async () => evaluate('window.__game ? JSON.parse(JSON.stringify(window.__game)) : null');
  const waitFor = async (expression, label) => {
    for (let i = 0; i < 80; i += 1) {
      if (await evaluate(expression)) return true;
      await new Promise((r) => setTimeout(r, 100));
    }
    check(false, `timed out waiting for ${label}`);
    return false;
  };
  const key = async (code, keyName) => {
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: 0,
    }, sessionId);
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: 0,
    }, sessionId);
  };
  // CDP mouse coordinates are viewport pixels; map canvas coordinates
  // through the canvas rect so the click lands where a player's would.
  const click = async (cx, cy) => {
    const rect = await evaluate('JSON.parse(JSON.stringify(document.getElementById("game").getBoundingClientRect()))');
    const x = rect.x + (cx / 1280) * rect.width;
    const y = rect.y + (cy / 720) * rect.height;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }, sessionId);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }, sessionId);
  };

  // 1. Staging contract: ?shot=chart raises __ready with the frozen state.
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/?shot=chart&seed=20261204` }, sessionId);
  await waitFor('window.__ready === true', 'staging __ready');
  const staged = await state();
  check(staged !== null, 'staging publishes __game');
  check(staged && staged.fuel === 37 && staged.hull === 82 && staged.o2 === 64 && staged.samples === 5,
    `staging chart state fuel/hull/o2/samples = ${staged?.fuel}/${staged?.hull}/${staged?.o2}/${staged?.samples} (want 37/82/64/5)`);
  check(staged && staged.coreReturn === 41, `coreReturn = ${staged?.coreReturn} (want 41)`);
  check(staged && staged.credits === 76 && staged.sol === 8,
    `staging chart credits/sol = ${staged?.credits}/${staged?.sol} (want 76/8)`);

  // 1b. Flight staging: the jump shot is the chase view, mid-burn.
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/?shot=jump&seed=20261204` }, sessionId);
  await waitFor('window.__ready === true', 'flight staging __ready');
  const stagedFlight = await state();
  check(stagedFlight && stagedFlight.screen === 'flight',
    `staging jump screen = ${stagedFlight?.screen} (want flight)`);
  check(stagedFlight && stagedFlight.fuel === 20 && stagedFlight.sol === 9,
    `staging flight fuel/sol = ${stagedFlight?.fuel}/${stagedFlight?.sol} (want 20/9)`);

  // 1c. Hollow staging: refits fitted, 70-fuel tank, purse at 127.
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/?shot=hollow&seed=20261204` }, sessionId);
  await waitFor('window.__ready === true', 'hollow staging __ready');
  const stagedHollow = await state();
  check(stagedHollow && stagedHollow.maxFuel === 70 && stagedHollow.fuel === 44
    && stagedHollow.credits === 127 && stagedHollow.sol === 17
    && stagedHollow.refits.tank === 1 && stagedHollow.refits.scanner === 1,
    `staging hollow maxFuel/fuel/credits/sol/refits = ${stagedHollow?.maxFuel}/${stagedHollow?.fuel}/${stagedHollow?.credits}/${stagedHollow?.sol}/${JSON.stringify(stagedHollow?.refits)} (want 70/44/127/17/tank1+scanner1)`);

  // 2. Live play: launch, select by click, jump, scan.
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` }, sessionId);
  await waitFor('window.__game && window.__game.screen === "title"', 'title screen');
  await key('Enter', 'Enter');
  await waitFor('window.__game.screen === "chart"', 'chart after ENTER');
  let now = await state();
  check(now.screen === 'chart', 'ENTER launches to the chart');
  check(now.siteId === 'HOME' && now.fuel === 60, 'ship starts docked at HOME with 60 fuel');

  const target = now.sites.find((s) => s.ring === 'INNER');
  await click(Math.round(target.sx), Math.round(target.sy));
  await new Promise((r) => setTimeout(r, 200));
  now = await state();
  check(now.selectedId === target.id, `click selects ${target.name} (selected=${now.selectedId})`);

  await key('Enter', 'Enter');
  await waitFor('window.__game.screen === "flight"', 'flight screen during jump');
  now = await state();
  check(now.screen === 'flight', 'jump flies the chase view');
  await waitFor(`window.__game.siteId === "${target.id}"`, 'arrival after jump');
  await waitFor('window.__game.screen === "chart"', 'chart after arrival');
  now = await state();
  check(now.jumps === 1 && now.fuel < 60, `jump burns fuel (jumps=${now.jumps}, fuel=${now.fuel})`);
  check(now.sol === 2, `one jump passes one sol (sol=${now.sol})`);

  await key('Space', ' ');
  await waitFor('window.__game.screen === "surface"', 'surface after SPACE');
  now = await state();
  check(now.screen === 'surface', 'SPACE opens the surface scan');
  await waitFor('window.__game.samples === 1', 'sample auto-collected by sweep');
  now = await state();
  check(now.samples === 1, `sweep secures the sample (samples=${now.samples})`);
  check(now.logLength >= 4, `discovery log grows (entries=${now.logLength})`);
  check(now.credits === 12, `sample pays 12 credits (credits=${now.credits})`);

  await key('Escape', 'Escape');
  await waitFor('window.__game.screen === "chart"', 'chart after ESC');

  // 3. Dock home and try the refit bay: 12 credits cannot afford a
  // refit yet, so the purchase is denied and the purse is untouched.
  await key('KeyD', 'd');
  await waitFor('window.__game.siteId === "HOME" && window.__game.screen === "chart"', 'docked home');
  now = await state();
  check(now.fuel === now.maxFuel, `dock refuels to max (fuel=${now.fuel}/${now.maxFuel})`);
  const logBefore = now.logLength;
  await key('Digit3', '3');
  await new Promise((r) => setTimeout(r, 200));
  now = await state();
  check(now.credits === 12 && now.refits.scanner === 0 && now.logLength === logBefore + 1,
    `unaffordable refit denied (credits=${now.credits}, scanner=${now.refits.scanner}, log ${logBefore}->${now.logLength})`);

  const shot = await cdp.send('Page.captureScreenshot', {
    format: 'jpeg', quality: 80,
    clip: { x: 0, y: 0, width: 1280, height: 720, scale: 1 },
    fromSurface: true,
  }, sessionId);
  await writeFile(join(workDir, 'smoke.jpg'), Buffer.from(shot.data, 'base64'));
  console.log(`smoke screenshot: ${join(workDir, 'smoke.jpg')}`);

  check(pageErrors.length === 0, `page errors = ${pageErrors.length} ${pageErrors.join('; ')}`);
  check(consoleErrors.length === 0, `console errors = ${consoleErrors.length} ${consoleErrors.join('; ')}`);
  check(externalRequests.length === 0, `external requests = ${externalRequests.length} ${externalRequests.join('; ')}`);
} catch (err) {
  failures.push(`smoke crashed: ${err.message}`);
} finally {
  cdp.close();
  chrome.kill('SIGTERM');
  server.close();
}

if (failures.length > 0) {
  console.error('\nSMOKE_FAIL');
  for (const failure of failures) console.error(` - ${failure}`);
  process.exitCode = 1;
} else {
  console.log('\nSMOKE_OK');
}
