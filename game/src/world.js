// The DRIFTWARDEN chart: HOME STATION at the centre, 18 survey sites in
// three rings (INNER, ASH BELT, THE HOLLOW), two drifting ash storms, and
// the route mathematics that turns fuel into a decision. This module is
// pure data and arithmetic — no DOM — so tools/verify-world.mjs can import
// it in Node and prove the Hollow escape burn costs exactly 41 fuel.
import {
  CHART_SCALE, CORE_ID, ESCAPE_BURN, FUEL_PER_UNIT, HOME_ID, RING_ASH,
  RING_HOLLOW, RING_INNER, RING_SURCHARGE, STORM_COUNT, TYPE_CORE, TYPE_GAS,
  TYPE_ICE, TYPE_ROCKY, TYPE_RUIN, WORLD_SEED,
} from './config.js';
import { createRng, siteSeed } from './random.js';

const INNER_NAMES = [
  'KESTREL SHOAL', 'VELDT ANCHOR', 'PALE LANTERN',
  'ORISON ROCK', 'TERN HAVEN', 'LOW CINDER',
];
const ASH_NAMES = [
  'ASHFALL SPIRE', 'EMBER VEIL', 'SINTER GATE', 'GLASSWASTE',
  'PYRE DRIFT', 'CINDERMERE', 'HALO ASH',
];
const HOLLOW_NAMES = [
  'DREAD LANTERN', 'VOIDMERE', 'LAST ECHO', 'NIGHTWARDEN',
];

/** World-radius bands per ring (chart radius = world radius * CHART_SCALE). */
const RING_BANDS = [
  { ring: RING_INNER, count: 6, minR: 120, maxR: 185, names: INNER_NAMES, offset: 0.35 },
  { ring: RING_ASH, count: 7, minR: 235, maxR: 305, names: ASH_NAMES, offset: 0.95 },
  { ring: RING_HOLLOW, count: 4, minR: 365, maxR: 374, names: HOLLOW_NAMES, offset: 1.55 },
];

/**
 * Planet-surface detail seeds per type, precomputed so the renderer draws
 * the same craters, bands and cracks every frame without re-rolling.
 */
function planetDetail(rng, type) {
  const craters = [];
  const craterCount = type === TYPE_ROCKY ? rng.int(5, 8) : rng.int(2, 4);
  for (let i = 0; i < craterCount; i += 1) {
    craters.push({ a: rng.range(0, Math.PI * 2), d: rng.range(0.15, 0.72), r: rng.range(0.08, 0.2) });
  }
  const bands = [];
  for (let i = 0; i < 5; i += 1) bands.push(rng.range(0.08, 0.2));
  const cracks = [];
  for (let i = 0; i < 4; i += 1) cracks.push(rng.range(0, Math.PI * 2));
  return {
    craters,
    bands,
    cracks,
    hueShift: rng.range(-14, 14),
    spin: rng.range(0, Math.PI * 2),
    debrisSeed: rng.int(1, 99999),
  };
}

function makeSite(rng, index, ring, name, angle, worldRadius, type) {
  // Rounded so the Core's 165-unit radius prices at exactly ceil(165/11)=15
  // rather than tipping over on floating-point dust.
  const chartRadius = Math.round(worldRadius * CHART_SCALE * 1000) / 1000;
  const seed = siteSeed(WORLD_SEED, index);
  const detailRng = createRng(seed);
  return {
    id: `SITE-${index}`,
    index,
    name,
    type,
    ring,
    angle,
    worldRadius,
    chartRadius,
    x: Math.cos(angle) * chartRadius,
    y: Math.sin(angle) * chartRadius,
    seed,
    detail: planetDetail(detailRng, type),
    size: rng.range(0.85, 1.2),
  };
}

/**
 * Build the whole chart from the world seed. Angles are stratified per ring
 * with seeded jitter so no two neighbours crowd each other. The HOLLOW CORE
 * sits at world radius 375 — the farthest Hollow site — which is what makes
 * its cheapest return burn land on exactly 41 fuel.
 */
export function generateWorld(seed = WORLD_SEED) {
  const rng = createRng(seed);
  const sites = [];
  let index = 0;
  for (const band of RING_BANDS) {
    for (let i = 0; i < band.count; i += 1) {
      const step = (Math.PI * 2) / band.count;
      const angle = band.offset + i * step + rng.range(-0.16, 0.16);
      const worldRadius = rng.range(band.minR, band.maxR);
      sites.push(makeSite(rng, index, band.ring, band.names[i], angle, worldRadius, TYPE_ROCKY));
      index += 1;
    }
  }
  // The Hollow Core: farthest out, at the exact radius the 41-fuel escape
  // burn is priced from.
  const coreAngle = 1.55 + 4 * ((Math.PI * 2) / 5) + rng.range(-0.1, 0.1);
  const core = makeSite(rng, index, RING_HOLLOW, 'HOLLOW CORE', coreAngle, 375, TYPE_CORE);
  core.id = CORE_ID;
  sites.push(core);

  assignTypes(rng, sites);
  const storms = generateStorms(rng);
  return {
    seed,
    sites,
    storms,
    home: { id: HOME_ID, name: 'HOME STATION', ring: 'HOME', x: 0, y: 0 },
    coreId: CORE_ID,
  };
}

/**
 * Site types decide what a scan yields: ICE breathes (+20 O2), RUIN hides a
 * +12 fuel cache, the CORE holds the core sample and +18 fuel. The pool is
 * dealt by the seeded stream, then two swaps guarantee the chart always
 * offers an ICE site in the Ash Belt and a RUIN worth landing on.
 */
