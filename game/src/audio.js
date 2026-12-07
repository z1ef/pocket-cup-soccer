// Pocket Cup Soccer — all sound is synthesized with WebAudio: no audio
// files, no network. The context is created lazily on the first user
// gesture (browsers block audio before that) and every call is guarded, so
// headless runs without an audio device never throw.

export function createAudio() {
  const api = {
    muted: false,
    ctx: null,
    master: null,
  };

  function ensure() {
    if (api.ctx) return api.ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      api.ctx = new AC();
      api.master = api.ctx.createGain();
      api.master.gain.value = 0.5;
      api.master.connect(api.ctx.destination);
    } catch {
      api.ctx = null;
    }
    return api.ctx;
  }

  // A short oscillator blip with an exponential decay envelope.
  function blip(freq0, freq1, dur, type, vol) {
    const ctx = ensure();
    if (!ctx || api.muted) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq0, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freq1), t + dur);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(api.master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch {
      /* audio is decoration; never let it break the game */
    }
  }

  // Filtered noise — the crowd and the whistle's air.
  function noise(dur, vol, filterFreq, type = 'bandpass') {
    const ctx = ensure();
    if (!ctx || api.muted) return;
    try {
      const t = ctx.currentTime;
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = filterFreq;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(api.master);
      src.start(t);
      src.stop(t + dur);
    } catch {
      /* audio is decoration; never let it break the game */
    }
  }

  api.unlock = () => {
    const ctx = ensure();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  };
  api.kick = (power = 0.5) => blip(140 + power * 60, 55, 0.09, 'sine', 0.5);
  api.bounce = () => blip(220, 140, 0.05, 'triangle', 0.18);
  api.click = () => blip(880, 660, 0.05, 'square', 0.12);
  api.pass = () => blip(320, 240, 0.07, 'triangle', 0.22);
  api.whistle = (long = false) => {
    blip(2350, 2350, long ? 0.7 : 0.22, 'square', 0.1);
    noise(long ? 0.7 : 0.22, 0.05, 2400, 'highpass');
    if (long) setTimeout(() => blip(2350, 2350, 0.4, 'square', 0.1), 750);
  };
  api.cheer = () => {
    noise(1.6, 0.35, 900);
    noise(1.2, 0.2, 1600);
    blip(660, 990, 0.5, 'sine', 0.08);
  };
  api.goal = () => {
    api.cheer();
    api.whistle(false);
  };
  api.toggleMute = () => {
    api.muted = !api.muted;
    return api.muted;
  };
  return api;
}
