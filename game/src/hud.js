// The HUD: a top resource bar with big readable numbers, the ship log on
// the right, and the selected-site card along the bottom with live route
// pricing — jump cost, return burn and the reserve verdict, all computed
// from the actual chart math, never hardcoded labels.
import {
  CHART, FONT_DISPLAY, FONT_MONO, HOME_ID, PALETTE, SAMPLES_TO_WIN,
  SURVEY_WINDOW_SOL, VIEW_H, VIEW_W,
} from './config.js';
import { cheapestReturn, nodeById, routeCost, siteById } from './world.js';
import { reserveVerdict } from './ship.js';
import { lastEntries, LOG_KIND } from './log.js';
import { flightProgress } from './render-flight.js';
import {
  REFIT_CATALOG, canBuyRefit, refitMaxed, refitPrice, refitSummary,
  stormHullDamage,
} from './refit.js';

export const TOP_BAR_H = 58;
export const LOG_PANEL = { x: 972, y: 66, w: 300, h: 530 };
export const CARD = { x: 8, y: 604, w: 1264, h: 108 };

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
}

function resourceBlock(ctx, x, label, value, color, gauge = null) {
  ctx.font = `700 12px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.inkDim;
  ctx.fillText(label, x, 22);
  ctx.font = `800 30px ${FONT_DISPLAY}`;
  ctx.fillStyle = color;
  ctx.fillText(value, x, 50);
  if (gauge !== null) {
    const w = 150;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x, 54 - 30, 0, 0);
    ctx.fillRect(x + 86, 30, w, 12);
    ctx.fillStyle = color;
    ctx.fillRect(x + 86, 30, w * Math.max(0, Math.min(1, gauge)), 12);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeRect(x + 86, 30, w, 12);
  }
}

export function drawTopBar(ctx, game) {
  const { ship } = game;
  panel(ctx, 0, 0, VIEW_W, TOP_BAR_H);
  ctx.font = `800 17px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText('DRIFTWARDEN', 14, 24);
  ctx.font = `600 10px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText('SURVEY SHIP · WARDEN', 14, 42);

  const fuelColor = ship.fuel <= 12 ? PALETTE.bad : ship.fuel <= 24 ? PALETTE.warn : PALETTE.teal;
  resourceBlock(ctx, 168, 'FUEL', `${ship.fuel}/${ship.maxFuel}`, fuelColor, ship.fuel / ship.maxFuel);
  const hullColor = ship.hull <= 30 ? PALETTE.bad : ship.hull <= 55 ? PALETTE.warn : '#bfe9ff';
  resourceBlock(ctx, 452, 'HULL', `${Math.round(ship.hull)}`, hullColor);
  const o2Color = ship.o2 <= 20 ? PALETTE.bad : ship.o2 <= 40 ? PALETTE.warn : '#a5f3fc';
  resourceBlock(ctx, 548, 'O2', `${Math.round(ship.o2)}`, o2Color);

  ctx.font = `700 12px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.inkDim;
  ctx.fillText('SAMPLES', 656, 22);
  ctx.font = `800 30px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(`${ship.samples}/${SAMPLES_TO_WIN}`, 656, 50);
  for (let i = 0; i < SAMPLES_TO_WIN; i += 1) {
    const x = 752 + i * 17;
    ctx.save();
    ctx.translate(x, 38);
    ctx.rotate(Math.PI / 4);
    if (i < ship.samples) {
      ctx.fillStyle = i === SAMPLES_TO_WIN - 1 && ship.coreCollected ? PALETTE.hollowRed : PALETTE.amber;
      ctx.fillRect(-5, -5, 10, 10);
    } else {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.4)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-5, -5, 10, 10);
    }
    ctx.restore();
  }
  if (ship.coreCollected) {
    ctx.font = `700 11px ${FONT_DISPLAY}`;
    ctx.fillStyle = PALETTE.hollowRed;
    ctx.fillText('CORE ABOARD', 752, 54);
  }

  // Survey clock and purse: one sol per jump, credits from discoveries.
  // Kept clear of the right-aligned help line, which starts near x=1080.
  ctx.font = `700 12px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.inkDim;
  ctx.fillText('SOL', 958, 22);
  ctx.font = `800 24px ${FONT_DISPLAY}`;
  ctx.fillStyle = ship.sol > SURVEY_WINDOW_SOL ? PALETTE.warn : PALETTE.ink;
  ctx.fillText(`${ship.sol}`, 958, 48);
  ctx.font = `700 12px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.inkDim;
  ctx.fillText('CREDITS', 1006, 22);
  ctx.font = `800 24px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(`${ship.credits}`, 1006, 48);

  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText('H HELP · M SOUND · R RESTART', VIEW_W - 14, 24);
  ctx.fillText(game.muted ? 'SOUND OFF' : 'SOUND ON', VIEW_W - 14, 42);
  ctx.textAlign = 'left';
}

