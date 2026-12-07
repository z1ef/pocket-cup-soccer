// Pocket Cup Soccer — physics: players run, the ball rolls and flies, goals
// register, balls get trapped, stolen and kicked. Pure logic, no DOM: the
// Node headless test imports this module directly.
//
// Units: pixels, seconds. The world steps with a fixed dt (1/60) so a
// seeded match replays exactly.

import { BALL, GOAL, KEEPER, PASS, PITCH, PITCH_BOTTOM, PITCH_CX, PITCH_CY, PITCH_RIGHT, PLAYER, SHOOT } from './config.js';
import { clamp, dist, range, signedError } from './rng.js';

export function makePlayer(team, idx, x, y, role, num) {
  return {
    team,
    idx,
    role,
    num,
    x,
    y,
    vx: 0,
    vy: 0,
    home: { x, y },
    stamina: 100,
    facing: team === 0 ? 0 : Math.PI, // Foxes face right, Wolves face left
    stealAt: -1e9, // sim ms of the last steal attempt
    lungeUntil: 0, // sim ms until which the lunge boost lasts
    lungeDir: 0,
    dive: null, // { tx, ty, until } while a keeper is diving
    diveCommit: null, // { at, tx, ty } — a shot read, waiting out reaction
    decisionAt: 0, // sim ms of the next AI decision for this player
    holdSince: 0, // sim ms this player gained the ball (for hold time)
    target: null, // { x, y } the AI is running toward
    speedMul: 1,
  };
}

export function makeBall() {
  return {
    x: PITCH_CX,
    y: PITCH_CY,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    owner: null, // the player carrying it, or null when loose
    lastTouch: -1, // team index of the last touch, for possession stats
    passFrom: null, // { team, player } while a pass is in the air
    passTo: null, // the intended receiver of a pass in the air
    shotBy: null, // { team, power } while a shot is in the air
    spin: 0,
  };
}

// Steer a player toward (tx, ty) at up to `speed` px/s.
export function runToward(p, tx, ty, dt, speed) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  const want = d > 1 ? speed : 0;
  const ux = d > 1 ? dx / d : 0;
  const uy = d > 1 ? dy / d : 0;
  const k = 1 - Math.exp(-8 * dt);
  p.vx += (ux * want - p.vx) * k;
  p.vy += (uy * want - p.vy) * k;
  if (want > 0) p.facing = Math.atan2(uy, ux);
}

// Integrate one player for dt seconds: apply velocity, clamp to the pitch
// (goal mouths are the only gaps in the side walls), drain/regain stamina.
// nowMs is the sim clock; the lunge boost only lasts while nowMs is inside
// the lunge window.
export function stepPlayer(p, dt, sprinting, nowMs = 0) {
  const boost = nowMs < p.lungeUntil ? PLAYER.lungeSpeed / PLAYER.maxSpeed : 1;
  const max = (sprinting ? PLAYER.sprintSpeed : PLAYER.maxSpeed) * boost * p.speedMul;
  const sp = Math.hypot(p.vx, p.vy);
  if (sp > max) {
    p.vx = (p.vx / sp) * max;
    p.vy = (p.vy / sp) * max;
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  const inMouth = p.y > PITCH_CY - GOAL.half && p.y < PITCH_CY + GOAL.half;
  const minX = inMouth ? PITCH.x - GOAL.depth : PITCH.x;
  const maxX = inMouth ? PITCH_RIGHT + GOAL.depth : PITCH_RIGHT;
  p.x = clamp(p.x, minX + PLAYER.r, maxX - PLAYER.r);
  p.y = clamp(p.y, PITCH.y + PLAYER.r, PITCH_BOTTOM - PLAYER.r);
  if (sprinting && sp > 10) p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt);
  else p.stamina = Math.min(100, p.stamina + PLAYER.sprintRegen * dt);
}

// Move the ball: horizontal friction, vertical gravity, boards on the long
// sides, goal mouths on the short sides. Returns 'goal-fox' | 'goal-wolf' |
// null. A goal counts only when the ball crosses the line inside the mouth
// with z below GOAL.maxZ. Pass detectGoal=false during the celebration, so
// the ball settling in the net cannot score twice.
export function stepBall(ball, dt, onBounce, detectGoal = true) {
  if (ball.owner) {
    // Carried: ride at the owner's feet, a touch ahead of their facing.
    const o = ball.owner;
    ball.x = o.x + Math.cos(o.facing) * (PLAYER.r + BALL.r - 2);
    ball.y = o.y + Math.sin(o.facing) * (PLAYER.r + BALL.r - 2);
    ball.z = 0;
    ball.vx = o.vx;
    ball.vy = o.vy;
    ball.vz = 0;
    return null;
  }
  const decay = ball.z > 0 ? BALL.airDrag : BALL.friction;
  const f = Math.exp(-decay * dt);
  ball.vx *= f;
  ball.vy *= f;
  ball.vz -= BALL.gravity * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  if (ball.z < 0) {
    ball.z = 0;
    if (Math.abs(ball.vz) > BALL.stopVz) {
      ball.vz = -ball.vz * BALL.bounce;
      if (onBounce) onBounce();
    } else {
      ball.vz = 0;
    }
  }
  ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.02;

  // Long-side boards: the ball always bounces off the top and bottom.
  if (ball.y < PITCH.y + BALL.r) {
    ball.y = PITCH.y + BALL.r;
    ball.vy = Math.abs(ball.vy) * 0.85;
    if (onBounce) onBounce();
  }
  if (ball.y > PITCH_BOTTOM - BALL.r) {
    ball.y = PITCH_BOTTOM - BALL.r;
    ball.vy = -Math.abs(ball.vy) * 0.85;
    if (onBounce) onBounce();
  }
  // Short sides: the mouth is open, the rest is a wall.
  const inMouth = ball.y > PITCH_CY - GOAL.half && ball.y < PITCH_CY + GOAL.half;
  if (ball.x < PITCH.x - GOAL.depth) {
    if (inMouth && ball.z < GOAL.maxZ && detectGoal) return 'goal-wolf';
    ball.x = PITCH.x - GOAL.depth;
    ball.vx = Math.abs(ball.vx) * 0.85;
  }
  if (ball.x > PITCH_RIGHT + GOAL.depth) {
    if (inMouth && ball.z < GOAL.maxZ && detectGoal) return 'goal-fox';
    ball.x = PITCH_RIGHT + GOAL.depth;
    ball.vx = -Math.abs(ball.vx) * 0.85;
  }
  // The wall beside the mouth stops the ball at the line itself.
  if (!inMouth) {
    if (ball.x < PITCH.x + BALL.r) {
      ball.x = PITCH.x + BALL.r;
      ball.vx = Math.abs(ball.vx) * 0.85;
    }
    if (ball.x > PITCH_RIGHT - BALL.r) {
      ball.x = PITCH_RIGHT - BALL.r;
      ball.vx = -Math.abs(ball.vx) * 0.85;
    }
  }
  return null;
}

