// A tiny seeded random source, so a ?seed=N run (and every screenshot) replays the same
// bounces, crowd and AI jitter. The game itself uses Math.random through this same shape.

export function createRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function random() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** A random pick from an array, using the seeded source. */
export function pickRandom(random, list) {
  return list[Math.floor(random() * list.length)];
}