const LOG_COLORS = {
  [LOG_KIND.info]: PALETTE.inkDim,
  [LOG_KIND.find]: PALETTE.teal,
  [LOG_KIND.warn]: PALETTE.warn,
  [LOG_KIND.good]: PALETTE.good,
};

function wrapText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function drawLogPanel(ctx, game) {
  const { x, y, w, h } = LOG_PANEL;
  panel(ctx, x, y, w, h);
  ctx.font = `800 16px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText('SHIP LOG', x + 14, y + 26);
  ctx.font = `600 10px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText('DISCOVERIES · ROUTE · WARNINGS', x + 14, y + 42);
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.25)';
  ctx.beginPath();
  ctx.moveTo(x + 14, y + 50);
  ctx.lineTo(x + w - 14, y + 50);
  ctx.stroke();

  const entries = lastEntries(game.log, 6);
  ctx.font = `600 18px ${FONT_MONO}`;
  let cy = y + 76;
  entries.forEach((entry, i) => {
    const newest = i === entries.length - 1;
    const lines = wrapText(ctx, entry.text, w - 36);
    if (newest) {
      ctx.fillStyle = 'rgba(94, 234, 212, 0.1)';
      ctx.fillRect(x + 8, cy - 16, w - 16, lines.length * 22 + 9);
    }
    ctx.fillStyle = LOG_COLORS[entry.kind] ?? PALETTE.inkDim;
    ctx.fillText('›', x + 14, cy);
    lines.forEach((line, li) => {
      ctx.fillText(line, x + 28, cy + li * 22);
    });
    cy += lines.length * 22 + 13;
  });

  // Legend: how to read the current screen at a glance — chart symbols
  // on the chart, surface node symbols while the rover is down.
  const ly = y + h - 118;
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.25)';
  ctx.beginPath();
  ctx.moveTo(x + 14, ly - 12);
  ctx.lineTo(x + w - 14, ly - 12);
  ctx.stroke();
  ctx.font = `700 12px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.inkDim;
  const onSurface = game.screen === 'surface' && game.surface;
  const inFlight = game.screen === 'flight' && game.ship.jump;
  ctx.fillText(onSurface ? 'SURFACE KEY' : inFlight ? 'FLIGHT KEY' : 'CHART KEY', x + 14, ly + 4);
  ctx.font = `600 14px ${FONT_MONO}`;
  let rows;
  if (inFlight) {
    const { phase } = flightProgress(game.ship);
    rows = [
      [`▲ ${phase}`, PALETTE.amber],
      ['◇ DESTINATION — ORBIT NEXT', PALETTE.teal],
      [`! ASH STORM — HULL -${stormHullDamage(game.ship)}`, PALETTE.warn],
      ['HOLLOW ESCAPE BURN 41', PALETTE.hollowRed],
    ];
  } else if (onSurface) {
    const surfSite = siteById(game.world, game.surface.siteId);
    const giftRow = surfSite.type === 'RUIN'
      ? ['◇ RUIN CACHE — FUEL +12', PALETTE.violet]
      : surfSite.type === 'ICE'
        ? ['❄ ICE MELT — O2 +20', '#a5f3fc']
        : surfSite.type === 'CORE'
          ? ['✦ CORE CACHE — FUEL +18', PALETTE.hollowRed]
          : ['SURVEY SITE — ESC RETURNS', PALETTE.inkDim];
    rows = [
      ['◆ SAMPLE NODE — CLICK', PALETTE.amber],
      ['✓ SAMPLE TAKEN', PALETTE.good],
      ['◆ DATA SHARD — O2 +4 · +8 CR', PALETTE.teal],
      giftRow,
    ];
  } else {
    rows = [
      ['◇ SITE — CLICK TO PLOT', PALETTE.teal],
      ['✓ SAMPLE SECURED', PALETTE.good],
      ['! ASH STORM — HULL -8', PALETTE.warn],
      ['HOLLOW ESCAPE BURN 41', PALETTE.hollowRed],
    ];
  }
  rows.forEach(([text, color], i) => {
    ctx.fillStyle = color;
    ctx.fillText(text, x + 14, ly + 25 + i * 18);
  });
}

function drawButton(ctx, rect, label, enabled, primary = false) {
  ctx.fillStyle = !enabled ? 'rgba(40, 54, 78, 0.6)' : primary ? 'rgba(245, 158, 11, 0.9)' : 'rgba(20, 60, 80, 0.9)';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = !enabled ? 'rgba(120,140,170,0.4)' : primary ? PALETTE.amber : PALETTE.teal;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
  ctx.font = `800 17px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = !enabled ? 'rgba(157,184,214,0.5)' : primary ? '#1a1205' : PALETTE.ink;
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 6);
  ctx.textAlign = 'left';
}

