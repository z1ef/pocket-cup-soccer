// Pocket Cup Soccer — the brains. Every outfield decision runs through
// decide() on a 100 ms tick per player; the keeper has its own dive logic
// in keeperTick(). Pure logic, no DOM: the Node headless test drives this.

import { GOAL, KEEPER, PASS, PITCH, PITCH_BOTTOM, PITCH_CX, PITCH_CY, PITCH_RIGHT, PLAYER, SHOOT } from './config.js';
import { clamp, dist, range, signedError } from './rng.js';
import { passTo, runToward, shootAtGoal, trySteal } from './physics.js';

const DECIDE_MS = 100;

// Where a team's goal is, and where it attacks.
export function goalX(team) {
  return team.attack === 1 ? PITCH_RIGHT : PITCH.x;
}
export function ownGoalX(team) {
  return team.attack === 1 ? PITCH.x : PITCH_RIGHT;
}

// The keeper's home: on the line, shading toward the ball.
function keeperHome(p, ball) {
  const gx = ownGoalX(p.teamObj);
  const lineX = p.teamObj.attack === 1 ? gx + KEEPER.lineHold : gx - KEEPER.lineHold;
  const shade = clamp((ball.y - PITCH_CY) * 0.35, -GOAL.half + 20, GOAL.half - 20);
  return { x: lineX, y: PITCH_CY + shade };
}

// A shot is incoming when the ball is loose, fast, and travelling toward
// this keeper's goal. The keeper commits a dive target — predicted line
// plus a committed read error — after a 120 ms reaction delay.
export function keeperTick(state, p, nowMs, dt) {
  const ball = state.ball;
  // Distribution: a keeper holding the ball punts it upfield instead of
  // standing on it until a presser strips them in front of their own goal.
  if (ball.owner === p && nowMs - (p.holdSince || nowMs) > 600) {
    const mates = state.teams[p.team].players.filter((q) => q !== p);
    const goalDir = p.teamObj.attack;
    let best = null;
    let bestForward = -Infinity;
    for (const m of mates) {
      const fwd = (m.x - p.x) * goalDir;
      if (fwd > bestForward) {
        bestForward = fwd;
        best = m;
      }
    }
    if (best) {
      passTo(ball, state, p, best);
      state.stats.passes[p.team]++;
      state.teams[p.team].lastPassAt = nowMs;
    }
    return;
  }
  const gx = ownGoalX(p.teamObj);
  const toward = p.teamObj.attack === 1 ? ball.vx < -KEEPER.smotherSpeed * 0.6 : ball.vx > KEEPER.smotherSpeed * 0.6;
  const fast = Math.hypot(ball.vx, ball.vy) > PLAYER.fastBall;

  if (!ball.owner && fast && toward && !p.dive && !p.diveCommit) {
    // Read the shot: where it crosses a point 50 px in front of the line,
    // plus a committed error. The keeper meets the ball before the line:
    // diving to the line itself leaves no frame to trap it, because the
    // goal registers the instant the ball crosses.
    const ix = gx + (p.teamObj.attack === 1 ? 50 : -50);
    const t = Math.abs((ix - ball.x) / (ball.vx || 1));
    const iy = ball.y + ball.vy * t;
    p.diveCommit = {
      at: nowMs,
      tx: ix,
      ty: clamp(iy + signedError(state.rng, KEEPER.readError), PITCH.y + 30, PITCH_BOTTOM - 30),
    };
  }
  if (p.diveCommit && nowMs - p.diveCommit.at >= KEEPER.reactionMs) {
    p.dive = { tx: p.diveCommit.tx, ty: p.diveCommit.ty, until: nowMs + 700 };
    p.diveCommit = null;
  }
  if (p.dive) {
    runToward(p, p.dive.tx, p.dive.ty, dt, KEEPER.diveSpeed);
    if (nowMs > p.dive.until || dist(p.x, p.y, p.dive.tx, p.dive.ty) < 8) {
      p.dive = null;
    }
    return;
  }
  const home = keeperHome(p, ball);
  runToward(p, home.x, home.y, dt, PLAYER.keeperSpeed);
}

