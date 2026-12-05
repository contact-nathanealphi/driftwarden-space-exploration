// The chart renderer: a deep-space survey map — three parallax star layers,
// soft nebulae, labelled gravity rings, procedural planets per site type,
// ash storms, the plotted route, and the Warden's ship with its drift trail.
// Chart units project to screen pixels through an elliptical zoom
// (RENDER_SCALE_X wider than RENDER_SCALE_Y) so the rings fill the panel;
// every price still comes from chart-unit math in world.js.
import {
  CHART, FONT_DISPLAY, FONT_MONO, HOME_ID, PALETTE, RENDER_SCALE_X,
  RENDER_SCALE_Y, RING_ASH, RING_HOLLOW, RING_INNER, TYPE_CORE, TYPE_GAS,
  TYPE_ICE, TYPE_RUIN,
} from './config.js';
import { createRng } from './random.js';
import { cheapestPath, nodeById, stormPos } from './world.js';
import { reserveVerdict } from './ship.js';

export function chartToScreen(x, y) {
  return { x: CHART.cx + x * RENDER_SCALE_X, y: CHART.cy + y * RENDER_SCALE_Y };
}

export function screenToChart(sx, sy) {
  return { x: (sx - CHART.cx) / RENDER_SCALE_X, y: (sy - CHART.cy) / RENDER_SCALE_Y };
}

/** Screen-space heading for a chart-space heading under the elliptical zoom. */
function screenHeading(heading) {
  return Math.atan2(Math.sin(heading) * RENDER_SCALE_Y, Math.cos(heading) * RENDER_SCALE_X);
}

/** Planet disc radius in screen pixels. */
export function planetRadius(site) {
  return 17 * site.size * (site.type === TYPE_CORE ? 1.3 : 1);
}

/** Precompute the three star layers and nebula blobs from the world seed. */
export function createSky(seed) {
  const rng = createRng(seed ^ 0x5eed);
  const layers = [];
  const counts = [210, 140, 80];
  for (let layer = 0; layer < 3; layer += 1) {
    const stars = [];
    for (let i = 0; i < counts[layer]; i += 1) {
      stars.push({
        x: rng.range(0, 1280),
        y: rng.range(0, 720),
        r: rng.range(0.5, 1.1 + layer * 0.7),
        tw: rng.range(0, Math.PI * 2),
        warm: rng.chance(0.22),
      });
    }
    layers.push(stars);
  }
  const nebulae = [
    { x: 250, y: 180, r: 300, color: '45, 90, 160', a: 0.2 },
    { x: 760, y: 480, r: 340, color: '88, 40, 140', a: 0.17 },
    { x: 560, y: 120, r: 220, color: '20, 120, 130', a: 0.14 },
    { x: 140, y: 540, r: 240, color: '120, 60, 30', a: 0.1 },
    { x: 120, y: 110, r: 210, color: '20, 120, 130', a: 0.12 },
    { x: 900, y: 540, r: 230, color: '88, 40, 140', a: 0.11 },
    { x: 910, y: 110, r: 180, color: '120, 60, 30', a: 0.08 },
    { x: 110, y: 560, r: 190, color: '45, 90, 160', a: 0.1 },
  ];
  return { layers, nebulae };
}