/**
 * The bottom card for the selected site (or HOME). Every figure is priced
 * live: jump cost from here, cheapest return from there, and the reserve
 * verdict that turns red when the burn would strand the ship.
 */
export function drawSiteCard(ctx, game) {
  const { world, ship } = game;
  panel(ctx, CARD.x, CARD.y, CARD.w, CARD.h);
  const selectedId = game.selectedId ?? ship.siteId;
  const site = siteById(world, selectedId);
  const isHome = selectedId === HOME_ID;
  const here = selectedId === ship.siteId;
  // Mid-burn the fare is already paid: price the card from the destination
  // so the reserve reads fuel-minus-return, not a double-charged burn.
  const verdict = ship.jump && selectedId === ship.jump.toId
    ? {
      cost: ship.jump.cost,
      back: cheapestReturn(world, selectedId),
      reserve: ship.fuel - cheapestReturn(world, selectedId),
      ok: ship.fuel >= cheapestReturn(world, selectedId),
      affordable: true,
    }
    : here
      ? { cost: 0, back: cheapestReturn(world, selectedId), reserve: ship.fuel - cheapestReturn(world, selectedId), ok: true, affordable: true }
      : reserveVerdict(world, ship, selectedId);
  const dist = (() => {
    const a = nodeById(world, ship.siteId);
    const b = nodeById(world, selectedId);
    return Math.round(Math.hypot(b.x - a.x, b.y - a.y));
  })();

  ctx.font = `800 26px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = isHome ? PALETTE.teal : site.type === 'CORE' ? PALETTE.amber : PALETTE.ink;
  ctx.fillText(isHome ? 'HOME STATION' : site.name, CARD.x + 18, CARD.y + 36);
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkDim;
  const sub = isHome
    ? `DOCK: REFUEL ${ship.maxFuel} · O2 100 · HULL +20 · 1-3 REFIT`
    : `${site.type} · ${site.ring === 'ASH' ? 'ASH BELT' : site.ring === 'HOLLOW' ? 'THE HOLLOW' : 'INNER RING'} · ${ship.collected.has(site.id) ? 'SAMPLE SECURED ✓' : 'SAMPLE WAITING'}`;
  ctx.fillText(sub, CARD.x + 18, CARD.y + 58);

  const stats = [
    ['DISTANCE', here ? 'HERE' : `${dist}`],
    ['JUMP', here ? '—' : `${verdict.cost} FUEL`],
    ['RETURN', isHome ? 'HOME' : `${verdict.back} FUEL`],
    ['RESERVE', here ? `${ship.fuel - verdict.back}` : `${verdict.reserve}`],
  ];
  stats.forEach(([label, value], i) => {
    const x = CARD.x + 430 + i * 118;
    ctx.font = `700 11px ${FONT_DISPLAY}`;
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.fillText(label, x, CARD.y + 30);
    ctx.font = `800 24px ${FONT_DISPLAY}`;
    ctx.fillStyle = label === 'RESERVE' ? (verdict.ok ? PALETTE.good : PALETTE.bad) : PALETTE.ink;
    ctx.fillText(value, x, CARD.y + 60);
  });

  ctx.font = `800 15px ${FONT_DISPLAY}`;
  const verdictText = here
    ? (ship.siteId === HOME_ID
      ? 'DOCKED — READY TO LAUNCH'
      : ship.collected.has(selectedId)
        ? 'IN ORBIT — SAMPLE SECURED'
        : 'IN ORBIT — SCAN READY')
    : !verdict.affordable
      ? 'INSUFFICIENT FUEL FOR JUMP'
      : verdict.ok
        ? 'RESERVE OK — ROUTE HOME SECURE'
        : 'STRANDED RISK — RETURN EXCEEDS RESERVE';
  ctx.fillStyle = here ? PALETTE.teal : verdict.ok && verdict.affordable ? PALETTE.good : PALETTE.bad;
  ctx.fillText(verdictText, CARD.x + 18, CARD.y + 88);
  ctx.font = `600 10px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.textAlign = 'right';
  ctx.fillText('WASD/ARROWS SELECT · ENTER JUMP · SPACE SCAN · D DOCK', CARD.x + 900, CARD.y + 88);
  ctx.textAlign = 'left';

  const canScan = here && !isHome && !ship.collected.has(selectedId) && !ship.jump;
  const canJump = !here && verdict.affordable && !ship.jump;
  const canDock = ship.siteId === HOME_ID && !ship.jump;
  game.buttons = [
    { id: 'jump', x: CARD.x + 916, y: CARD.y + 18, w: 104, h: 44, enabled: canJump },
    { id: 'scan', x: CARD.x + 1030, y: CARD.y + 18, w: 104, h: 44, enabled: canScan },
    { id: 'dock', x: CARD.x + 1144, y: CARD.y + 18, w: 104, h: 44, enabled: canDock },
  ];
  drawButton(ctx, game.buttons[0], 'JUMP ⏎', canJump, canJump);
  drawButton(ctx, game.buttons[1], 'SCAN', canScan);
  drawButton(ctx, game.buttons[2], 'DOCK', canDock);
  ctx.font = `600 10px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText('ENTER', CARD.x + 968, CARD.y + 80);
  ctx.fillText('SPACE', CARD.x + 1082, CARD.y + 80);
  ctx.fillText('D', CARD.x + 1196, CARD.y + 80);
  ctx.textAlign = 'left';
}

/**
 * The surface bottom strip: the landed site's survey status, the return
 * burn from here, and the way back to the chart. Keeps the resource story
 * on screen while the rover works.
 */
export function drawSurfaceCard(ctx, game) {
  const { world, ship, surface } = game;
  const site = siteById(world, surface.siteId);
  panel(ctx, CARD.x, CARD.y, CARD.w, CARD.h);
  ctx.font = `800 26px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.ink;
  ctx.fillText(site.name, CARD.x + 18, CARD.y + 36);
  const sampleNode = surface.nodes.find((n) => n.kind === 'sample');
  const dataNode = surface.nodes.find((n) => n.kind === 'data');
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkDim;
  ctx.fillText(
    `${site.type} SURFACE · SAMPLE ${sampleNode.collected ? 'SECURED ✓' : sampleNode.revealed ? 'REVEALED — CLICK IT' : 'SWEEPING…'} · DATA SHARD ${dataNode.collected ? 'RECOVERED ✓' : dataNode.revealed ? 'REVEALED' : 'HIDDEN'}`,
    CARD.x + 18, CARD.y + 58,
  );
  const back = cheapestReturn(world, site.id);
  const stats = [
    ['RETURN BURN', `${back} FUEL`],
    ['RESERVE', `${ship.fuel - back}`],
    ['SAMPLES', `${ship.samples}/12`],
  ];
  stats.forEach(([label, value], i) => {
    const x = CARD.x + 520 + i * 140;
    ctx.font = `700 11px ${FONT_DISPLAY}`;
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.fillText(label, x, CARD.y + 30);
    ctx.font = `800 24px ${FONT_DISPLAY}`;
    ctx.fillStyle = label === 'RESERVE' ? (ship.fuel >= back ? PALETTE.good : PALETTE.bad) : PALETTE.ink;
    ctx.fillText(value, x, CARD.y + 60);
  });
  ctx.font = `800 15px ${FONT_DISPLAY}`;
  ctx.fillStyle = ship.fuel >= back ? PALETTE.good : PALETTE.bad;
  ctx.fillText(
    ship.fuel >= back ? 'RESERVE OK — ROUTE HOME SECURE' : 'STRANDED RISK — FIND A CACHE',
    CARD.x + 18, CARD.y + 88,
  );
  ctx.font = `600 10px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.textAlign = 'right';
  ctx.fillText('CLICK A NODE TO COLLECT · SPACE COLLECTS · ESC RETURNS', CARD.x + 900, CARD.y + 88);
  ctx.textAlign = 'left';
  game.buttons = [
    { id: 'return', x: CARD.x + 1030, y: CARD.y + 18, w: 218, h: 44, enabled: true },
  ];
  drawButton(ctx, game.buttons[0], 'RETURN TO CHART', true, true);
  ctx.font = `600 10px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText('ESC', CARD.x + 1139, CARD.y + 80);
  ctx.textAlign = 'left';
}