// Pick the best pass target: open, forward, inside range. Scores each
// teammate by how far forward they are and how free they are.
function bestPassTarget(state, passer) {
  const mates = state.teams[passer.team].players.filter((q) => q !== passer);
  const goalDir = passer.teamObj.attack;
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const d = dist(passer.x, passer.y, m.x, m.y);
    if (d > PASS.maxDist) continue;
    const forward = (m.x - passer.x) * goalDir;
    let free = Infinity;
    for (const opp of state.teams[1 - passer.team].players) {
      free = Math.min(free, dist(m.x, m.y, opp.x, opp.y));
    }
    const score = forward * 1.2 + Math.min(free, 260) - d * 0.35;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

// Distance from a point to the segment (x1,y1)-(x2,y2), plus how far along
// the segment the closest point sits (t in [0,1]).
function segDistT(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return { d: Math.hypot(px - cx, py - cy), t };
}

// Should this carrier shoot? Inside range, with a lane to at least one
// corner. Only a defender standing on the ball-to-corner line blocks the
// shot — and only if they are actually between the ball and the goal, not
// a presser standing on the carrier's toes.
function shootOpening(state, p) {
  const ball = state.ball;
  const gx = goalX(p.teamObj);
  const d = dist(ball.x, ball.y, gx, PITCH_CY);
  if (d > SHOOT.minDist) return false;
  const corners = [PITCH_CY - SHOOT.cornerMax, PITCH_CY + SHOOT.cornerMax];
  for (const cy of corners) {
    let blocked = false;
    for (const opp of state.teams[1 - p.team].players) {
      if (opp.role === 'gk') continue;
      const { d: sd, t } = segDistT(opp.x, opp.y, ball.x, ball.y, gx, cy);
      if (sd < 42 && t > 0.15) {
        blocked = true;
        break;
      }
    }
    if (!blocked) return true;
  }
  return false;
}

// One AI decision for an outfield player. Called every DECIDE_MS per player
// while the match is in play; the per-frame movement just follows p.target.
export function decide(state, p, nowMs) {
  const ball = state.ball;
  const team = state.teams[p.team];
  const opp = state.teams[1 - p.team];
  const goalDir = p.teamObj.attack;
  const gx = goalX(p.teamObj);

  if (p.role === 'gk') return; // the keeper has its own tick

  // I have the ball: dribble, pass or shoot.
  if (ball.owner === p) {
    if (shootOpening(state, p)) {
      shootAtGoal(ball, state, p, range(state.rng, 0.55, 0.95), state.rng);
      state.stats.shots[p.team]++;
      state.stats.onTarget[p.team]++;
      team.lastPassAt = nowMs;
      p.target = null;
      return;
    }
    // Pressured? An opponent breathing down the carrier's neck.
    let pressure = Infinity;
    for (const o of opp.players) pressure = Math.min(pressure, dist(o.x, o.y, p.x, p.y));
    const sincePass = nowMs - team.lastPassAt;
    const heldMs = nowMs - (p.holdSince || nowMs);
    // Pass when truly pressured, or when the carrier has held the ball too
    // long — not on a lane block alone, or the ball gets passed around
    // forever and nobody ever shoots. The pressure line is drawn early
    // enough that the carrier passes before a head-on presser strips them.
    if (sincePass > PASS.teamCooldownMs && (pressure < 90 || heldMs > 3200)) {
      const recv = bestPassTarget(state, p);
      if (recv) {
        passTo(ball, state, p, recv);
        state.stats.passes[p.team]++;
        team.lastPassAt = nowMs;
        p.target = null;
        return;
      }
    }
    // Dribble: push toward the goal mouth, steering around the nearest defender.
    let tx = gx - goalDir * 120;
    let ty = PITCH_CY + (p.idx % 2 === 0 ? -90 : 90) * (p.role === 'fw' ? 0.4 : 1);
    for (const o of opp.players) {
      if (o.role === 'gk') continue;
      if (dist(o.x, o.y, p.x, p.y) < 90) {
        ty = p.y + (p.y < o.y ? -70 : 70);
        break;
      }
    }
    p.target = { x: clamp(tx, PITCH.x + 40, PITCH_RIGHT - 40), y: clamp(ty, PITCH.y + 40, PITCH_BOTTOM - 40) };
    return;
  }

  // A teammate has it: spread out, offer a lane, make a forward run.
  if (ball.owner && ball.owner.team === p.team) {
    const carrier = ball.owner;
    const lane = p.role === 'fw' ? 0.55 : p.role === 'mf' ? 0.35 : 0.12;
    const spread = p.role === 'df' ? -0.3 : 0.25;
    p.target = {
      x: clamp(carrier.x + goalDir * 260 * lane, PITCH.x + 40, PITCH_RIGHT - 40),
      y: clamp(PITCH_CY + (p.idx - 2) * 130 + spread * 120, PITCH.y + 40, PITCH_BOTTOM - 40),
    };
    return;
  }

  // The opponents have it, or it is loose: press or chase.
  const carrier = ball.owner;
  if (carrier) {
    // Nearest two press; the rest mark the nearest attacker.
    const pressers = team.players
      .filter((q) => q.role !== 'gk')
      .sort((a, b) => dist(a.x, a.y, carrier.x, carrier.y) - dist(b.x, b.y, carrier.x, carrier.y));
    if (pressers[0] === p || pressers[1] === p) {
      p.target = { x: carrier.x, y: carrier.y };
      trySteal(state, p, nowMs);
      return;
    }
    const mark = opp.players
      .filter((q) => q.role !== 'gk')
      .sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y))[0];
    if (mark) {
      p.target = { x: mark.x - goalDir * 46, y: mark.y };
      return;
    }
  }
  // Loose ball: the nearest outfielder chases it.
  const chasers = team.players
    .filter((q) => q.role !== 'gk')
    .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
  if (chasers[0] === p) {
    p.target = { x: ball.x, y: ball.y };
  } else {
    p.target = { x: p.home.x, y: p.home.y };
  }
}

// Run one decision tick for every player that is due. `skip` is the
// human-controlled player, whose steering comes from the human (or the bot
// standing in for them) — the AI must not fight their input.
export function aiTick(state, nowMs, skip = null) {
  for (const team of state.teams) {
    for (const p of team.players) {
      if (p.role === 'gk' || p === skip) continue;
      if (nowMs - p.decisionAt >= DECIDE_MS) {
        p.decisionAt = nowMs;
        decide(state, p, nowMs);
      }
    }
  }
}
