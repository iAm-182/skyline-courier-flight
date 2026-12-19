# Skyline Courier: Archipelago Run

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/iAm-182/skyline-courier-flight/rank.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/iAm-182/skyline-courier-flight/reward.svg)](https://make.fun/c/best-flight-game-20261219-1200)

An original browser flight game built for the make.fun bounty
[Make the best flight game](https://make.fun/bounty/best-flight-game-20261219-1200)
([competition page](https://make.fun/c/best-flight-game-20261219-1200)).

Fly a courier aeroplane over a five-island archipelago: thread eight sky
rings, drop a clinic crate on Palm Cay, grease a precision landing onto
Home Strip 09, or tour every island checkpoint on one tank of fuel.
Throttle discipline, stalls, fuel and airframe damage turn each sortie
into a series of decisions.

## Play

Serve the `game/` folder with any static HTTP server and open it in a
desktop browser — it needs no network and no build step:

```sh
node serve.ts
# then open http://localhost:8080
```

Controls: W/S pitch, A/D bank, Q/E rudder, Shift/Ctrl or mouse wheel for
throttle, G gear, C chase/cockpit camera, Space drops cargo, B brakes,
P pauses, R restarts. Mouse drag also steers.

## Hand-in

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to the output directory and writes `dossier.json` with the
vendored make.fun library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/src/flight-model.js` — throttle, lift, stall, fuel, damage, landings
- `game/src/terrain.js` — the archipelago, runways, rings and checkpoints
- `game/src/missions.js` — the four sorties and their scoring
- `game/src/renderer.js` — software 3D chase/cockpit rendering
- `game/src/hud.js` — compass, tapes, gauges and minimap
- `game/src/input.js` — keyboard and mouse controls
- `game/src/audio.js` — synthesised engine and cockpit sounds
- `game/src/shots.js` — deterministic screenshot staging
- `game/src/main.js` — screens and the game loop

MIT licensed. All art, names and code are original to this entry.