/**
 * The flight bottom strip: destination, distance still to fly, the burn
 * already paid, and the reserve waiting at arrival. Buttons stay dark —
 * the burn cannot be taken back.
 */
export function drawFlightCard(ctx, game) {
  const { world, ship } = game;
  const jump = ship.jump;
  panel(ctx, CARD.x, CARD.y, CARD.w, CARD.h);
  if (!jump) {
    game.buttons = [];
    return;
  }
  const dest = siteById(world, jump.toId);
  const { phase, toGo } = flightProgress(ship);
  const back = cheapestReturn(world, jump.toId);
  const reserve = ship.fuel - back;
  ctx.font = `800 26px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = dest && dest.type === 'CORE' ? PALETTE.amber : PALETTE.ink;
  ctx.fillText(dest ? dest.name : 'HOME STATION', CARD.x + 18, CARD.y + 36);
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkDim;
  ctx.fillText(
    `FLIGHT · ${phase} · SOL ${ship.sol} · ${jump.storm ? 'ASH STORM ON ROUTE' : 'ROUTE CLEAR'}`,
    CARD.x + 18, CARD.y + 58,
  );
  const stats = [
    ['TO GO', `${toGo}`],
    ['BURN PAID', `${jump.cost} FUEL`],
    ['RETURN', jump.toId === HOME_ID ? 'HOME' : `${back} FUEL`],
    ['RESERVE', `${reserve}`],
  ];
  stats.forEach(([label, value], i) => {
    const x = CARD.x + 430 + i * 118;
    ctx.font = `700 11px ${FONT_DISPLAY}`;
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.fillText(label, x, CARD.y + 30);
    ctx.font = `800 24px ${FONT_DISPLAY}`;
    ctx.fillStyle = label === 'RESERVE' ? (reserve >= 0 ? PALETTE.good : PALETTE.bad) : PALETTE.ink;
    ctx.fillText(value, x, CARD.y + 60);
  });
  ctx.font = `800 15px ${FONT_DISPLAY}`;
  ctx.fillStyle = reserve >= 0 ? PALETTE.good : PALETTE.bad;
  ctx.fillText(
    reserve >= 0 ? 'RESERVE HELD — ROUTE HOME SECURE' : 'STRANDED RISK — RETURN EXCEEDS RESERVE',
    CARD.x + 18, CARD.y + 88,
  );
  ctx.font = `600 10px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.textAlign = 'right';
  ctx.fillText('IN FLIGHT — THE BURN CANNOT BE TAKEN BACK', CARD.x + 900, CARD.y + 88);
  ctx.textAlign = 'left';
  game.buttons = [
    { id: 'jump', x: CARD.x + 916, y: CARD.y + 18, w: 104, h: 44, enabled: false },
    { id: 'scan', x: CARD.x + 1030, y: CARD.y + 18, w: 104, h: 44, enabled: false },
    { id: 'dock', x: CARD.x + 1144, y: CARD.y + 18, w: 104, h: 44, enabled: false },
  ];
  drawButton(ctx, game.buttons[0], 'JUMP ⏎', false);
  drawButton(ctx, game.buttons[1], 'SCAN', false);
  drawButton(ctx, game.buttons[2], 'DOCK', false);
  ctx.font = `600 10px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText('FLYING', CARD.x + 968, CARD.y + 80);
  ctx.fillText('FLYING', CARD.x + 1082, CARD.y + 80);
  ctx.fillText('FLYING', CARD.x + 1196, CARD.y + 80);
  ctx.textAlign = 'left';
}

/**
 * The HOME refit panel, shown while docked: three refit lines with live
 * prices, bought by click or keys 1-3. Credits come from discoveries —
 * samples +12, shards +8, the Core +25.
 */
export function drawRefitPanel(ctx, game) {
  const { ship } = game;
  const x = 18;
  const y = 386;
  const w = 452;
  const h = 202;
  panel(ctx, x, y, w, h);
  ctx.font = `800 17px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText('HOME REFIT — SPEND CREDITS', x + 14, y + 26);
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText(`CREDITS ${ship.credits} · SAMPLE +12 · SHARD +8 · CORE +25`, x + 14, y + 44);
  REFIT_CATALOG.forEach((refit, i) => {
    const ry = y + 56 + i * 42;
    const level = ship.refits[refit.id];
    const maxed = refitMaxed(ship, refit.id);
    const price = refitPrice(ship, refit.id);
    const canBuy = canBuyRefit(ship, refit.id);
    const rect = { id: `refit-${refit.id}`, x: x + w - 118, y: ry, w: 104, h: 34, enabled: canBuy };
    game.buttons.push(rect);
    ctx.font = `800 15px ${FONT_DISPLAY}`;
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(`[${refit.key}] ${refit.name} MK${level}`, x + 14, ry + 15);
    ctx.font = `600 11px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.inkDim;
    ctx.fillText(refit.effect, x + 14, ry + 31);
    drawButton(ctx, rect, maxed ? 'MAXED' : `${price} CR`, canBuy, canBuy);
  });
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText(`FITTED: ${refitSummary(ship)} · KEYS 1-3 OR CLICK`, x + 14, y + h - 12);
}

/**
 * Amber warning strip used mid-burn into the Hollow and at the Core.
 * Parked in the chart's top-left corner — clear of the top-row planets,
 * the storm plates and the ring labels, which all live centre-right.
 */
export function drawWarning(ctx, text) {
  ctx.font = `800 19px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  const w = ctx.measureText(text).width + 40;
  const x = CHART.x + 10;
  const y = CHART.y + 10;
  ctx.fillStyle = 'rgba(40, 22, 4, 0.94)';
  ctx.fillRect(x, y, w, 36);
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 1.8;
  ctx.strokeRect(x, y, w, 36);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(text, x + 20, y + 25);
}

export function drawTitle(ctx, game) {
  const { t, staging } = game;
  ctx.fillStyle = 'rgba(3, 6, 14, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.font = `800 84px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.ink;
  ctx.fillText('D R I F T W A R D E N', VIEW_W / 2, 190);
  ctx.font = `700 17px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText('CHART 18 SITES · SECURE 12 SAMPLES · BRING THE HOLLOW CORE HOME', VIEW_W / 2, 226);
  ctx.font = `600 14px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkDim;
  ctx.fillText('FUEL IS THE ROUTE. THE HOLLOW ESCAPE BURN COSTS 41 — PLAN EVERY JUMP AROUND IT.', VIEW_W / 2, 252);
  const blink = staging ? 1 : (Math.sin(t * 2.6) > -0.2 ? 1 : 0.35);
  ctx.globalAlpha = blink;
  ctx.font = `800 24px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('CLICK OR PRESS ENTER TO LAUNCH', VIEW_W / 2, 470);
  ctx.globalAlpha = 1;
  ctx.font = `600 14px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkDim;
  const controls = [
    'MOUSE — HOVER + CLICK SITES AND BUTTONS',
    'WASD / ARROWS — MOVE SELECTION    ENTER — JUMP',
    'SPACE — SURFACE SCAN    D — DOCK AT HOME',
    '1-3 — BUY REFITS AT HOME    H — HELP    M — SOUND',
    'R — RESTART SURVEY · DISCOVERIES PAY CREDITS',
  ];
  controls.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 520 + i * 24));
  ctx.textAlign = 'left';
}

