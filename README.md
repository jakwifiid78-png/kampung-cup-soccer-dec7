# Kampung Cup — Street Soccer

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600) [![Rank](https://make.fun/badge/best-soccer-game-20261207-1600/jakwifiid78-png/kampung-cup-soccer-dec7/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600) [![Reward](https://make.fun/badge/best-soccer-game-20261207-1600/jakwifiid78-png/kampung-cup-soccer-dec7/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

An original 2D street-soccer game, built for the
[make.fun "best soccer game" bounty](https://make.fun/bounty/best-soccer-game-20261207-1600).

## The game

**Kampung Cup** is 5-a-side street soccer on a neighbourhood pitch in Indonesia:
**Kampung Merah** (red) vs **Biru Pesisir** (blue), one 2:00 match, most goals wins.
You steer one red shirt — control auto-switches to the red shirt nearest the ball,
or to the ball carrier when Merah has it.

- **Move** — WASD or arrow keys. **Sprint** — hold Shift (drains stamina; a tired
  player runs slower, so rest before you attack).
- **Pass / shoot** — Space. Contextual: a pass that leads the best-placed team-mate
  when you are far from goal, a shot at a corner when you are in range.
- **Mouse** — click MULAI MAIN / MAIN LAGI on the title and full-time screens.
- **Pause** — P or Esc.

The blue shirt presses, marks and shoots with its own AI, its goalkeeper tracks the
ball and rushes out when you get close. Win the ball back by pressing the carrier:
stand on him long enough and the ball pops loose. The crowd in the stands jumps and
roars when a goal goes in, under a big **GOOOL!** banner. Kick-off, goal
celebrations, the 2:00 clock and the full-time whistle are all in the game, with
synthesized WebAudio sound (whistle, boot thump, crowd roar — no audio files).

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Screenshots are staged from the real game with `?shot=start|play|end&seed=1`
(see `game/src/shots.js`).

## Files

- `game/index.html` — the page; `game/src/` holds the game, one job per file:
  `config.js` (tuning + palette), `random.js` (seeded random), `world.js` (rules,
  ball, stamina, goals, clock), `ai.js` (pressing, marking, keeper, shooting),
  `input.js` (keyboard + pointer), `audio.js` (WebAudio synth), `render.js`
  (pitch, crowd, HUD, panels), `shots.js` (screenshot scenes), `main.js`
  (loop + screens).
- `main.ts` — the make.fun program: copies `game/` + `screenshots/` to `/output`
  and writes `dossier.json`.
- `screenshots/` — three real renders of the game: kick-off, live play, full time.
