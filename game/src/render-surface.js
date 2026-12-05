// The surface renderer: a landed rover on procedural terrain under a
// type-tinted sky, its scan sweep expanding across the regolith, sample
// nodes pulsing where the sweep has washed, and the discovery banner when
// a sample lands.
import {
  FONT_DISPLAY, FONT_MONO, PALETTE, TYPE_CORE, TYPE_GAS, TYPE_ICE, TYPE_RUIN,
  VIEW_H, VIEW_W,
} from './config.js';
import { createRng } from './random.js';
import { SURFACE, terrainHeight } from './scan.js';
import { drawSky } from './render-chart.js';

const SKY_TINT = {
  ROCKY: ['#1a1024', '#3a1f33', '#6b3444'],
  ICE: ['#06182e', '#0d2f4d', '#1d5a7d'],
  GAS: ['#170f24', '#33204d', '#5d3a6e'],
  RUIN: ['#0d0a26', '#241a4d', '#41306e'],
  CORE: ['#1c0716', '#3d0f2e', '#6e1d44'],
};

const GROUND_TINT = {
  ROCKY: ['#8a5a3c', '#4c2e1e'],
  ICE: ['#cfeefc', '#5d94b8'],
  GAS: ['#a87c4a', '#5e4226'],
  RUIN: ['#7a6ea8', '#3c3462'],
  CORE: ['#9e4a5e', '#4a1e30'],
};