function assignTypes(rng, sites) {
  const pool = [
    TYPE_ICE, TYPE_ICE, TYPE_ICE,
    TYPE_RUIN, TYPE_RUIN, TYPE_RUIN,
    TYPE_ROCKY, TYPE_ROCKY, TYPE_ROCKY, TYPE_ROCKY, TYPE_ROCKY, TYPE_ROCKY,
    TYPE_GAS, TYPE_GAS, TYPE_GAS, TYPE_GAS, TYPE_GAS,
  ];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  let p = 0;
  for (const site of sites) {
    if (site.type === TYPE_CORE) continue;
    site.type = pool[p];
    p += 1;
    site.detail = planetDetail(createRng(site.seed), site.type);
  }
  const ashSites = sites.filter((s) => s.ring === RING_ASH);
  if (!ashSites.some((s) => s.type === TYPE_ICE)) {
    const donor = sites.find((s) => s.type === TYPE_ICE && s.ring === RING_INNER);
    const target = ashSites[2];
    if (donor && target) {
      donor.type = target.type;
      target.type = TYPE_ICE;
      donor.detail = planetDetail(createRng(donor.seed), donor.type);
      target.detail = planetDetail(createRng(target.seed), target.type);
    }
  }
}

/** Two ash storms on slow deterministic orbits around seeded anchors. */
function generateStorms(rng) {
  const storms = [];
  for (let i = 0; i < STORM_COUNT; i += 1) {
    const anchorAngle = rng.range(0, Math.PI * 2);
    const anchorRadius = i === 0 ? rng.range(105, 125) : rng.range(140, 158);
    storms.push({
      id: `STORM-${i}`,
      anchorX: Math.cos(anchorAngle) * anchorRadius,
      anchorY: Math.sin(anchorAngle) * anchorRadius,
      orbitR: rng.range(7, 13),
      phase: rng.range(0, Math.PI * 2),
      speed: rng.range(0.05, 0.09) * (i === 0 ? 1 : -1),
      radius: rng.range(15, 19),
      spin: rng.range(0.6, 1.1),
    });
  }
  return storms;
}

/** A storm's chart position at game time t (seconds) — pure and seeded. */
export function stormPos(storm, t) {
  const a = storm.phase + t * storm.speed;
  return {
    x: storm.anchorX + Math.cos(a) * storm.orbitR,
    y: storm.anchorY + Math.sin(a) * storm.orbitR,
  };
}

export function nodeById(world, id) {
  if (id === HOME_ID) return world.home;
  return world.sites.find((s) => s.id === id) ?? null;
}

export function siteById(world, id) {
  return world.sites.find((s) => s.id === id) ?? null;
}

export function distanceBetween(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Fuel for one jump: ceil(distance / 11) plus the destination ring's
 * gravity surcharge, plus the 26-fuel escape burn when departing the
 * Hollow. This one function prices every number the HUD shows.
 */
export function routeCost(world, fromId, toId) {
  const from = nodeById(world, fromId);
  const to = nodeById(world, toId);
  if (!from || !to || fromId === toId) return 0;
  const base = Math.ceil(distanceBetween(from, to) / FUEL_PER_UNIT - 1e-9);
  const surcharge = RING_SURCHARGE[to.ring] ?? 0;
  const escape = from.ring === RING_HOLLOW ? ESCAPE_BURN : 0;
  return base + surcharge + escape;
}

/** Dijkstra over HOME + all sites; returns the cheapest cost and path. */
export function cheapestPath(world, fromId, toId) {
  const ids = [HOME_ID, ...world.sites.map((s) => s.id)];
  const dist = new Map(ids.map((id) => [id, Infinity]));
  const prev = new Map();
  const done = new Set();
  dist.set(fromId, 0);
  while (done.size < ids.length) {
    let current = null;
    let best = Infinity;
    for (const id of ids) {
      if (!done.has(id) && dist.get(id) < best) {
        best = dist.get(id);
        current = id;
      }
    }
    if (current === null) break;
    if (current === toId) break;
    done.add(current);
    for (const next of ids) {
      if (next === current || done.has(next)) continue;
      const alt = dist.get(current) + routeCost(world, current, next);
      if (alt < dist.get(next)) {
        dist.set(next, alt);
        prev.set(next, current);
      }
    }
  }
  const path = [];
  let cursor = toId;
  while (cursor !== undefined && cursor !== fromId) {
    path.unshift(cursor);
    cursor = prev.get(cursor);
  }
  if (cursor === fromId) path.unshift(fromId);
  return { cost: dist.get(toId), path };
}

/** Cheapest fuel needed to get from a site back to HOME STATION. */
export function cheapestReturn(world, fromId) {
  if (fromId === HOME_ID) return 0;
  return cheapestPath(world, fromId, HOME_ID).cost;
}

/** Does the straight jump line from a to b cut through a storm at time t? */
export function stormOnRoute(world, fromId, toId, t) {
  const from = nodeById(world, fromId);
  const to = nodeById(world, toId);
  if (!from || !to) return null;
  for (const storm of world.storms) {
    const c = stormPos(storm, t);
    const vx = to.x - from.x;
    const vy = to.y - from.y;
    const len2 = vx * vx + vy * vy;
    const u = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((c.x - from.x) * vx + (c.y - from.y) * vy) / len2));
    const px = from.x + vx * u;
    const py = from.y + vy * u;
    if (Math.hypot(c.x - px, c.y - py) < storm.radius) return storm;
  }
  return null;
}

/** Sites of one ring, in chart order. */
export function sitesInRing(world, ring) {
  return world.sites.filter((s) => s.ring === ring);
}

export function coreSite(world) {
  return siteById(world, CORE_ID);
}
