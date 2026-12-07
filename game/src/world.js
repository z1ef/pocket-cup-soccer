// Pocket Cup Soccer — the match itself: state machine (title, countdown,
// play, goal, fulltime, paused), kickoffs, goals, stats, confetti and the
// human-control handoff. Pure logic, no DOM: the Node headless test imports
// this module directly.

import { COUNTDOWN_MS, FORMATION, GOAL, GOAL_CELEBRATION_MS, MATCH_MS, NUMBERS, PITCH, PITCH_BOTTOM, PITCH_CX, PITCH_CY, PITCH_RIGHT, TEAM } from './config.js';
import { clamp, dist, makeRng, range } from './rng.js';
import { aiTick, keeperTick } from './ai.js';
import { makeBall, makePlayer, passTo, runToward, shootAtGoal, stepBall, stepPlayer, trapBall, trapCandidate, trySteal } from './physics.js';

export const PHASES = ['title', 'countdown', 'play', 'goal', 'fulltime'];

export function createMatch(seed = 1, opts = {}) {
  const rng = makeRng(seed);
  const teams = TEAM.map((t, ti) => {
    const players = FORMATION.map((f, i) => {
      const x = ti === 0 ? f.x : PITCH_RIGHT - (f.x - PITCH.x);
      const p = makePlayer(ti, i, x, f.y, f.role, NUMBERS[i]);
      p.teamObj = t;
      return p;
    });
    return { ...t, players, lastPassAt: -1e9 };
  });
  const state = {
    seed,
    rng,
    now: 0, // sim ms, advances only while the match runs
    clock: MATCH_MS, // ms left on the match clock
    phase: 'title',
    phaseT: 0, // ms spent in the current phase
    paused: false,
    demo: true, // title screen runs an AI-vs-AI attract match
    humanTeam: 0,
    score: [0, 0],
    teams,
    ball: makeBall(),
    stats: {
      shots: [0, 0],
      onTarget: [0, 0],
      passes: [0, 0],
      possMs: [0, 0],
      goals: [0, 0],
    },
    events: [], // { at, team, score } per goal, in order
    confetti: [], // { x, y, vx, vy, color, life }
    goalTeam: -1,
    kickoffTeam: 0,
    controlled: null, // the human's player, re-picked as play develops
    shotCharge: 0,
    muted: false,
    selftest: false,
    botHuman: false, // a bot plays the human's role (self-test, demos)
    ...opts,
  };
  resetKickoff(state, 0);
  state.controlled = pickControlled(state);
  return state;
}

// Put everyone back on their half for a kickoff, ball dead centre.
export function resetKickoff(state, teamWithBall) {
  const ball = state.ball;
  ball.x = PITCH_CX;
  ball.y = PITCH_CY;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.owner = null;
  ball.lastTouch = teamWithBall;
  ball.passFrom = null;
  ball.passTo = null;
  ball.shotBy = null;
  for (const team of state.teams) {
    for (const p of team.players) {
      p.x = p.home.x;
      p.y = p.home.y;
      p.vx = 0;
      p.vy = 0;
      p.stamina = 100;
      p.dive = null;
      p.diveCommit = null;
      p.target = null;
      p.decisionAt = 0;
      p.holdSince = 0;
      p.lungeUntil = 0;
    }
  }
  // The kickoff taker stands on the ball.
  const taker = state.teams[teamWithBall].players[4];
  taker.x = PITCH_CX - (teamWithBall === 0 ? 24 : -24);
  taker.y = PITCH_CY;
  // The other team's forward must stay outside the centre circle — and
  // off the taker's direct lane, or they meet the kickoff head-on and
  // strip it before the taker has taken a touch.
  const oppFw = state.teams[1 - teamWithBall].players[4];
  oppFw.x = PITCH_CX + (teamWithBall === 0 ? 150 : -150);
  oppFw.y = PITCH_CY - 130;
  state.kickoffTeam = teamWithBall;
}

