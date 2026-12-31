// sound.js — procedural Web Audio effects for the virtual fireworks game.
// Synthesized at runtime (shaped noise, inharmonic shimmer, soft thumps):
// no audio files, no music, no melodies. Failures are swallowed so audio
// never breaks gameplay.

const MASTER = 0.6;

let ctx = null;
let master = null;
let sfxBus = null;
let ambienceBus = null;
let noiseBuf = null;
let muted = false;
let ambienceStarted = false;
let ambienceTimer = 0;
let charge = null;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function chain(...nodes) {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  return nodes[0];
}

function stop(node, when) {
  try { node.stop(when); } catch (_) {}
}

function live() {
  return !!ctx && ctx.state === 'running';
}

function pan(value) {
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = clamp(value, -1, 1);
    return p;
  }
  return ctx.createGain();
}

function noise(at, loop = false) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = loop;
  src.start(at, rand(0, 2));
  return src;
}

function makeNoise(c, seconds) {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

// ---------------------------------------------------------------- lifecycle

function init(AC) {
  let c;
  try { c = new AC({ latencyHint: 'interactive' }); } catch (_) { c = new AC(); }
  try {
    const cMaster = c.createGain();
    cMaster.gain.value = muted ? 0 : MASTER;

    // Gentle safety glue in front of the master fader.
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -8;
    comp.knee.value = 12;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;

    const dry = c.createGain();
    dry.gain.value = 0.95;
    const amb = c.createGain();
    amb.gain.value = 0.85;
    dry.connect(comp);
    amb.connect(comp);
    comp.connect(cMaster);
    cMaster.connect(c.destination);

    const buf = makeNoise(c, 4);
    ctx = c;
    master = cMaster;
    sfxBus = dry;
    ambienceBus = amb;
    noiseBuf = buf;
    if (c.addEventListener) {
      c.addEventListener('statechange', () => {
        if (c.state === 'running') startAmbience();
      });
    }
  } catch (err) {
    try { c.close(); } catch (_) {}
    throw err;
  }
}

function kick() {
  if (!ctx) return;
  if (ctx.state !== 'running') {
    try {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }
  if (ctx.state === 'running') startAmbience();
}

// Call from a real pointer/keyboard/mute gesture. Never rejects.
export async function unlock() {
  try {
    if (ctx && ctx.state === 'closed') {
      ctx = null;
      ambienceStarted = false;
      charge = null;
    }
    const AC = (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) ||
      (typeof AudioContext !== 'undefined' ? AudioContext : null);
    if (!AC) return false;
    if (!ctx) init(AC);
    if (ctx.state !== 'running') {
      try {
        const p = ctx.resume();
        if (p && typeof p.then === 'function') await p;
      } catch (_) {}
    }
    if (ctx.state === 'running') {
      startAmbience();
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
}

export function mute(isMuted) {
  muted = !!isMuted;
  if (!ctx) return muted;
  try {
    const t = ctx.currentTime;
    const g = master.gain;
    g.cancelScheduledValues(t);
    if (muted) {
      g.setTargetAtTime(0, t, 0.035);
      g.setValueAtTime(0, t + 0.3);
    } else {
      g.setTargetAtTime(MASTER, t, 0.05);
      kick();
    }
  } catch (_) {}
  return muted;
}

// ---------------------------------------------------------------- ambience

function startAmbience() {
  if (ambienceStarted || !ctx || ctx.state !== 'running') return;
  ambienceStarted = true;
  const t = ctx.currentTime;
  const src = noise(t, true);

  // Low neighborhood hum.
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = rand(240, 300);
  lp.Q.value = 0.5;
  const bed = ctx.createGain();
  bed.gain.value = 0.05;
  chain(src, lp, bed, ambienceBus);

  // Soft night air.
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = rand(680, 860);
  bp.Q.value = 0.7;
  const air = ctx.createGain();
  air.gain.value = 0.02;
  chain(src, bp, air, ambienceBus);

  // Faint far-off hiss.
  const hp = ctx.createBiquadFilter();
  hp.type = 'bandpass';
  hp.frequency.value = rand(3200, 3800);
  hp.Q.value = 0.7;
  const hiss = ctx.createGain();
  hiss.gain.value = 0.0035;
  chain(src, hp, hiss, ambienceBus);

  // Sub-audio LFOs make the bed breathe slowly.
  const l1 = ctx.createOscillator();
  l1.frequency.value = rand(0.05, 0.09);
  const d1 = ctx.createGain();
  d1.gain.value = 0.008;
  l1.connect(d1);
  d1.connect(air.gain);
  l1.start(t);
  const l2 = ctx.createOscillator();
  l2.frequency.value = rand(0.03, 0.06);
  const d2 = ctx.createGain();
  d2.gain.value = 0.011;
  l2.connect(d2);
  d2.connect(bed.gain);
  l2.start(t);

  scheduleAmbience(rand(1400, 2800));
}

function scheduleAmbience(delay) {
  if (!ambienceStarted) return;
  ambienceTimer = setTimeout(() => {
    ambienceTimer = 0;
    if (!ambienceStarted || !ctx) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (live() && !muted && !hidden) {
      const pick = Math.random();
      if (pick < 0.7) cricketCluster();
      else if (pick < 0.86) tricyclePass();
      else nightGust();
      scheduleAmbience(rand(1700, 4300));
    } else {
      scheduleAmbience(rand(1400, 2800));
    }
  }, delay);
}

function cricketCluster() {
  if (!live()) return;
  let t = ctx.currentTime + 0.04;
  const panV = rand(-0.8, 0.8);
  const freq = rand(3900, 5100);
  const count = 2 + ((Math.random() * 3) | 0);
  for (let c = 0; c < count; c++) {
    const pulses = 3 + ((Math.random() * 4) | 0);
    const step = rand(0.05, 0.066);
    const plen = rand(0.026, 0.04);
    const src = noise(t);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq * rand(0.985, 1.015);
    bp.Q.value = rand(24, 34);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let p = 0; p < pulses; p++) {
      const pt = t + p * step;
      g.gain.setValueAtTime(0.0001, pt);
      g.gain.linearRampToValueAtTime(rand(0.022, 0.036), pt + 0.007);
      g.gain.linearRampToValueAtTime(0.0001, pt + plen);
    }
    chain(src, bp, g, pan(panV), ambienceBus);
    const len = pulses * step + 0.08;
    stop(src, t + len);
    t += len + rand(0.1, 0.22);
  }
}

function tricyclePass() {
  if (!live()) return;
  const t = ctx.currentTime + 0.05;
  const dur = rand(4.5, 6.5);
  const dir = Math.random() < 0.5 ? -1 : 1;
  const src = noise(t, true);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.8;
  const base = rand(120, 170);
  bp.frequency.setValueAtTime(base, t);
  bp.frequency.linearRampToValueAtTime(base * rand(1.15, 1.35), t + dur * 0.5);
  bp.frequency.linearRampToValueAtTime(base, t + dur);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 420;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.05, t + dur * 0.45);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (p) {
    p.pan.setValueAtTime(-0.85 * dir, t);
    p.pan.linearRampToValueAtTime(0.85 * dir, t + dur);
    chain(src, bp, lp, g, p, ambienceBus);
  } else {
    chain(src, bp, lp, g, ambienceBus);
  }
  stop(src, t + dur + 0.1);
}

function nightGust() {
  if (!live()) return;
  const t = ctx.currentTime + 0.05;
  const dur = rand(2.8, 4.2);
  const src = noise(t, true);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.9;
  const f = rand(420, 760);
  bp.frequency.setValueAtTime(f, t);
  bp.frequency.linearRampToValueAtTime(f * rand(1.25, 1.6), t + dur * 0.5);
  bp.frequency.linearRampToValueAtTime(f * 0.9, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.028, t + dur * 0.5);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  chain(src, bp, g, pan(rand(-0.6, 0.6)), ambienceBus);
  stop(src, t + dur + 0.1);
}

// ---------------------------------------------------------------- charge

function crackleLoop(ch) {
  const tick = () => {
    ch.timer = 0;
    if (charge !== ch || !ctx) return;
    if (live() && !muted) {
      const t = ctx.currentTime + 0.005;
      const n = noise(t);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = rand(2600, 4200);
      const g = ctx.createGain();
      const len = rand(0.02, 0.05);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(rand(0.025, 0.06) * ch.s, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      chain(n, hp, g, pan(rand(-0.3, 0.3)), sfxBus);
      stop(n, t + len + 0.05);
    }
    ch.timer = setTimeout(tick, rand(70, 190));
  };
  ch.timer = setTimeout(tick, rand(70, 170));
}

function startCharge(s) {
  if (charge) endCharge(0.1, false);
  const t = ctx.currentTime;
  const rise = 1.7 + Math.random() * 0.4;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;

  // Rising low whoosh.
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.1;
  bp.frequency.setValueAtTime(170, t);
  bp.frequency.exponentialRampToValueAtTime(rand(900, 1250), t + rise);
  const g1 = ctx.createGain();
  g1.gain.setValueAtTime(0.0001, t);
  g1.gain.exponentialRampToValueAtTime(0.26 * Math.min(s, 1.6), t + 1.1);

  // High fuse hiss.
  const hp = ctx.createBiquadFilter();
  hp.type = 'bandpass';
  hp.Q.value = 0.9;
  hp.frequency.setValueAtTime(2400, t);
  hp.frequency.exponentialRampToValueAtTime(rand(4600, 5600), t + rise);
  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0.0001, t);
  g2.gain.exponentialRampToValueAtTime(0.065 * Math.min(s, 1.6), t + 1.5);

  // Gentle sub-audio flutter.
  const fl = ctx.createOscillator();
  fl.frequency.value = rand(8, 12);
  const fg = ctx.createGain();
  fg.gain.setValueAtTime(0.0001, t);
  fg.gain.exponentialRampToValueAtTime(0.028 * s, t + 1.4);
  fl.connect(fg);
  fg.connect(g1.gain);

  const p = pan(rand(-0.12, 0.12));
  src.connect(bp);
  bp.connect(g1);
  g1.connect(p);
  src.connect(hp);
  hp.connect(g2);
  g2.connect(p);
  p.connect(sfxBus);

  const ch = { s, filters: [bp, hp], gains: [g1, g2], stops: [src, fl], timer: 0 };
  charge = ch;
  src.start(t, rand(0, 2));
  fl.start(t);
  crackleLoop(ch);
}

// Fades the held charge out; `falling` sweeps filters down for a cancel feel.
function endCharge(fade, falling) {
  const ch = charge;
  if (!ch) return;
  charge = null;
  if (ch.timer) clearTimeout(ch.timer);
  const t = ctx.currentTime;
  for (const f of ch.filters) {
    try {
      const v = Math.max(30, f.frequency.value);
      f.frequency.cancelScheduledValues(t);
      f.frequency.setValueAtTime(v, t);
      if (falling) f.frequency.exponentialRampToValueAtTime(Math.max(40, v * 0.12), t + Math.max(fade, 0.2));
    } catch (_) {}
  }
  for (const g of ch.gains) {
    try {
      const v = Math.max(0.0001, g.gain.value);
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + fade);
    } catch (_) {}
  }
  for (const n of ch.stops) stop(n, t + fade + 0.08);
}

// ---------------------------------------------------------------- effects

function cancelWhoosh(s) {
  const t = ctx.currentTime + 0.005;
  const dur = 0.26;
  const n = noise(t);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.5;
  bp.frequency.setValueAtTime(rand(1300, 1700), t);
  bp.frequency.exponentialRampToValueAtTime(rand(140, 200), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.15 * s, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  chain(n, bp, g, pan(rand(-0.25, 0.25)), sfxBus);
  stop(n, t + dur + 0.08);
}

function fizzAt(t, dur, s, panV) {
  const n = noise(t);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.3;
  bp.frequency.setValueAtTime(rand(3600, 4800), t);
  bp.frequency.exponentialRampToValueAtTime(rand(5200, 7000), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12 * Math.min(s, 1.5), t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  chain(n, bp, g, pan(panV), sfxBus);
  stop(n, t + dur + 0.08);
}

function blastAt(t, s, panV, tail) {
  const amp = Math.min(1.3, s) * rand(0.86, 1.04);

  // Broadband body collapsing into low frequencies.
  const n = noise(t);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.8;
  lp.frequency.setValueAtTime(rand(1700, 2600) * (0.75 + 0.3 * s), t);
  lp.frequency.exponentialRampToValueAtTime(rand(110, 170), t + rand(0.45, 0.72));
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.42 * amp, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + rand(0.55, 0.82));
  chain(n, lp, g, pan(panV * 0.5), sfxBus);
  stop(n, t + 1);

  // Soft low thump for weight.
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(rand(80, 102), t);
  o.frequency.exponentialRampToValueAtTime(rand(32, 42), t + 0.24);
  const tg = ctx.createGain();
  tg.gain.setValueAtTime(0.0001, t);
  tg.gain.exponentialRampToValueAtTime(0.36 * amp, t + 0.008);
  tg.gain.exponentialRampToValueAtTime(0.0001, t + rand(0.28, 0.38));
  chain(o, tg, sfxBus);
  o.start(t);
  stop(o, t + 0.45);

  // Bright pop transient.
  const pop = noise(t);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = rand(1500, 2300);
  const pg = ctx.createGain();
  pg.gain.setValueAtTime(0.0001, t);
  pg.gain.exponentialRampToValueAtTime(0.22 * amp, t + 0.004);
  pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  chain(pop, hp, pg, pan(panV), sfxBus);
  stop(pop, t + 0.2);

  if (!tail) return;

  // Crackling embers scattered after the burst.
  const grains = Math.round(rand(6, 10) + 4 * amp);
  const spread = rand(0.32, 0.66) * Math.min(1.2, 0.55 + 0.4 * s);
  for (let i = 0; i < grains; i++) {
    const gt = t + 0.07 + Math.random() * spread;
    const gn = noise(gt);
    const gb = ctx.createBiquadFilter();
    gb.type = 'bandpass';
    gb.Q.value = rand(2.5, 7);
    gb.frequency.value = rand(1800, 5200);
    const gg = ctx.createGain();
    const len = rand(0.015, 0.055);
    gg.gain.setValueAtTime(0.0001, gt);
    gg.gain.exponentialRampToValueAtTime(rand(0.05, 0.13) * amp, gt + 0.003);
    gg.gain.exponentialRampToValueAtTime(0.0001, gt + len);
    chain(gn, gb, gg, pan(clamp(panV + rand(-0.45, 0.45), -1, 1)), sfxBus);
    stop(gn, gt + len + 0.05);
  }
}

function finale(s) {
  const at = ctx.currentTime + 0.01;
  replayAt(at, s);
  fizzAt(at + 0.26, 0.39, s * 0.7, rand(-0.2, 0.2));
}

function sparkAt(t, s) {
  const amp = Math.min(s, 1.6);
  // Two short sizzles plus a few bright ticks.
  fizzAt(t, rand(0.12, 0.2), amp, rand(-0.45, 0.45));
  fizzAt(t + rand(0.035, 0.06), rand(0.15, 0.26), amp * 0.8, rand(-0.6, 0.6));
  const ticks = 1 + ((Math.random() * 2.2) | 0);
  for (let i = 0; i < ticks; i++) {
    const at = t + rand(0.02, 0.2);
    const n = noise(at);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = rand(4, 9);
    bp.frequency.value = rand(2800, 5600);
    const g = ctx.createGain();
    const len = rand(0.02, 0.045);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.2 * amp, at + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    chain(n, bp, g, pan(rand(-0.6, 0.6)), sfxBus);
    stop(n, at + len + 0.05);
  }
}

function chimeAt(t, s) {
  const amp = Math.min(s, 1.6);
  const base = rand(1900, 2800);
  // Two quick glassy shimmers built from inharmonic partials and airy noise.
  for (let k = 0; k < 2; k++) {
    const at = t + k * rand(0.045, 0.08);
    const f = k ? base * rand(1.35, 2.05) : base;
    const level = 0.13 * amp * (k ? 0.55 : 1);
    const ratio = [1, 2.76, 5.4];
    const lvl = [1, 0.42, 0.2];
    const dec = [rand(0.26, 0.4), rand(0.13, 0.2), rand(0.06, 0.1)];
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * ratio[i] * rand(0.996, 1.004);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(level * lvl[i], at + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dec[i]);
      chain(o, g, pan(rand(-0.35, 0.35)), sfxBus);
      o.start(at);
      stop(o, at + dec[i] + 0.05);
    }
    const n = noise(at);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = rand(4500, 6200);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, at);
    ng.gain.exponentialRampToValueAtTime(0.055 * amp, at + 0.005);
    ng.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
    chain(n, hp, ng, pan(rand(-0.5, 0.5)), sfxBus);
    stop(n, at + 0.16);
  }
}

