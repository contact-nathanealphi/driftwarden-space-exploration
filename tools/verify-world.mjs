// Prove the DRIFTWARDEN chart math: 18 sites in three rings, the Hollow
// Core's cheapest return burn is exactly 41 fuel, and a greedy Warden can
// actually win — collecting 12 samples including the Core and docking home
// without ever stranding. Pure Node: world.js has no DOM dependencies.
import {
  generateWorld, cheapestPath, cheapestReturn, coreSite, routeCost,
} from '../game/src/world.js';
import {
  FUEL_CAPACITY, HOLLOW_RETURN_FUEL, HOME_ID, SAMPLES_TO_WIN, SITE_COUNT,
} from '../game/src/config.js';

const world = generateWorld(20261204);
const failures = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

check(world.sites.length === SITE_COUNT, `site count ${world.sites.length} != ${SITE_COUNT}`);
const ringCounts = {};
for (const site of world.sites) ringCounts[site.ring] = (ringCounts[site.ring] ?? 0) + 1;
check(ringCounts.INNER === 6, `INNER count ${ringCounts.INNER} != 6`);
check(ringCounts.ASH === 7, `ASH count ${ringCounts.ASH} != 7`);
check(ringCounts.HOLLOW === 5, `HOLLOW count ${ringCounts.HOLLOW} != 5`);
check(world.storms.length === 2, `storm count ${world.storms.length} != 2`);

console.log('SITE                    RING    TYPE   CHART_R  RETURN  PATH_HOME');
for (const site of world.sites) {
  const back = cheapestPath(world, site.id, HOME_ID);
  const names = back.path.map((id) => (id === HOME_ID ? 'HOME' : world.sites.find((s) => s.id === id).name));
  console.log(
    `${site.name.padEnd(24)}${site.ring.padEnd(8)}${site.type.padEnd(7)}${site.chartRadius.toFixed(1).padStart(6)}  ${String(back.cost).padStart(6)}  ${names.join(' > ')}`,
  );
}

const core = coreSite(world);
const coreReturn = cheapestReturn(world, core.id);
console.log(`\nHOLLOW CORE cheapest return: ${coreReturn} (required ${HOLLOW_RETURN_FUEL})`);
check(coreReturn === HOLLOW_RETURN_FUEL, `CORE return ${coreReturn} != ${HOLLOW_RETURN_FUEL}`);
check(coreReturn === 41, `CORE return ${coreReturn} != 41`);
const farthest = Math.max(...world.sites.filter((s) => s.ring === 'HOLLOW').map((s) => s.chartRadius));
check(core.chartRadius === farthest, 'CORE is not the farthest Hollow site');

// Greedy winning tour: nearest uncollected site by true route cost, dock
// home whenever the reserve verdict says the next leg would strand us.
function cacheGain(site) {
  if (site.type === 'RUIN') return 12;
  if (site.type === 'CORE') return 18;
  return 0;
}

const ship = { at: HOME_ID, fuel: FUEL_CAPACITY, o2: 100, hull: 100, samples: 0, jumps: 0 };
const collected = new Set();
let guard = 0;

function travelTo(targetId) {
  const { path } = cheapestPath(world, ship.at, targetId);
  for (let i = 1; i < path.length; i += 1) {
    const hop = path[i];
    const cost = routeCost(world, ship.at, hop);
    if (ship.fuel < cost) throw new Error(`cannot afford hop to ${hop}: fuel ${ship.fuel} < ${cost}`);
    ship.fuel -= cost;
    ship.o2 = Math.max(0, ship.o2 - 3);
    ship.jumps += 1;
    ship.at = hop;
  }
}

function dock() {
  travelTo(HOME_ID);
  ship.fuel = FUEL_CAPACITY;
  ship.o2 = 100;
  ship.hull = Math.min(100, ship.hull + 20);
}

try {
  while (ship.samples < SAMPLES_TO_WIN && guard < 200) {
    guard += 1;
    const remaining = world.sites.filter((s) => !collected.has(s.id));
    let target;
    if (ship.samples === SAMPLES_TO_WIN - 1 && !collected.has(core.id)) {
      target = core;
    } else {
      target = remaining
        .map((s) => ({ s, cost: cheapestPath(world, ship.at, s.id).cost }))
        .sort((a, b) => a.cost - b.cost)[0].s;
    }
    const legCost = cheapestPath(world, ship.at, target.id).cost;
    const needed = legCost + cheapestReturn(world, target.id) - cacheGain(target);
    if ((ship.fuel < needed || ship.o2 < 18) && ship.at !== HOME_ID) {
      dock();
      continue;
    }
    travelTo(target.id);
    ship.o2 = Math.max(0, ship.o2 - 4);
    collected.add(target.id);
    ship.samples += 1;
    ship.fuel = Math.min(FUEL_CAPACITY, ship.fuel + cacheGain(target));
    if (target.type === 'ICE') ship.o2 = Math.min(100, ship.o2 + 20);
    check(
      ship.fuel >= cheapestReturn(world, ship.at),
      `stranded at ${target.name}: fuel ${ship.fuel} < return ${cheapestReturn(world, ship.at)}`,
    );
    check(ship.hull > 0, 'hull destroyed during tour');
  }
  check(collected.has(core.id), 'greedy tour never collected the CORE');
  check(ship.samples >= SAMPLES_TO_WIN, `greedy tour samples ${ship.samples} < ${SAMPLES_TO_WIN}`);
  dock();
  console.log(
    `\nGreedy tour: ${ship.samples} samples (CORE ${collected.has(core.id) ? 'yes' : 'no'}), `
    + `${ship.jumps} jumps, final fuel ${ship.fuel}, hull ${ship.hull}, docked home.`,
  );
} catch (err) {
  failures.push(`greedy tour failed: ${err.message}`);
}

if (failures.length > 0) {
  console.error('\nWORLD_FAIL');
  for (const failure of failures) console.error(` - ${failure}`);
  process.exitCode = 1;
} else {
  console.log('\nWORLD_OK');
}
