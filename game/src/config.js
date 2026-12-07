// Pocket Cup Soccer — tuning and layout constants.
// All numbers here are the game's single source of truth; physics, AI and
// rendering all read from this module so a balance change is one edit.

export const VIEW = { w: 1280, h: 800 };

// The pitch: a street-soccer box with boards on the long sides and a goal
// mouth cut into each short side. The only way through is the mouth.
export const PITCH = { x: 60, y: 90, w: 1160, h: 620 };
export const PITCH_RIGHT = PITCH.x + PITCH.w; // 1220
export const PITCH_BOTTOM = PITCH.y + PITCH.h; // 710
export const PITCH_CX = PITCH.x + PITCH.w / 2; // 640
export const PITCH_CY = PITCH.y + PITCH.h / 2; // 400

export const GOAL = {
  mouth: 180, // mouth height in px (y from 310 to 490)
  half: 90,
  depth: 26, // how far the net pocket extends past the line
  maxZ: 46, // a ball higher than this over the line is no goal
};

export const MATCH_MS = 120000; // 2:00 on the clock
export const GOAL_CELEBRATION_MS = 2600;
export const COUNTDOWN_MS = 3000;

export const BALL = {
  r: 9,
  friction: 1.05, // horizontal speed decay per second while rolling
  airDrag: 0.12, // ...while airborne
  bounce: 0.45, // vertical bounce damping
  stopVz: 32, // below this the ball settles on the ground
  gravity: 520, // px/s^2, pulls the ball's height back down
};

export const PLAYER = {
  r: 13,
  accel: 1500, // px/s^2 toward the desired velocity
  maxSpeed: 235, // outfield cruise
  sprintSpeed: 305,
  keeperSpeed: 205,
  sprintDrain: 26, // stamina per second while sprinting
  sprintRegen: 15, // stamina per second otherwise
  trapRadius: 26, // a slow ball is trapped this close
  fastTrapRadius: 28, // keeper-only smother radius for fast balls
  fastBall: 480, // px/s: above this, only a keeper can trap it
  stealRadius: 28,
  stealCooldownMs: 1400,
  lungeSpeed: 520,
  lungeMs: 180,
};

export const KEEPER = {
  diveSpeed: 300,
  reactionMs: 120, // the keeper commits to a dive this long after the shot
  readError: 20, // dive target error, uniform +/- px, committed per shot
  lineHold: 34, // how far off the line the keeper stands
  smotherSpeed: 500, // balls faster than this are never trapped by anyone
};

export const PASS = {
  teamCooldownMs: 1400, // one pass per team per window stops ping-pong
  speed: 540,
  lead: 0.35, // seconds of the receiver's velocity to lead by
  maxDist: 620,
};

export const SHOOT = {
  minDist: 360, // AI only shoots inside this range
  speedMin: 700,
  speedMax: 860,
  cornerMin: 26, // aim offset from the goal centre, px
  cornerMax: 56,
  chargeMs: 800, // human hold-K charge time for full power
};

// Starting spots, Foxes attacking right. Wolves mirror them.
export const FORMATION = [
  { role: 'gk', x: 96, y: 400 },
  { role: 'df', x: 300, y: 240 },
  { role: 'df', x: 300, y: 560 },
  { role: 'mf', x: 470, y: 400 },
  { role: 'fw', x: 640, y: 400 },
];

export const TEAM = [
  {
    name: 'Crimson Foxes',
    short: 'FOX',
    kit: '#d8382c',
    trim: '#ffffff',
    skin: '#f2c89b',
    attack: 1, // attacks the right-hand goal
  },
  {
    name: 'Azure Wolves',
    short: 'WOL',
    kit: '#2f6fd0',
    trim: '#ffffff',
    skin: '#e8b98a',
    attack: -1, // attacks the left-hand goal
  },
];

export const NUMBERS = [1, 4, 2, 8, 9]; // by formation order: GK, DF, DF, MF, FW
