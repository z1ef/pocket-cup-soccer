# Pocket Cup Soccer

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
![rank](https://make.fun/badge/best-soccer-game-20261207-1600/z1ef/pocket-cup-soccer/rank.svg)
![reward](https://make.fun/badge/best-soccer-game-20261207-1600/z1ef/pocket-cup-soccer/reward.svg)

**Crimson Foxes vs Azure Wolves — 5-a-side arcade soccer, 2:00 on the clock.**
An entry for [best-soccer-game-20261207-1600](https://make.fun/bounty/best-soccer-game-20261207-1600) on make.fun.

## Play it

Open `game/index.html` in a browser, or serve the folder:

```sh
node serve.ts --port 8901
# open http://localhost:8901/
```

Press **Enter** (or click) to kick off. You are the Crimson Foxes, in red.

| Key | Action |
| --- | --- |
| WASD / arrows | Move |
| Space / click | Pass |
| Hold K, release | Charged shot (the longer the hold, the harder the strike) |
| X | Lunge tackle |
| Shift | Sprint (drains stamina) |
| P | Pause |
| M | Mute |
| R | Restart |

## The match

- **5-a-side, 2-minute matches.** Most goals when the whistle goes wins the Cup.
- **The keeper holds the line** and dives with a 120 ms reaction and a committed read error — shoot for the corners.
- **Outfield AI** dribbles, passes, shoots, presses and marks. The ball bounces off the boards, so play never stops.
- **Goal celebrations** with confetti and a crowd that waves; full-time panel shows shots, on-target, passes and possession.
- **Synth sound** (WebAudio, no files): whistle, kick, bounce, crowd roar, click. Mute with M.
- **Title screen** runs a live AI-vs-AI attract match behind the menu.

## How it is built

Plain HTML, CSS and JavaScript. No libraries, no network requests, no build step.

- `game/src/config.js` — every tuning number in one place.
- `game/src/rng.js` — seeded mulberry32 RNG; the match is deterministic for a fixed seed.
- `game/src/physics.js` — movement, ball friction and height arcs, goal detection, trapping, stealing, kicks and passes.
- `game/src/ai.js` — keeper dive logic, carrier decisions, support runs, pressing and marking.
- `game/src/world.js` — match state machine (title, countdown, play, goal, fulltime, paused), kickoffs, stats, confetti.
- `game/src/render.js` — stadium, crowd, striped pitch, goals with nets, players, ball, scoreboard, overlays.
- `game/src/main.js` — frame loop with its own sim clock; `?selftest=1` runs 9 in-browser checks.
- `game/src/shots.js` — deterministic screenshot tableaus.
- `main.ts` — submission entrypoint (Node 22, stdlib only): copies `game/` and `screenshots/` to `$MAKEFUN_OUTPUT_DIR` and writes `dossier.json`.
- `serve.ts` — tiny static server for local play and screenshots.

## Screenshots

Real renders of the game running in headless Chrome at 1280×800:

| | |
| --- | --- |
| ![title](screenshots/1-title.jpg) | ![open play](screenshots/2-play.jpg) |
| ![goal](screenshots/3-goal.jpg) | ![full time](screenshots/4-fulltime.jpg) |

## License

MIT — see [LICENSE](LICENSE).
