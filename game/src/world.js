// The match rules and state, with no drawing and no browser in it: the ten players, the
// ball, stamina, passing and shooting, pressing and steals, goals, kick-offs, the 2:00 clock
// and full time. step() advances one fixed step and returns what happened as bit flags, so
// the caller can react (sound, banner, screen) without the world knowing about screens.
// Orders arrive per player as {mx, my, kick, sprint}; ai.js builds them, main.js feeds the
// human player's orders in for the controlled red shirt.
import { AI, BALL, CELEBRATE_SECONDS, FIELD, MATCH_SECONDS, PLAYER, STAMINA, STEP, TEAM_BLUE, TEAM_RED, TEAMS } from './config.js';

export const EVENT_KICK = 1;
export const EVENT_GOAL_RED = 2;
export const EVENT_GOAL_BLUE = 4;
export const EVENT_FULLTIME = 8;
export const EVENT_STEAL = 16;

const ROLE_GK = 0;
const ROLE_DF = 1;
const ROLE_FW = 2;
const ROLES = [ROLE_GK, ROLE_DF, ROLE_DF, ROLE_FW, ROLE_FW];
const NUMBERS = [1, 4, 5, 9, 10];

const PITCH_CX = (FIELD.left + FIELD.right) / 2;
const PITCH_CY = (FIELD.top + FIELD.bottom) / 2;
const PITCH_W = FIELD.right - FIELD.left;
const PITCH_H = FIELD.bottom - FIELD.top;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function length(x, y) {
  return Math.hypot(x, y);
}

/** Home spot of a shirt: goalkeeper by his own goal, defenders up the pitch, forwards high. */
export function homePosition(team, slot) {
  const ownGoalX = team === TEAM_RED ? FIELD.left : FIELD.right;
  const direction = team === TEAM_RED ? 1 : -1;
  const role = ROLES[slot];
  if (role === ROLE_GK) return { x: ownGoalX + direction * 34, y: PITCH_CY };
  if (role === ROLE_DF) {
    return { x: ownGoalX + direction * PITCH_W * 0.24, y: PITCH_CY + (slot === 1 ? -118 : 118) };
  }
  return { x: ownGoalX + direction * PITCH_W * 0.48, y: PITCH_CY + (slot === 3 ? -84 : 84) };
}

/** The x of the goal a team attacks. */
export function attackedGoalX(team) {
  return team === TEAM_RED ? FIELD.right : FIELD.left;
}

