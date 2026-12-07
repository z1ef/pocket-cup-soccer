// Pocket Cup Soccer — keyboard + mouse input. One object owns the key set
// and the pointer, and answers the questions the world asks each tick:
// which way is the human moving, did they press pass, are they charging a
// shot, did they lunge, pause, mute or restart.

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    // Held movement, normalised each tick into a unit vector.
    moveX: 0,
    moveY: 0,
    sprint: false,
    charge: 0, // 0..1 while K is held; released to shoot
    chargeStart: 0,
    shotReleased: 0, // edge: final charge on K release, consumed by world
    passPressed: false, // edge: set true on keydown, consumed by world
    lungePressed: false, // edge, same pattern
    pausePressed: false, // edge
    mutePressed: false, // edge
    restartPressed: false, // edge
    anyPressed: false, // edge: any key/click, used to leave the title
    pointer: { x: 0, y: 0, down: false, clicked: false }, // edge on click
  };

  const MOVE_KEYS = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    a: [-1, 0],
    A: [-1, 0],
    d: [1, 0],
    D: [1, 0],
    w: [0, -1],
    W: [0, -1],
    s: [0, 1],
    S: [0, 1],
  };

  function refreshMove() {
    let x = 0;
    let y = 0;
    for (const k of keys) {
      const v = MOVE_KEYS[k];
      if (v) {
        x += v[0];
        y += v[1];
      }
    }
    const len = Math.hypot(x, y);
    state.moveX = len > 0 ? x / len : 0;
    state.moveY = len > 0 ? y / len : 0;
    state.sprint = keys.has('Shift') || keys.has('ShiftLeft') || keys.has('ShiftRight');
  }

  function onKeyDown(e) {
    if (e.repeat) return;
    const k = e.key;
    keys.add(k);
    state.anyPressed = true;
    if (k === ' ' || k === 'Spacebar') {
      state.passPressed = true;
      e.preventDefault();
    } else if (k === 'k' || k === 'K') {
      state.chargeStart = performance.now();
    } else if (k === 'x' || k === 'X') {
      state.lungePressed = true;
    } else if (k === 'p' || k === 'P' || k === 'Escape') {
      state.pausePressed = true;
    } else if (k === 'm' || k === 'M') {
      state.mutePressed = true;
    } else if (k === 'r' || k === 'R') {
      state.restartPressed = true;
    } else if (k === 'Enter') {
      state.anyPressed = true;
    }
    if (MOVE_KEYS[k] || k === ' ') refreshMove();
  }

  function onKeyUp(e) {
    keys.delete(e.key);
    if ((e.key === 'k' || e.key === 'K') && state.chargeStart > 0) {
      // Release: the final charge becomes a one-frame shot edge.
      state.shotReleased = Math.min(1, (performance.now() - state.chargeStart) / 800);
      state.chargeStart = 0;
      state.charge = 0;
    }
    refreshMove();
  }

  function onPointerMove(e) {
    const rect = canvas.getBoundingClientRect();
    state.pointer.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    state.pointer.y = ((e.clientY - rect.top) / rect.height) * canvas.height;
  }

  function onPointerDown(e) {
    onPointerMove(e);
    state.pointer.down = true;
    state.pointer.clicked = true;
    state.anyPressed = true;
  }

  function onPointerUp() {
    state.pointer.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);

  // Charge grows while K is held; the world reads state.charge each tick.
  state.update = (nowMs) => {
    if (state.chargeStart > 0) {
      state.charge = Math.min(1, (nowMs - state.chargeStart) / 800);
    }
  };

  // Consume the edge flags after the world has read them.
  state.consumeEdges = () => {
    state.passPressed = false;
    state.lungePressed = false;
    state.pausePressed = false;
    state.mutePressed = false;
    state.restartPressed = false;
    state.anyPressed = false;
    state.pointer.clicked = false;
    state.shotReleased = 0;
  };

  return state;
}
