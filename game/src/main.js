// DRIFTWARDEN boot and main loop: screen manager (title, chart, surface,
// win, lose), the jump/scan/dock wiring, and the ?shot= staging contract
// that paints one frozen deterministic frame and raises window.__ready.
import { CHART, HOME_ID, SAMPLES_TO_WIN, WORLD_SEED } from './config.js';
import { generateWorld, cheapestReturn, siteById } from './world.js';
import {
  createShip, dockShip, isStranded, placeShip, startJump, updateJump,
  updateVitals,
} from './ship.js';
import { beginScan, collectNode, createSurface, nodeAt, updateSurface } from './scan.js';
import { addLog, createLog, LOG_KIND } from './log.js';
import { createSky, drawChart, drawShip } from './render-chart.js';
import { drawFlight } from './render-flight.js';
import { drawSurface } from './render-surface.js';
import {
  drawEndScreen, drawFlightCard, drawHelp, drawLogPanel, drawRefitPanel,
  drawSiteCard, drawSurfaceCard, drawTitle, drawTopBar, drawWarning,
} from './hud.js';
import { buyRefit } from './refit.js';
import { ACTION, createInput, directionalSelect, nodeAtScreen } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const audio = createAudio();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : WORLD_SEED;

function createGame() {
  const world = generateWorld(seed);
  const game = {
    world,
    ship: createShip(),
    log: createLog(),
    sky: createSky(seed),
    screen: 'title',
    selectedId: HOME_ID,
    hoverId: null,
    surface: null,
    t: 0,
    staging: false,
    help: false,
    muted: false,
    shake: 0,
    warning: null,
    loseReason: '',
    buttons: [],
    elapsed: 0,
  };
  addLog(game.log, 'SURVEY OPEN — 18 SITES CHARTED, 12 SAMPLES SOUGHT', LOG_KIND.info);
  addLog(game.log, 'WARDEN ABOARD — HOME STATION DOCK RELEASED', LOG_KIND.info);
  return game;
}

let game = createGame();

function announce(text) {
  if (status) status.textContent = text;
}

function publishState() {
  const ship = game.ship;
  window.__game = {
    screen: game.screen,
    fuel: ship.fuel,
    maxFuel: ship.maxFuel,
    hull: Math.round(ship.hull),
    o2: Math.round(ship.o2),
    samples: ship.samples,
    coreCollected: ship.coreCollected,
    siteId: ship.siteId,
    selectedId: game.selectedId,
    jumps: ship.jumps,
    credits: ship.credits,
    sol: ship.sol,
    refits: { ...ship.refits },
    logLength: game.log.entries.length,
    coreReturn: cheapestReturn(game.world, game.world.coreId),
    sites: game.world.sites.map((s) => ({
      id: s.id, name: s.name, type: s.type, ring: s.ring, sx: s.sx ?? 0, sy: s.sy ?? 0,
    })),
  };
}

function resetGame() {
  game = createGame();
  game.screen = 'chart';
  announce('Survey restarted. Chart open.');
}

function checkEnd() {
  const ship = game.ship;
  if (ship.hull <= 0) {
    game.loseReason = 'HULL BREACH — SHIP LOST';
    game.screen = 'lose';
    audio.thrustStop();
    audio.alarm();
    announce('Hull breach. Ship lost.');
    return true;
  }
  if (isStranded(game.world, ship)) {
    game.loseReason = 'STRANDED IN THE DRIFT';
    game.screen = 'lose';
    audio.thrustStop();
    audio.alarm();
    addLog(game.log, 'NO ROUTE HOME — STRANDED IN THE DRIFT', LOG_KIND.warn);
    announce('Stranded in the drift.');
    return true;
  }
  return false;
}

function tryDock() {
  const ship = game.ship;
  if (ship.siteId !== HOME_ID || ship.jump) return;
  dockShip(ship, game.log);
  audio.dockClunk();
  if (ship.samples >= SAMPLES_TO_WIN && ship.coreCollected) {
    game.screen = 'win';
    announce("Warden's chart complete.");
  } else {
    announce('Docked. Tanks full.');
  }
}

function tryJump(toId) {
  const ship = game.ship;
  if (game.screen !== 'chart' || ship.jump) return;
  if (toId === ship.siteId) {
    if (toId === HOME_ID) tryDock();
    return;
  }
  const started = startJump(game.world, ship, game.log, toId, game.t);
  if (started) {
    game.screen = 'flight';
    audio.thrustStart();
    const dest = siteById(game.world, toId);
    if (dest && dest.ring === 'HOLLOW') {
      game.warning = `ESCAPE RESERVE ${cheapestReturn(game.world, toId)}`;
    } else {
      game.warning = null;
    }
    announce(`Jumping to ${dest ? dest.name : 'HOME STATION'}.`);
  } else {
    audio.denied();
    game.shake = 0.25;
  }
}