export function drawEndScreen(ctx, game, won) {
  const { ship } = game;
  ctx.fillStyle = won ? 'rgba(4, 20, 14, 0.72)' : 'rgba(24, 4, 10, 0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.font = `800 54px ${FONT_DISPLAY}`;
  ctx.fillStyle = won ? PALETTE.good : PALETTE.bad;
  ctx.fillText(won ? "WARDEN'S CHART COMPLETE" : game.loseReason, VIEW_W / 2, 240);
  ctx.font = `600 16px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkDim;
  ctx.fillText(
    won
      ? ship.sol <= SURVEY_WINDOW_SOL
        ? `TWELVE SAMPLES ABOARD IN ${ship.sol} SOLS — WITHIN THE ${SURVEY_WINDOW_SOL}-SOL WINDOW. WARDEN'S COMMENDATION.`
        : 'TWELVE SAMPLES ABOARD, CORE INCLUDED. THE DRIFT IS MAPPED.'
      : 'THE CHART KEEPS WHAT IT TOOK. THE NEXT WARDEN STARTS FROM THIS PAGE.',
    VIEW_W / 2, 278,
  );
  const stats = [
    ['SAMPLES', `${ship.samples}/12`],
    ['SOLS', `${ship.sol}`],
    ['JUMPS', `${ship.jumps}`],
    ['FUEL BURNED', `${ship.fuelUsed}`],
    ['HULL', `${Math.round(ship.hull)}`],
  ];
  stats.forEach(([label, value], i) => {
    const x = VIEW_W / 2 - 360 + i * 180;
    ctx.font = `700 12px ${FONT_DISPLAY}`;
    ctx.fillStyle = PALETTE.inkFaint;
    ctx.fillText(label, x, 340);
    ctx.font = `800 38px ${FONT_DISPLAY}`;
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(value, x, 384);
  });
  ctx.font = `800 22px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('PRESS R OR CLICK TO FLY THE SURVEY AGAIN', VIEW_W / 2, 470);
  ctx.textAlign = 'left';
}

export function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(3, 6, 14, 0.88)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const x = 300;
  const y = 110;
  const w = 680;
  const h = 500;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = `800 28px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText('WARDEN BRIEFING', x + 28, y + 48);
  ctx.font = `600 14px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkDim;
  const lines = [
    'MISSION — Secure 12 samples, the Hollow Core among',
    'them, then dock at HOME STATION within 30 sols.',
    '',
    'ROUTES — Every jump burns fuel: distance + ring gravity,',
    'and one sol passes. Leaving the Hollow costs a 26-fuel',
    'escape burn; home from the Core is 41. Watch RESERVE.',
    '',
    'SCANS — Land (SPACE), let the sweep reveal nodes,',
    'click the sample. ICE gives +20 O2, RUIN hides +12',
    'fuel, the CORE pays +18. Scans cost 4 O2, jumps 3.',
    '',
    'REFITS — Discoveries pay credits (sample +12, shard',
    '+8, Core +25). At HOME press 1-3: TANK +10 fuel,',
    'PLATING +15 hull and storm -2, SCANNER finds shards.',
    '',
    'DANGER — Ash storms tear hull and O2 off any route',
    'that crosses them. Past sol 20 burns cost +1 O2.',
    'Docking refuels, refills O2 and patches +20 hull.',
    '',
    'KEYS — WASD/arrows select · ENTER jump · SPACE scan',
    'D dock · 1-3 refits · H help · M sound · R restart',
  ];
  lines.forEach((line, i) => ctx.fillText(line, x + 28, y + 88 + i * 22));
  ctx.font = `700 13px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('PRESS H OR ESC TO RETURN TO THE CHART', x + 28, y + h - 24);
}

export { routeCost, HOME_ID, VIEW_H };
