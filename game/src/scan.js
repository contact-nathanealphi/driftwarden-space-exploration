// Surface scans: the rover drops onto procedural terrain, a sweep ring
// expands and reveals sample nodes, and collecting one lands the discovery
// — banner, chime, log entry, and the site type's gift (oxygen, fuel cache,
// or the Hollow Core itself).
import {
  CORE_FUEL_CACHE, CREDITS_CORE_BONUS, CREDITS_PER_SAMPLE, CREDITS_PER_SHARD,
  ICE_O2_GAIN, RUIN_FUEL_CACHE, SCAN_O2_COST, TYPE_CORE, TYPE_ICE, TYPE_RUIN,
  VIEW_H, VIEW_W,
} from './config.js';
import { createRng } from './random.js';
import { addLog, logSampleSecured, LOG_KIND } from './log.js';

export const SURFACE = {
  horizonY: 470,
  groundBase: 560,
  roverX: 400,
  sweepMax: 560,
};

/** Deterministic terrain height: layered sines from the site's own seed. */
export function terrainHeight(site, x) {
  const rng = createRng(site.seed ^ 0x9e3779b9);
  const p1 = rng.range(0, Math.PI * 2);
  const p2 = rng.range(0, Math.PI * 2);
  const p3 = rng.range(0, Math.PI * 2);
  const a1 = rng.range(24, 40);
  const a2 = rng.range(10, 20);
  const a3 = rng.range(4, 8);
  return SURFACE.groundBase
    - Math.sin(x * 0.004 + p1) * a1
    - Math.sin(x * 0.011 + p2) * a2
    - Math.sin(x * 0.027 + p3) * a3;
}

/**
 * A fresh surface scene for one site: two nodes on the terrain (the sample
 * and a data shard), the sweep still folded, the rover just landed.
 */
export function createSurface(site) {
  const rng = createRng(site.seed ^ 0x51ab);
  const sampleX = rng.range(640, 880);
  const dataX = rng.range(180, 330);
  return {
    siteId: site.id,
    sweepR: 0,
    sweepPass: 1,
    sweepDone: false,
    roverDrop: 0,
    banner: null,
    bannerT: 0,
    nodes: [
      {
        id: 'sample', kind: 'sample', x: sampleX,
        y: terrainHeight(site, sampleX) - 10,
        revealed: false, collected: false,
      },
      {
        id: 'data', kind: 'data', x: dataX,
        y: terrainHeight(site, dataX) - 10,
        revealed: false, collected: false,
      },
    ],
    rocks: makeRocks(site),
  };
}

function makeRocks(site) {
  const rng = createRng(site.seed ^ 0x77c3);
  const rocks = [];
  for (let i = 0; i < 26; i += 1) {
    const x = rng.range(10, VIEW_W - 10);
    rocks.push({ x, s: rng.range(3, 13), y: terrainHeight(site, x) });
  }
  return rocks;
}

/**
 * Entering the surface costs oxygen; the sweep then expands on its own.
 * A fitted scanner refit marks the data shard the moment the rover
 * lands — the sample still waits for the sweep to wash over it.
 */
export function beginScan(ship, surface) {
  ship.o2 = Math.max(0, ship.o2 - SCAN_O2_COST);
  surface.sweepR = 0;
  surface.sweepPass = 1;
  surface.sweepDone = false;
  if (ship.refits && ship.refits.scanner > 0) {
    const data = surface.nodes.find((n) => n.kind === 'data');
    if (data) data.revealed = true;
  }
}

/**
 * Advance the sweep. Pass one reveals nodes it washes over; pass two
 * auto-collects the sample if the Warden has not clicked it yet — the scan
 * always answers.
 */
export function updateSurface(surface, site, dt, onCollect) {
  surface.roverDrop = Math.min(1, surface.roverDrop + dt * 0.7);
  if (surface.banner) surface.bannerT += dt;
  if (surface.sweepDone) return;
  surface.sweepR += dt * 260;
  const roverY = terrainHeight(site, SURFACE.roverX) - 26;
  for (const node of surface.nodes) {
    const d = Math.hypot(node.x - SURFACE.roverX, node.y - roverY);
    if (!node.revealed && surface.sweepR >= d) node.revealed = true;
  }
  if (surface.sweepR >= SURFACE.sweepMax) {
    if (surface.sweepPass === 1) {
      surface.sweepPass = 2;
      surface.sweepR = 0;
    } else {
      surface.sweepDone = true;
      const sample = surface.nodes.find((n) => n.kind === 'sample');
      if (sample && !sample.collected) onCollect(sample);
    }
  }
}

/**
 * Collect a node — the sample node secures the site's sample and pays the
 * type's gift; the data shard adds a log line and a small oxygen top-up
 * from its sealed canister.
 */
export function collectNode(world, ship, log, surface, node) {
  const site = world.sites.find((s) => s.id === surface.siteId);
  if (!site || node.collected) return null;
  node.collected = true;
  node.revealed = true;
  if (node.kind === 'data') {
    ship.o2 = Math.min(100, ship.o2 + 4);
    ship.credits += CREDITS_PER_SHARD;
    addLog(log, `DATA SHARD RECOVERED — +${CREDITS_PER_SHARD} CR`, LOG_KIND.info);
    return 'data';
  }
  if (ship.collected.has(site.id)) return null;
  ship.collected.add(site.id);
  ship.samples += 1;
  ship.credits += CREDITS_PER_SAMPLE
    + (site.type === TYPE_CORE ? CREDITS_CORE_BONUS : 0);
  logSampleSecured(log, site);
  if (site.type === TYPE_ICE) {
    ship.o2 = Math.min(100, ship.o2 + ICE_O2_GAIN);
    addLog(log, `ICE MELT HARVESTED — O2 +${ICE_O2_GAIN}`, LOG_KIND.good);
  } else if (site.type === TYPE_RUIN) {
    ship.fuel = Math.min(ship.maxFuel, ship.fuel + RUIN_FUEL_CACHE);
    addLog(log, `RUIN CACHE TAPPED — FUEL +${RUIN_FUEL_CACHE}`, LOG_KIND.good);
  } else if (site.type === TYPE_CORE) {
    ship.coreCollected = true;
    ship.fuel = Math.min(ship.maxFuel, ship.fuel + CORE_FUEL_CACHE);
    addLog(log, `HOLLOW CORE SECURED — CACHE +${CORE_FUEL_CACHE} FUEL`, LOG_KIND.find);
  }
  surface.banner = `SAMPLE SECURED — ${site.type === TYPE_RUIN ? 'RUIN GLYPH' : site.name}`;
  surface.bannerT = 0;
  return 'sample';
}

/** Hit-test a surface click against revealed, uncollected nodes. */
export function nodeAt(surface, x, y) {
  for (const node of surface.nodes) {
    if (node.revealed && !node.collected && Math.hypot(node.x - x, node.y - y) < 34) {
      return node;
    }
  }
  return null;
}

export { VIEW_W, VIEW_H };
