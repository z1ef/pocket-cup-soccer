// Pocket Cup Soccer — everything the eye sees, drawn on one 2D canvas.
// The renderer reads the match state and nothing else; it never mutates it.

import { GOAL, MATCH_MS, PITCH, PITCH_BOTTOM, PITCH_CX, PITCH_CY, PITCH_RIGHT, VIEW } from './config.js';
import { makeRng, range } from './rng.js';

// The crowd is a fixed scatter of dots, seeded once so it never shimmers.
const CROWD = (() => {
  const rng = makeRng(20261208);
  const dots = [];
  for (let i = 0; i < 260; i++) {
    dots.push({
      x: range(rng, 20, VIEW.w - 20),
      y: range(rng, 8, 78),
      r: range(rng, 2.5, 5),
      c: ['#ffd23e', '#ff8a5c', '#7fd4ff', '#ff9ff3', '#b8ff9e', '#ffffff'][Math.floor(rng() * 6)],
      ph: range(rng, 0, Math.PI * 2),
    });
  }
  return dots;
})();

function mmss(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawStadium(ctx, state, nowMs) {
  // Night stands.
  const g = ctx.createLinearGradient(0, 0, 0, 90);
  g.addColorStop(0, '#0d1f33');
  g.addColorStop(1, '#12294a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.w, 90);
  // Floodlight glow.
  ctx.fillStyle = 'rgba(255, 244, 200, 0.08)';
  ctx.beginPath();
  ctx.ellipse(220, 40, 260, 46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(1060, 40, 260, 46, 0, 0, Math.PI * 2);
  ctx.fill();
  // The crowd, waving on goals.
  const wave = state.phase === 'goal' ? Math.sin(nowMs / 130) * 7 : 0;
  for (const d of CROWD) {
    const lift = state.phase === 'goal' ? Math.sin(d.ph + nowMs / 160) * 4 : 0;
    ctx.fillStyle = d.c;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(d.x, d.y + lift + wave * 0.4, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Stands edge.
  ctx.fillStyle = '#0a1826';
  ctx.fillRect(0, 84, VIEW.w, 6);
  // Apron below the pitch.
  ctx.fillStyle = '#0d1f33';
  ctx.fillRect(0, PITCH_BOTTOM + 6, VIEW.w, VIEW.h - PITCH_BOTTOM - 6);
}

function drawPitch(ctx) {
  // Mown stripes.
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e4f' : '#2a8f47';
    ctx.fillRect(PITCH.x + (PITCH.w / 10) * i, PITCH.y, PITCH.w / 10, PITCH.h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  // Boundary.
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  // Halfway line + centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(PITCH_CX, PITCH.y);
  ctx.lineTo(PITCH_CX, PITCH_BOTTOM);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH_CX, PITCH_CY, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(PITCH_CX, PITCH_CY, 5, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes and six-yard boxes.
  for (const left of [true, false]) {
    const x0 = left ? PITCH.x : PITCH_RIGHT;
    const dir = left ? 1 : -1;
    ctx.strokeRect(Math.min(x0, x0 + dir * 150), PITCH_CY - 150, 150, 300);
    ctx.strokeRect(Math.min(x0, x0 + dir * 62), PITCH_CY - 92, 62, 184);
    ctx.beginPath();
    ctx.arc(x0 + dir * 104, PITCH_CY, 4, 0, Math.PI * 2);
    ctx.fill();
    // Corner arcs.
    const cx = left ? PITCH.x : PITCH_RIGHT;
    for (const cy of [PITCH.y, PITCH_BOTTOM]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawGoal(ctx, left) {
  const x = left ? PITCH.x : PITCH_RIGHT;
  const dir = left ? -1 : 1;
  const top = PITCH_CY - GOAL.half;
  // Net pocket.
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(Math.min(x, x + dir * GOAL.depth), top, GOAL.depth, GOAL.mouth);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i++) {
    const nx = x + dir * (GOAL.depth * i) / 5;
    ctx.beginPath();
    ctx.moveTo(nx, top);
    ctx.lineTo(nx, top + GOAL.mouth);
    ctx.stroke();
  }
  for (let i = 1; i < 9; i++) {
    const ny = top + (GOAL.mouth * i) / 9;
    ctx.beginPath();
    ctx.moveTo(Math.min(x, x + dir * GOAL.depth), ny);
    ctx.lineTo(Math.max(x, x + dir * GOAL.depth), ny);
    ctx.stroke();
  }
  // Posts and bar.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(x + dir * GOAL.depth, top);
  ctx.lineTo(x + dir * GOAL.depth, top + GOAL.mouth);
  ctx.lineTo(x, top + GOAL.mouth);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, top, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, top + GOAL.mouth, 5, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlayer(ctx, state, p) {
  const team = state.teams[p.team];
  const isControlled = state.controlled === p && state.phase === 'play' && !state.demo;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 12, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Controlled-player ring.
  if (isControlled) {
    ctx.strokeStyle = '#ffd23e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 19, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Body.
  ctx.fillStyle = team.kit;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Facing tick.
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x + Math.cos(p.facing) * 13, p.y + Math.sin(p.facing) * 13);
  ctx.stroke();
  // Number.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, p.y + 0.5);
  // Keeper gloves.
  if (p.role === 'gk') {
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.arc(p.x - 10, p.y + 8, 3.5, 0, Math.PI * 2);
    ctx.arc(p.x + 10, p.y + 8, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Stamina bar while sprinting low.
  if (isControlled && p.stamina < 55) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(p.x - 16, p.y - 26, 32, 5);
    ctx.fillStyle = p.stamina < 25 ? '#ff5a5a' : '#ffd23e';
    ctx.fillRect(p.x - 15, p.y - 25, 30 * (p.stamina / 100), 3);
  }
}

function drawBall(ctx, state) {
  const b = state.ball;
  const scale = 1 - Math.min(0.45, b.z / 260);
  // Shadow shrinks as the ball rises.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + 8, 10 * scale + 2, 4 * scale + 1, 0, 0, Math.PI * 2);
  ctx.fill();
  const y = b.y - b.z;
  // Trail.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(b.x - b.vx * 0.03, y - b.vy * 0.03);
  ctx.lineTo(b.x, y);
  ctx.stroke();
  // Ball.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(b.x, y, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Pentagon dot, spun by the roll.
  const a = b.spin;
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(b.x + Math.cos(a) * 4, y + Math.sin(a) * 4, 2.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawScoreboard(ctx, state) {
  const fox = state.teams[0];
  const wolf = state.teams[1];
  const total = state.stats.possMs[0] + state.stats.possMs[1];
  const foxShare = total > 0 ? state.stats.possMs[0] / total : 0.5;
  ctx.fillStyle = 'rgba(6, 18, 32, 0.82)';
  roundRect(ctx, 390, 10, 500, 56, 10);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fox.kit;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('FOX', 440, 30);
  ctx.fillStyle = wolf.kit;
  ctx.fillText('WOL', 840, 30);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`${state.score[0]}  –  ${state.score[1]}`, 640, 30);
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 18px system-ui, sans-serif';
  const clockText = state.phase === 'fulltime' ? 'FULL TIME' : mmss(state.clock);
  ctx.fillText(clockText, 640, 54);
  // Possession bar.
  ctx.fillStyle = fox.kit;
  ctx.fillRect(470, 60, 340 * foxShare, 4);
  ctx.fillStyle = wolf.kit;
  ctx.fillRect(470 + 340 * foxShare, 60, 340 * (1 - foxShare), 4);
  // Mute state.
  if (state.muted) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '14px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('MUTED (M)', 1270, 24);
  }
}

function drawConfetti(ctx, state) {
  for (const c of state.confetti) {
    ctx.fillStyle = c.color;
    ctx.globalAlpha = Math.min(1, c.life / 500);
    ctx.fillRect(c.x - c.size / 2, c.y - c.size / 2, c.size, c.size * 0.6);
  }
  ctx.globalAlpha = 1;
}

function overlayText(ctx, lines, y0) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let y = y0;
  for (const line of lines) {
    ctx.font = line.font;
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, VIEW.w / 2, y);
    y += line.gap;
  }
}

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(4, 12, 24, 0.62)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  overlayText(ctx, [
    { text: 'POCKET CUP SOCCER', font: 'bold 64px system-ui, sans-serif', color: '#ffd23e', gap: 76 },
    { text: 'Crimson Foxes  vs  Azure Wolves  ·  5-a-side  ·  2:00', font: '20px system-ui, sans-serif', color: '#ffffff', gap: 44 },
    { text: 'Press Enter or click to kick off', font: 'bold 26px system-ui, sans-serif', color: '#7CFC98', gap: 58 },
    { text: 'Move WASD / arrows · Pass Space / click · Hold K to charge a shot · X lunge tackle', font: '17px system-ui, sans-serif', color: '#cfe3ff', gap: 26 },
    { text: 'Shift sprint · P pause · M mute · R restart', font: '17px system-ui, sans-serif', color: '#cfe3ff', gap: 26 },
  ], 300);
}

function drawCountdown(ctx, state) {
  const n = 3 - Math.floor(state.phaseT / 1000);
  ctx.fillStyle = 'rgba(4, 12, 24, 0.35)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 120px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.max(1, n)), VIEW.w / 2, VIEW.h / 2 - 40);
  ctx.fillStyle = '#ffffff';
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText('Foxes kick off — first to the final whistle wins the Cup', VIEW.w / 2, VIEW.h / 2 + 60);
}

function drawGoalBanner(ctx, state) {
  const team = state.teams[state.goalTeam];
  ctx.fillStyle = 'rgba(4, 12, 24, 0.30)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 96px system-ui, sans-serif';
  ctx.fillText('GOAL!', VIEW.w / 2, 330);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`${team.name}  ${state.score[0]} – ${state.score[1]}`, VIEW.w / 2, 420);
}

function drawFulltime(ctx, state) {
  ctx.fillStyle = 'rgba(4, 12, 24, 0.72)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const winner = state.score[0] === state.score[1] ? null : state.score[0] > state.score[1] ? 0 : 1;
  const lines = [
    { text: 'FULL TIME', font: 'bold 56px system-ui, sans-serif', color: '#ffd23e', gap: 66 },
    {
      text: winner === null ? `Draw  ${state.score[0]} – ${state.score[1]}` : `${state.teams[winner].name} win the Cup  ${state.score[0]} – ${state.score[1]}`,
      font: 'bold 28px system-ui, sans-serif', color: '#ffffff', gap: 52,
    },
    { text: `Shots  ${state.stats.shots[0]} – ${state.stats.shots[1]}    On target  ${state.stats.onTarget[0]} – ${state.stats.onTarget[1]}`, font: '20px system-ui, sans-serif', color: '#cfe3ff', gap: 30 },
    { text: `Passes  ${state.stats.passes[0]} – ${state.stats.passes[1]}    Possession  ${possShare(state, 0)}% – ${possShare(state, 1)}%`, font: '20px system-ui, sans-serif', color: '#cfe3ff', gap: 44 },
    { text: 'Press R to play again', font: 'bold 22px system-ui, sans-serif', color: '#7CFC98', gap: 30 },
  ];
  overlayText(ctx, lines, 300);
}

function possShare(state, team) {
  const total = state.stats.possMs[0] + state.stats.possMs[1];
  if (total <= 0) return 50;
  return Math.round((state.stats.possMs[team] / total) * 100);
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(4, 12, 24, 0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PAUSED', VIEW.w / 2, VIEW.h / 2 - 10);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Press P to resume', VIEW.w / 2, VIEW.h / 2 + 44);
}

function drawShotCharge(ctx, state) {
  if (state.phase !== 'play' || state.shotCharge <= 0.01) return;
  const p = state.controlled;
  if (!p) return;
  const w = 54;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(p.x - w / 2, p.y - 34, w, 7);
  ctx.fillStyle = state.shotCharge > 0.85 ? '#ff5a5a' : '#ffd23e';
  ctx.fillRect(p.x - w / 2 + 1, p.y - 33, (w - 2) * state.shotCharge, 5);
}

export function render(ctx, state, nowMs) {
  ctx.clearRect(0, 0, VIEW.w, VIEW.h);
  drawStadium(ctx, state, nowMs);
  drawPitch(ctx);
  drawGoal(ctx, true);
  drawGoal(ctx, false);
  // Players, far side first is unnecessary in top-down; draw Wolves then Foxes.
  for (const team of [state.teams[1], state.teams[0]]) {
    for (const p of team.players) drawPlayer(ctx, state, p);
  }
  drawBall(ctx, state);
  drawConfetti(ctx, state);
  drawScoreboard(ctx, state);
  drawShotCharge(ctx, state);
  if (state.phase === 'title') drawTitle(ctx, state);
  else if (state.phase === 'countdown') drawCountdown(ctx, state);
  else if (state.phase === 'goal') drawGoalBanner(ctx, state);
  else if (state.phase === 'fulltime') drawFulltime(ctx, state);
  if (state.paused && state.phase === 'play') drawPaused(ctx);
}
