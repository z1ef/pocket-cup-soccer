// Pocket Cup Soccer — the frame loop and the front door. The loop advances
// its OWN sim clock (simNow += dt) and never hands the wall clock to the
// sim: ?shot= fast-forwards state.now far past wall time, and a rewind
// would break every timer.
//
// URL modes:
//   ?shot=title|play|goal|fulltime   frozen screenshot tableau
//   ?freeze=1                        stop the sim after setup
//   ?seed=N                          fixed RNG seed (default 7)
//   ?selftest=1                      run the 9 in-browser checks, print them

import { VIEW } from './config.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { render } from './render.js';
import { matchForShot } from './shots.js';
import { botHumanInput, createMatch, startMatch, stepMatch } from './world.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
const shot = params.get('shot');
const freeze = params.get('freeze') === '1';
const selftest = params.get('selftest') === '1';

const canvas = document.getElementById('game');
canvas.width = VIEW.w;
canvas.height = VIEW.h;
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const audio = createAudio();
const input = createInput(canvas);

let state;
if (shot) {
  document.body.classList.add('shot-mode');
  state = matchForShot(seed, shot);
  state.demo = false;
} else {
  state = createMatch(seed, { demo: true, botHuman: selftest });
  if (selftest) state.botHuman = true;
}
state.muted = false;

function announce(text) {
  if (status) status.textContent = text;
}

// ---- self-test: 9 checks, run synchronously, results in the DOM --------
function runSelfTest() {
  const lines = [];
  const check = (name, ok) => {
    lines.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  };
  const dt = 1 / 60;
  const fresh = () => createMatch(11, { demo: false, botHuman: true });

  // 1. Boot: canvas and a match exist.
  check('boot', !!canvas && !!state);
  // 2. Kickoff: five a side, ball dead centre.
  const m2 = fresh();
  check(
    'kickoff',
    m2.teams[0].players.length === 5 && m2.teams[1].players.length === 5 && m2.ball.x === 640 && m2.ball.y === 400,
  );
  // 3. The sim advances and the clock runs down.
  const m3 = fresh();
  startMatch(m3);
  m3.phaseT = 3000;
  stepMatch(m3, dt, null);
  const clock0 = m3.clock;
  for (let i = 0; i < 120; i++) stepMatch(m3, dt, null);
  check('clock-runs', m3.phase === 'play' && m3.clock < clock0);
  // 4. A kick moves the ball.
  const m4 = fresh();
  startMatch(m4);
  m4.phaseT = 3000;
  stepMatch(m4, dt, null);
  const bx0 = m4.ball.x;
  const carrier = m4.teams[0].players[4];
  m4.ball.owner = carrier;
  carrier.x = 640;
  carrier.y = 400;
  m4.ball.x = 640;
  m4.ball.y = 400;
  // Direct shot through the world: release a charged shot via the bot.
  const inp = botHumanInput(m4);
  inp.shotReleased = 0.8;
  stepMatch(m4, dt, inp);
  check('kick-moves-ball', Math.abs(m4.ball.vx) > 100 || Math.abs(m4.ball.x - bx0) > 1);
  // 5. A ball crossing the line inside the mouth scores (within a few frames).
  const m5 = fresh();
  startMatch(m5);
  m5.phaseT = 3000;
  stepMatch(m5, dt, null);
  m5.ball.x = 1210;
  m5.ball.y = 400;
  m5.ball.z = 0;
  m5.ball.vx = 700;
  m5.ball.vy = 0;
  m5.ball.owner = null;
  for (let i = 0; i < 10 && m5.phase !== 'goal'; i++) stepMatch(m5, dt, null);
  check('goal-detects', m5.phase === 'goal' && m5.score[0] === 1);
  // 6. A full match reaches full time with a bot on the human's side.
  const m6 = fresh();
  startMatch(m6);
  m6.phaseT = 3000;
  stepMatch(m6, dt, null);
  let guard = 0;
  while (m6.phase !== 'fulltime' && guard < 9000) {
    stepMatch(m6, dt, null);
    guard++;
  }
  check('full-match', m6.phase === 'fulltime' && m6.clock === 0);
  // 7. The score adds up: goals scored equal goal events.
  const total = m6.score[0] + m6.score[1];
  check('score-adds-up', total === m6.events.length && total > 0);
  // 8. Passes were made.
  check('passes-made', m6.stats.passes[0] + m6.stats.passes[1] > 20);
  // 9. The ball never left the pitch or the net pockets.
  const m9 = fresh();
  startMatch(m9);
  m9.phaseT = 3000;
  stepMatch(m9, dt, null);
  let out = false;
  for (let i = 0; i < 7200 && m9.phase !== 'fulltime'; i++) {
    stepMatch(m9, dt, null);
    if (m9.ball.x < 30 || m9.ball.x > 1250 || m9.ball.y < 85 || m9.ball.y > 715) out = true;
  }
  check('ball-in-bounds', !out);

  const passed = lines.filter((l) => l.startsWith('PASS')).length;
  const div = document.createElement('pre');
  div.id = 'selftest';
  div.textContent = `SELFTEST ${passed}/9\n${lines.join('\n')}`;
  document.body.appendChild(div);
  document.title = `SELFTEST ${passed}/9`;
  announce(`Self-test ${passed} of 9 passed.`);
  return passed;
}

// ---- the frame loop ------------------------------------------------------
let simNow = 0; // the sim's own clock, in ms; never the wall clock
let last = performance.now();
let frozen = freeze || !!shot;
let announcedEvents = 0;

if (selftest) {
  runSelfTest();
  frozen = true;
}

function frame(nowMs) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  if (!frozen) simNow += dt * 1000;
  input.update(nowMs);

  if (!frozen) {
    // Edge-triggered actions.
    if (input.mutePressed) {
      state.muted = audio.toggleMute();
    }
    if (input.restartPressed && (state.phase === 'fulltime' || state.phase === 'play' || state.phase === 'goal')) {
      startMatch(state);
      announce('New match. Foxes kick off.');
    }
    if (input.pausePressed && state.phase === 'play') {
      state.paused = !state.paused;
      announce(state.paused ? 'Paused.' : 'Resumed.');
    }
    if (state.phase === 'title' && input.anyPressed) {
      audio.unlock();
      audio.click();
      startMatch(state);
      announce('Kick-off! Foxes have the ball.');
    } else if (state.phase === 'play') {
      const inp = {
        moveX: input.moveX,
        moveY: input.moveY,
        sprint: input.sprint,
        charge: input.charge,
        passPressed: input.passPressed,
        lungePressed: input.lungePressed,
        shotReleased: input.shotReleased,
      };
      stepMatch(state, dt, inp);
      if (input.passPressed) audio.pass();
    } else {
      stepMatch(state, dt, null);
    }
    input.consumeEdges();
  }

  render(ctx, state, simNow);
  // Score announcements for screen readers, once per goal.
  if (state.events.length > announcedEvents) {
    announcedEvents = state.events.length;
    const lastEvent = state.events[state.events.length - 1];
    announce(`Goal! ${state.teams[lastEvent.team].name}. Score ${state.score[0]} to ${state.score[1]}.`);
  }
}

requestAnimationFrame(frame);
