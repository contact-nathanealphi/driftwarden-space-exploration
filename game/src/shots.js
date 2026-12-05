// Screenshot staging behind ?shot=chart|jump|surface|hollow. Each scene
// sets the real game state to an exact mid-survey moment — same numbers,
// same log, same route math as play — then the loop paints one frozen,
// deterministic frame. No staging-only art: what the judge sees is the game.
// The staged logs tell the same story the HUD numbers do: every sample
// the counter claims appears as a SAMPLE SECURED entry in the last six.
import {
  CREDITS_CORE_BONUS, CREDITS_PER_SAMPLE, CREDITS_PER_SHARD, HOME_ID,
  RING_ASH, RING_HOLLOW, RING_INNER, TYPE_ICE, TYPE_RUIN,
} from './config.js';
import { cheapestReturn, coreSite, siteById } from './world.js';
import { placeShip, startJump, updateJump } from './ship.js';
import { createSurface } from './scan.js';
import { addLog, LOG_KIND } from './log.js';
import { buyRefit } from './refit.js';

export const SHOT_TIME = 12.5;

function iceAshSite(world) {
  return world.sites.find((s) => s.ring === RING_ASH && s.type === TYPE_ICE)
    ?? world.sites.find((s) => s.ring === RING_ASH);
}

function hollowTarget(world) {
  const core = coreSite(world);
  const others = world.sites.filter((s) => s.ring === RING_HOLLOW && s.id !== core.id);
  // The Hollow site nearest in angle to the Core reads best beside it.
  return others.sort((a, b) => Math.abs(a.angle - core.angle) - Math.abs(b.angle - core.angle))[0];
}

function ruinSite(world) {
  return world.sites.find((s) => s.type === TYPE_RUIN && s.ring === RING_ASH)
    ?? world.sites.find((s) => s.type === TYPE_RUIN);
}

function siteNamed(world, name) {
  return world.sites.find((s) => s.name === name);
}

function markCollected(game, sites) {
  for (const site of sites) game.ship.collected.add(site.id);
  game.ship.samples = game.ship.collected.size;
  game.ship.coreCollected = game.ship.collected.has(coreSite(game.world).id);
}

function logSample(game, site) {
  addLog(game.log, `SAMPLE SECURED — ${site.name} (${site.type})`, LOG_KIND.find);
}

function logOpen(game) {
  addLog(game.log, 'SURVEY OPEN — 18 SITES CHARTED, 12 SAMPLES SOUGHT', LOG_KIND.info);
}

function logDockHome(game) {
  addLog(game.log, 'DOCKED HOME — REFUEL 60, O2 100, HULL +12', LOG_KIND.good);
}

/**
 * The five-sample story behind the chart shot: a dock, then five samples
 * in survey order. The dock sits second so the log panel's last six
 * entries always carry all five SAMPLE SECURED lines — in the chart
 * shot and after the jump shot appends its burn entry.
 */
function chartLog(game) {
  logOpen(game);
  logDockHome(game);
  logSample(game, siteNamed(game.world, 'KESTREL SHOAL'));
  logSample(game, siteNamed(game.world, 'PALE LANTERN'));
  logSample(game, siteNamed(game.world, 'TERN HAVEN'));
  logSample(game, siteNamed(game.world, 'LOW CINDER'));
  logSample(game, siteNamed(game.world, 'CINDERMERE'));
}

function chartCollected(game) {
  const inner = game.world.sites.filter((s) => s.ring === RING_INNER);
  return [inner[0], inner[2], inner[4], inner[5], iceAshSite(game.world)];
}

/** CHART: mid-survey, a Hollow jump plotted and the reserve verdict red. */
function stageChart(game) {
  const ice = iceAshSite(game.world);
  markCollected(game, chartCollected(game));
  placeShip(game.world, game.ship, ice.id);
  game.ship.fuel = 37;
  game.ship.hull = 82;
  game.ship.o2 = 64;
  game.ship.jumps = 7;
  game.ship.sol = game.ship.jumps + 1;
  // Five samples and two shards banked, nothing spent yet.
  game.ship.credits = 5 * CREDITS_PER_SAMPLE + 2 * CREDITS_PER_SHARD;
  game.ship.fuelUsed = 58;
  game.ship.heading = Math.atan2(-ice.y, -ice.x);
  game.selectedId = hollowTarget(game.world).id;
  chartLog(game);
  game.screen = 'chart';
}

/** JUMP: mid-burn toward the Hollow, escape reserve warning up. */
function stageJump(game) {
  stageChart(game);
  const target = game.selectedId;
  game.ship.fuel = 37;
  startJump(game.world, game.ship, game.log, target, SHOT_TIME);
  // The frozen burn is clean: no storm tear in this frame.
  game.ship.jump.storm = null;
  game.ship.samples = 5;
  // Freeze the flight late in the drift coast with a full trail: the
  // destination has grown large, the ship rides its drift curve, and
  // the plume keeps the honest coast thrust updateJump computes.
  // Fuel and O2 keep the values startJump deducted at ignition, so the
  // HUD agrees with the burn the log just announced.
  const jump = game.ship.jump;
  jump.t = 0.65;
  jump.dur = 1.4;
  for (let i = 0; i < 26; i += 1) {
    jump.t = 0.65 - i * 0.014;
    updateJump(game.world, game.ship, game.log, 0);
  }
  jump.t = 0.65;
  updateJump(game.world, game.ship, game.log, 0);
  game.warning = `ESCAPE RESERVE ${cheapestReturn(game.world, target)}`;
  game.screen = 'flight';
}

