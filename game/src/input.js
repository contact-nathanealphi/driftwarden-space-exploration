// Input: mouse hover/click over sites, nodes and HUD buttons, plus the
// keyboard — WASD/arrows walk the selection across the chart by direction,
// ENTER jumps, SPACE scans, D docks, H help, M sound, R restart.
import { HOME_ID, VIEW_H, VIEW_W } from './config.js';
import { chartToScreen } from './render-chart.js';

export const ACTION = {
  confirm: 'confirm',
  jump: 'jump',
  scan: 'scan',
  dock: 'dock',
  help: 'help',
  mute: 'mute',
  restart: 'restart',
  back: 'back',
  click: 'click',
  refitTank: 'refit-tank',
  refitPlating: 'refit-plating',
  refitScanner: 'refit-scanner',
};

/** Convert a browser mouse event to canvas coordinates (1280x720 space). */
export function eventToCanvas(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW_W,
    y: ((event.clientY - rect.top) / rect.height) * VIEW_H,
  };
}

/** Nearest selectable node (HOME or a site) to a screen point, or null. */
export function nodeAtScreen(world, x, y, maxDist = 38) {
  const home = chartToScreen(0, 0);
  let best = null;
  let bestDist = maxDist;
  const homeDist = Math.hypot(home.x - x, home.y - y);
  if (homeDist < bestDist) {
    best = HOME_ID;
    bestDist = homeDist;
  }
  for (const site of world.sites) {
    const p = chartToScreen(site.x, site.y);
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestDist) {
      best = site.id;
      bestDist = d;
    }
  }
  return best;
}

/**
 * Directional selection: from the current node, pick the site whose screen
 * direction best matches the pressed direction, preferring near ones.
 */
export function directionalSelect(world, currentId, dx, dy) {
  const nodes = [{ id: HOME_ID, x: 0, y: 0 }, ...world.sites];
  const current = nodes.find((n) => n.id === currentId) ?? nodes[0];
  const cp = chartToScreen(current.x, current.y);
  let best = null;
  let bestScore = Infinity;
  for (const node of nodes) {
    if (node.id === currentId) continue;
    const p = chartToScreen(node.x, node.y);
    const vx = p.x - cp.x;
    const vy = p.y - cp.y;
    const dist = Math.hypot(vx, vy);
    if (dist < 4) continue;
    const dot = (vx * dx + vy * dy) / dist;
    if (dot < 0.35) continue;
    const score = dist * (1.6 - dot);
    if (score < bestScore) {
      bestScore = score;
      best = node.id;
    }
  }
  return best;
}

const KEY_DIRECTIONS = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: null, // D is dock; handled separately
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
};

/**
 * Wire DOM events into game callbacks. The game supplies handlers; this
 * module only translates devices into intentions.
 */
export function createInput(canvas, handlers) {
  canvas.addEventListener('mousemove', (event) => {
    handlers.onHover(eventToCanvas(canvas, event));
  });
  canvas.addEventListener('click', (event) => {
    handlers.onClick(eventToCanvas(canvas, event));
  });
  window.addEventListener('keydown', (event) => {
    const code = event.code;
    if (code === 'Space') {
      event.preventDefault();
      handlers.onAction(ACTION.scan);
      return;
    }
    if (code === 'Enter' || code === 'NumpadEnter') {
      handlers.onAction(ACTION.jump);
      return;
    }
    if (code === 'Escape') {
      handlers.onAction(ACTION.back);
      return;
    }
    if (code === 'KeyH') {
      handlers.onAction(ACTION.help);
      return;
    }
    if (code === 'KeyM') {
      handlers.onAction(ACTION.mute);
      return;
    }
    if (code === 'KeyR') {
      handlers.onAction(ACTION.restart);
      return;
    }
    if (code === 'KeyD') {
      handlers.onAction(ACTION.dock);
      return;
    }
    if (code === 'Digit1' || code === 'Numpad1') {
      handlers.onAction(ACTION.refitTank);
      return;
    }
    if (code === 'Digit2' || code === 'Numpad2') {
      handlers.onAction(ACTION.refitPlating);
      return;
    }
    if (code === 'Digit3' || code === 'Numpad3') {
      handlers.onAction(ACTION.refitScanner);
      return;
    }
    const dir = KEY_DIRECTIONS[code];
    if (dir) {
      event.preventDefault();
      handlers.onDirection(dir[0], dir[1]);
    }
  });
}
