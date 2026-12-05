// The flight renderer: the burn between chart and orbit, drawn as a
// chase view — the Warden's ship large in frame with its plume lit,
// parallax stars streaking past, the origin world falling away behind
// and the destination growing ahead. Thrust and drift you can see:
// ignition, coast and braking read as three different burns.
import { CHART, FONT_DISPLAY, FONT_MONO, PALETTE } from './config.js';
import { createRng } from './random.js';
import { siteById } from './world.js';
import { drawPlanet, drawShip, drawSky } from './render-chart.js';

/** Same ease the ship flies: hard burn, long coast, braking burn. */
export function flightEase(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/** Burn phase label + eased progress + chart units still to fly. */
export function flightProgress(ship) {
  const jump = ship.jump;
  if (!jump) return { phase: 'IN ORBIT', ease: 1, toGo: 0, raw: 1 };
  const raw = Math.min(1, jump.t);
  const ease = flightEase(raw);
  const total = Math.hypot(jump.to.x - jump.from.x, jump.to.y - jump.from.y);
  const phase = raw < 0.3 ? 'IGNITION BURN' : raw < 0.72 ? 'DRIFT COAST' : 'BRAKING BURN';
  return { phase, ease, toGo: Math.round(total * (1 - ease)), raw };
}

/**
 * The flight arc: one quadratic drift curve from the origin world to
 * the destination's rim. The ship rides this curve, so the solid
 * flown line always ends exactly at the hull.
 */
const ARC = {
  from: { x: 178, y: 482 },
  ctrl: { x: 360, y: 300 },
  to: { x: 648, y: 302 },
};

function flightPos(u) {
  const v = 1 - u;
  return {
    x: v * v * ARC.from.x + 2 * v * u * ARC.ctrl.x + u * u * ARC.to.x,
    y: v * v * ARC.from.y + 2 * v * u * ARC.ctrl.y + u * u * ARC.to.y,
  };
}

/** Screen point to chart units, the inverse of chartToScreen. */
function toChart(sx, sy) {
  return { x: (sx - CHART.cx) / 2.0, y: (sy - CHART.cy) / 1.5 };
}

/** Chart-space heading that projects to the wanted screen angle. */
function chartHeading(screenAngle) {
  return Math.atan2(Math.sin(screenAngle) / 1.5, Math.cos(screenAngle) / 2.0);
}

const STREAK_RNG = createRng(20261204 ^ 0xf17e);
const STREAKS = Array.from({ length: 46 }, () => ({
  x: STREAK_RNG.range(0, 980),
  y: STREAK_RNG.range(80, 590),
  layer: STREAK_RNG.int(0, 2),
  len: STREAK_RNG.range(14, 42),
}));

function drawStreaks(ctx, game, thrust) {
  const { t, staging } = game;
  ctx.save();
  ctx.beginPath();
  ctx.rect(CHART.x, CHART.y, CHART.w, CHART.h);
  ctx.clip();
  for (const s of STREAKS) {
    const speed = (s.layer + 1) * (26 + thrust * 130);
    const x = CHART.x + ((s.x - (staging ? 0 : t * speed)) % 980 + 980) % 980;
    const len = s.len * (0.5 + thrust);
    ctx.strokeStyle = `rgba(190, 225, 255, ${0.14 + s.layer * 0.13})`;
    ctx.lineWidth = 1 + s.layer * 0.5;
    ctx.beginPath();
    ctx.moveTo(x, s.y);
    ctx.lineTo(x + len, s.y - len * 0.18);
    ctx.stroke();
  }
  ctx.restore();
}

/** The drift curve from the origin world to the destination's rim. */
function drawDriftCurve(ctx, ease) {
  const point = flightPos;
  ctx.save();
  ctx.setLineDash([5, 7]);
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.4)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i <= 24; i += 1) {
    const p = point(i / 24);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  const steps = Math.max(1, Math.round(ease * 24));
  for (let i = 0; i <= steps; i += 1) {
    const p = point((i / steps) * ease);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.restore();
}

/** HOME STATION at flight scale: dock ring, spokes and blinking pods. */
function drawFlightStation(ctx, x, y, r, t, staging) {
  ctx.save();
  ctx.translate(x, y);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.7);
  glow.addColorStop(0, 'rgba(94, 234, 212, 0.28)');
  glow.addColorStop(1, 'rgba(94, 234, 212, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-r * 1.7, -r * 1.7, r * 3.4, r * 3.4);
  ctx.strokeStyle = '#bfe9ff';
  ctx.lineWidth = Math.max(2, r * 0.07);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = Math.max(1.4, r * 0.04);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + 0.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.stroke();
    ctx.fillStyle = '#5eead4';
    const pod = r * 0.16;
    ctx.fillRect(Math.cos(a) * r * 1.14 - pod / 2, Math.sin(a) * r * 1.14 - pod / 2, pod, pod);
  }
  ctx.fillStyle = '#e8f4ff';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
  const blink = staging ? 1 : (Math.sin(t * 3) > 0 ? 1 : 0.25);
  ctx.globalAlpha = blink;
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.arc(r, 0, Math.max(2.4, r * 0.06), 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** Mini ash-storm spiral hanging over the route when a storm is crossed. */
function drawFlightStorm(ctx, x, y, t, staging) {
  ctx.save();
  ctx.translate(x, y);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 64);
  g.addColorStop(0, 'rgba(251, 191, 36, 0.38)');
  g.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(-64, -64, 128, 128);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
  ctx.lineWidth = 2;
  for (let arm = 0; arm < 3; arm += 1) {
    ctx.beginPath();
    for (let s = 0; s <= 20; s += 1) {
      const u = s / 20;
      const a = arm * ((Math.PI * 2) / 3) + u * 2.6 + (staging ? 0 : t * 0.9);
      const rr = u * 42;
      if (s === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.stroke();
  }
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `700 16px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.fillText('!', 0, 6);
  ctx.restore();
}

function namePlate(ctx, x, y, title, sub, color) {
  ctx.font = `800 20px ${FONT_DISPLAY}`;
  const titleW = ctx.measureText(title).width;
  ctx.font = `600 12px ${FONT_MONO}`;
  const subW = ctx.measureText(sub).width;
  const w = Math.max(titleW, subW, 150) + 28;
  ctx.font = `800 20px ${FONT_DISPLAY}`;
  ctx.fillStyle = 'rgba(3, 6, 14, 0.82)';
  ctx.fillRect(x - w / 2, y, w, 48);
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x - w / 2, y, w, 48);
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.fillText(title, x, y + 22);
  ctx.font = `600 12px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkDim;
  ctx.fillText(sub, x, y + 40);
  ctx.textAlign = 'left';
}

/** Paint the full flight scene for the burn in progress. */
export function drawFlight(ctx, game) {
  const { world, ship, sky, t, staging } = game;
  const jump = ship.jump;
  drawSky(ctx, sky, t, staging ? 24 : t * 2 + 24);
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(CHART.x, CHART.y, CHART.w, CHART.h);
  if (!jump) return;
  const { phase, ease, toGo } = flightProgress(ship);
  const dest = siteById(world, jump.toId);
  const origin = siteById(world, jump.fromId);
  const destName = dest ? dest.name : 'HOME STATION';
  const originName = origin ? origin.name : 'HOME STATION';

  ctx.save();
  ctx.beginPath();
  ctx.rect(CHART.x, CHART.y, CHART.w, CHART.h);
  ctx.clip();
  drawStreaks(ctx, game, ship.thrust);
  drawDriftCurve(ctx, ease);

  // Origin world falling away, destination growing ahead.
  const originR = 30 * (1 - ease * 0.45);
  if (origin) drawPlanet(ctx, origin, 150, 505, originR, t);
  else drawFlightStation(ctx, 150, 505, originR, t, staging);
  const destR = 78 + ease * 64;
  if (dest) drawPlanet(ctx, dest, 745, 305, destR, t);
  else drawFlightStation(ctx, 745, 305, destR * 0.82, t, staging);
  if (jump.storm) drawFlightStorm(ctx, 540, 168, t, staging);

  // The ship, large in frame, plume lit, trail ribbon behind it.
  const pos = flightPos(ease);
  const screenAngle = Math.atan2(305 - pos.y, 745 - pos.x);
  const trail = [];
  for (let i = 16; i >= 1; i -= 1) {
    const u = Math.max(0, ease - i * 0.012);
    const p = flightPos(u);
    trail.push({ ...toChart(p.x, p.y), a: 1 - i / 17 });
  }
  const fake = {
    ...toChart(pos.x, pos.y),
    heading: chartHeading(screenAngle),
    thrust: ship.thrust,
    trail,
    jump,
  };
  drawShip(ctx, fake, t, staging, 3.1, null);
  ctx.restore();

  // Flight title, burn phase and thrust gauge.
  ctx.textAlign = 'left';
  ctx.font = `800 22px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.ink;
  ctx.fillText(`FLIGHT — TO ${destName}`, 28, 142);
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkDim;
  ctx.fillText(
    `FROM ${originName} · BURN ${jump.cost} FUEL · ${toGo} TO GO`,
    28, 164,
  );
  ctx.font = `800 15px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(phase, 28, 190);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(28, 198, 180, 10);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillRect(28, 198, 180 * Math.max(0, Math.min(1, ship.thrust)), 10);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(28, 198, 180, 10);
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText('THRUST', 216, 208);

  // Route progress along the chart's bottom edge.
  ctx.font = `700 11px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText('ROUTE PROGRESS', 28, 560);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(28, 568, 460, 10);
  ctx.fillStyle = PALETTE.teal;
  ctx.fillRect(28, 568, 460 * ease, 10);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.strokeRect(28, 568, 460, 10);
  ctx.font = `800 14px ${FONT_DISPLAY}`;
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText(`${Math.round(ease * 100)}%`, 498, 578);

  namePlate(
    ctx, 745, 305 + destR + 16, destName,
    dest ? `${dest.type} · ${dest.ring === 'ASH' ? 'ASH BELT' : dest.ring === 'HOLLOW' ? 'THE HOLLOW' : 'INNER RING'} · ORBIT NEXT` : 'DOCKING NEXT',
    dest && dest.type === 'CORE' ? PALETTE.amber : PALETTE.ink,
  );
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.inkFaint;
  ctx.fillText(`FROM ${originName}`, 104, 470);
  ctx.textAlign = 'left';
}
