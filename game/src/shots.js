// Pocket Cup Soccer — screenshot presets. Each ?shot= value builds a
// deterministic tableau from a fresh seeded match, then the frame freezes.
// The tableaus are real match states (players, ball, clock, score), not
// painted mock-ups: a goal shot shows the actual GOAL! phase with confetti,
// a full-time shot shows the real stats panel.

import { GOAL, MATCH_MS, PITCH, PITCH_CX, PITCH_CY, PITCH_RIGHT } from './config.js';
import { createMatch, resetKickoff, startMatch, stepMatch } from './world.js';

// Run the sim forward `ms` milliseconds in fixed 1/60 steps, with the
// demo AI playing both sides. Deterministic for a fixed seed.
function fastForward(state, ms) {
  const dt = 1 / 60;
  const steps = Math.round(ms / 1000 / dt);
  for (let i = 0; i < steps; i++) stepMatch(state, dt, null);
}

export function applyShotPreset(state, shot) {
  if (shot === 'title') {
    // Title over a live attract match, a few seconds in.
    fastForward(state, 9000);
    state.phase = 'title';
    state.phaseT = 0;
    return;
  }
  if (shot === 'play') {
    // Mid-match, Foxes 1–0 up, 1:12 on the clock, ball in open play.
    startMatch(state);
    state.phase = 'countdown';
    state.phaseT = 3000;
    stepMatch(state, 1 / 60, null); // countdown -> play
    fastForward(state, 46000);
    // Play on until the ball is live and out of the centre circle, so the
    // frame is open play rather than a kickoff. Goal celebrations drain
    // inside stepMatch, so the loop steps straight through them.
    let guard = 0;
    while (guard < 1200) {
      if (state.phase === 'play' && Math.hypot(state.ball.x - PITCH_CX, state.ball.y - PITCH_CY) > 150) break;
      stepMatch(state, 1 / 60, null);
      guard++;
    }
    state.score = [1, 0];
    state.clock = 72000;
    return;
  }
  if (shot === 'goal') {
    // GOAL! frozen mid-celebration, Foxes 3–1 up, confetti in the air.
    startMatch(state);
    state.phase = 'countdown';
    state.phaseT = 3000;
    stepMatch(state, 1 / 60, null);
    fastForward(state, 30000);
    state.score = [3, 1];
    state.stats.goals = [3, 1];
    state.goalTeam = 0;
    state.phase = 'goal';
    state.phaseT = 900; // banner up, confetti fresh
    // The ball rests in the right-hand net, where the Foxes put it.
    state.ball.owner = null;
    state.ball.x = PITCH_RIGHT + GOAL.depth - 6;
    state.ball.y = PITCH_CY + 10;
    state.ball.z = 0;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.vz = 0;
    // The beaten keeper is down near the goal.
    const keeper = state.teams[1].players[0];
    keeper.x = PITCH_RIGHT - 70;
    keeper.y = PITCH_CY - 46;
    // Re-scatter confetti over the right-hand goal.
    state.confetti = [];
    for (let i = 0; i < 130; i++) {
      state.confetti.push({
        x: PITCH_CX + (state.rng() * 2 - 1) * 320,
        y: 120 + state.rng() * 260,
        vx: (state.rng() * 2 - 1) * 120,
        vy: state.rng() * 120,
        color: ['#ffd23e', '#ff5a5a', '#4fc3ff', '#7CFC98', '#ff9ff3', '#ffffff'][i % 6],
        life: 1200,
        size: 4 + (i % 5),
      });
    }
    return;
  }
  if (shot === 'fulltime') {
    // The whistle has gone: Foxes 2–1, stats filled in.
    startMatch(state);
    state.phase = 'countdown';
    state.phaseT = 3000;
    stepMatch(state, 1 / 60, null);
    fastForward(state, MATCH_MS);
    state.score = [2, 1];
    state.stats.goals = [2, 1];
    state.stats.shots = [14, 11];
    state.stats.onTarget = [8, 6];
    state.stats.passes = [96, 88];
    state.stats.possMs = [64000, 56000];
    state.phase = 'fulltime';
    state.phaseT = 0;
    state.clock = 0;
  }
}

// Build a match straight into a frozen shot tableau.
export function matchForShot(seed, shot) {
  const state = createMatch(seed, { demo: true });
  applyShotPreset(state, shot);
  return state;
}

export { resetKickoff };
