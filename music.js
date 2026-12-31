// Original instrumental loops for the barangay party. No samples, no copied songs.
// Nothing starts until play() runs inside a user gesture.

export const tracks = [
  { id: "budots", title: "Purok Bounce", style: "Orihinal na Budots", bpm: 150, bars: 8 },
  { id: "party", title: "Media Noche Mix", style: "Party", bpm: 128, bars: 8 },
  { id: "fiesta", title: "Fiesta sa Kanto", style: "Fiesta", bpm: 112, bars: 8 },
  { id: "edm", title: "Alas-Dose", style: "Sayaw", bpm: 132, bars: 8 },
  { id: "nye", title: "Bagong Taon", style: "Salubong", bpm: 120, bars: 8 },
  { id: "disco", title: "Disco ni Kuya", style: "Disco", bpm: 116, bars: 8 },
];

const MASTER = 0.22;
let ctx = null;
let bus = null;
let noiseBuf = null;
let level = 0.7;
let muted = false;
let playing = false;
let index = 0;
let shuffle = false;
let repeat = "off";
let step = 0;
let nextTime = 0;
let timer = 0;
let generation = 0;
const listeners = new Set();

function emit() {
  const track = tracks[index];
  for (const listener of listeners) listener({ playing, index, shuffle, repeat, track });
}

export function onChange(listener) {
  listeners.add(listener);
  emit();
  return () => listeners.delete(listener);
}

export function current() {
  return { playing, index, shuffle, repeat, track: tracks[index] };
}

function targetGain() {
  return muted ? 0 : MASTER * level;
}

function applyGain(seconds = 0.05) {
  if (!bus || !ctx) return;
  try {
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setTargetAtTime(targetGain(), ctx.currentTime, seconds);
  } catch { /* closed */ }
}

function makeNoise(audio) {
  const length = Math.floor(audio.sampleRate * 1);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function envGain(at, peak, dur) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  gain.connect(bus);
  return gain;
}

function tone(at, freq, dur, type, peak) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  osc.connect(envGain(at, peak, dur));
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

function kick(at, amount = 1) {
  const osc = ctx.createOscillator();
  osc.frequency.setValueAtTime(148, at);
  osc.frequency.exponentialRampToValueAtTime(46, at + 0.09);
  const gain = envGain(at, 0.7 * amount, 0.16);
  osc.connect(gain);
  osc.start(at);
  osc.stop(at + 0.18);
}

function hat(at, open = false) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = open ? 5000 : 7000;
  const gain = envGain(at, open ? 0.08 : 0.045, open ? 0.12 : 0.035);
  src.connect(filter);
  filter.connect(gain);
  src.start(at);
  src.stop(at + (open ? 0.14 : 0.05));
}

function clap(at) {
  tone(at, 180, 0.09, "triangle", 0.12);
  hat(at, true);
}

function bass(at, freq, dur = 0.18) {
  tone(at, freq, dur, "sine", 0.28);
  tone(at, freq * 2, dur * 0.7, "triangle", 0.05);
}

function stab(at, freq, dur = 0.14) {
  tone(at, freq, dur, "sawtooth", 0.045);
  tone(at, freq * 1.5, dur * 0.8, "square", 0.02);
}

function chime(at, freq) {
  tone(at, freq, 0.35, "sine", 0.08);
  tone(at, freq * 2.01, 0.22, "sine", 0.03);
}

const A = 110;
function note(semis) {
  return A * 2 ** (semis / 12);
}

function pattern(id, beat, at) {
  const stepInBar = beat % 16;
  if (id === "budots") {
    if ([0, 3, 6, 8, 11, 14].includes(stepInBar)) kick(at, stepInBar % 6 === 0 ? 1 : 0.72);
    if (stepInBar % 2 === 1) hat(at);
    if (stepInBar === 4 || stepInBar === 12) clap(at);
    const bassLine = [0, , , 0, , , 3, , 0, , , -2, , , 3];
    if (bassLine[stepInBar] !== undefined) bass(at, note(bassLine[stepInBar] - 12), 0.12);
    if (stepInBar === 0 || stepInBar === 8) stab(at, note([0, 3, 7][Math.floor(beat / 16) % 3] + 12), 0.09);
    return;
  }
  if (id === "party") {
    if (stepInBar % 4 === 0) kick(at);
    if (stepInBar === 4 || stepInBar === 12) clap(at);
    if (stepInBar % 2 === 1) hat(at, stepInBar === 7);
    if ([0, 4, 7, 8, 12].includes(stepInBar)) bass(at, note([0, 0, 5, 0, 7][[0, 4, 7, 8, 12].indexOf(stepInBar)] - 12));
    if (stepInBar === 0) stab(at, note(12), 0.18);
    if (stepInBar === 10) stab(at, note(15), 0.1);
    return;
  }
  if (id === "fiesta") {
    if (stepInBar === 0 || stepInBar === 8) kick(at, 0.7);
    if (stepInBar === 4 || stepInBar === 12) clap(at);
    if (stepInBar % 4 === 2) hat(at, true);
    const pluck = [0, , 4, , 7, , 4, , 0, , 3, , 7, , 4];
    if (pluck[stepInBar] !== undefined) chime(at, note(pluck[stepInBar] + 12));
    if (stepInBar === 0 || stepInBar === 10) bass(at, note(-12), 0.22);
    return;
  }
  if (id === "edm") {
    if (stepInBar % 4 === 0) kick(at, 1);
    if (stepInBar % 2 === 0) hat(at, stepInBar % 8 === 4);
    if (stepInBar === 4 || stepInBar === 12) clap(at);
    if ([0, 3, 6, 8, 11, 14].includes(stepInBar)) bass(at, note(stepInBar < 8 ? -12 : -10), 0.1);
    if (stepInBar === 0 || stepInBar === 6) stab(at, note(19), 0.16);
    return;
  }
  if (id === "nye") {
    if (stepInBar % 4 === 0) kick(at, 0.85);
    if (stepInBar === 4 || stepInBar === 12) clap(at);
    if (stepInBar % 2 === 1) hat(at);
    const bells = [0, , 4, , 7, , 12, , 7, , 4, , 0, , 7];
    if (bells[stepInBar] !== undefined) chime(at, note(bells[stepInBar] + 12));
    if (stepInBar === 0 || stepInBar === 8) bass(at, note(-12), 0.2);
    return;
  }
  if (stepInBar % 4 === 0) kick(at, 0.8);
  if (stepInBar % 4 === 2) bass(at, note(stepInBar < 8 ? -12 : -5), 0.16);
  if (stepInBar === 4 || stepInBar === 12) clap(at);
  if (stepInBar % 2 === 1) hat(at, true);
  if (stepInBar === 0) stab(at, note(12), 0.22);
  if (stepInBar === 8) stab(at, note(7), 0.18);
}

