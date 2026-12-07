// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules forward
// from a fresh world for a fixed stretch, steered by the same AI that plays the blue shirt,
// so the frame is what a real match looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { EVENT_FULLTIME, EVENT_GOAL_BLUE, EVENT_GOAL_RED } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_LIMIT_SECONDS = 50;
const END_LIMIT_SECONDS = 240;

/** Run the world forward with the AI steering all ten shirts. */
function simulate(world, ai, seconds, stopOnGoal) {
  const steps = Math.floor(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    const orders = ai.ordersForMatch(world.state, STEP, -1, null);
    const events = world.step(STEP, orders);
    if (stopOnGoal && (events & (EVENT_GOAL_RED | EVENT_GOAL_BLUE))) return true;
    if (events & EVENT_FULLTIME) return true;
  }
  return false;
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it and the best result to show.
 */
export function stageShot(name, world, ai) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    simulate(world, ai, START_SECONDS, false);
    return { screen: SCREEN_TITLE, best: '' };
  }
  if (name === 'play') {
    // Play until the first goal goes in (or the limit), then a breath more, so the frame
    // shows live action with a goal already on the board.
    simulate(world, ai, PLAY_LIMIT_SECONDS, true);
    simulate(world, ai, 1.5, false);
    return { screen: SCREEN_PLAY, best: '' };
  }
  // The end scene plays the whole 2:00 match out to the full-time whistle.
  simulate(world, ai, END_LIMIT_SECONDS, false);
  return { screen: SCREEN_OVER, best: '' };
}