/** Distance from a player to the goal he attacks, in pitch units. */
export function distanceToGoal(player) {
  return length(attackedGoalX(player.team) - player.x, PITCH_CY - player.y);
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let slot = 0; slot < 5; slot += 1) {
      const home = homePosition(team, slot);
      players.push({
        team, slot, role: ROLES[slot], number: NUMBERS[slot],
        x: home.x, y: home.y, vx: 0, vy: 0, fx: team === TEAM_RED ? 1 : -1, fy: 0,
        stamina: STAMINA.max, sprinting: false, kickCooldown: 0, pressTime: 0,
        homeX: home.x, homeY: home.y,
      });
    }
  }
  const ball = { x: PITCH_CX, y: PITCH_CY, vx: 0, vy: 0, owner: -1, freeTimer: 0, lastTouch: -1, speed: 0 };
  const state = {
    players, ball,
    score: [0, 0],
    timeLeft: MATCH_SECONDS,
    phase: 'kickoff',
    phaseTimer: 0.9,
    kickoffTeam: TEAM_RED,
    celebrateTeam: -1,
    crowdExcitement: 0.25,
    elapsed: 0,
    goals: [],
    shots: [0, 0],
    saves: 0,
  };

  function resetPositions(kickoffTeam) {
    for (const player of players) {
      player.x = player.homeX;
      player.y = player.homeY;
      player.vx = 0;
      player.vy = 0;
      player.fx = player.team === TEAM_RED ? 1 : -1;
      player.fy = 0;
      player.stamina = STAMINA.max;
      player.kickCooldown = 0;
      player.pressTime = 0;
    }
    ball.x = PITCH_CX;
    ball.y = PITCH_CY;
    ball.vx = 0;
    ball.vy = 0;
    ball.freeTimer = 0;
    // The kick-off team's number 9 starts with the ball at the centre spot.
    const taker = players[kickoffTeam * 5 + 3];
    taker.x = PITCH_CX - (kickoffTeam === TEAM_RED ? 26 : -26);
    taker.y = PITCH_CY;
    ball.owner = kickoffTeam * 5 + 3;
    ball.lastTouch = ball.owner;
    state.kickoffTeam = kickoffTeam;
  }

  function reset() {
    state.score = [0, 0];
    state.timeLeft = MATCH_SECONDS;
    state.goals = [];
    state.shots = [0, 0];
    state.saves = 0;
    state.crowdExcitement = 0.25;
    state.elapsed = 0;
    resetPositions(TEAM_RED);
    state.phase = 'kickoff';
    state.phaseTimer = 0.9;
    state.celebrateTeam = -1;
  }

  function goalMouthContains(y) {
    return Math.abs(y - PITCH_CY) < FIELD.goalHalfHeight;
  }

  /** The best team-mate to pass to: the one with the most space, furthest up the pitch. */
  function bestPassReceiver(owner) {
    let best = null;
    let bestScore = -Infinity;
    for (const mate of players) {
      if (mate.team !== owner.team || mate === owner) continue;
      const forward = (mate.x - owner.x) * (owner.team === TEAM_RED ? 1 : -1);
      let nearestOpponent = Infinity;
      for (const foe of players) {
        if (foe.team === owner.team) continue;
        nearestOpponent = Math.min(nearestOpponent, length(mate.x - foe.x, mate.y - foe.y));
      }
      const score = forward * 1.4 + nearestOpponent * 1.1 + (mate.role === ROLE_FW ? 40 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  /**
   * Release the ball from `owner`: a shot when close to the goal he attacks (aimed at a
   * corner, with a little error), otherwise a pass that leads the best receiver.
   */
  function kickBall(owner) {
    const goalX = attackedGoalX(owner.team);
    const dist = distanceToGoal(owner);
    const inRange = dist < AI.shootDistance;
    ball.owner = -1;
    ball.freeTimer = 0.08;
    ball.lastTouch = players.indexOf(owner);
    owner.kickCooldown = 0.35;
    if (inRange) {
      state.shots[owner.team] += 1;
      const corner = PITCH_CY + (random() < 0.5 ? -1 : 1) * (FIELD.goalHalfHeight - 8 - random() * 20);
      const dx = goalX - ball.x;
      const dy = corner - ball.y;
      const d = length(dx, dy) || 1;
      // Aim error grows with distance: a close shot is deadly, a long one often flies wide.
      const error = (random() - 0.5) * (0.22 + (dist / 620));
      const angle = Math.atan2(dy, dx) + error;
      const speed = BALL.shootSpeed * (0.9 + random() * 0.2);
      ball.vx = Math.cos(angle) * speed;
      ball.vy = Math.sin(angle) * speed;
      return 'shoot';
    }
    const receiver = bestPassReceiver(owner);
    if (!receiver) {
      ball.vx = owner.fx * BALL.passSpeed;
      ball.vy = owner.fy * BALL.passSpeed;
      return 'pass';
    }
    // Lead the receiver: aim where he will be, so a pass travels instead of stopping dead.
    const travel = length(receiver.x - ball.x, receiver.y - ball.y) / BALL.passSpeed;
    const tx = receiver.x + receiver.vx * travel;
    const ty = receiver.y + receiver.vy * travel;
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const d = length(dx, dy) || 1;
    ball.vx = (dx / d) * BALL.passSpeed;
    ball.vy = (dy / d) * BALL.passSpeed;
    return 'pass';
  }

  function movePlayer(player, order, dt) {
    const wantSprint = Boolean(order && order.sprint) && player.stamina > 1;
    const tired = player.stamina < STAMINA.tiredBelow;
    let topSpeed = wantSprint ? PLAYER.sprintSpeed : tired ? PLAYER.tiredSpeed : PLAYER.walkSpeed;
    if (player.role === 0 && wantSprint) topSpeed = 460; // the keeper's dive is quicker than a run
    if (ball.owner >= 0 && players[ball.owner] === player) topSpeed *= PLAYER.carrierSpeedFactor;
    player.sprinting = wantSprint && (order.mx !== 0 || order.my !== 0);
    const mx = order ? order.mx : 0;
    const my = order ? order.my : 0;
    const mag = length(mx, my);
    const nx = mag > 0 ? mx / mag : 0;
    const ny = mag > 0 ? my / mag : 0;
    player.vx += (nx * topSpeed - player.vx) * Math.min(1, (PLAYER.accel / topSpeed) * dt);
    player.vy += (ny * topSpeed - player.vy) * Math.min(1, (PLAYER.accel / topSpeed) * dt);
    player.x = clamp(player.x + player.vx * dt, FIELD.left + PLAYER.radius, FIELD.right - PLAYER.radius);
    player.y = clamp(player.y + player.vy * dt, FIELD.top + PLAYER.radius, FIELD.bottom - PLAYER.radius);
    if (mag > 0.05) {
      player.fx = nx;
      player.fy = ny;
    }
    if (player.sprinting) player.stamina = Math.max(0, player.stamina - STAMINA.sprintDrain * dt);
    else player.stamina = Math.min(STAMINA.max, player.stamina + STAMINA.recover * dt);
    if (player.kickCooldown > 0) player.kickCooldown -= dt;
  }

  /** A presser close to the ball carrier for long enough knocks the ball loose. */
  function applyPressing(dt) {
    if (ball.owner < 0) return;
    const owner = players[ball.owner];
    let pressed = false;
    for (const foe of players) {
      if (foe.team === owner.team) continue;
      if (length(foe.x - owner.x, foe.y - owner.y) < PLAYER.stealRadius + 6) {
        pressed = true;
        break;
      }
    }
    if (!pressed) {
      owner.pressTime = 0;
      return;
    }
    owner.pressTime += dt;
    if (owner.pressTime > 0.45) {
      owner.pressTime = 0;
      const angle = random() * Math.PI * 2;
      ball.owner = -1;
      ball.freeTimer = 0.08;
      ball.vx = Math.cos(angle) * 260;
      ball.vy = Math.sin(angle) * 260;
      state.lastSteal = true;
    }
  }

  function stepBall(dt) {
    if (ball.owner >= 0) {
      const owner = players[ball.owner];
      ball.x = owner.x + owner.fx * PLAYER.dribbleOffset;
      ball.y = owner.y + owner.fy * PLAYER.dribbleOffset;
      ball.vx = owner.vx;
      ball.vy = owner.vy;
      ball.speed = length(ball.vx, ball.vy);
      // A carrier who walks the ball over the line scores, same as a shot.
      if (ball.x < FIELD.left + BALL.radius && goalMouthContains(ball.y)) return EVENT_GOAL_BLUE;
      if (ball.x > FIELD.right - BALL.radius && goalMouthContains(ball.y)) return EVENT_GOAL_RED;
      return 0;
    }
    ball.freeTimer = Math.max(0, ball.freeTimer - dt);
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const friction = ball.speed > 500 ? BALL.shotFriction : BALL.friction;
    const damp = Math.exp(-friction * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    ball.speed = length(ball.vx, ball.vy);

    // Top and bottom boards always bounce the ball back in.
    if (ball.y < FIELD.top + BALL.radius) {
      ball.y = FIELD.top + BALL.radius;
      ball.vy = Math.abs(ball.vy) * BALL.wallBounce;
    } else if (ball.y > FIELD.bottom - BALL.radius) {
      ball.y = FIELD.bottom - BALL.radius;
      ball.vy = -Math.abs(ball.vy) * BALL.wallBounce;
    }
    // The goal lines bounce too, except inside the mouth: that is a goal.
    if (ball.x < FIELD.left + BALL.radius) {
      if (goalMouthContains(ball.y) && ball.vx < 0) return EVENT_GOAL_BLUE;
      ball.x = FIELD.left + BALL.radius;
      ball.vx = Math.abs(ball.vx) * BALL.wallBounce;
    } else if (ball.x > FIELD.right - BALL.radius) {
      if (goalMouthContains(ball.y) && ball.vx > 0) return EVENT_GOAL_RED;
      ball.x = FIELD.right - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * BALL.wallBounce;
    }

    // A loose ball is trapped by the first shirt close enough while it is slow enough.
    if (ball.freeTimer <= 0 && ball.speed < PLAYER.trapMaxBallSpeed) {
      let best = null;
      let bestDist = PLAYER.trapRadius;
      for (let index = 0; index < players.length; index += 1) {
        const player = players[index];
        const d = length(player.x - ball.x, player.y - ball.y);
        if (d < bestDist) {
          bestDist = d;
          best = index;
        }
      }
      if (best !== null) {
        ball.owner = best;
        ball.lastTouch = best;
        ball.vx = 0;
        ball.vy = 0;
      }
      return 0;
    }

    // A fast ball is blocked, not trapped: a shirt in its path deflects it, and the
    // goalkeeper catches anything he can reach. Without this every shot in range scores.
    if (ball.freeTimer <= 0 && ball.speed >= PLAYER.trapMaxBallSpeed) {
      for (let index = 0; index < players.length; index += 1) {
        const player = players[index];
        const d = length(player.x - ball.x, player.y - ball.y);
        if (d > (player.role === 0 ? 55 : 22)) continue;
        if (player.role === 0 && ball.speed < 950) {
          state.saves += 1;
          ball.owner = index;
          ball.lastTouch = index;
          ball.vx = 0;
          ball.vy = 0;
          return EVENT_STEAL;
        }
        const angle = Math.atan2(ball.vy, ball.vx) + (random() - 0.5) * 1.4;
        const speed = ball.speed * 0.45;
        ball.vx = Math.cos(angle) * speed;
        ball.vy = Math.sin(angle) * speed;
        ball.freeTimer = 0.25;
        return EVENT_STEAL;
      }
    }
    return 0;
  }

  function onGoal(scoringTeam, dt) {
    state.score[scoringTeam] += 1;
    state.goals.push({ team: scoringTeam, at: MATCH_SECONDS - state.timeLeft });
    state.celebrateTeam = scoringTeam;
    state.crowdExcitement = 1;
    state.phase = 'celebrate';
    state.phaseTimer = CELEBRATE_SECONDS;
    ball.owner = -1;
    ball.vx = 0;
    ball.vy = 0;
    ball.x = clamp(ball.x, FIELD.left, FIELD.right);
    ball.y = clamp(ball.y, FIELD.top, FIELD.bottom);
    return scoringTeam === TEAM_RED ? EVENT_GOAL_RED : EVENT_GOAL_BLUE;
  }

  /**
   * One fixed step. `orders` is ten entries, one per player in state.players order.
   * Returns bit flags (EVENT_*): a kick, a goal, a steal, or full time.
   */
  function step(dt, orders) {
    let events = 0;
    state.elapsed += dt;
    state.crowdExcitement = Math.max(0.25, state.crowdExcitement - dt * 0.12);

    if (state.phase === 'kickoff' || state.phase === 'celebrate') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        if (state.phase === 'celebrate') {
          // The team that conceded restarts from the centre spot.
          resetPositions(1 - state.celebrateTeam);
          state.phase = 'kickoff';
          state.phaseTimer = 0.9;
        } else {
          state.phase = 'play';
        }
      }
      // During a stoppage the players jog back to their spots; the ball stays put, and the
      // kick-off taker stays with it at the centre spot instead of jogging home.
      for (let index = 0; index < players.length; index += 1) {
        if (index === ball.owner) continue;
        const player = players[index];
        const dx = player.homeX - player.x;
        const dy = player.homeY - player.y;
        const d = length(dx, dy);
        if (d > 4) movePlayer(player, { mx: dx / d, my: dy / d, kick: false, sprint: false }, dt);
        else movePlayer(player, { mx: 0, my: 0, kick: false, sprint: false }, dt);
      }
      return events;
    }
    if (state.phase === 'fulltime') return events;

    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.phase = 'fulltime';
      return EVENT_FULLTIME;
    }

    for (let index = 0; index < players.length; index += 1) {
      movePlayer(players[index], orders ? orders[index] : null, dt);
    }

    // A kick only fires from the ball carrier, and only once per press.
    if (ball.owner >= 0) {
      const owner = players[ball.owner];
      const order = orders ? orders[ball.owner] : null;
      if (order && order.kick && owner.kickCooldown <= 0) {
        kickBall(owner);
        events |= EVENT_KICK;
      }
    }

    state.lastSteal = false;
    applyPressing(dt);
    if (state.lastSteal) events |= EVENT_STEAL;

    const goalEvent = stepBall(dt);
    if (goalEvent & EVENT_STEAL) events |= EVENT_STEAL;
    if (goalEvent & (EVENT_GOAL_RED | EVENT_GOAL_BLUE)) events |= onGoal(goalEvent & EVENT_GOAL_RED ? TEAM_RED : TEAM_BLUE, dt);
    return events;
  }

  /** The shirt on `team` nearest the ball (the auto-switch target for the human player). */
  function nearestToBall(team) {
    let best = -1;
    let bestDist = Infinity;
    for (let index = 0; index < players.length; index += 1) {
      const player = players[index];
      if (player.team !== team) continue;
      const d = length(player.x - ball.x, player.y - ball.y);
      if (d < bestDist) {
        bestDist = d;
        best = index;
      }
    }
    return best;
  }

  reset();
  return {
    state, reset, step, resetPositions,
    nearestToBall, distanceToGoal,
    teamName: (team) => TEAMS[team].name,
    teamShort: (team) => TEAMS[team].short,
  };
}
