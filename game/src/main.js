// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The match moves between four screens: title, play, paused and full time. The human
// steers one red shirt; control auto-switches to the red shirt nearest the ball, or to the
// ball carrier when Merah has it.
//
// ?seed=N fixes the bounces and the AI jitter. ?shot=start|play|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady for
// a screenshot.
import { BEST_KEY, STEP, TEAM_BLUE, TEAM_RED } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FULLTIME, EVENT_GOAL_BLUE, EVENT_GOAL_RED, EVENT_KICK, EVENT_STEAL } from './world.js';
import { createAi } from './ai.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { ensureAudio, playClick, playGoalCheer, playKick, playSteal, playWhistle } from './audio.js';
import { OVER_BUTTON, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, TITLE_BUTTON, createRenderer } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
/** Seconds between auto-switch checks while the ball is loose. */
const SWITCH_COOLDOWN = 0.35;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const ai = createAi(createRandom(seed + 7));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, ai);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, -1, performance.now());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let controlled = world.nearestToBall(TEAM_RED);
  let lastSwitch = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    ensureAudio();
    playClick();
    world.reset();
    accumulator = 0;
    controlled = world.nearestToBall(TEAM_RED);
    lastSwitch = 0;
    screen = SCREEN_PLAY;
    playWhistle(1);
    announce('Main! Kampung Merah menyerang ke kanan. WASD untuk bergerak, Spasi untuk umpan atau tembak.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    playWhistle(2);
    const redGoals = world.state.score[TEAM_RED];
    if (redGoals > best) {
      best = redGoals;
      saveBest(best);
    }
    const result = world.state.score[TEAM_RED] === world.state.score[TEAM_BLUE]
      ? 'imbang'
      : world.state.score[TEAM_RED] > world.state.score[TEAM_BLUE] ? 'Kampung Merah menang' : 'Biru Pesisir menang';
    announce(`Full time. ${world.state.score[TEAM_RED]} - ${world.state.score[TEAM_BLUE]}, ${result}.`);
  }

  /** The human's orders for the controlled shirt, from the keys held this frame. */
  function humanOrder() {
    const move = input.moveVector();
    return { mx: move.x, my: move.y, kick: input.takeKick(), sprint: input.sprinting() };
  }

  /** Keep control on the red shirt that matters: the carrier, else the nearest to the ball. */
  function updateControlled(now) {
    const owner = world.state.ball.owner;
    const candidate = owner >= 0 && world.state.players[owner].team === TEAM_RED
      ? owner
      : world.nearestToBall(TEAM_RED);
    if (candidate !== controlled && (candidate === owner || now - lastSwitch > SWITCH_COOLDOWN * 1000)) {
      controlled = candidate;
      lastSwitch = now;
    }
  }

  function handleActions(now) {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (click) {
      ensureAudio();
      const point = renderer.toLogical(click.x, click.y);
      if (screen === SCREEN_TITLE && point.x >= TITLE_BUTTON.x && point.x <= TITLE_BUTTON.x + TITLE_BUTTON.width
        && point.y >= TITLE_BUTTON.y && point.y <= TITLE_BUTTON.y + TITLE_BUTTON.height) {
        startGame();
        return;
      }
      if (screen === SCREEN_OVER && point.x >= OVER_BUTTON.x && point.x <= OVER_BUTTON.x + OVER_BUTTON.width
        && point.y >= OVER_BUTTON.y && point.y <= OVER_BUTTON.y + OVER_BUTTON.height) {
        startGame();
        return;
      }
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Jeda.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Main lagi.');
    }
  }

  function step(now) {
    if (screen === SCREEN_TITLE) {
      // The title screen's backdrop: the AI plays a kickabout behind the panel.
      const orders = ai.ordersForMatch(world.state, STEP, -1, null);
      world.step(STEP, orders);
      return;
    }
    updateControlled(now);
    const orders = ai.ordersForMatch(world.state, STEP, controlled, humanOrder());
    const events = world.step(STEP, orders);
    if (events & EVENT_KICK) playKick();
    if (events & EVENT_STEAL) playSteal();
    if (events & (EVENT_GOAL_RED | EVENT_GOAL_BLUE)) {
      const team = events & EVENT_GOAL_RED ? TEAM_RED : TEAM_BLUE;
      playGoalCheer();
      announce(`GOOOL! ${world.teamName(team)} mencetak gol. Skor ${world.state.score[0]} - ${world.state.score[1]}.`);
    }
    if (events & EVENT_FULLTIME) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions(now);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(now);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best === 0 ? '' : `${best} gol`, controlled, now);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Jeda.');
    }
  });

  announce('Kampung Cup. Tekan Spasi atau klik untuk mulai.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