// Who can trap this ball right now? A slow ball is any player's within
// trapRadius; a fast one is keeper-only inside fastTrapRadius — except the
// intended receiver of a pass, who is expecting it and traps it at any
// speed. A ball in the air (z >= 26) cannot be trapped at all.
export function trapCandidate(ball, players) {
  if (ball.owner || ball.z >= 26) return null;
  const speed = Math.hypot(ball.vx, ball.vy);
  const fast = speed > PLAYER.fastBall;
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    if (p.dive) continue; // a diving keeper is committed, not trapping
    const isReceiver = ball.passTo === p;
    const r = fast
      ? p.role === 'gk'
        ? PLAYER.fastTrapRadius
        : isReceiver
          ? PLAYER.trapRadius + 8
          : -1
      : PLAYER.trapRadius;
    if (r < 0) continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < r && d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

export function trapBall(ball, player) {
  ball.owner = player;
  ball.lastTouch = player.team;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.passFrom = null;
  ball.passTo = null;
  ball.shotBy = null;
}

// Kick toward a point with a computed lift: the ball arrives at `arriveH`
// height when it reaches the point. vz = (h + 260*t^2)/t with gravity 520.
// The lift scales down for very short kicks (a tap-in from 6 px away must
// not rocket skyward), and the flight time has a floor so vz stays sane.
export function kickToward(ball, tx, ty, speed, arriveH) {
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const t = Math.max(d / speed, 0.12);
  const h = Math.max(0, arriveH) * Math.min(1, d / 200);
  ball.owner = null;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = Math.min((h + 260 * t * t) / t, 300);
}

// A shot at the opponent's goal: aim at a corner, hard and low-ish.
// Returns the aim point so the keeper can read the shot.
export function shootAtGoal(ball, state, shooter, power, rng) {
  const team = state.teams[shooter.team];
  const goalX = team.attack === 1 ? PITCH_RIGHT : PITCH.x;
  const corner = PITCH_CY + (rng() < 0.5 ? -1 : 1) * range(rng, SHOOT.cornerMin, SHOOT.cornerMax);
  const speed = SHOOT.speedMin + (SHOOT.speedMax - SHOOT.speedMin) * power;
  const arriveH = 8 + power * 14;
  kickToward(ball, goalX, corner, speed, arriveH);
  ball.shotBy = { team: shooter.team, power };
  ball.lastTouch = shooter.team;
  return { x: goalX, y: corner, speed };
}

// A pass to a teammate, led by their velocity. Returns the receiver.
export function passTo(ball, state, passer, receiver) {
  const tx = receiver.x + receiver.vx * PASS.lead;
  const ty = receiver.y + receiver.vy * PASS.lead;
  kickToward(ball, tx, ty, PASS.speed, 4);
  ball.passFrom = { team: passer.team, player: passer };
  ball.passTo = receiver;
  ball.lastTouch = passer.team;
  return receiver;
}

// A steal attempt: the tackler lunges; if they reach the carrier the ball
// pops loose in a random direction. Returns true on a steal.
export function trySteal(state, tackler, nowMs) {
  const ball = state.ball;
  if (!ball.owner || ball.owner.team === tackler.team) return false;
  if (nowMs - tackler.stealAt < PLAYER.stealCooldownMs) return false;
  tackler.stealAt = nowMs;
  const carrier = ball.owner;
  if (dist(tackler.x, tackler.y, carrier.x, carrier.y) > PLAYER.stealRadius + 6) return false;
  const rng = state.rng;
  const a = Math.atan2(tackler.y - carrier.y, tackler.x - carrier.x) + signedError(rng, 0.7);
  ball.owner = null;
  ball.vx = Math.cos(a) * range(rng, 180, 320);
  ball.vy = Math.sin(a) * range(rng, 180, 320);
  ball.vz = range(rng, 40, 120);
  ball.lastTouch = tackler.team;
  return true;
}