function drawSurfaceSky(ctx, game, site) {
  const tints = SKY_TINT[site.type];
  const g = ctx.createLinearGradient(0, 0, 0, SURFACE.horizonY + 90);
  g.addColorStop(0, tints[0]);
  g.addColorStop(0.6, tints[1]);
  g.addColorStop(1, tints[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawSkyStarsOnly(ctx, game);
  // A huge neighbour planet hanging over the horizon, clear of the log
  // panel and below the discovery banner's band.
  const px = 860;
  const py = 320;
  const pr = 70;
  const pg = ctx.createRadialGradient(px - 40, py - 45, 8, px, py, pr * 1.2);
  pg.addColorStop(0, 'rgba(210, 235, 255, 0.9)');
  pg.addColorStop(0.55, 'rgba(120, 160, 220, 0.55)');
  pg.addColorStop(1, 'rgba(60, 90, 160, 0.25)');
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.arc(px, py, pr, 0, Math.PI * 2);
  ctx.fillStyle = pg;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-0.3);
  ctx.beginPath();
  ctx.ellipse(0, 0, pr * 1.5, pr * 0.34, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(200, 225, 255, 0.4)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
  // A thin shooting-star streak high in the sky, frozen for staging.
  ctx.strokeStyle = 'rgba(220, 240, 255, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(560, 96);
  ctx.lineTo(626, 118);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(220, 240, 255, 0.2)';
  ctx.beginPath();
  ctx.moveTo(548, 92);
  ctx.lineTo(626, 118);
  ctx.stroke();
  // Three moons, all clear of the header bar and the banner band.
  for (const [mx, my, mr] of [[215, 175, 17], [305, 150, 9], [700, 118, 6]]) {
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(215, 232, 250, 0.85)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx + mr * 0.4, my - mr * 0.2, mr * 0.85, 0, Math.PI * 2);
    ctx.fillStyle = tints[1];
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawSkyStarsOnly(ctx, game) {
  const { sky, t } = game;
  for (const star of [...sky.layers[1], ...sky.layers[2]]) {
    ctx.globalAlpha = 0.5 + 0.4 * Math.sin(t * 1.4 + star.tw);
    ctx.fillStyle = '#dff2ff';
    ctx.beginPath();
    ctx.arc(star.x, star.y * 0.62, star.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawTerrain(ctx, site, surface) {
  const [hi, lo] = GROUND_TINT[site.type];
  // Far ridge silhouette for depth.
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H);
  for (let x = 0; x <= VIEW_W; x += 16) {
    ctx.lineTo(x, terrainHeight(site, x + 500) - 58);
  }
  ctx.lineTo(VIEW_W, VIEW_H);
  ctx.closePath();
  ctx.fillStyle = 'rgba(10, 8, 24, 0.55)';
  ctx.fill();
  // Mid ridge between far silhouette and landing ground, with a lit
  // crest so the surface reads as layered country, not one flat line.
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H);
  for (let x = 0; x <= VIEW_W; x += 16) {
    ctx.lineTo(x, terrainHeight(site, x + 260) - 30);
  }
  ctx.lineTo(VIEW_W, VIEW_H);
  ctx.closePath();
  ctx.fillStyle = 'rgba(22, 16, 44, 0.72)';
  ctx.fill();
  ctx.beginPath();
  for (let x = 0; x <= VIEW_W; x += 16) {
    const y = terrainHeight(site, x + 260) - 30;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = 'rgba(190, 215, 255, 0.3)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Main ground.
  const g = ctx.createLinearGradient(0, SURFACE.horizonY, 0, VIEW_H);
  g.addColorStop(0, hi);
  g.addColorStop(1, lo);
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H);
  for (let x = 0; x <= VIEW_W; x += 8) {
    ctx.lineTo(x, terrainHeight(site, x));
  }
  ctx.lineTo(VIEW_W, VIEW_H);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.beginPath();
  for (let x = 0; x <= VIEW_W; x += 8) {
    const y = terrainHeight(site, x);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Ground texture: seeded speckles and strata so the regolith reads as
  // terrain, not a flat wash.
  const texRng = createRng(site.seed ^ 0x4d21);
  for (let i = 0; i < 190; i += 1) {
    const x = texRng.range(0, VIEW_W);
    const y = terrainHeight(site, x) + texRng.range(4, 90);
    ctx.fillStyle = texRng.chance(0.5) ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(x, y, texRng.range(2, 6), 1.6);
  }
  // Crater shadows: dark bowls with a lit rim so the ground has relief.
  const craterRng = createRng(site.seed ^ 0x63a1);
  for (let i = 0; i < 6; i += 1) {
    const x = craterRng.range(40, VIEW_W - 40);
    const w = craterRng.range(26, 72);
    const y = terrainHeight(site, x) + craterRng.range(8, 42);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y, w / 2, w * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(x, y - 1, w / 2, w * 0.16, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
  }
  // Pebble clusters scattered over the regolith.
  const pebbleRng = createRng(site.seed ^ 0x51d3);
  for (let i = 0; i < 46; i += 1) {
    const x = pebbleRng.range(8, VIEW_W - 8);
    const y = terrainHeight(site, x) + pebbleRng.range(3, 72);
    const n = pebbleRng.int(2, 3);
    for (let k = 0; k < n; k += 1) {
      ctx.fillStyle = pebbleRng.chance(0.5) ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.arc(x + pebbleRng.range(-5, 5), y + pebbleRng.range(-2, 2), pebbleRng.range(1, 2.4), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.14)';
  ctx.lineWidth = 1.4;
  for (const depth of [26, 54, 88]) {
    ctx.beginPath();
    for (let x = 0; x <= VIEW_W; x += 16) {
      const y = terrainHeight(site, x) + depth + Math.sin(x * 0.02 + depth) * 2;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Rocks and ruin shards, each with a contact shadow and a lit edge.
  for (const rock of surface.rocks) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(rock.x + rock.s * 0.3, rock.y + 2, rock.s * 1.1, rock.s * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.moveTo(rock.x - rock.s, rock.y);
    ctx.lineTo(rock.x - rock.s * 0.3, rock.y - rock.s * 0.8);
    ctx.lineTo(rock.x + rock.s * 0.7, rock.y - rock.s * 0.4);
    ctx.lineTo(rock.x + rock.s, rock.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(rock.x - rock.s, rock.y);
    ctx.lineTo(rock.x - rock.s * 0.3, rock.y - rock.s * 0.8);
    ctx.lineTo(rock.x + rock.s * 0.7, rock.y - rock.s * 0.4);
    ctx.stroke();
  }
  // Foreground boulders framing the scene at the bottom corners.
  const fgRng = createRng(site.seed ^ 0x2f77);
  for (const fx of [70, 880, 1150]) {
    const w = fgRng.range(70, 110);
    const h = fgRng.range(40, 62);
    const baseY = terrainHeight(site, fx) + 34;
    ctx.fillStyle = 'rgba(16, 12, 34, 0.92)';
    ctx.beginPath();
    ctx.moveTo(fx - w / 2, baseY);
    ctx.lineTo(fx - w * 0.28, baseY - h);
    ctx.lineTo(fx + w * 0.18, baseY - h * 0.82);
    ctx.lineTo(fx + w / 2, baseY - h * 0.3);
    ctx.lineTo(fx + w / 2, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(200, 220, 255, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(fx - w / 2, baseY);
    ctx.lineTo(fx - w * 0.28, baseY - h);
    ctx.lineTo(fx + w * 0.18, baseY - h * 0.82);
    ctx.stroke();
  }
  // Glyph stones standing guard around the sample node on ruin ground.
  if (site.type === TYPE_RUIN || site.type === TYPE_CORE) {
    const sampleNode = surface.nodes.find((n) => n.kind === 'sample');
    const stoneRng = createRng(site.seed ^ 0x77d1);
    for (const dx of [-72, 64, 112]) {
      const x = sampleNode.x + dx;
      const h = stoneRng.range(26, 42);
      const y = terrainHeight(site, x);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(x + 4, y + 3, 13, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(24, 16, 52, 0.95)';
      ctx.fillRect(x - 6, y - h, 12, h);
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x - 6, y - h, 12, h);
      ctx.fillStyle = 'rgba(232, 226, 255, 0.95)';
      ctx.font = `700 12px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText('◇', x, y - h + 16);
    }
  }
  if (site.type === TYPE_RUIN || site.type === TYPE_CORE) {
    const rng = createRng(site.seed ^ 0x31d7);
    ctx.fillStyle = 'rgba(20, 14, 44, 0.9)';
    for (let i = 0; i < 4; i += 1) {
      const x = rng.range(60, VIEW_W - 60);
      const h = rng.range(44, 96);
      const y = terrainHeight(site, x);
      ctx.fillRect(x - 5, y - h, 10, h);
      ctx.fillStyle = 'rgba(192, 132, 252, 0.9)';
      ctx.fillRect(x - 5, y - h, 10, 4);
      ctx.font = `700 13px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText('◇', x, y - h + 22);
      ctx.fillStyle = 'rgba(20, 14, 44, 0.9)';
    }
  }
  if (site.type === TYPE_ICE) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    const rng = createRng(site.seed ^ 0x19f0);
    for (let i = 0; i < 12; i += 1) {
      const x = rng.range(0, VIEW_W);
      ctx.beginPath();
      ctx.ellipse(x, terrainHeight(site, x) - 2, rng.range(14, 42), 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  drawSurfaceProps(ctx, site, surface);
}

/**
 * Type props standing on the regolith — ice crystals, ruin pillars,
 * gas vents, boulders, core shards. Sixteen seeded props, kept clear
 * of the rover and both nodes so nothing a player must click is hidden.
 */
function drawSurfaceProps(ctx, site, surface) {
  const rng = createRng(site.seed ^ 0x9a41);
  const blocked = [
    [SURFACE.roverX - 110, SURFACE.roverX + 110],
    ...surface.nodes.map((n) => [n.x - 52, n.x + 52]),
  ];
  const clear = (x) => blocked.every(([a, b]) => x < a || x > b);
  let placed = 0;
  for (let i = 0; i < 60 && placed < 16; i += 1) {
    const x = rng.range(24, 950);
    if (!clear(x)) continue;
    placed += 1;
    const y = terrainHeight(site, x);
    const h = rng.range(18, 40);
    const w = rng.range(7, 13);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x + 3, y + 3, w * 1.1, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    if (site.type === TYPE_ICE) {
      ctx.fillStyle = 'rgba(165, 243, 252, 0.85)';
      ctx.beginPath();
      ctx.moveTo(x - w / 2, y);
      ctx.lineTo(x, y - h);
      ctx.lineTo(x + w / 2, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.moveTo(x - w / 4, y);
      ctx.lineTo(x, y - h);
      ctx.lineTo(x + w / 6, y);
      ctx.closePath();
      ctx.fill();
    } else if (site.type === TYPE_GAS) {
      ctx.fillStyle = 'rgba(20, 14, 44, 0.92)';
      ctx.beginPath();
      ctx.moveTo(x - w, y);
      ctx.lineTo(x - w * 0.3, y - h * 0.5);
      ctx.lineTo(x + w * 0.3, y - h * 0.5);
      ctx.lineTo(x + w, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(94, 234, 212, 0.5)';
      for (let k = 0; k < 3; k += 1) {
        ctx.beginPath();
        ctx.arc(x + rng.range(-3, 3), y - h * 0.5 - 6 - k * 8, 2.4 - k * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (site.type === TYPE_RUIN || site.type === TYPE_CORE) {
      ctx.fillStyle = 'rgba(24, 16, 52, 0.95)';
      ctx.fillRect(x - w / 2, y - h, w, h);
      ctx.strokeStyle = site.type === TYPE_CORE ? 'rgba(251, 113, 133, 0.55)' : 'rgba(192, 132, 252, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x - w / 2, y - h, w, h);
      ctx.fillStyle = 'rgba(232, 226, 255, 0.95)';
      ctx.font = `700 11px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText('◇', x, y - h + 14);
    } else {
      ctx.fillStyle = 'rgba(28, 20, 34, 0.95)';
      ctx.beginPath();
      ctx.moveTo(x - w, y);
      ctx.lineTo(x - w * 0.3, y - h);
      ctx.lineTo(x + w * 0.6, y - h * 0.7);
      ctx.lineTo(x + w, y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 220, 180, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x - w, y);
      ctx.lineTo(x - w * 0.3, y - h);
      ctx.lineTo(x + w * 0.6, y - h * 0.7);
      ctx.stroke();
    }
  }
}

/** The rover: six wheels, a sample arm, and the scanning mast. */
function drawRover(ctx, site, surface, t, staging) {
  const x = SURFACE.roverX;
  const groundY = terrainHeight(site, x);
  const drop = surface.roverDrop;
  const RS = 1.82;
  // Contact shadow grounds the rover; it shrinks while the rover drops.
  ctx.fillStyle = `rgba(0,0,0,${0.16 + drop * 0.2})`;
  ctx.beginPath();
  ctx.ellipse(x, groundY + 7, 30 + drop * 34, 5 + drop * 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Track marks trailing behind the wheels, pressed into the regolith.
  if (drop >= 1) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let i = 0; i < 7; i += 1) {
      const tx = x - 70 - i * 16;
      ctx.beginPath();
      ctx.ellipse(tx, terrainHeight(site, tx) + 5, 6, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const y = groundY + 4 - 19.5 * RS - (1 - drop) * 90;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(RS, RS);
  if (drop < 1) {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.7)';
    ctx.beginPath();
    ctx.moveTo(-16, 8);
    ctx.lineTo(0, 30 + (staging ? 0 : Math.sin(t * 30) * 4));
    ctx.lineTo(16, 8);
    ctx.closePath();
    ctx.fill();
  }
  // Wheels with hubs and spokes, so they read as rolling hardware.
  ctx.fillStyle = '#1c2733';
  for (const wx of [-26, -9, 9, 26]) {
    ctx.beginPath();
    ctx.arc(wx, 12, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9db8d6';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(157, 184, 214, 0.75)';
    ctx.lineWidth = 1;
    for (let s = 0; s < 3; s += 1) {
      const a = (s / 3) * Math.PI * 2 + 0.5;
      ctx.beginPath();
      ctx.moveTo(wx, 12);
      ctx.lineTo(wx + Math.cos(a) * 6.4, 12 + Math.sin(a) * 6.4);
      ctx.stroke();
    }
    ctx.fillStyle = '#d7ecff';
    ctx.beginPath();
    ctx.arc(wx, 12, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1c2733';
  }
  // Chassis + deck with panel seams and sample canisters on top.
  const bodyG = ctx.createLinearGradient(-34, -16, 34, 8);
  bodyG.addColorStop(0, '#b9d6ee');
  bodyG.addColorStop(1, '#6f93b5');
  ctx.fillStyle = bodyG;
  ctx.fillRect(-34, -12, 68, 16);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillRect(-34, -12, 68, 3);
  ctx.strokeStyle = 'rgba(20, 34, 52, 0.55)';
  ctx.lineWidth = 1;
  for (const px of [-18, -2, 14]) {
    ctx.beginPath();
    ctx.moveTo(px, -9);
    ctx.lineTo(px, 3);
    ctx.stroke();
  }
  ctx.fillStyle = '#2b4258';
  ctx.fillRect(-20, -24, 26, 12);
  const sampleNode = surface.nodes.find((n) => n.kind === 'sample');
  for (let i = 0; i < 3; i += 1) {
    const cx = -14 + i * 9;
    ctx.save();
    ctx.translate(cx, -18);
    ctx.rotate(Math.PI / 4);
    if (sampleNode && sampleNode.collected && i === 0) {
      ctx.fillStyle = PALETTE.amber;
      ctx.fillRect(-3, -3, 6, 6);
    } else {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-3, -3, 6, 6);
    }
    ctx.restore();
  }
  // Mast + scan head.
  ctx.strokeStyle = '#d7ecff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(16, -12);
  ctx.lineTo(16, -44);
  ctx.stroke();
  ctx.fillStyle = '#e8f4ff';
  ctx.fillRect(7, -52, 18, 9);
  ctx.fillStyle = PALETTE.teal;
  ctx.beginPath();
  ctx.arc(16, -47.5, 3, 0, Math.PI * 2);
  ctx.fill();
  // Sample arm reaching down to the regolith, jointed, claw at the ground.
  ctx.strokeStyle = '#d7ecff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(30, -6);
  ctx.lineTo(46, 4);
  ctx.lineTo(53, 17.5);
  ctx.stroke();
  ctx.fillStyle = '#d7ecff';
  for (const [jx, jy] of [[30, -6], [46, 4]]) {
    ctx.beginPath();
    ctx.arc(jx, jy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Camera glint on the mast head.
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(14.8, -48.7, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(53, 17.5);
  ctx.lineTo(49, 20.5);
  ctx.moveTo(53, 17.5);
  ctx.lineTo(57, 20);
  ctx.stroke();
  // Dish.
  ctx.beginPath();
  ctx.arc(-26, -26, 9, Math.PI * 0.9, Math.PI * 1.9);
  ctx.stroke();
  ctx.restore();
  return { x: x + 16 * RS, y: y - 47.5 * RS };
}

/**
 * The scan sweep: three sonar rings expanding from the rover mast, the
 * outer ring brightest, trailing rings fading behind it.
 */
function drawSweep(ctx, site, surface, mast, t, staging) {
  if (surface.sweepDone || surface.roverDrop < 1) return;
  const r = surface.sweepR;
  ctx.save();
  const g = ctx.createRadialGradient(mast.x, mast.y, 0, mast.x, mast.y, r);
  g.addColorStop(0.8, 'rgba(94, 234, 212, 0)');
  g.addColorStop(1, 'rgba(94, 234, 212, 0.07)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(mast.x, mast.y, r, 0, Math.PI * 2);
  ctx.fill();
  const rings = [
    { rr: r, alpha: 0.55, width: 2.6 },
    { rr: r - 70, alpha: 0.34, width: 2 },
    { rr: r - 140, alpha: 0.2, width: 1.6 },
  ];
  for (const ring of rings) {
    if (ring.rr <= 8) continue;
    ctx.strokeStyle = `rgba(94, 234, 212, ${ring.alpha})`;
    ctx.lineWidth = ring.width;
    ctx.beginPath();
    ctx.arc(mast.x, mast.y, ring.rr, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Mast pulse: the origin every ring expands from.
  ctx.fillStyle = 'rgba(94, 234, 212, 0.9)';
  ctx.beginPath();
  ctx.arc(mast.x, mast.y, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(mast.x, mast.y, 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  void site;
  void t;
  void staging;
}

function drawNode(ctx, node, t, staging) {
  if (!node.revealed) return;
  const pulse = staging ? 0.5 : 0.5 + 0.5 * Math.sin(t * 4);
  ctx.save();
  ctx.translate(node.x, node.y);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 15, 17, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  if (node.collected) {
    ctx.strokeStyle = PALETTE.good;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(74, 222, 128, 0.25)';
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.good;
    ctx.font = `800 19px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText('✓', 0, 7);
    ctx.font = `700 11px ${FONT_DISPLAY}`;
    const label = node.kind === 'sample' ? 'SAMPLE TAKEN' : 'SHARD TAKEN';
    const w = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(3, 6, 14, 0.75)';
    ctx.fillRect(-w / 2 - 5, 18, w + 10, 16);
    ctx.fillStyle = PALETTE.good;
    ctx.fillText(label, 0, 30);
  } else {
    const color = node.kind === 'sample' ? PALETTE.amber : PALETTE.teal;
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 30 + pulse * 10);
    glow.addColorStop(0, node.kind === 'sample' ? 'rgba(251,191,36,0.45)' : 'rgba(94,234,212,0.4)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-42, -42, 84, 84);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 12);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath();
    ctx.arc(0, -2, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 18 + pulse * 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = `700 11px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    const label = node.kind === 'sample' ? 'SAMPLE NODE — CLICK' : 'DATA SHARD';
    const w = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(3, 6, 14, 0.75)';
    ctx.fillRect(-w / 2 - 5, 24, w + 10, 16);
    ctx.fillStyle = color;
    ctx.fillText(label, 0, 36);
  }
  ctx.restore();
}

export function drawBanner(ctx, text, sub) {
  const w = 640;
  const x = (VIEW_W - w) / 2;
  const y = 146;
  ctx.fillStyle = 'rgba(5, 12, 26, 0.92)';
  ctx.fillRect(x, y, w, 78);
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, 78);
  ctx.font = `800 30px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(text, VIEW_W / 2, y + 40);
  if (sub) {
    ctx.font = `600 14px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.inkDim;
    ctx.fillText(sub, VIEW_W / 2, y + 64);
  }
}

/** Paint the full surface scene for the site under the rover. */
export function drawSurface(ctx, game) {
  const { surface, t, staging } = game;
  const site = game.world.sites.find((s) => s.id === surface.siteId);
  drawSurfaceSky(ctx, game, site);
  drawTerrain(ctx, site, surface);
  const mast = drawRover(ctx, site, surface, t, staging);
  drawSweep(ctx, site, surface, mast, t, staging);
  for (const node of surface.nodes) drawNode(ctx, node, t, staging);
  // Site caption on a dark plate so the sweep ring never eats the text.
  ctx.fillStyle = 'rgba(3, 6, 14, 0.78)';
  ctx.fillRect(14, 70, 505, 58);
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.3)';
  ctx.strokeRect(14, 70, 505, 58);
  ctx.font = `800 22px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.ink;
  ctx.fillText(`SURFACE — ${site.name}`, 24, 96);
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.inkDim;
  const gift = site.type === 'ICE' ? 'ICE SURVEY: +20 O2 ON SAMPLE'
    : site.type === 'RUIN' ? 'RUIN CACHE: +12 FUEL ON SAMPLE'
      : site.type === 'CORE' ? 'CORE SAMPLE: +18 FUEL CACHE'
        : 'STANDARD SAMPLE SITE';
  ctx.fillText(`${site.type} · ${gift} · ESC RETURNS TO CHART`, 24, 116);
  if (surface.banner) {
    drawBanner(ctx, surface.banner, `${site.name} · SAMPLE ${game.ship.samples} OF 12`);
  }
}

export { drawSky };
