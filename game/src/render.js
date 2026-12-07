// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. Flat colours, canvas text for the HUD
// and the panels, a dotted crowd that jumps when a goal goes in, and a GOOOL! banner.
import { BALL, FIELD, FONT, PALETTE, STAMINA, TEAMS } from './config.js';
import { TEAM_BLUE, TEAM_RED } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** The on-canvas buttons, in logical 1280x720 coordinates (main.js hit-tests clicks here). */
export const TITLE_BUTTON = { x: 490, y: 560, width: 300, height: 64 };
export const OVER_BUTTON = { x: 490, y: 540, width: 300, height: 64 };

const PITCH_CX = (FIELD.left + FIELD.right) / 2;
const PITCH_CY = (FIELD.top + FIELD.bottom) / 2;
const HUD_HEIGHT = 56;
const STAND_TOP = 92;

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const clockLabel = cachedLabel('');
  const scoreLabel = cachedLabel('');
  const fonts = new Map();

  // The crowd: one fixed scatter of dots per stand, each with its own colour and phase, so
  // the stands read as people and can jump together when the excitement rises.
  const crowd = [];
  const crowdColours = ['#ffd23f', '#ff8a5c', '#7fd4ff', '#ff6b9d', '#c9f2c9', '#f2f2f2', '#ffb84d'];
  for (let row = 0; row < 2; row += 1) {
    const yBase = row === 0 ? STAND_TOP - 26 : FIELD.bottom + 18;
    for (let index = 0; index < 260; index += 1) {
      crowd.push({
        x: 40 + Math.random() * 1200,
        y: yBase + Math.random() * 16,
        colour: crowdColours[Math.floor(Math.random() * crowdColours.length)],
        phase: Math.random() * Math.PI * 2,
        size: 2.4 + Math.random() * 2.2,
      });
    }
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight = 400) {
    const key = `${size}:${weight}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawStands(state, now) {
    const excitement = state.crowdExcitement;
    context.fillStyle = PALETTE.standTop;
    context.fillRect(0, HUD_HEIGHT, FIELD.width, STAND_TOP - HUD_HEIGHT);
    context.fillStyle = PALETTE.standBottom;
    context.fillRect(0, FIELD.bottom + 4, FIELD.width, FIELD.height - FIELD.bottom - 4);
    for (const person of crowd) {
      const jump = excitement > 0.6 ? Math.abs(Math.sin(now / 130 + person.phase)) * 9 * excitement : 0;
      context.fillStyle = person.colour;
      context.beginPath();
      context.arc(person.x, person.y - jump, person.size, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPitch() {
    // Mowing stripes, then the white markings: boundary, halfway line, centre circle and
    // spot, penalty boxes, corner arcs, and the two goals with their nets.
    for (let stripe = 0; stripe < 10; stripe += 1) {
      context.fillStyle = stripe % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(FIELD.left + (stripe * (FIELD.right - FIELD.left)) / 10, FIELD.top, (FIELD.right - FIELD.left) / 10, FIELD.bottom - FIELD.top);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(FIELD.left, FIELD.top, FIELD.right - FIELD.left, FIELD.bottom - FIELD.top);
    context.beginPath();
    context.moveTo(PITCH_CX, FIELD.top);
    context.lineTo(PITCH_CX, FIELD.bottom);
    context.stroke();
    context.beginPath();
    context.arc(PITCH_CX, PITCH_CY, 74, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH_CX, PITCH_CY, 5, 0, Math.PI * 2);
    context.fill();
    for (const side of [0, 1]) {
      const edge = side === 0 ? FIELD.left : FIELD.right;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(Math.min(edge, edge + dir * 150), PITCH_CY - 150, 150, 300);
      context.strokeRect(Math.min(edge, edge + dir * 62), PITCH_CY - 96, 62, 192);
      context.beginPath();
      context.arc(edge, PITCH_CY - 150, 12, side === 0 ? 0 : Math.PI / 2, side === 0 ? Math.PI / 2 : Math.PI);
      context.stroke();
      context.beginPath();
      context.arc(edge, PITCH_CY + 150, 12, side === 0 ? -Math.PI / 2 : Math.PI, side === 0 ? 0 : Math.PI * 1.5);
      context.stroke();
    }
    for (const side of [0, 1]) {
      const edge = side === 0 ? FIELD.left : FIELD.right;
      const dir = side === 0 ? -1 : 1;
      const gx = edge + dir * FIELD.goalDepth;
      context.fillStyle = PALETTE.goalNet;
      context.fillRect(Math.min(edge, gx), PITCH_CY - FIELD.goalHalfHeight, FIELD.goalDepth, FIELD.goalHalfHeight * 2);
      context.strokeStyle = PALETTE.line;
      context.lineWidth = 1;
      for (let line = 1; line < 5; line += 1) {
        context.beginPath();
        context.moveTo(Math.min(edge, gx) + (line * FIELD.goalDepth) / 5, PITCH_CY - FIELD.goalHalfHeight);
        context.lineTo(Math.min(edge, gx) + (line * FIELD.goalDepth) / 5, PITCH_CY + FIELD.goalHalfHeight);
        context.stroke();
      }
      for (let line = 1; line < 7; line += 1) {
        context.beginPath();
        context.moveTo(Math.min(edge, gx), PITCH_CY - FIELD.goalHalfHeight + (line * FIELD.goalHalfHeight * 2) / 7);
        context.lineTo(Math.max(edge, gx), PITCH_CY - FIELD.goalHalfHeight + (line * FIELD.goalHalfHeight * 2) / 7);
        context.stroke();
      }
      context.fillStyle = PALETTE.goalPost;
      context.fillRect(edge - 3, PITCH_CY - FIELD.goalHalfHeight - 4, 6, 8);
      context.fillRect(edge - 3, PITCH_CY + FIELD.goalHalfHeight - 4, 6, 8);
    }
  }

  function drawPlayers(state, controlledIndex) {
    for (let index = 0; index < state.players.length; index += 1) {
      const player = state.players[index];
      const team = TEAMS[player.team];
      const isControlled = index === controlledIndex;
      // Shadow, then the shirt, the trim ring and the shirt number.
      context.fillStyle = 'rgba(0,0,0,0.25)';
      context.beginPath();
      context.ellipse(player.x + 3, player.y + 12, 15, 6, 0, 0, Math.PI * 2);
      context.fill();
      if (isControlled) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(player.x, player.y, 22, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.moveTo(player.x, player.y - 34);
        context.lineTo(player.x - 7, player.y - 44);
        context.lineTo(player.x + 7, player.y - 44);
        context.closePath();
        context.fill();
      }
      const shirt = player.role === 0 ? PALETTE.gold : team.shirt;
      context.fillStyle = shirt;
      context.beginPath();
      context.arc(player.x, player.y, 15, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = team.trim;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(player.x, player.y, 15, 0, Math.PI * 2);
      context.stroke();
      text(String(player.number), player.x, player.y + 5, 14, '#ffffff', 'center', 700);
      if (isControlled) {
        // Stamina bar under the controlled shirt: green while fresh, red when blown.
        const width = 44;
        const ratio = player.stamina / STAMINA.max;
        context.fillStyle = 'rgba(0,0,0,0.45)';
        context.fillRect(player.x - width / 2, player.y + 24, width, 6);
        context.fillStyle = ratio > 0.5 ? '#7dff8a' : ratio > 0.22 ? '#ffd23f' : '#ff5c5c';
        context.fillRect(player.x - width / 2, player.y + 24, width * ratio, 6);
      }
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    // A speed trail so the ball still reads when a shot flies.
    if (ball.speed > 480) {
      const steps = 3;
      for (let step = 1; step <= steps; step += 1) {
        const alpha = 0.28 - step * 0.07;
        context.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
        context.beginPath();
        context.arc(ball.x - (ball.vx / ball.speed) * step * 16, ball.y - (ball.vy / ball.speed) * step * 16, BALL.radius - step, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.ellipse(ball.x + 2, ball.y + 8, 9, 4, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, ball.y, BALL.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = PALETTE.ballMark;
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(ball.x, ball.y, BALL.radius - 1.5, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.ballMark;
    context.beginPath();
    context.arc(ball.x - 2, ball.y - 2, 2.4, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(ball.x + 3.5, ball.y + 3, 1.8, 0, Math.PI * 2);
    context.fill();
  }

  function formatClock(secondsLeft) {
    const total = Math.max(0, Math.ceil(secondsLeft));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  function drawHud(state) {
    context.fillStyle = PALETTE.hud;
    context.fillRect(0, 0, FIELD.width, HUD_HEIGHT);
    context.fillStyle = TEAMS[TEAM_RED].shirt;
    context.fillRect(0, HUD_HEIGHT - 5, FIELD.width / 2, 5);
    context.fillStyle = TEAMS[TEAM_BLUE].shirt;
    context.fillRect(FIELD.width / 2, HUD_HEIGHT - 5, FIELD.width / 2, 5);
    text('KAMPUNG MERAH', 24, 36, 24, PALETTE.hudText, 'left', 700);
    text(String(state.score[TEAM_RED]), 268, 38, 32, PALETTE.gold, 'left', 800);
    text(':', 316, 38, 32, PALETTE.hudText, 'left', 800);
    text(String(state.score[TEAM_BLUE]), 336, 38, 32, PALETTE.gold, 'left', 800);
    text('BIRU PESISIR', 392, 36, 24, PALETTE.hudText, 'left', 700);
    text(clockLabel(formatClock(state.timeLeft)), FIELD.width / 2, 38, 32, PALETTE.hudText, 'center', 800);
    text('KAMPUNG CUP', FIELD.width - 24, 36, 20, PALETTE.muted, 'right', 700);
  }

  function drawGoalBanner(state) {
    if (state.phase !== 'celebrate') return;
    const team = TEAMS[state.celebrateTeam];
    const progress = 1 - state.phaseTimer / 2.6;
    const pop = progress < 0.18 ? 0.6 + (progress / 0.18) * 0.4 : 1;
    const size = Math.round(92 * pop);
    context.save();
    context.translate(FIELD.width / 2, 300);
    context.rotate((Math.random() - 0.5) * 0.02);
    text('GOOOL!', 0, 0, size, team.shirt, 'center', 900);
    context.restore();
    text(`${team.name} mencetak gol!  ${state.score[TEAM_RED]} - ${state.score[TEAM_BLUE]}`, FIELD.width / 2, 352, 28, '#ffffff', 'center', 700);
  }

  function drawButton(button, label) {
    context.fillStyle = PALETTE.gold;
    context.fillRect(button.x, button.y, button.width, button.height);
    context.fillStyle = '#20242a';
    text(label, button.x + button.width / 2, button.y + 42, 28, '#20242a', 'center', 800);
  }

  function drawPanel(title, lines, button, buttonLabel, yShift = 0) {
    const width = 680;
    const height = 150 + lines.length * 34 + (button ? 110 : 40);
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2 + yShift;
    context.fillStyle = 'rgba(6,18,11,0.45)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 3;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 78, 52, PALETTE.hudText, 'center', 900);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 128 + index * 34, 22, PALETTE.muted, 'center');
    }
    if (button) drawButton(button, buttonLabel);
  }

  /** Paint one frame: stands, pitch, players, ball, HUD, then the screen's panel or banner. */
  function draw(state, screen, best, controlledIndex, now) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands(state, now);
    drawPitch();
    drawPlayers(state, screen === SCREEN_PLAY ? controlledIndex : -1);
    drawBall(state);
    drawHud(state);
    if (screen === SCREEN_PLAY) {
      drawGoalBanner(state);
      context.fillStyle = 'rgba(6,18,11,0.55)';
      context.fillRect(0, FIELD.height - 26, FIELD.width, 26);
      text('WASD / Panah gerak  •  Spasi umpan / tembak  •  Shift sprint  •  P jeda', FIELD.width / 2, FIELD.height - 8, 15, PALETTE.muted, 'center');
      return;
    }
    if (screen === SCREEN_TITLE) {
      drawPanel('KAMPUNG CUP', [
        'Street soccer 5 lawan 5: Kampung Merah vs Biru Pesisir.',
        'Rebut bola, umpan ke ruang kosong, tembak saat dekat gawang.',
        'Sprint menguras stamina — istirahatkan kakimu sebelum menyerang.',
        best ? scoreLabel(`Skor terbaikmu: ${best}`) : 'Pertandingan 2:00 — siapa paling banyak gol, dia juara kampung.',
      ], TITLE_BUTTON, 'MULAI MAIN', -80);
      return;
    }
    if (screen === SCREEN_PAUSED) {
      drawPanel('JEDA', ['Bola menunggu. Penonton belum pulang.'], null, '');
      return;
    }
    if (screen === SCREEN_OVER) {
      const winner = state.score[TEAM_RED] === state.score[TEAM_BLUE]
        ? 'Imbang! Kampung tetap bersorak untuk dua tim.'
        : `${TEAMS[state.score[TEAM_RED] > state.score[TEAM_BLUE] ? TEAM_RED : TEAM_BLUE].name} juara Kampung Cup!`;
      drawPanel('FULL TIME', [
        `${TEAMS[TEAM_RED].name}  ${state.score[TEAM_RED]}  -  ${state.score[TEAM_BLUE]}  ${TEAMS[TEAM_BLUE].name}`,
        winner,
        best ? scoreLabel(`Skor terbaikmu: ${best}`) : '',
      ], OVER_BUTTON, 'MAIN LAGI');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return {
    draw,
    /** Convert a canvas CSS-pixel point to logical 1280x720 coordinates. */
    toLogical(cssX, cssY) {
      const ratio = window.devicePixelRatio || 1;
      return { x: (cssX * ratio - view.x) / view.scale, y: (cssY * ratio - view.y) / view.scale };
    },
  };
}