// The human controls the Fox outfielder nearest the ball.
export function pickControlled(state) {
  const foxes = state.teams[0].players.filter((p) => p.role !== 'gk');
  let best = foxes[0];
  let bestD = Infinity;
  for (const p of foxes) {
    const d = dist(p.x, p.y, state.ball.x, state.ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function spawnConfetti(state, x, y) {
  const colors = ['#ffd23e', '#ff5a5a', '#4fc3ff', '#7CFC98', '#ff9ff3', '#ffffff'];
  for (let i = 0; i < 130; i++) {
    state.confetti.push({
      x,
      y,
      vx: range(state.rng, -260, 260),
      vy: range(state.rng, -420, -60),
      color: colors[Math.floor(state.rng() * colors.length)],
      life: range(state.rng, 900, 1700),
      size: range(state.rng, 4, 8),
    });
  }
}

function onGoal(state, scoringTeam) {
  state.score[scoringTeam]++;
  state.stats.goals[scoringTeam]++;
  state.events.push({ at: state.now, team: scoringTeam, score: [...state.score] });
  state.goalTeam = scoringTeam;
  state.phase = 'goal';
  state.phaseT = 0;
  // Freeze the ball in the net: a live ball past the line would score
  // again on the next frame and stick the match in the celebration.
  const ball = state.ball;
  ball.owner = null;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.x = scoringTeam === 0 ? PITCH_RIGHT + GOAL.depth - 6 : PITCH.x - GOAL.depth + 6;
  ball.y = clamp(ball.y, PITCH_CY - GOAL.half + 12, PITCH_CY + GOAL.half - 12);
  ball.passFrom = null;
  ball.passTo = null;
  ball.shotBy = null;
  // Everyone drifts back toward home for the next kickoff.
  for (const team of state.teams) {
    for (const p of team.players) p.target = { x: p.home.x, y: p.home.y };
  }
  const gx = scoringTeam === 0 ? PITCH_RIGHT : PITCH.x;
  spawnConfetti(state, gx, PITCH_CY);
}

// A goal during the title attract match: count it quietly and restart the
// kickoff, without leaving the title screen for a goal banner.
function onGoalQuiet(state, scoringTeam) {
  state.score[scoringTeam]++;
  state.stats.goals[scoringTeam]++;
  state.events.push({ at: state.now, team: scoringTeam, score: [...state.score] });
  resetKickoff(state, 1 - scoringTeam);
}

// The human's input for one tick. In demo/self-test mode a bot fills this
// in instead. `input` carries moveX/moveY/sprint/charge/passPressed/
// lungePressed, already read from the keyboard or the bot.
export function applyHumanInput(state, input, dt) {
  const p = state.controlled;
  if (!p || state.phase !== 'play') return;
  const sprinting = input.sprint && p.stamina > 1;
  const speed = sprinting ? 305 : 235;
  const tx = p.x + input.moveX * 60;
  const ty = p.y + input.moveY * 60;
  runToward(p, tx, ty, dt, speed);
  state.shotCharge = input.charge || 0;

  // Pass: to the best teammate in the direction the human is facing.
  if (input.passPressed) {
    const ball = state.ball;
    if (ball.owner === p) {
      const mates = state.teams[0].players.filter((q) => q !== p);
      const fx = Math.cos(p.facing);
      const fy = Math.sin(p.facing);
      let best = null;
      let bestScore = -Infinity;
      for (const m of mates) {
        const dx = m.x - p.x;
        const dy = m.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const dot = (dx * fx + dy * fy) / d;
        const score = dot * 2 - d / 400;
        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      }
      if (best) {
        passTo(ball, state, p, best);
        state.stats.passes[0]++;
        state.teams[0].lastPassAt = state.now;
      }
    }
  }

  // Release a charged shot.
  if (input.shotReleased) {
    const ball = state.ball;
    if (ball.owner === p) {
      shootAtGoal(ball, state, p, 0.35 + 0.65 * input.shotReleased, state.rng);
      state.stats.shots[0]++;
      state.stats.onTarget[0]++;
    }
  }

  // Lunge tackle.
  if (input.lungePressed) {
    p.lungeUntil = state.now + 180;
    p.vx += Math.cos(p.facing) * 260;
    p.vy += Math.sin(p.facing) * 260;
    trySteal(state, p, state.now);
  }
}

// A tiny bot that plays the human's role: chase the ball, pass when
// pressured, shoot when close. Used by the self-test and by demo mode.
export function botHumanInput(state) {
  const p = state.controlled;
  const ball = state.ball;
  const out = { moveX: 0, moveY: 0, sprint: false, charge: 0, passPressed: false, lungePressed: false, shotReleased: 0 };
  if (!p) return out;
  const gx = PITCH_RIGHT;
  if (ball.owner === p) {
    const dGoal = dist(ball.x, ball.y, gx, PITCH_CY);
    if (dGoal < 280 && state.rng() < 0.5) {
      out.shotReleased = 0.7;
      return out;
    }
    let pressure = Infinity;
    for (const o of state.teams[1].players) pressure = Math.min(pressure, dist(o.x, o.y, p.x, p.y));
    if (pressure < 60) out.passPressed = true;
    out.moveX = 1;
    out.moveY = clamp((PITCH_CY - p.y) / 200, -1, 1) * 0.4;
    out.sprint = true;
    return out;
  }
  if (ball.owner && ball.owner.team === 0) {
    out.moveX = clamp((ball.x + 120 - p.x) / 200, -1, 1);
    out.moveY = clamp((ball.y - p.y) / 200, -1, 1);
    return out;
  }
  out.moveX = clamp((ball.x - p.x) / 200, -1, 1);
  out.moveY = clamp((ball.y - p.y) / 200, -1, 1);
  out.sprint = dist(p.x, p.y, ball.x, ball.y) > 260;
  if (ball.owner && ball.owner.team === 1 && dist(p.x, p.y, ball.x, ball.y) < 60) out.lungePressed = true;
  return out;
}

// One fixed step of the match, dt in seconds. The caller owns the loop and
// the sim clock; this function never reads the wall clock.
export function stepMatch(state, dt, input) {
  const dtMs = dt * 1000;
  state.now += dtMs;
  state.phaseT += dtMs;

  // Confetti always falls, even between phases.
  for (const c of state.confetti) {
    c.vy += 500 * dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.life -= dtMs;
  }
  state.confetti = state.confetti.filter((c) => c.life > 0 && c.y < 820);

  if (state.paused) return;

  if (state.phase === 'title') {
    // Attract mode: the ball is live, both teams play themselves.
    stepPlay(state, dt, null);
    return;
  }
  if (state.phase === 'countdown') {
    if (state.phaseT >= COUNTDOWN_MS) {
      state.phase = 'play';
      state.phaseT = 0;
    }
    return;
  }
  if (state.phase === 'goal') {
    stepPlay(state, dt, null); // players drift back, ball dead
    if (state.phaseT >= GOAL_CELEBRATION_MS) {
      resetKickoff(state, 1 - state.goalTeam);
      state.phase = 'play';
      state.phaseT = 0;
      state.controlled = pickControlled(state);
    }
    return;
  }
  if (state.phase === 'fulltime') return;

  // phase === 'play'
  state.clock -= dtMs;
  if (state.clock <= 0) {
    state.clock = 0;
    state.phase = 'fulltime';
    state.phaseT = 0;
    return;
  }
  stepPlay(state, dt, input);
}

// One fixed step of the sim. `state.demo` says whether this is the attract
// match (every player AI-driven) or a real match (one player human-driven).
function stepPlay(state, dt, input) {
  const demo = state.demo;
  const ball = state.ball;
  // Possession clock.
  if (ball.owner) state.stats.possMs[ball.owner.team] += dt * 1000;
  else if (ball.lastTouch >= 0) state.stats.possMs[ball.lastTouch] += dt * 1000;

  // The human-controlled player, when a human (or their bot) is actually
  // playing. In demo/title/goal phases nobody is human-controlled: the AI
  // drives all ten players.
  const human = !demo && state.phase === 'play' ? state.controlled : null;

  // Human (or the bot standing in for them). An explicit input wins over
  // the bot; the bot fills in when no input was passed (self-test runs).
  if (!demo && state.phase === 'play') {
    if (input) {
      applyHumanInput(state, input, dt);
    } else if (state.botHuman) {
      applyHumanInput(state, botHumanInput(state), dt);
    }
  }

  // AI decisions and the keeper. The human-controlled player is skipped:
  // their steering comes from the human, not from a target.
  aiTick(state, state.now, human);
  for (const team of state.teams) {
    for (const p of team.players) {
      if (p.role === 'gk') keeperTick(state, p, state.now, dt);
      else if (p.target && p !== human) runToward(p, p.target.x, p.target.y, dt, p.role === 'fw' ? 245 : 228);
    }
  }

  // Integrate players and the ball. The ball carrier gets a small speed
  // edge (their sprint), and a diving keeper gets one too — otherwise the
  // 235 px/s clamp in stepPlayer silently caps every dive at cruise speed.
  for (const team of state.teams) {
    for (const p of team.players) {
      p.speedMul = p === ball.owner ? 1.1 : p.role === 'gk' && p.dive ? 1.35 : 1;
      const sprinting = p === state.controlled && input && input.sprint && p.stamina > 1;
      stepPlayer(p, dt, !!sprinting, state.now);
    }
  }
  // Goals only count in open play (and the title attract match). During
  // the celebration the ball is frozen in the net and must not re-score.
  const detectGoal = state.phase === 'play' || state.phase === 'title';
  const goal = stepBall(ball, dt, () => {}, detectGoal);
  if (goal === 'goal-fox' || goal === 'goal-wolf') {
    const team = goal === 'goal-fox' ? 0 : 1;
    if (state.phase === 'title') onGoalQuiet(state, team);
    else onGoal(state, team);
  }

  // Trapping: a loose ball near a player is theirs. Live in play and in
  // the title attract match, so the demo actually plays soccer.
  if (!ball.owner && (state.phase === 'play' || state.phase === 'title')) {
    const all = [...state.teams[0].players, ...state.teams[1].players];
    const taker = trapCandidate(ball, all);
    if (taker) {
      trapBall(ball, taker);
      taker.holdSince = state.now;
    }
  }

  // Re-pick the controlled player when the ball changes hands.
  if (!demo && state.phase === 'play') {
    const cur = state.controlled;
    if (!cur || (ball.owner && ball.owner.team === 0 && ball.owner !== cur && dist(ball.owner.x, ball.owner.y, cur.x, cur.y) > 320)) {
      state.controlled = pickControlled(state);
    }
  }
}

export function startMatch(state) {
  state.demo = false;
  state.phase = 'countdown';
  state.phaseT = 0;
  state.clock = MATCH_MS;
  state.score = [0, 0];
  state.stats = { shots: [0, 0], onTarget: [0, 0], passes: [0, 0], possMs: [0, 0], goals: [0, 0] };
  state.events = [];
  state.confetti = [];
  resetKickoff(state, 0);
  state.controlled = pickControlled(state);
}
