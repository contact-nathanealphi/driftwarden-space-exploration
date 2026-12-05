// The Warden's survey ship: fuel, hull, oxygen, samples, and the jump
// physics that make thrust and drift visible — a burn that accelerates,
// coasts along a curved drift line, then brakes into orbit.
import {
  DOCK_HULL_REPAIR, FUEL_CAPACITY, HOME_ID, STORM_O2_DAMAGE, TYPE_CORE,
  TYPE_RUIN,
} from './config.js';
import { cheapestReturn, nodeById, routeCost, siteById, stormOnRoute } from './world.js';
import { addLog, logDock, logJump, logStorm, LOG_KIND } from './log.js';
import { jumpO2Cost, stormHullDamage } from './refit.js';

export function createShip() {
  return {
    siteId: HOME_ID,
    fuel: FUEL_CAPACITY,
    maxFuel: FUEL_CAPACITY,
    hull: 100,
    maxHull: 100,
    o2: 100,
    samples: 0,
    coreCollected: false,
    collected: new Set(),
    jumps: 0,
    fuelUsed: 0,
    // Survey economy and clock: credits buy refits at HOME; one sol
    // passes per jump, so sol always reads jumps + 1.
    credits: 0,
    sol: 1,
    refits: { tank: 0, plating: 0, scanner: 0 },
    // Render position in chart units; eases along the jump curve in flight.
    x: 0,
    y: 0,
    heading: -Math.PI / 2,
    thrust: 0,
    trail: [],
    jump: null,
    docked: true,
  };
}

/** The reserve verdict for a jump: can we still get home after paying for it? */
export function reserveVerdict(world, ship, toId) {
  const cost = routeCost(world, ship.siteId, toId);
  const back = cheapestReturn(world, toId);
  const after = ship.fuel - cost;
  return {
    cost,
    back,
    after,
    reserve: after - back,
    ok: after >= back,
    affordable: ship.fuel >= cost,
  };
}

/**
 * Begin a jump. Fuel and oxygen are spent at ignition; the ship then flies
 * a curved drift line (a quadratic bend off the straight route) so inertia
 * reads on screen. Returns false when the burn cannot be afforded.
 */
export function startJump(world, ship, log, toId, time) {
  if (ship.jump || toId === ship.siteId) return false;
  const cost = routeCost(world, ship.siteId, toId);
  if (ship.fuel < cost) {
    addLog(log, `INSUFFICIENT FUEL — JUMP NEEDS ${cost}`, LOG_KIND.warn);
    return false;
  }
  const from = nodeById(world, ship.siteId);
  const to = nodeById(world, toId);
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const bend = Math.min(26, dist * 0.22);
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  const px = dist === 0 ? 0 : (-(to.y - from.y) / dist) * bend;
  const py = dist === 0 ? 0 : ((to.x - from.x) / dist) * bend;
  ship.jump = {
    fromId: ship.siteId,
    toId,
    cost,
    t: 0,
    dur: Math.max(0.85, Math.min(1.7, dist / 95)),
    from: { x: from.x, y: from.y },
    ctrl: { x: mx + px, y: my + py },
    to: { x: to.x, y: to.y },
    storm: stormOnRoute(world, ship.siteId, toId, time),
    stormApplied: false,
  };
  ship.fuel -= cost;
  ship.fuelUsed += cost;
  ship.o2 = Math.max(0, ship.o2 - jumpO2Cost(ship));
  ship.jumps += 1;
  ship.sol += 1;
  ship.docked = false;
  ship.trail = [];
  const dest = siteById(world, toId);
  if (dest) logJump(log, dest, cost);
  else addLog(log, `JUMP HOME — BURN ${cost} FUEL`, LOG_KIND.info);
  return true;
}

function bezierPoint(jump, t) {
  const u = 1 - t;
  return {
    x: u * u * jump.from.x + 2 * u * t * jump.ctrl.x + t * t * jump.to.x,
    y: u * u * jump.from.y + 2 * u * t * jump.ctrl.y + t * t * jump.to.y,
  };
}