export function drawSky(ctx, sky, t, drift = 0) {
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, 1280, 720);
  for (const neb of sky.nebulae) {
    const g = ctx.createRadialGradient(neb.x, neb.y, 0, neb.x, neb.y, neb.r);
    g.addColorStop(0, `rgba(${neb.color}, ${neb.a})`);
    g.addColorStop(1, `rgba(${neb.color}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(neb.x - neb.r, neb.y - neb.r, neb.r * 2, neb.r * 2);
  }
  sky.layers.forEach((stars, layer) => {
    const par = drift * (layer + 1) * 2.2;
    for (const star of stars) {
      const tw = 0.55 + 0.45 * Math.sin(t * 1.6 + star.tw);
      const x = ((star.x - par) % 1280 + 1280) % 1280;
      ctx.globalAlpha = tw * (0.4 + layer * 0.3);
      ctx.fillStyle = star.warm ? '#ffe3b3' : '#cfe8ff';
      ctx.beginPath();
      ctx.arc(x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.globalAlpha = 1;
}

// Ring labels sit in the widest angular gaps between sites so no planet
// or site label ever covers them; they are painted after the planets.
const RING_STYLE = [
  { ring: RING_INNER, label: 'INNER RING', color: '94, 234, 212', labelAngle: 3.84 },
  { ring: RING_ASH, label: 'ASH BELT', color: '251, 191, 36', labelAngle: Math.PI },
  { ring: RING_HOLLOW, label: 'THE HOLLOW', color: '251, 113, 133', labelAngle: 3.805 },
];

function ringBand(world, ring) {
  const radii = world.sites.filter((s) => s.ring === ring).map((s) => s.chartRadius);
  return { min: Math.min(...radii) - 7, max: Math.max(...radii) + 7, mid: (Math.min(...radii) + Math.max(...radii)) / 2 };
}

function ringEllipse(ctx, chartR) {
  ctx.ellipse(CHART.cx, CHART.cy, chartR * RENDER_SCALE_X, chartR * RENDER_SCALE_Y, 0, 0, Math.PI * 2);
}

function drawRings(ctx, world, t, staging) {
  for (const style of RING_STYLE) {
    const band = ringBand(world, style.ring);
    const pulse = style.ring === RING_HOLLOW && !staging ? 0.05 * Math.sin(t * 1.4) : 0;
    ctx.beginPath();
    ringEllipse(ctx, band.max);
    ctx.ellipse(CHART.cx, CHART.cy, band.min * RENDER_SCALE_X, band.min * RENDER_SCALE_Y, 0, 0, Math.PI * 2, true);
    ctx.fillStyle = `rgba(${style.color}, ${0.05 + pulse})`;
    ctx.fill();
    for (const r of [band.min, band.max]) {
      ctx.beginPath();
      ringEllipse(ctx, r);
      ctx.strokeStyle = `rgba(${style.color}, 0.3)`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (style.ring === RING_HOLLOW) {
      ctx.save();
      ctx.setLineDash([2, 9]);
      ctx.beginPath();
      ringEllipse(ctx, band.max + 15);
      ctx.strokeStyle = `rgba(${style.color}, 0.16)`;
      ctx.stroke();
      ctx.restore();
    }
  }
}

/** Ring name plates, painted over the planets so the text stays whole. */
function drawRingLabels(ctx, world) {
  for (const style of RING_STYLE) {
    const band = ringBand(world, style.ring);
    const p = chartToScreen(Math.cos(style.labelAngle) * band.mid, Math.sin(style.labelAngle) * band.mid);
    ctx.font = `800 16px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(style.label).width + 22;
    ctx.fillStyle = 'rgba(3, 6, 14, 0.85)';
    ctx.fillRect(p.x - w / 2, p.y - 13, w, 26);
    ctx.strokeStyle = `rgba(${style.color}, 0.6)`;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(p.x - w / 2, p.y - 13, w, 26);
    ctx.fillStyle = `rgba(${style.color}, 0.95)`;
    ctx.fillText(style.label, p.x, p.y + 6);
  }
  ctx.textAlign = 'left';
}

const TYPE_COLORS = {
  ROCKY: { hi: '#e8a06a', mid: '#b96a3f', lo: '#5e3220', accent: '#7c4526' },
  ICE: { hi: '#eafcff', mid: '#9fdcf2', lo: '#3d7ea6', accent: '#ffffff' },
  GAS: { hi: '#d9f6ff', mid: '#7c6fd0', lo: '#352a6e', accent: '#5eead4' },
  RUIN: { hi: '#cfc4f2', mid: '#8d7fc4', lo: '#463a75', accent: '#e8e2ff' },
  CORE: { hi: '#ffd9a0', mid: '#fb7185', lo: '#7e1d4e', accent: '#ffe9b8' },
};