function replayAt(t, s) {
  const dur = 0.36;
  const n = noise(t);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.3;
  bp.frequency.setValueAtTime(rand(320, 420), t);
  bp.frequency.exponentialRampToValueAtTime(rand(1700, 2300), t + dur * 0.52);
  bp.frequency.exponentialRampToValueAtTime(rand(430, 560), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.2 * Math.min(s, 1.6), t + dur * 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const p = pan(-0.3);
  if (p.pan) {
    p.pan.setValueAtTime(-0.3, t);
    p.pan.linearRampToValueAtTime(0.3, t + dur);
  }
  chain(n, bp, g, p, sfxBus);
  stop(n, t + dur + 0.08);
}

export function effect(name, strength = 1) {
  try {
    const n = Number(strength);
    const s = clamp(Number.isFinite(n) ? n : 1, 0.2, 2);
    if (!ctx || ctx.state === 'closed') return;
    kick();
    switch (name) {
      case 'charge':
        startCharge(s);
        break;
      case 'cancel':
        if (charge) endCharge(0.26, true);
        else cancelWhoosh(s);
        break;
      case 'blast':
        endCharge(0.06, false);
        blastAt(ctx.currentTime + 0.012, s, rand(-0.3, 0.3), true);
        break;
      case 'chime':
        chimeAt(ctx.currentTime + 0.006, s);
        break;
      case 'finale':
        endCharge(0.06, false);
        finale(s);
        break;
      case 'spark':
        sparkAt(ctx.currentTime + 0.006, s);
        break;
      case 'replay':
        replayAt(ctx.currentTime + 0.006, s);
        break;
      default:
        break;
    }
  } catch (_) {}
}