function bezierTangent(jump, t) {
  return {
    x: 2 * (1 - t) * (jump.ctrl.x - jump.from.x) + 2 * t * (jump.to.x - jump.ctrl.x),
    y: 2 * (1 - t) * (jump.ctrl.y - jump.from.y) + 2 * t * (jump.to.y - jump.ctrl.y),
  };
}

/** Ease: hard burn, long coast, braking burn — thrust you can see. */
function jumpEase(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function thrustAt(t) {
  if (t < 0.3) return 0.4 + (t / 0.3) * 0.6;
  if (t < 0.72) return 0.32;
  return 0.32 + ((t - 0.72) / 0.28) * 0.55;
}

/**
 * Advance the flight. Returns 'arrived' on the frame the ship makes orbit,
 * 'storm' on the frame ash tears at the hull, otherwise null.
 */
export function updateJump(world, ship, log, dt) {
  const jump = ship.jump;
  if (!jump) return null;
  jump.t += dt / jump.dur;
  const t = Math.min(1, jump.t);
  const e = jumpEase(t);
  const pos = bezierPoint(jump, e);
  const tan = bezierTangent(jump, e);
  ship.x = pos.x;
  ship.y = pos.y;
  ship.heading = Math.atan2(tan.y, tan.x);
  ship.thrust = thrustAt(t);
  ship.trail.push({ x: pos.x, y: pos.y, a: 1 });
  if (ship.trail.length > 42) ship.trail.shift();
  for (const dot of ship.trail) dot.a *= 0.965;

  let event = null;
  if (jump.storm && !jump.stormApplied && t >= 0.45) {
    jump.stormApplied = true;
    const hullDamage = stormHullDamage(ship);
    ship.hull = Math.max(0, ship.hull - hullDamage);
    ship.o2 = Math.max(0, ship.o2 - STORM_O2_DAMAGE);
    logStorm(log, hullDamage);
    event = 'storm';
  }
  if (jump.t >= 1) {
    ship.siteId = jump.toId;
    ship.x = jump.to.x;
    ship.y = jump.to.y;
    ship.jump = null;
    ship.thrust = 0;
    ship.trail = [];
    return 'arrived';
  }
  return event;
}

/** Park the ship at a node with no flight (staging, restart). */
export function placeShip(world, ship, siteId) {
  const node = nodeById(world, siteId);
  ship.siteId = siteId;
  ship.x = node.x;
  ship.y = node.y;
  ship.jump = null;
  ship.thrust = 0;
  ship.trail = [];
  ship.docked = siteId === HOME_ID;
}

/** Dock at HOME STATION: full tanks, fresh air, patched hull. */
export function dockShip(ship, log) {
  const hullGain = Math.min(DOCK_HULL_REPAIR, ship.maxHull - ship.hull);
  ship.fuel = ship.maxFuel;
  ship.o2 = 100;
  ship.hull += hullGain;
  ship.docked = true;
  logDock(log, hullGain, ship.maxFuel);
  return hullGain;
}

/**
 * Stranded: not enough fuel left to reach HOME by the cheapest route. A
 * fresh RUIN or CORE cache can still save the ship, so the verdict waits
 * until the scan has had its chance to pay out.
 */
export function isStranded(world, ship) {
  if (ship.siteId === HOME_ID) return false;
  const site = siteById(world, ship.siteId);
  const cachePending = site
    && !ship.collected.has(site.id)
    && (site.type === TYPE_RUIN || site.type === TYPE_CORE);
  if (cachePending) return false;
  return ship.fuel < cheapestReturn(world, ship.siteId);
}

/** Oxygen starvation chews the hull while the ship sits on the chart. */
export function updateVitals(ship, dt, onChart) {
  if (onChart && ship.o2 <= 0) {
    ship.hull = Math.max(0, ship.hull - 2 * dt);
  }
}