/** Buy a HOME refit by key or click; only while docked at HOME. */
function tryRefit(id) {
  const ship = game.ship;
  if (game.screen !== 'chart' || ship.siteId !== HOME_ID || ship.jump) return;
  const mark = buyRefit(ship, game.log, id);
  if (mark > 0) {
    audio.dockClunk();
    announce(`Refit fitted: ${id} mark ${mark}.`);
  } else {
    audio.denied();
  }
}

function enterSurface() {
  const ship = game.ship;
  const site = siteById(game.world, ship.siteId);
  if (!site || ship.jump) return;
  if (ship.collected.has(site.id)) {
    addLog(game.log, `${site.name} — SAMPLE ALREADY SECURED`, LOG_KIND.info);
    return;
  }
  game.surface = createSurface(site);
  beginScan(ship, game.surface);
  game.screen = 'surface';
  audio.scanPing();
  announce(`Surface scan at ${site.name}.`);
}

function leaveSurface() {
  game.screen = 'chart';
  game.surface = null;
  checkEnd();
}

function collectSurfaceNode(node) {
  const result = collectNode(game.world, game.ship, game.log, game.surface, node);
  if (result === 'sample') {
    audio.discoveryChime();
    const site = siteById(game.world, game.surface.siteId);
    announce(`Sample secured at ${site.name}.`);
    checkEnd();
  } else if (result === 'data') {
    audio.click();
    announce('Data shard recovered. Credits earned.');
  }
}

function onArrival() {
  const ship = game.ship;
  audio.thrustStop();
  game.warning = null;
  game.screen = 'chart';
  if (ship.siteId === HOME_ID) {
    tryDock();
    return;
  }
  const site = siteById(game.world, ship.siteId);
  announce(`In orbit at ${site.name}. Press Space to scan.`);
  checkEnd();
}

function update(dt) {
  game.t += dt;
  game.elapsed += dt;
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt);
  const ship = game.ship;
  if (game.screen === 'chart' || game.screen === 'flight' || game.screen === 'title') {
    const event = updateJump(game.world, ship, game.log, dt);
    if (event === 'storm') {
      game.shake = 0.5;
      audio.alarm();
    } else if (event === 'arrived') {
      onArrival();
    }
    updateVitals(ship, dt, game.screen === 'chart' || game.screen === 'flight');
    if ((game.screen === 'chart' || game.screen === 'flight') && ship.hull <= 0) checkEnd();
  } else if (game.screen === 'surface' && game.surface) {
    const site = siteById(game.world, game.surface.siteId);
    updateSurface(game.surface, site, dt, collectSurfaceNode);
  }
}

function render() {
  ctx.save();
  if (game.shake > 0 && !game.staging) {
    const s = game.shake * 10;
    ctx.translate(Math.sin(game.t * 70) * s, Math.cos(game.t * 61) * s * 0.6);
  }
  if (game.screen === 'surface' && game.surface) {
    drawSurface(ctx, game);
    drawTopBar(ctx, game);
    drawLogPanel(ctx, game);
    drawSurfaceCard(ctx, game);
  } else if (game.screen === 'flight') {
    drawFlight(ctx, game);
    drawTopBar(ctx, game);
    drawLogPanel(ctx, game);
    drawFlightCard(ctx, game);
    if (game.warning) drawWarning(ctx, game.warning);
  } else {
    drawChart(ctx, game);
    drawTopBar(ctx, game);
    drawLogPanel(ctx, game);
    drawSiteCard(ctx, game);
    if (game.screen === 'chart' && game.ship.siteId === HOME_ID && !game.ship.jump) {
      drawRefitPanel(ctx, game);
    }
    if (game.warning) drawWarning(ctx, game.warning);
  }
  ctx.restore();
  if (game.screen === 'title') {
    drawShipTitle(ctx);
    drawTitle(ctx, game);
  } else if (game.screen === 'win') {
    drawEndScreen(ctx, game, true);
  } else if (game.screen === 'lose') {
    drawEndScreen(ctx, game, false);
  }
  if (game.help) drawHelp(ctx);
  publishState();
}

