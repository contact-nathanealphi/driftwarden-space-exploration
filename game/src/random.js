// Deterministic randomness for DRIFTWARDEN. Every random choice in the game
// flows through mulberry32 with an explicit seed, so the same seed always
// builds the same chart, the same planets and the same frozen staging frame.

/** mulberry32: a tiny fast seeded PRNG returning floats in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A small helper bundle around one seeded stream. */
export function createRng(seed) {
  const next = mulberry32(seed);
  return {
    next,
    range(min, max) {
      return min + next() * (max - min);
    },
    int(min, max) {
      return Math.floor(min + next() * (max - min + 1));
    },
    pick(list) {
      return list[Math.floor(next() * list.length) % list.length];
    },
    chance(p) {
      return next() < p;
    },
  };
}

/** Derive a stable per-site seed from the world seed and a site index. */
export function siteSeed(worldSeed, index) {
  return (worldSeed ^ Math.imul(index + 1, 2654435761)) >>> 0;
}
