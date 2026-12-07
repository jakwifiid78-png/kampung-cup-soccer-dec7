// The brains for both shirts: pressing, marking, supporting runs, the goalkeeper, and
// when to release the ball. The human player only steers one red shirt; every other shirt
// on both teams gets its orders here, and the screenshot autopilot uses this for all ten.
import { AI, FIELD, PLAYER, TEAM_BLUE, TEAM_RED } from './config.js';
import { attackedGoalX, distanceToGoal } from './world.js';

const PITCH_CX = (FIELD.left + FIELD.right) / 2;
const PITCH_CY = (FIELD.top + FIELD.bottom) / 2;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** A unit step toward (tx, ty) from (x, y), or still when already there. */
function toward(x, y, tx, ty) {
  const dx = tx - x;
  const dy = ty - y;
  const d = Math.hypot(dx, dy);
  if (d < 6) return { mx: 0, my: 0 };
  return { mx: dx / d, my: dy / d };
}

export function createAi(random) {
  let shootCooldown = [1.2, 1.2];

  function tickCooldowns(dt) {
    shootCooldown[0] = Math.max(0, shootCooldown[0] - dt);
    shootCooldown[1] = Math.max(0, shootCooldown[1] - dt);
  }

  /** Where the goalkeeper stands: on the line between his goal and the ball, tracking its height. */
  function goalkeeperOrder(player, state) {
    const ball = state.ball;
    const ownGoalX = player.team === TEAM_RED ? FIELD.left : FIELD.right;
    const direction = player.team === TEAM_RED ? 1 : -1;
    const ballThreat = dist(ball.x, ball.y, ownGoalX, PITCH_CY);
    const rush = ballThreat < 120 && ball.owner >= 0 && state.players[ball.owner].team !== player.team;
    // A free ball flying at his goal: dive for where it will cross his line.
    let diveY = null;
    if (ball.owner < 0 && ball.vx !== 0) {
      const towardGoal = (ownGoalX - ball.x) * ball.vx > 0;
      const timeToLine = (ownGoalX - ball.x) / ball.vx;
      if (towardGoal && timeToLine > 0 && timeToLine < 2.0 && Math.abs(ball.y + ball.vy * timeToLine - PITCH_CY) < FIELD.goalHalfHeight + 30) {
        diveY = ball.y + ball.vy * timeToLine;
      }
    }
    // Otherwise hold the angle: the point on the ball-to-goal-centre line a step off his
    // line, so a central shot runs straight into him and only a corner beats him.
    const guardX = ownGoalX + direction * (rush ? 64 : 26);
    const span = ownGoalX - ball.x;
    const t = span === 0 ? 1 : (guardX - ball.x) / span;
    const angleY = ball.y + clamp(t, 0, 1) * (PITCH_CY - ball.y);
    const guardY = clamp(angleY, PITCH_CY - 62, PITCH_CY + 62);
    const move = diveY !== null
      ? toward(player.x, player.y, guardX, clamp(diveY, PITCH_CY - 78, PITCH_CY + 78))
      : rush
        ? toward(player.x, player.y, ball.x, ball.y)
        : toward(player.x, player.y, guardX, guardY);
    return { ...move, kick: false, sprint: rush || diveY !== null };
  }

  /** The ball carrier's choice: shoot in range with a clear lane, pass when pressed, otherwise dribble at goal. */
  function carrierOrder(player, state, dt) {
    const team = player.team;
    // The keeper never dribbles: he distributes at once, up the pitch.
    if (player.role === 0) return { mx: 0, my: 0, kick: true, sprint: false };
    const goalX = attackedGoalX(team);
    const inRange = distanceToGoal(player) < AI.shootDistance;
    const pressed = player.pressTime > 0.22;
    // A shot through a shirt is a blocked shot: only pull the trigger with a clear lane
    // to the goal, so attacks have to shape a move instead of shooting on sight.
    let laneClear = true;
    for (const foe of state.players) {
      if (foe.team === team) continue;
      const along = ((foe.x - player.x) * (goalX - player.x) + (foe.y - player.y) * (PITCH_CY - player.y)) / Math.max(1, distanceToGoal(player));
      if (along > 30 && along < distanceToGoal(player)) {
        const closest = Math.abs((foe.x - player.x) * (PITCH_CY - player.y) - (foe.y - player.y) * (goalX - player.x)) / Math.max(1, distanceToGoal(player));
        if (closest < 55) {
          laneClear = false;
          break;
        }
      }
    }
    if (inRange && laneClear && shootCooldown[team] <= 0 && (distanceToGoal(player) < 110 || random() < dt * 3.0)) {
      shootCooldown[team] = AI.shootCooldown;
      return { mx: 0, my: 0, kick: true, sprint: false };
    }
    if (pressed && random() < 0.8) {
      return { mx: 0, my: 0, kick: true, sprint: false };
    }
    // Dribble toward goal, steering around the nearest opponent in the way.
    let tx = goalX;
    let ty = PITCH_CY + (player.y < PITCH_CY ? 40 : -40);
    for (const foe of state.players) {
      if (foe.team === team) continue;
      if (dist(foe.x, foe.y, player.x + player.fx * 60, player.y + player.fy * 60) < 46) {
        ty = player.y + (foe.y < player.y ? 90 : -90);
        break;
      }
    }
    const move = toward(player.x, player.y, tx, clamp(ty, FIELD.top + 30, FIELD.bottom - 30));
    return { ...move, kick: false, sprint: player.stamina > 45 && !pressed };
  }

  /** A team-mate without the ball: push into space ahead of the carrier, staying onside-ish. */
  function supportOrder(player, state) {
    const ball = state.ball;
    const forward = player.team === TEAM_RED ? 1 : -1;
    const lane = player.slot === 3 ? -1 : 1;
    const tx = clamp(ball.x + forward * (140 + player.slot * 36), FIELD.left + 40, FIELD.right - 40);
    const ty = clamp(PITCH_CY + lane * (120 + player.slot * 12), FIELD.top + 40, FIELD.bottom - 40);
    const move = toward(player.x, player.y, tx, ty);
    return { ...move, kick: false, sprint: false };
  }

  /** Without the ball: the two nearest shirts press, the rest fall back goal-side and mark. */
  function defendOrder(player, state, pressers) {
    const ball = state.ball;
    if (pressers.includes(player)) {
      // Cut the lane: stand goal-side of the carrier, not on his heels, so the dribble
      // runs into a shirt instead of outrunning one.
      const carrier = state.players[ball.owner];
      const forward = carrier.team === TEAM_RED ? 1 : -1;
      const move = toward(player.x, player.y, carrier.x - forward * 46, carrier.y);
      return { ...move, kick: false, sprint: dist(player.x, player.y, ball.x, ball.y) > 130 };
    }
    const ownGoalX = player.team === TEAM_RED ? FIELD.left : FIELD.right;
    const forward = player.team === TEAM_RED ? 1 : -1;
    const guardX = clamp(ball.x - forward * 150, FIELD.left + 40, FIELD.right - 40);
    const guardY = clamp(player.homeY * 0.4 + ball.y * 0.6, FIELD.top + 40, FIELD.bottom - 40);
    const move = toward(player.x, player.y, (guardX + ownGoalX) / 2, guardY);
    return { ...move, kick: false, sprint: false };
  }

  /** The two outfield shirts nearest the ball carrier do the pressing. */
  function pickPressers(state, team) {
    const ball = state.ball;
    const candidates = state.players
      .filter((p) => p.team === team && p.role !== 0)
      .map((p) => ({ player: p, d: dist(p.x, p.y, ball.x, ball.y) }))
      .sort((a, b) => a.d - b.d);
    return candidates.slice(0, 2).map((entry) => entry.player);
  }

  /**
   * Orders for one team's five shirts. `humanOrder` (the keyboard) replaces the AI for the
   * shirt at `humanIndex`; pass -1 for a fully automatic team (the blue shirt, screenshots).
   */
  function ordersForTeam(state, team, dt, humanIndex, humanOrder) {
    tickCooldowns(dt);
    const ball = state.ball;
    const orders = new Map();
    const weHaveIt = ball.owner >= 0 && state.players[ball.owner].team === team;
    const pressers = weHaveIt ? [] : pickPressers(state, team);
    for (const player of state.players) {
      if (player.team !== team) continue;
      if (player === state.players[humanIndex] && humanOrder) {
        orders.set(player, { ...humanOrder });
        continue;
      }
      if (player.role === 0) {
        orders.set(player, goalkeeperOrder(player, state));
        continue;
      }
      if (ball.owner < 0) {
        // Loose ball: the nearest shirt chases it, the rest hold their shape.
        const nearest = state.players
          .filter((p) => p.team === team && p.role !== 0)
          .reduce((best, p) => (dist(p.x, p.y, ball.x, ball.y) < dist(best.x, best.y, ball.x, ball.y) ? p : best));
        if (player === nearest) {
          const move = toward(player.x, player.y, ball.x, ball.y);
          orders.set(player, { ...move, kick: false, sprint: dist(player.x, player.y, ball.x, ball.y) > 160 });
        } else {
          orders.set(player, supportOrder(player, state));
        }
        continue;
      }
      if (weHaveIt && player === state.players[ball.owner]) {
        orders.set(player, carrierOrder(player, state, dt));
      } else if (weHaveIt) {
        orders.set(player, supportOrder(player, state));
      } else {
        orders.set(player, defendOrder(player, state, pressers));
      }
    }
    return orders;
  }

  /**
   * All ten orders for one step: the human steers `humanIndex` (a red shirt, or -1 for none)
   * and the AI steers everyone else.
   */
  function ordersForMatch(state, dt, humanIndex, humanOrder) {
    const red = ordersForTeam(state, TEAM_RED, dt, humanIndex, humanOrder);
    const blue = ordersForTeam(state, TEAM_BLUE, dt, -1, null);
    const all = new Array(state.players.length).fill(null);
    for (let index = 0; index < state.players.length; index += 1) {
      const player = state.players[index];
      all[index] = player.team === TEAM_RED ? red.get(player) : blue.get(player);
    }
    return all;
  }

  return { ordersForTeam, ordersForMatch };
}
