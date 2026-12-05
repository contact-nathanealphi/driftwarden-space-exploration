// The ship's discovery log: every sample, cache, storm warning and docking
// is written here in the Warden's terse survey shorthand. The HUD shows the
// last six entries, newest highlighted — the story of the route so far.

export const LOG_KIND = {
  info: 'info',
  find: 'find',
  warn: 'warn',
  good: 'good',
};

export function createLog() {
  return { entries: [] };
}

/** Append one entry. Kinds colour the line: find (teal), warn (amber), good (green). */
export function addLog(log, text, kind = LOG_KIND.info) {
  log.entries.push({ text, kind });
  if (log.entries.length > 40) log.entries.splice(0, log.entries.length - 40);
  return log.entries[log.entries.length - 1];
}

/** The newest n entries, oldest first, ready to paint top to bottom. */
export function lastEntries(log, n) {
  return log.entries.slice(Math.max(0, log.entries.length - n));
}

export function logSampleSecured(log, site) {
  return addLog(log, `SAMPLE SECURED — ${site.name} (${site.type})`, LOG_KIND.find);
}

export function logJump(log, site, cost) {
  return addLog(log, `JUMP TO ${site.name} — BURN ${cost} FUEL`, LOG_KIND.info);
}

export function logStorm(log, hullDamage = 8) {
  return addLog(log, `ASH STORM −${hullDamage} HULL −6 O2`, LOG_KIND.warn);
}

export function logDock(log, hullGain, maxFuel = 60) {
  return addLog(log, `DOCKED HOME — REFUEL ${maxFuel}, O2 100, HULL +${hullGain}`, LOG_KIND.good);
}