/** One procedural planet: gradient disc, type detail, terminator, rim light. */
export function drawPlanet(ctx, site, sx, sy, r, t) {
  const c = TYPE_COLORS[site.type];
  const detail = site.detail;
  ctx.save();
  ctx.translate(sx, sy);
  if (site.type === TYPE_CORE) {
    const glow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.6);
    glow.addColorStop(0, 'rgba(251, 113, 133, 0.4)');
    glow.addColorStop(1, 'rgba(251, 113, 133, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-r * 2.6, -r * 2.6, r * 5.2, r * 5.2);
  }
  const body = ctx.createRadialGradient(-r * 0.45, -r * 0.5, r * 0.1, 0, 0, r * 1.15);
  body.addColorStop(0, c.hi);
  body.addColorStop(0.55, c.mid);
  body.addColorStop(1, c.lo);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.clip();
  if (site.type === TYPE_GAS) {
    let y = -r;
    detail.bands.forEach((w, i) => {
      const h = w * r * 2.4;
      ctx.fillStyle = i % 2 ? 'rgba(53, 42, 110, 0.5)' : 'rgba(94, 234, 212, 0.28)';
      ctx.fillRect(-r, y, r * 2, h);
      y += h;
    });
    // One bright storm oval so a gas giant never reads as a rocky world.
    ctx.fillStyle = 'rgba(217, 246, 255, 0.55)';
    ctx.beginPath();
    ctx.ellipse(r * 0.28, r * 0.18, r * 0.3, r * 0.15, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (site.type === TYPE_ICE) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.82, r * 0.62, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(61, 126, 166, 0.7)';
    ctx.lineWidth = 1;
    for (const a of detail.cracks) {
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2);
      ctx.lineTo(Math.cos(a + 0.3) * r * 0.85, Math.sin(a + 0.3) * r * 0.85);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const a of detail.cracks) {
      ctx.beginPath();
      ctx.arc(Math.cos(a + 0.7) * r * 0.55, Math.sin(a + 0.7) * r * 0.55, Math.max(1, r * 0.05), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (site.type === TYPE_CORE) {
    const corePulse = 0.5 + 0.12 * Math.sin(t * 2.4);
    const coreG = ctx.createRadialGradient(0, 0, 0, 0, 0, r * corePulse);
    coreG.addColorStop(0, '#fff7d6');
    coreG.addColorStop(0.5, '#fbbf24');
    coreG.addColorStop(1, 'rgba(251, 113, 133, 0)');
    ctx.fillStyle = coreG;
    ctx.beginPath();
    ctx.arc(0, 0, r * corePulse, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Mesa strata across rocky and ruin worlds: two lit bands the
    // craters then punch through, so the disc reads as terrain.
    ctx.fillStyle = 'rgba(255, 220, 180, 0.16)';
    ctx.fillRect(-r, -r * 0.34, r * 2, r * 0.16);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(-r, r * 0.3, r * 2, r * 0.14);
    for (const crater of detail.craters) {
      const cx = Math.cos(crater.a + detail.spin) * crater.d * r;
      const cy = Math.sin(crater.a + detail.spin) * crater.d * r;
      ctx.beginPath();
      ctx.arc(cx, cy, crater.r * r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx - crater.r * r * 0.3, cy - crater.r * r * 0.3, crater.r * r * 0.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fill();
    }
    if (site.type === TYPE_RUIN) {
      ctx.fillStyle = 'rgba(232, 226, 255, 0.8)';
      ctx.font = `700 ${Math.max(8, r * 0.5)}px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText('◇', -r * 0.25, r * 0.15);
      ctx.fillText('✦', r * 0.3, -r * 0.2);
    }
  }
  // Terminator shadow sweeping in from the lower right.
  const term = ctx.createLinearGradient(-r, -r, r, r);
  term.addColorStop(0.55, 'rgba(0,0,0,0)');
  term.addColorStop(1, 'rgba(2,4,12,0.62)');
  ctx.fillStyle = term;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
  // Rim light + type rings outside the clip.
  ctx.save();
  ctx.translate(sx, sy);
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI * 0.7, Math.PI * 1.65);
  ctx.strokeStyle = 'rgba(210, 240, 255, 0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (site.type === TYPE_RUIN || site.type === TYPE_CORE) {
    ctx.save();
    ctx.rotate(-0.35);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.55, r * 0.42, 0, 0, Math.PI * 2);
    ctx.strokeStyle = site.type === TYPE_CORE ? 'rgba(251,191,36,0.85)' : 'rgba(207,196,242,0.55)';
    ctx.lineWidth = site.type === TYPE_CORE ? 2.4 : 1.6;
    ctx.stroke();
    if (site.type === TYPE_RUIN) {
      const rng = createRng(detail.debrisSeed);
      ctx.fillStyle = 'rgba(207,196,242,0.8)';
      for (let i = 0; i < 9; i += 1) {
        const a = rng.range(0, Math.PI * 2);
        ctx.fillRect(Math.cos(a) * r * 1.55 - 1, Math.sin(a) * r * 0.42 - 1, 2.6, 2.6);
      }
      // Standing pillar ticks around the disc: a ruin reads at a glance.
      ctx.fillStyle = 'rgba(232, 226, 255, 0.85)';
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2 + detail.spin;
        ctx.save();
        ctx.translate(Math.cos(a) * r * 1.14, Math.sin(a) * r * 1.14);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillRect(-1.1, -3.4, 2.2, 6.8);
        ctx.restore();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/** HOME STATION: a ring dock with spokes, pods and blinking beacons. */
function drawHomeStation(ctx, t, staging) {
  const { x, y } = chartToScreen(0, 0);
  ctx.save();
  ctx.translate(x, y);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 54);
  glow.addColorStop(0, 'rgba(94, 234, 212, 0.3)');
  glow.addColorStop(1, 'rgba(94, 234, 212, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-54, -54, 108, 108);
  ctx.strokeStyle = '#bfe9ff';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(0, 0, 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + 0.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
    ctx.lineTo(Math.cos(a) * 20, Math.sin(a) * 20);
    ctx.stroke();
    ctx.fillStyle = '#5eead4';
    ctx.fillRect(Math.cos(a) * 24 - 3.5, Math.sin(a) * 24 - 3.5, 7, 7);
  }
  ctx.fillStyle = '#e8f4ff';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  const blink = staging ? 1 : (Math.sin(t * 3) > 0 ? 1 : 0.25);
  ctx.globalAlpha = blink;
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.arc(20, 0, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
  ctx.font = `700 13px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText('HOME STATION', x, y + 46);
}

function drawStorm(ctx, storm, t, staging, plates = []) {
  const pos = stormPos(storm, t);
  const { x, y } = chartToScreen(pos.x, pos.y);
  const rx = storm.radius * RENDER_SCALE_X;
  const ry = storm.radius * RENDER_SCALE_Y;
  ctx.save();
  ctx.translate(x, y);
  // Draw in a squashed space so the spiral follows the chart projection.
  ctx.scale(RENDER_SCALE_X / RENDER_SCALE_Y, 1);
  const r = ry;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.5);
  g.addColorStop(0, 'rgba(251, 191, 36, 0.4)');
  g.addColorStop(0.6, 'rgba(245, 158, 11, 0.18)');
  g.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 3);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
  for (let arm = 0; arm < 3; arm += 1) {
    ctx.beginPath();
    for (let s = 0; s <= 20; s += 1) {
      const u = s / 20;
      const a = arm * ((Math.PI * 2) / 3) + u * 2.6 + (staging ? 0 : t * storm.spin);
      const rr = u * r;
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `700 16px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.fillText('!', x, y + 6);
  // Label plate: above the storm, flipping below near the chart top so
  // it never slides under the warning banner or off the chart.
  ctx.font = `700 11px ${FONT_DISPLAY}`;
  const w = ctx.measureText('ASH STORM').width + 14;
  let ly = y - ry - 12;
  if (ly - 9 < CHART.y + 22) ly = y + ry + 18;
  // Two storms can park their plates on one shared border; slide this
  // plate down in 22px steps until it clears every plate already drawn
  // by at least 4px, so each label keeps its own frame.
  for (let step = 0; step < 3; step += 1) {
    const clash = plates.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 + 4
      && Math.abs(p.ly - ly) < 22);
    if (!clash) break;
    ly += 22;
  }
  plates.push({ x, w, ly });
  ctx.fillStyle = 'rgba(30, 18, 2, 0.85)';
  ctx.fillRect(x - w / 2, ly - 9, w, 18);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.5)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x - w / 2, ly - 9, w, 18);
  ctx.fillStyle = 'rgba(251, 191, 36, 0.95)';
  ctx.fillText('ASH STORM', x, ly + 4);
  void rx;
}

/**
 * Orbit parking spot for the ship beside its planet, in screen pixels:
 * inward from the planet, swung 46° around the orbit ring so the ship
 * never parks on top of a storm, a label plate or the return line, and
 * its beacon ring stays clear of the neighbouring planets' discs.
 */
function orbitSpot(ship, planetR) {
  const base = chartToScreen(ship.x, ship.y);
  const dx = base.x - CHART.cx;
  const dy = base.y - CHART.cy;
  const d = Math.hypot(dx, dy) || 1;
  const ux = -dx / d;
  const uy = -dy / d;
  const cosA = Math.cos(-0.8);
  const sinA = Math.sin(-0.8);
  const rx = ux * cosA - uy * sinA;
  const ry = ux * sinA + uy * cosA;
  const offset = planetR + 74;
  return { x: base.x + rx * offset, y: base.y + ry * offset, offset, base };
}

/**
 * The Warden's ship: a dark arrow hull with a bright rim so the silhouette
 * reads against any planet, twin pods, a cone thrust plume, a beacon ring
 * and a curved drift trail. In orbit it parks clear of the planet disc.
 */
export function drawShip(ctx, ship, t, staging, scale = 1, planetR = null) {
  const base = chartToScreen(ship.x, ship.y);
  let x = base.x;
  let y = base.y;
  if (!ship.jump && planetR !== null && (ship.x !== 0 || ship.y !== 0)) {
    const spot = orbitSpot(ship, planetR);
    x = spot.x;
    y = spot.y;
  }
  const beacon = ctx.createRadialGradient(x, y, 1, x, y, 25 * scale);
  beacon.addColorStop(0, 'rgba(94, 234, 212, 0.32)');
  beacon.addColorStop(1, 'rgba(94, 234, 212, 0)');
  ctx.fillStyle = beacon;
  ctx.fillRect(x - 25 * scale, y - 25 * scale, 50 * scale, 50 * scale);
  // Curved drift trail: a fading ribbon through the flown path.
  if (ship.trail.length > 1) {
    const pts = ship.trail.map((dot) => ({ ...chartToScreen(dot.x, dot.y), a: dot.a }));
    for (let i = 1; i < pts.length; i += 1) {
      ctx.strokeStyle = `rgba(125, 211, 252, ${pts[i].a * 0.5})`;
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }
    for (const p of pts) {
      ctx.globalAlpha = p.a * 0.65;
      ctx.fillStyle = '#7dd3fc';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Beacon ring so the eye lands on the ship at any zoom.
  const pulse = staging ? 0 : Math.sin(t * 3) * 1.6;
  const beaconR = ship.jump ? 11 * scale + 2 : 15 * scale + 4;
  ctx.strokeStyle = ship.jump ? 'rgba(94, 234, 212, 0.45)' : 'rgba(94, 234, 212, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, beaconR + pulse, 0, Math.PI * 2);
  ctx.stroke();
  if (!ship.jump) {
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.25)';
    ctx.beginPath();
    ctx.arc(x, y, beaconR + 7 + pulse, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(screenHeading(ship.heading));
  ctx.scale(scale, scale);
  if (ship.thrust > 0) {
    const flicker = staging ? 1 : 0.88 + 0.24 * Math.sin(t * 40);
    const len = (18 + ship.thrust * 42) * flicker;
    // Layered cone plume: hot core inside an amber cone.
    const cone = (halfW, lenK, stops) => {
      const grad = ctx.createLinearGradient(-10, 0, -10 - len * lenK, 0);
      for (const [at, color] of stops) grad.addColorStop(at, color);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-10, -halfW);
      ctx.quadraticCurveTo(-10 - len * lenK * 0.55, -halfW * 0.62, -10 - len * lenK, 0);
      ctx.quadraticCurveTo(-10 - len * lenK * 0.55, halfW * 0.62, -10, halfW);
      ctx.closePath();
      ctx.fill();
    };
    cone(6.6, 1, [[0, 'rgba(255, 240, 200, 0.9)'], [0.35, 'rgba(251, 191, 36, 0.7)'], [1, 'rgba(249, 115, 22, 0)']]);
    cone(3.6, 0.72, [[0, 'rgba(255, 251, 235, 0.95)'], [0.5, 'rgba(251, 191, 36, 0.8)'], [1, 'rgba(245, 158, 11, 0)']]);
    cone(1.7, 0.45, [[0, 'rgba(255, 255, 255, 0.98)'], [1, 'rgba(125, 211, 252, 0)']]);
    const nozzle = ctx.createRadialGradient(-10, 0, 0, -10, 0, 7);
    nozzle.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    nozzle.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = nozzle;
    ctx.beginPath();
    ctx.arc(-10, 0, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Twin pods.
  ctx.fillStyle = '#22384e';
  ctx.fillRect(-9, -10.5, 14, 4);
  ctx.fillRect(-9, 6.5, 14, 4);
  ctx.strokeStyle = 'rgba(207, 234, 255, 0.7)';
  ctx.lineWidth = 0.7;
  ctx.strokeRect(-9, -10.5, 14, 4);
  ctx.strokeRect(-9, 6.5, 14, 4);
  ctx.fillStyle = '#5eead4';
  ctx.fillRect(-9, -10.5, 3, 4);
  ctx.fillRect(-9, 6.5, 3, 4);
  // Wing fins.
  ctx.fillStyle = '#2e4a66';
  ctx.beginPath();
  ctx.moveTo(-2, -5.6);
  ctx.lineTo(-10.5, -11);
  ctx.lineTo(-6, -3.6);
  ctx.closePath();
  ctx.moveTo(-2, 5.6);
  ctx.lineTo(-10.5, 11);
  ctx.lineTo(-6, 3.6);
  ctx.closePath();
  ctx.fill();
  // Dark arrow hull with a bright rim light.
  const hullG = ctx.createLinearGradient(-11, 0, 18, 0);
  hullG.addColorStop(0, '#16283c');
  hullG.addColorStop(0.6, '#2e4a66');
  hullG.addColorStop(1, '#476b8c');
  ctx.fillStyle = hullG;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(3, -6);
  ctx.lineTo(-11, -4);
  ctx.lineTo(-8, 0);
  ctx.lineTo(-11, 4);
  ctx.lineTo(3, 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#cfeaff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(207, 234, 255, 0.35)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(2, -3.6);
  ctx.lineTo(-6, -2.2);
  ctx.stroke();
  // Canopy + warden stripe.
  ctx.fillStyle = '#a5f3fc';
  ctx.beginPath();
  ctx.ellipse(7, 0, 4.6, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#164e63';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = PALETTE.amber;
  ctx.fillRect(-3, -1, 8, 2);
  ctx.restore();
}

/** Speed streaks confined to the flight corridor around the ship. */
function drawStreaks(ctx, ship, t) {
  if (!ship.jump) return;
  const { x, y } = chartToScreen(ship.x, ship.y);
  const hs = screenHeading(ship.heading);
  const hx = Math.cos(hs);
  const hy = Math.sin(hs);
  const px = -hy;
  const py = hx;
  const rng = createRng(4242 + Math.floor(t * 10));
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 16; i += 1) {
    const u = rng.range(-190, 40);
    const v = (rng.range(-46, 46) + rng.range(-46, 46)) / 2;
    const len = rng.range(18, 46) * (0.6 + ship.thrust * 0.6);
    const sx = x + hx * u + px * v;
    const sy = y + hy * u + py * v;
    ctx.strokeStyle = `rgba(190, 230, 255, ${0.5 * (1 - Math.abs(v) / 60)})`;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - hx * len, sy - hy * len);
    ctx.stroke();
  }
}

/** The faint curved drift line the ship is flying, origin to destination. */
function drawJumpCurve(ctx, ship) {
  if (!ship.jump) return;
  const { from, ctrl, to } = ship.jump;
  ctx.save();
  ctx.setLineDash([4, 7]);
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i <= 28; i += 1) {
    const u = i / 28;
    const w = 1 - u;
    const p = chartToScreen(
      w * w * from.x + 2 * w * u * ctrl.x + u * u * to.x,
      w * w * from.y + 2 * w * u * ctrl.y + u * u * to.y,
    );
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawRoute(ctx, world, ship, selectedId, t, staging) {
  // The amber return path already plots the way home; don't double-draw it.
  if (!selectedId || selectedId === ship.siteId || ship.jump || selectedId === HOME_ID) return;
  const from = nodeById(world, ship.siteId);
  const to = nodeById(world, selectedId);
  if (!from || !to) return;
  const verdict = reserveVerdict(world, ship, selectedId);
  const a = chartToScreen(from.x, from.y);
  const b = chartToScreen(to.x, to.y);
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.lineDashOffset = staging ? 0 : -t * 26;
  ctx.strokeStyle = verdict.ok ? 'rgba(74, 222, 128, 0.9)' : 'rgba(248, 113, 113, 0.95)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.setLineDash([]);
  const routeLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  // Price plate sits on the outward side of the route, away from the
  // chart centre and the planets the line passes.
  let px = -(b.y - a.y) / routeLen;
  let py = (b.x - a.x) / routeLen;
  const midX = (a.x + b.x) / 2;
  const midY = (a.y + b.y) / 2;
  if (px * (midX - CHART.cx) + py * (midY - CHART.cy) < 0) { px = -px; py = -py; }
  const mx = midX + px * 20;
  const my = midY + py * 20;
  ctx.font = `700 16px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(3, 6, 14, 0.88)';
  const label = `${verdict.cost} FUEL`;
  const w = ctx.measureText(label).width + 16;
  ctx.fillRect(mx - w / 2, my - 26, w, 22);
  ctx.strokeStyle = verdict.ok ? 'rgba(74, 222, 128, 0.5)' : 'rgba(248, 113, 113, 0.5)';
  ctx.lineWidth = 1;
  ctx.strokeRect(mx - w / 2, my - 26, w, 22);
  ctx.fillStyle = verdict.ok ? PALETTE.good : PALETTE.bad;
  ctx.fillText(label, mx, my - 10);
  ctx.restore();
}

/** The plotted escape route home from the Hollow Core, hop by hop. */
function drawReturnPath(ctx, world, ship, t, staging) {
  const { path, cost } = cheapestPath(world, ship.siteId, HOME_ID);
  if (path.length < 2) return;
  ctx.save();
  ctx.setLineDash([3, 7]);
  ctx.lineDashOffset = staging ? 0 : -t * 18;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  path.forEach((id, i) => {
    const node = nodeById(world, id);
    const p = chartToScreen(node.x, node.y);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  return cost;
}

function drawSiteMarker(ctx, site, sx, sy, r, state) {
  const isCore = site.type === TYPE_CORE;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(Math.PI / 4);
  const s = isCore ? 10 : 7;
  ctx.strokeStyle = state.collected ? 'rgba(148, 197, 255, 0.45)' : isCore ? PALETTE.amber : PALETTE.teal;
  ctx.lineWidth = isCore ? 2.4 : 1.6;
  ctx.strokeRect(-s, -s, s * 2, s * 2);
  ctx.restore();
  if (state.collected) {
    ctx.fillStyle = PALETTE.good;
    ctx.font = `700 14px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText('✓', sx + r * 0.78, sy - r * 0.78);
  }
  if (state.selected) {
    const pulse = state.staging ? 0 : Math.sin(state.t * 3.2) * 2;
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(sx, sy, r + 9 + pulse, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * (r + 13), sy + Math.sin(a) * (r + 13));
      ctx.lineTo(sx + Math.cos(a) * (r + 20), sy + Math.sin(a) * (r + 20));
      ctx.stroke();
    }
  } else if (state.hover) {
    ctx.strokeStyle = 'rgba(232, 244, 255, 0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(sx, sy, r + 7, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// Sites whose radial label would collide with a neighbour, a storm or the
// selection ring get a fixed side instead.
const LABEL_SIDE = {
  'HALO ASH': 'above',
  'PALE LANTERN': 'above',
  'PYRE DRIFT': 'below',
  'LOW CINDER': 'below',
};

// Small anchor nudges where a plate would graze a plume or a neighbour.
const LABEL_NUDGE = {
  'LOW CINDER': { dx: -16, dy: 0 },
  // The staged jump freezes with the ship beside this plate; slide the
  // plate right so the hull never covers the name.
  'HALO ASH': { dx: 40, dy: 0 },
};

function drawSiteLabel(ctx, site, sx, sy, r, state) {
  const isCore = site.type === TYPE_CORE;
  const dx = sx - CHART.cx;
  const dy = sy - CHART.cy;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  const gap = r + (isCore ? 21 : 15);
  let ax = sx + ux * gap;
  let ay = sy + uy * gap;
  let align = ux > 0.4 ? 'left' : ux < -0.4 ? 'right' : 'center';
  const side = LABEL_SIDE[site.name];
  if (side === 'above') { ax = sx; ay = sy - r - 13; align = 'center'; }
  if (side === 'below') { ax = sx; ay = sy + r + 13; align = 'center'; }
  const nudge = LABEL_NUDGE[site.name];
  if (nudge) { ax += nudge.dx; ay += nudge.dy; }
  ctx.font = `${isCore || state.selected ? '800' : '700'} ${isCore ? 16 : 14}px ${FONT_DISPLAY}`;
  const w = ctx.measureText(site.name).width;
  const sub = state.securedHere ? '✓ SECURED' : (isCore && !state.collected ? 'CORE SAMPLE' : null);
  const pillH = sub ? 36 : 20;
  // Keep the whole plate inside the chart: flip to the other side of the
  // planet when the radial spot would clip the top or bottom edge.
  if (ay - pillH / 2 < CHART.y + 4) ay = sy + r + 13;
  if (ay + pillH / 2 > CHART.y + CHART.h - 4) ay = sy - r - 13;
  let pillX = align === 'left' ? ax - 6 : align === 'right' ? ax - w - 6 : ax - w / 2 - 6;
  pillX = Math.max(CHART.x + 4, Math.min(pillX, CHART.x + CHART.w - 4 - (w + 12)));
  const textX = align === 'left' ? pillX + 6 : align === 'right' ? pillX + w + 6 : pillX + (w + 12) / 2;
  ctx.textAlign = align;
  ctx.fillStyle = 'rgba(3, 6, 14, 0.78)';
  ctx.fillRect(pillX, ay - pillH / 2, w + 12, pillH);
  ctx.strokeStyle = state.selected ? 'rgba(251, 191, 36, 0.65)' : 'rgba(94, 234, 212, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(pillX, ay - pillH / 2, w + 12, pillH);
  ctx.fillStyle = state.collected ? 'rgba(157, 184, 214, 0.9)' : isCore ? PALETTE.amber : PALETTE.ink;
  ctx.fillText(site.name, textX, sub ? ay - 3 : ay + 5);
  if (sub) {
    ctx.font = `700 11px ${FONT_DISPLAY}`;
    ctx.fillStyle = state.securedHere ? PALETTE.good : PALETTE.hollowRed;
    ctx.fillText(sub, textX, ay + 12);
  }
  ctx.textAlign = 'left';
}

/** Orbit ring + secured ring around the planet the ship is parked at. */
function drawShipOrbit(ctx, world, ship) {
  if (ship.jump || ship.siteId === HOME_ID) return;
  const site = world.sites.find((s) => s.id === ship.siteId);
  if (!site) return;
  const p = chartToScreen(site.x, site.y);
  const r = planetRadius(site);
  const spot = orbitSpot(ship, r);
  ctx.save();
  ctx.setLineDash([3, 6]);
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(p.x, p.y, spot.offset, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  if (ship.collected.has(site.id)) {
    ctx.strokeStyle = PALETTE.good;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.3)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 11, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * Paint the whole chart. `game` carries world, ship, selection and the
 * frozen-time flag used by staging shots.
 */
export function drawChart(ctx, game) {
  const { world, ship, sky, t, staging } = game;
  drawSky(ctx, sky, t, ship.jump ? t * 3 : t * 0.4);
  // Chart frame with corner brackets.
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(CHART.x, CHART.y, CHART.w, CHART.h);
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.55)';
  ctx.lineWidth = 2;
  const bx = CHART.x;
  const by = CHART.y;
  const bw = CHART.w;
  const bh = CHART.h;
  const bl = 16;
  for (const [cx0, cy0, sxn, syn] of [[bx, by, 1, 1], [bx + bw, by, -1, 1], [bx, by + bh, 1, -1], [bx + bw, by + bh, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx0 + sxn * bl, cy0);
    ctx.lineTo(cx0, cy0);
    ctx.lineTo(cx0, cy0 + syn * bl);
    ctx.stroke();
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(CHART.x, CHART.y, CHART.w, CHART.h);
  ctx.clip();
  drawRings(ctx, world, t, staging);
  const stormPlates = [];
  for (const storm of world.storms) drawStorm(ctx, storm, t, staging, stormPlates);
  drawReturnPath(ctx, world, ship, t, staging);
  drawRoute(ctx, world, ship, game.selectedId, t, staging);
  drawJumpCurve(ctx, ship);
  drawHomeStation(ctx, t, staging);
  const labelJobs = [];
  for (const site of world.sites) {
    const p = chartToScreen(site.x, site.y);
    site.sx = p.x;
    site.sy = p.y;
    const r = planetRadius(site);
    drawPlanet(ctx, site, p.x, p.y, r, t);
    const state = {
      collected: ship.collected.has(site.id),
      selected: game.selectedId === site.id,
      hover: game.hoverId === site.id,
      securedHere: ship.siteId === site.id && ship.collected.has(site.id),
      staging,
      t,
    };
    drawSiteMarker(ctx, site, p.x, p.y, r, state);
    labelJobs.push({ site, x: p.x, y: p.y, r, state });
  }
  drawShipOrbit(ctx, world, ship);
  drawRingLabels(ctx, world);
  for (const job of labelJobs) drawSiteLabel(ctx, job.site, job.x, job.y, job.r, job.state);
  drawStreaks(ctx, ship, t);
  const shipSite = world.sites.find((s) => s.id === ship.siteId);
  drawShip(ctx, ship, t, staging, ship.jump ? 2.2 : 1.95, shipSite ? planetRadius(shipSite) : null);
  ctx.restore();
  if (game.shake > 0) {
    ctx.fillStyle = 'rgba(251, 113, 133, 0.06)';
    ctx.fillRect(CHART.x, CHART.y, CHART.w, CHART.h);
  }
}

export { HOME_ID };
