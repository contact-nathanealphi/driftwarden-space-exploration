// Home refits: the survey pays credits for every discovery, and HOME
// STATION sells three refit lines — a bigger tank, storm plating, and a
// scanner that finds data shards the moment the rover lands. Each line
// has three marks; every mark costs more than the last, so the Warden
// chooses what the next leg of the route needs most.
import {
  FATIGUE_O2_EXTRA, FATIGUE_SOL, JUMP_O2_COST, PLATING_HULL_PER_LEVEL,
  PLATING_STORM_REDUCTION, REFIT_MAX_LEVEL, STORM_HULL_DAMAGE,
  TANK_FUEL_PER_LEVEL,
} from './config.js';
import { addLog, LOG_KIND } from './log.js';

export const REFIT_CATALOG = [
  {
    id: 'tank', key: '1', name: 'TANK', basePrice: 40,
    effect: `+${TANK_FUEL_PER_LEVEL} MAX FUEL`,
  },
  {
    id: 'plating', key: '2', name: 'PLATING', basePrice: 35,
    effect: `+${PLATING_HULL_PER_LEVEL} MAX HULL · STORM −${PLATING_STORM_REDUCTION}`,
  },
  {
    id: 'scanner', key: '3', name: 'SCANNER', basePrice: 30,
    effect: 'SHARDS REVEALED ON LANDING',
  },
];

export function refitById(id) {
  return REFIT_CATALOG.find((r) => r.id === id) ?? null;
}

/** Price of the next mark: base + 15 per mark already fitted. */
export function refitPrice(ship, id) {
  const refit = refitById(id);
  if (!refit) return Infinity;
  return refit.basePrice + ship.refits[id] * 15;
}

export function refitMaxed(ship, id) {
  return ship.refits[id] >= REFIT_MAX_LEVEL;
}

export function canBuyRefit(ship, id) {
  return !refitMaxed(ship, id) && ship.credits >= refitPrice(ship, id);
}

/**
 * Fit the next mark of a refit line. Returns the fitted mark number, or
 * 0 when the Warden cannot pay or the line is already at its top mark.
 */
export function buyRefit(ship, log, id) {
  const refit = refitById(id);
  if (!refit || refitMaxed(ship, id)) return 0;
  const price = refitPrice(ship, id);
  if (ship.credits < price) {
    addLog(log, `REFIT DENIED — ${refit.name} NEEDS ${price} CR`, LOG_KIND.warn);
    return 0;
  }
  ship.credits -= price;
  ship.refits[id] += 1;
  const mark = ship.refits[id];
  if (id === 'tank') {
    ship.maxFuel += TANK_FUEL_PER_LEVEL;
    ship.fuel = Math.min(ship.maxFuel, ship.fuel + TANK_FUEL_PER_LEVEL);
  } else if (id === 'plating') {
    ship.maxHull += PLATING_HULL_PER_LEVEL;
    ship.hull = Math.min(ship.maxHull, ship.hull + PLATING_HULL_PER_LEVEL);
  }
  addLog(log, `REFIT — ${refit.name} MK${mark} FITTED (−${price} CR)`, LOG_KIND.good);
  return mark;
}

/** Storm hull damage after plating: each mark shaves 2, never below 3. */
export function stormHullDamage(ship) {
  return Math.max(3, STORM_HULL_DAMAGE - ship.refits.plating * PLATING_STORM_REDUCTION);
}

/** Jump oxygen cost: past the fatigue sol every burn breathes harder. */
export function jumpO2Cost(ship) {
  return JUMP_O2_COST + (ship.sol > FATIGUE_SOL ? FATIGUE_O2_EXTRA : 0);
}

/** Short refit summary for cards and end screens: "TANK MK1 · SCANNER MK1". */
export function refitSummary(ship) {
  const fitted = REFIT_CATALOG
    .filter((r) => ship.refits[r.id] > 0)
    .map((r) => `${r.name} MK${ship.refits[r.id]}`);
  return fitted.length > 0 ? fitted.join(' · ') : 'NO REFITS FITTED';
}
