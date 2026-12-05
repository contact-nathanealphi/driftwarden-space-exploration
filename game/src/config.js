// DRIFTWARDEN — frozen design constants and the deep-space palette.
// One survey ship, one chart: 18 sites in three rings around HOME STATION.
// Fuel is the route currency; the Hollow's gravity well demands a 41-fuel
// escape burn, and that number is the heart of every route decision.

export const SITE_COUNT = 18;
export const SAMPLES_TO_WIN = 12;
export const FUEL_CAPACITY = 60;
export const HOLLOW_RETURN_FUEL = 41;
export const GRAVITY_LEVELS = 5;
export const STORM_COUNT = 2;
export const WORLD_SEED = 20261204;

export const VIEW_W = 1280;
export const VIEW_H = 720;

// Chart geometry: the chart area is the left of the screen; the right strip
// is the ship log, the bottom strip is the selected-site card.
export const CHART = { x: 8, y: 66, w: 956, h: 530, cx: 480, cy: 331 };
// Site positions live in chart units (world radius * CHART_SCALE); the
// renderer projects chart units to screen pixels with an elliptical
// zoom (wider than tall) so the ring chart fills the wide panel.
// Render-only: route pricing reads chart units, never screen pixels.
export const CHART_SCALE = 0.44;
export const RENDER_SCALE_X = 2.0;
export const RENDER_SCALE_Y = 1.5;

export const RING_INNER = 'INNER';
export const RING_ASH = 'ASH';
export const RING_HOLLOW = 'HOLLOW';

export const TYPE_ROCKY = 'ROCKY';
export const TYPE_ICE = 'ICE';
export const TYPE_GAS = 'GAS';
export const TYPE_RUIN = 'RUIN';
export const TYPE_CORE = 'CORE';

export const HOME_ID = 'HOME';
export const CORE_ID = 'HOLLOW-CORE';

// Route pricing: ceil(distance / 11) + destination-ring gravity surcharge,
// plus the Hollow escape burn when departing any Hollow site.
export const FUEL_PER_UNIT = 11;
export const ESCAPE_BURN = 26;
export const RING_SURCHARGE = { INNER: 0, ASH: 2, HOLLOW: 5, HOME: 0 };

export const JUMP_O2_COST = 3;
export const SCAN_O2_COST = 4;
export const ICE_O2_GAIN = 20;
export const RUIN_FUEL_CACHE = 12;
export const CORE_FUEL_CACHE = 18;
export const STORM_HULL_DAMAGE = 8;
export const STORM_O2_DAMAGE = 6;
export const DOCK_HULL_REPAIR = 20;

// Survey economy: discoveries pay credits, credits buy refits at HOME.
// Time runs in sols — one per jump. Past sol 20 the crew tires and every
// burn costs 1 extra O2; finishing inside the 30-sol window earns the
// Warden's commendation on the win screen.
export const CREDITS_PER_SAMPLE = 12;
export const CREDITS_PER_SHARD = 8;
export const CREDITS_CORE_BONUS = 13;
export const SURVEY_WINDOW_SOL = 30;
export const FATIGUE_SOL = 20;
export const FATIGUE_O2_EXTRA = 1;
export const TANK_FUEL_PER_LEVEL = 10;
export const PLATING_HULL_PER_LEVEL = 15;
export const PLATING_STORM_REDUCTION = 2;
export const REFIT_MAX_LEVEL = 3;

export const PALETTE = {
  bg: '#050914',
  bgDeep: '#03050d',
  panel: 'rgba(8, 16, 32, 0.92)',
  panelEdge: 'rgba(94, 234, 212, 0.35)',
  teal: '#5eead4',
  tealDim: '#2dd4bf',
  amber: '#fbbf24',
  amberHot: '#f59e0b',
  violet: '#c084fc',
  hollowRed: '#fb7185',
  ink: '#e8f4ff',
  inkDim: '#9db8d6',
  inkFaint: '#5f7a9e',
  good: '#4ade80',
  bad: '#f87171',
  warn: '#fbbf24',
};

export const FONT_DISPLAY = '"Trebuchet MS", "Segoe UI", Verdana, sans-serif';
export const FONT_MONO = '"DejaVu Sans Mono", Consolas, "Courier New", monospace';
