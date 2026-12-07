// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// Kampung Cup is street soccer: 5-a-side, two 2-minute halves compressed into one 2:00 match.

export const FIELD = {
  width: 1280,
  height: 720,
  // The pitch itself, inside the stands and the scoreboard bar.
  left: 56,
  right: 1224,
  top: 104,
  bottom: 676,
  goalHalfHeight: 78,
  goalDepth: 30,
};

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** One 2:00 match, in seconds. The clock only runs while the ball is live. */
export const MATCH_SECONDS = 120;

/** Seconds the GOOOL! banner holds the game after a goal, before the next kick-off. */
export const CELEBRATE_SECONDS = 2.6;

export const TEAM_RED = 0;
export const TEAM_BLUE = 1;

export const TEAMS = [
  { name: 'Kampung Merah', short: 'MERAH', shirt: '#e23b3b', trim: '#ffffff', shorts: '#7f1d1d', skin: '#f2c48d' },
  { name: 'Biru Pesisir', short: 'PESISIR', shirt: '#2f6fe0', trim: '#ffffff', shorts: '#12275e', skin: '#8d5a2b' },
];

export const PLAYER = {
  radius: 15,
  walkSpeed: 235,
  sprintSpeed: 325,
  tiredSpeed: 185,
  /** A shirt with the ball at his feet runs slower than one chasing without it. */
  carrierSpeedFactor: 0.78,
  accel: 2100,
  dribbleOffset: 20,
  trapRadius: 24,
  trapMaxBallSpeed: 430,
  stealRadius: 24,
};

export const BALL = {
  radius: 9,
  friction: 0.55,
  shotFriction: 0.22,
  maxSpeed: 980,
  passSpeed: 560,
  shootSpeed: 760,
  wallBounce: 0.62,
};

export const STAMINA = {
  max: 100,
  sprintDrain: 26,
  recover: 11,
  tiredBelow: 22,
};

export const AI = {
  pressRadius: 260,
  shootDistance: 270,
  shootCooldown: 2.5,
  passWhenPressedWithin: 70,
  reactionJitter: 0.35,
};

export const PALETTE = {
  backdrop: '#0c2417',
  standTop: '#12351f',
  standBottom: '#0f2c1a',
  grassA: '#2fae4e',
  grassB: '#2a9c46',
  line: '#f4fbf4',
  goalNet: '#e8f3e8',
  goalPost: '#ffffff',
  ball: '#ffffff',
  ballMark: '#222222',
  hud: '#0d1f14',
  hudText: '#f2f7f2',
  gold: '#ffd23f',
  muted: '#b9d6bf',
  panel: '#10291a',
  panelEdge: '#2fae4e',
  red: '#e23b3b',
  blue: '#2f6fe0',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'kampung-cup.best';