function ensure() {
  if (ctx && ctx.state !== "closed") return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  ctx = new AudioContext({ latencyHint: "interactive" });
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 8;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.18;
  bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(compressor);
  compressor.connect(ctx.destination);
  noiseBuf = makeNoise(ctx);
}

async function resume() {
  ensure();
  if (ctx.state !== "running") await ctx.resume().catch(() => {});
  return ctx.state === "running";
}

function loop() {
  const token = generation;
  const run = () => {
    if (!playing || token !== generation || !ctx) return;
    const horizon = ctx.currentTime + 0.18;
    while (nextTime < horizon && playing) {
      const track = tracks[index];
      const stepDur = 60 / track.bpm / 4;
      pattern(track.id, step, nextTime);
      step += 1;
      nextTime += stepDur;
      if (step >= 16 * track.bars) finishCycle();
    }
    timer = setTimeout(run, 25);
  };
  run();
}

function finishCycle() {
  if (repeat === "one") {
    step = 0;
    return;
  }
  if (repeat === "off") {
    playing = false;
    clearTimeout(timer);
    applyGain(0.12);
    emit();
    return;
  }
  index = shuffle ? randomIndex() : (index + 1) % tracks.length;
  step = 0;
  emit();
}

function randomIndex() {
  if (tracks.length < 2) return 0;
  let next = index;
  while (next === index) next = Math.floor(Math.random() * tracks.length);
  return next;
}

function queueIndex(next) {
  index = next;
  step = 0;
  emit();
}

export async function play() {
  if (!(await resume())) return false;
  if (playing) return true;
  playing = true;
  generation += 1;
  nextTime = ctx.currentTime + 0.06;
  step = 0;
  applyGain(0.08);
  loop();
  emit();
  return true;
}

export function pause() {
  playing = false;
  generation += 1;
  clearTimeout(timer);
  applyGain(0.08);
  emit();
}

export async function toggle() {
  if (playing) {
    pause();
    return false;
  }
  return play();
}

export function select(next) {
  const value = ((next % tracks.length) + tracks.length) % tracks.length;
  if (!playing) {
    index = value;
    emit();
    return;
  }
  fadeTo(value);
}

function fadeTo(next) {
  if (!ctx || !bus) {
    index = next;
    emit();
    return;
  }
  const now = ctx.currentTime;
  bus.gain.cancelScheduledValues(now);
  bus.gain.setValueAtTime(bus.gain.value, now);
  bus.gain.linearRampToValueAtTime(0.0001, now + 0.22);
  generation += 1;
  setTimeout(() => {
    index = next;
    step = 0;
    if (playing && ctx) {
      nextTime = ctx.currentTime + 0.05;
      bus.gain.setValueAtTime(0.0001, ctx.currentTime);
      bus.gain.linearRampToValueAtTime(targetGain(), ctx.currentTime + 0.28);
      loop();
    }
    emit();
  }, 220);
}

export function next() {
  select(shuffle ? randomIndex() : (index + 1) % tracks.length);
}

export function previous() {
  select(shuffle ? randomIndex() : (index - 1 + tracks.length) % tracks.length);
}

export function setShuffle(on) {
  shuffle = !!on;
  emit();
  return shuffle;
}

export function cycleRepeat() {
  repeat = repeat === "off" ? "all" : repeat === "all" ? "one" : "off";
  emit();
  return repeat;
}

export function volume(value) {
  const next = Number(value);
  if (Number.isFinite(next)) level = Math.min(1, Math.max(0, next));
  applyGain();
  return level;
}

export function mute(isMuted) {
  muted = !!isMuted;
  applyGain();
  return muted;
}