/** A large ship silhouette centred under the title. */
function drawShipTitle(ctx2) {
  const fake = {
    x: 0, y: 0, heading: -Math.PI / 2, thrust: 0.5, trail: [],
  };
  ctx2.save();
  ctx2.translate(640 - CHART.cx, 352 - CHART.cy);
  drawShip(ctx2, fake, game.t, game.staging, 3.4);
  ctx2.restore();
}

function handleAction(action) {
  audio.unlock();
  if (action === ACTION.mute) {
    game.muted = audio.toggleMute();
    return;
  }
  if (action === ACTION.restart) {
    resetGame();
    return;
  }
  if (action === ACTION.help) {
    game.help = !game.help;
    return;
  }
  if (game.help) {
    if (action === ACTION.back) game.help = false;
    return;
  }
  if (game.screen === 'title') {
    if (action === ACTION.jump || action === ACTION.scan) {
      game.screen = 'chart';
      announce('Chart open. Choose a site.');
    }
    return;
  }
  if (game.screen === 'win' || game.screen === 'lose') {
    if (action === ACTION.jump || action === ACTION.scan) resetGame();
    return;
  }
  if (game.screen === 'surface') {
    if (action === ACTION.back) leaveSurface();
    else if (action === ACTION.scan && game.surface) {
      const next = game.surface.nodes.find((n) => n.revealed && !n.collected);
      if (next) collectSurfaceNode(next);
    }
    return;
  }
  if (game.screen === 'flight') return;
  // Chart actions.
  if (action === ACTION.jump) tryJump(game.selectedId);
  else if (action === ACTION.scan) enterSurface();
  else if (action === ACTION.dock) {
    if (game.ship.siteId === HOME_ID) tryDock();
    else tryJump(HOME_ID);
  } else if (action === ACTION.refitTank) tryRefit('tank');
  else if (action === ACTION.refitPlating) tryRefit('plating');
  else if (action === ACTION.refitScanner) tryRefit('scanner');
}

function handleClick(point) {
  audio.unlock();
  if (game.screen === 'title') {
    game.screen = 'chart';
    announce('Chart open. Choose a site.');
    return;
  }
  if (game.screen === 'win' || game.screen === 'lose') {
    resetGame();
    return;
  }
  if (game.help) {
    game.help = false;
    return;
  }
  if (game.screen === 'surface' && game.surface) {
    for (const button of game.buttons) {
      if (point.x >= button.x && point.x <= button.x + button.w
        && point.y >= button.y && point.y <= button.y + button.h) {
        if (button.id === 'return') leaveSurface();
        return;
      }
    }
    const node = nodeAt(game.surface, point.x, point.y);
    if (node) collectSurfaceNode(node);
    return;
  }
  if (game.screen !== 'chart') return;
  for (const button of game.buttons) {
    if (point.x >= button.x && point.x <= button.x + button.w
      && point.y >= button.y && point.y <= button.y + button.h) {
      if (!button.enabled) {
        audio.denied();
        return;
      }
      if (button.id === 'jump') tryJump(game.selectedId);
      else if (button.id === 'scan') enterSurface();
      else if (button.id === 'dock') tryDock();
      else if (button.id.startsWith('refit-')) tryRefit(button.id.slice('refit-'.length));
      return;
    }
  }
  const nodeId = nodeAtScreen(game.world, point.x, point.y);
  if (nodeId) {
    if (nodeId === game.ship.siteId && nodeId !== HOME_ID) {
      // Clicking the planet under the ship means "land here": open the scan.
      game.selectedId = nodeId;
      enterSurface();
    } else if (nodeId === game.selectedId && nodeId !== game.ship.siteId) {
      tryJump(nodeId);
    } else {
      game.selectedId = nodeId;
      audio.click();
    }
  }
}

function handleHover(point) {
  if (game.screen !== 'chart') return;
  game.hoverId = nodeAtScreen(game.world, point.x, point.y);
}

function handleDirection(dx, dy) {
  if (game.screen !== 'chart') return;
  const next = directionalSelect(game.world, game.selectedId, dx, dy);
  if (next) {
    game.selectedId = next;
    audio.click();
  }
}

if (shotName) {
  stageShot(shotName, game);
  let painted = 0;
  const paint = () => {
    render();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__ready = true;
  };
  requestAnimationFrame(paint);
} else {
  createInput(canvas, {
    onHover: handleHover,
    onClick: handleClick,
    onAction: handleAction,
    onDirection: handleDirection,
  });
  let last = performance.now();
  const frame = (now) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    render();
  };
  announce('Driftwarden. Press Enter to launch.');
  requestAnimationFrame(frame);
}