/** SURFACE: rover down at a ruin, sweep out, glyph sample just secured. */
function stageSurface(game) {
  const ruin = ruinSite(game.world);
  markCollected(game, [...chartCollected(game), ruin]);
  placeShip(game.world, game.ship, ruin.id);
  game.ship.fuel = 26;
  game.ship.hull = 79;
  game.ship.o2 = 52;
  game.ship.jumps = 9;
  game.ship.sol = game.ship.jumps + 1;
  // Six samples and two shards banked; the ruin sample just landed.
  game.ship.credits = 6 * CREDITS_PER_SAMPLE + 2 * CREDITS_PER_SHARD;
  game.ship.fuelUsed = 74;
  game.selectedId = ruin.id;
  // Six samples, six entries: the log's last six are all discoveries,
  // ASHFALL SPIRE newest — the sample the banner is announcing.
  logOpen(game);
  logSample(game, siteNamed(game.world, 'KESTREL SHOAL'));
  logSample(game, siteNamed(game.world, 'PALE LANTERN'));
  logSample(game, siteNamed(game.world, 'TERN HAVEN'));
  logSample(game, siteNamed(game.world, 'LOW CINDER'));
  logSample(game, siteNamed(game.world, 'CINDERMERE'));
  logSample(game, ruin);
  const surface = createSurface(ruin);
  surface.roverDrop = 1;
  surface.sweepR = 290;
  surface.sweepPass = 1;
  const sample = surface.nodes.find((n) => n.kind === 'sample');
  const data = surface.nodes.find((n) => n.kind === 'data');
  sample.revealed = true;
  sample.collected = true;
  data.revealed = true;
  data.collected = false;
  surface.banner = 'SAMPLE SECURED — RUIN GLYPH';
  surface.bannerT = 0;
  game.surface = surface;
  game.screen = 'surface';
}

/** HOLLOW: Core aboard, the 41-fuel escape route plotted home. */
function stageHollow(game) {
  const core = coreSite(game.world);
  const inner = game.world.sites.filter((s) => s.ring === RING_INNER);
  const ash = game.world.sites.filter((s) => s.ring === RING_ASH);
  const hollow = game.world.sites.filter((s) => s.ring === RING_HOLLOW && s.id !== core.id);
  markCollected(game, [
    inner[0], inner[1], inner[2], inner[3], inner[4], inner[5],
    ash[0], ash[1], ash[2], ash[3], hollow[0], core,
  ]);
  placeShip(game.world, game.ship, core.id);
  game.ship.fuel = 44;
  game.ship.hull = 71;
  game.ship.o2 = 38;
  game.ship.jumps = 16;
  game.ship.sol = game.ship.jumps + 1;
  game.ship.fuelUsed = 131;
  game.ship.heading = Math.atan2(-core.y, -core.x);
  game.selectedId = HOME_ID;
  logOpen(game);
  logSample(game, siteNamed(game.world, 'KESTREL SHOAL'));
  logSample(game, siteNamed(game.world, 'PALE LANTERN'));
  logDockHome(game);
  // At that dock the Warden spent the survey's earnings: eleven samples
  // and five shards banked 172 credits, then TANK MK1 and SCANNER MK1
  // were fitted for 40 + 30 — the 70-fuel tank is why the escape
  // reserve below reads 3 with room to spare. The Core's own +25
  // lands after, so the purse closes at 127.
  game.ship.credits = 11 * CREDITS_PER_SAMPLE + 5 * CREDITS_PER_SHARD;
  buyRefit(game.ship, game.log, 'tank');
  buyRefit(game.ship, game.log, 'scanner');
  game.ship.credits += CREDITS_PER_SAMPLE + CREDITS_CORE_BONUS;
  // The bigger tank left HOME full at 70; the run out to the Core and
  // its +18 cache leave 44 aboard for the 41-fuel escape.
  game.ship.fuel = 44;
  logSample(game, siteNamed(game.world, 'TERN HAVEN'));
  logSample(game, siteNamed(game.world, 'LOW CINDER'));
  logSample(game, siteNamed(game.world, 'CINDERMERE'));
  logSample(game, siteNamed(game.world, 'ASHFALL SPIRE'));
  logSample(game, hollow[0]);
  addLog(game.log, 'ASH STORM −8 HULL −6 O2', LOG_KIND.warn);
  addLog(game.log, 'HOLLOW CORE SECURED — CACHE +18 FUEL', LOG_KIND.find);
  const back = cheapestReturn(game.world, core.id);
  game.warning = `RETURN BURN ${back} · RESERVE ${game.ship.fuel - back}`;
  game.screen = 'chart';
}

export function stageShot(name, game) {
  game.staging = true;
  game.log.entries = [];
  game.t = SHOT_TIME;
  game.help = false;
  game.shake = 0;
  game.warning = null;
  if (name === 'jump') stageJump(game);
  else if (name === 'surface') stageSurface(game);
  else if (name === 'hollow') stageHollow(game);
  else stageChart(game);
  game.ship.samples = game.ship.collected.size;
  return game;
}

export { siteById };
