# DRIFTWARDEN

A space exploration survey game for desktop browsers. You are the Warden of a
single survey ship charting 18 sites in three rings around HOME STATION —
the INNER RING, the ASH BELT, and THE HOLLOW. Secure 12 samples, the Hollow
Core among them, and bring them home.

Fuel is the route currency: every jump burns fuel priced by distance and ring
gravity, and leaving the Hollow demands a 41-fuel escape burn. The bottom
card prices every jump live — cost, return burn, and a reserve verdict that
turns red when a burn would strand you. Ash storms tear at hull and oxygen;
ice sites breathe, ruin caches refuel, and docking home patches the ship.

Every burn flies as a chase view — ignition, drift coast, braking — with the
destination growing ahead. Discoveries pay credits (samples +12, data shards
+8, the Core +25), and HOME STATION sells refits for them: a bigger tank,
storm plating, and a scanner that marks shards on landing. Time runs in
sols, one per jump: past sol 20 every burn breathes harder, and finishing
inside the 30-sol window earns the Warden's commendation.

## How to play

- Click a site (or move the selection with WASD / arrow keys) to plot a jump.
- Press ENTER or the JUMP button to burn. Watch the RESERVE verdict first.
- In orbit, press SPACE or SCAN: the rover lands, the sweep reveals sample
  nodes, and clicking one secures the sample.
- Press D at HOME STATION to dock: refuel, refill oxygen, repair hull.
- While docked, press 1-3 (or click) to buy refits with your credits.
- Win by docking home with 12 samples including the Hollow Core. Lose to a
  hull breach or by stranding in the drift.

## Controls

- Mouse: hover and click sites, nodes and buttons
- WASD / arrows: move selection
- ENTER: jump · SPACE: surface scan · D: dock
- 1-3: buy refits at HOME · H: help · M: sound · R: restart · ESC: back

## Run it

```
node serve.ts
```

Then open http://localhost:8080. The game is static files under `game/` and
plays offline with no network requests. `node main.ts` writes the hand-in
dossier to `/output` (or `MAKEFUN_OUTPUT_DIR` outside the grader).

[![make.fun](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/c/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/contact-nathanealphi/driftwarden-space-exploration/rank.svg)](https://make.fun/c/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/contact-nathanealphi/driftwarden-space-exploration/reward.svg)](https://make.fun/c/best-space-exploration-game-20261204-1200)
