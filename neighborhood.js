// Original procedural New Year neighborhood. No samples, no music, no noise bed.
// Short motorcycle passes, horns, and fireworks on a slow clock. Nothing loops.

const MASTER = 0.5;
const MIN_GAP = 1400;
const MOTO_GAP = 4;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

let ctx = null;
let master = null;
let bus = null;
let motoBus = null;
let carBus = null;
let noiseBuf = null;
let muted = false;
let level = 0.8;
let motoLevel = 1;
let carLevel = 1;
let energy = 0.42;
let timer = 0;
let motorTimer = 0;
let motorShow = false;
let continuousRev = true;
let motorProfile = "loud";
let started = false;
let lastMoto = -MOTO_GAP;
let lastCar = -10;

function chain(...nodes) {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  return nodes.at(-1);
}

function stop(node, when) {
  try { node.stop(when); } catch { /* already stopped */ }
}

function live() {
  return ctx && ctx.state === "running" && !muted;
}

function pan(value) {
  const amount = clamp(value, -1, 1);
  if (ctx.createStereoPanner) {
    const node = ctx.createStereoPanner();
    node.pan.value = amount;
    return node;
  }
  return ctx.createGain();
}

function noise(at, dur) {
  const length = Math.min(0.8, Math.max(0.008, dur));
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = false;
  const room = Math.max(0, (noiseBuf.duration || 2) - length);
  src.start(at, room > 0 ? rand(0, room) : 0, length);
  stop(src, at + length);
  return src;
}

function makeNoise(audio) {
  const length = Math.floor(audio.sampleRate * 2);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function applyGain() {
  if (!master || !ctx) return;
  const target = muted ? 0 : MASTER * level * (0.72 + energy * 0.35);
  try {
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(target, ctx.currentTime, 0.05);
  } catch { /* closed context */ }
}

function envGain(at, peak, attack, dur) {
  const gain = ctx.createGain();
  const top = Math.max(0.001, peak);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(top, at + Math.max(0.002, attack));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(attack + 0.004, dur));
  return gain;
}

function engine(at, dur, fundamental, loud, from, to, dest, wave, allowOverlap = false) {
  const target = dest || bus;
  const isCar = target === carBus;
  const last = isCar ? lastCar : lastMoto;
  if (!allowOverlap && at - last < (isCar ? 1.2 : MOTO_GAP)) return;
  if (isCar) lastCar = at; else lastMoto = at;
  const osc = ctx.createOscillator();
  osc.type = wave || (Math.random() < 0.5 ? "sawtooth" : "square");
  osc.frequency.setValueAtTime(fundamental * 0.88, at);
  osc.frequency.linearRampToValueAtTime(fundamental * rand(1.12, 1.4), at + dur * 0.38);
  osc.frequency.linearRampToValueAtTime(fundamental * 0.76, at + dur);
  const body = ctx.createBiquadFilter();
  body.type = "lowpass";
  body.frequency.setValueAtTime(rand(160, 280), at);
  body.frequency.linearRampToValueAtTime(rand(320, 640), at + dur * 0.34);
  body.frequency.linearRampToValueAtTime(rand(140, 260), at + dur);
  body.Q.value = 0.6;
  const tone = ctx.createGain();
  tone.gain.value = 0.28 * loud;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.linearRampToValueAtTime(1, at + Math.min(0.1, dur * 0.28));
  env.gain.linearRampToValueAtTime(0.0001, at + dur);
  const side = pan(from);
  if (side.pan) side.pan.linearRampToValueAtTime(to, at + dur);
  chain(osc, body, tone, env, side, target);
  osc.start(at);
  stop(osc, at + dur + 0.02);
}

function passBy() {
  const at = ctx.currentTime + 0.02;
  engine(at, rand(0.9, 1.35), rand(52, 84), rand(0.7, 1), rand(-1, -0.55), rand(0.55, 1), motoBus);
}

function rev() {
  const at = ctx.currentTime + 0.02;
  const where = rand(-0.8, 0.8);
  engine(at, rand(0.22, 0.46), rand(58, 92), rand(0.26, 0.5), where, where + rand(-0.06, 0.06), motoBus);
}

function carRev() {
  const at = ctx.currentTime + 0.02;
  const where = rand(-0.8, 0.8);
  engine(at, rand(0.5, 1.05), rand(38, 60), rand(0.35, 0.68), where, where + rand(-0.1, 0.1), carBus, "square", true);
}

function motoRev() {
  const profiles = [
    { f: 52, w: "sawtooth" },
    { f: 68, w: "square" },
    { f: 84, w: "sawtooth" },
    { f: 102, w: "triangle" },
    { f: 45, w: "square" },
  ];
  const profile = profiles[Math.floor(Math.random() * profiles.length)];
  const at = ctx.currentTime + 0.02;
  const where = rand(-0.95, 0.95);
  engine(at, rand(0.35, 0.9), profile.f * rand(0.9, 1.14), rand(0.55, 1), where, where + rand(-0.18, 0.18), motoBus, profile.w, true);
}

function horn() {
  const at = ctx.currentTime + 0.01;
  const dur = rand(0.1, 0.26);
  const root = rand(320, 460);
  for (const freq of [root, root * rand(1.22, 1.48)]) {
    const osc = ctx.createOscillator();
    osc.type = "square";
    osc.frequency.value = freq;
    const gain = envGain(at, 0.055, 0.016, dur);
    chain(osc, gain, pan(rand(-0.8, 0.8)), carBus || bus);
    osc.start(at);
    stop(osc, at + dur + 0.03);
  }
}

function spark(at, where, peak) {
  const dur = rand(0.012, 0.036);
  const src = noise(at, dur);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = rand(1600, 4800);
  filter.Q.value = rand(1.4, 3.2);
  chain(src, filter, envGain(at, peak, 0.003, dur), pan(where), bus);
}

function crackle(at, where) {
  const count = 6 + Math.floor(Math.random() * 5);
  for (let i = 0; i < count; i++) {
    spark(at + i * rand(0.028, 0.06), where + rand(-0.16, 0.16), rand(0.03, 0.07));
  }
}

function boom(at, loud, where, distance) {
  const side = clamp(where + rand(-0.16, 0.16), -1, 1);
  const pitch = rand(0.86, 1.16);
  const near = 1 - clamp(distance, 0, 1) * 0.5;
  const weight = clamp(loud, 0.15, 1) * near;
  const startF = 90 * pitch;
  const endF = Math.max(24, 32 * pitch * rand(0.92, 1.08));

  const clickDur = 0.015;
  const click = noise(at, clickDur);
  const high = ctx.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = rand(2400, 4600);
  chain(click, high, envGain(at, 0.05 * weight, 0.002, clickDur), pan(side), bus);

  const thumpDur = rand(0.2, 0.36);
  const thump = ctx.createOscillator();
  thump.type = "sine";
  thump.frequency.setValueAtTime(startF, at);
  thump.frequency.exponentialRampToValueAtTime(endF, at + thumpDur);
  chain(thump, envGain(at, 0.16 * weight, 0.01, thumpDur), pan(side), bus);
  thump.start(at);
  stop(thump, at + thumpDur + 0.02);

  const bodyDur = rand(0.16, 0.42);
  const body = noise(at, bodyDur);
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.setValueAtTime(rand(480, 760), at);
  low.frequency.exponentialRampToValueAtTime(rand(140, 240), at + bodyDur);
  chain(body, low, envGain(at, 0.07 * weight, 0.008, bodyDur), pan(side), bus);

  const ticks = 4 + Math.floor(Math.random() * 4);
  let tickAt = at + bodyDur * 0.7;
  for (let i = 0; i < ticks; i++) {
    spark(tickAt, clamp(side + rand(-0.2, 0.2), -1, 1), rand(0.012, 0.028) * weight);
    tickAt += rand(0.03, 0.055);
  }

  const echoAt = at + rand(0.16, 0.28);
  const echoDur = thumpDur * 0.62;
  const echo = ctx.createOscillator();
  echo.type = "sine";
  echo.frequency.setValueAtTime(startF * 0.82, echoAt);
  echo.frequency.exponentialRampToValueAtTime(Math.max(22, endF * 0.9), echoAt + echoDur);
  chain(echo, envGain(echoAt, 0.035 * weight, 0.012, echoDur), pan(clamp(side * 0.55 + rand(-0.1, 0.1), -1, 1)), bus);
  echo.start(echoAt);
  stop(echo, echoAt + echoDur + 0.02);
}

function whistle(at, where) {
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(rand(520, 760), at);
  osc.frequency.exponentialRampToValueAtTime(rand(1600, 2400), at + 0.58);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.linearRampToValueAtTime(0.045, at + 0.08);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.62);
  chain(osc, gain, pan(where), bus);
  osc.start(at);
  stop(osc, at + 0.66);
  boom(at + 0.6, 0.5, where, 0.4);
}

function rapid(at, where) {
  const count = 5 + Math.floor(Math.random() * 4);
  for (let i = 0; i < count; i++) {
    boom(at + i * rand(0.07, 0.12), rand(0.22, 0.4), where + rand(-0.2, 0.2), rand(0.35, 0.7));
  }
}

function burst() {
  if (!live()) return;
  const where = rand(-1, 1);
  const at = ctx.currentTime + 0.02;
  const roll = Math.random();
  if (roll < 0.22) {
    if (at - lastMoto >= MOTO_GAP) {
      if (Math.random() < 0.62) passBy();
      else rev();
    } else boom(at, rand(0.35, 0.7), where, rand(0.3, 0.75));
  } else if (roll < 0.34) horn();
  else if (roll < 0.58) boom(at, rand(0.4, 0.78), where, rand(0.25, 0.8));
  else if (roll < 0.74) crackle(at, where);
  else if (roll < 0.88) whistle(at, where);
  else rapid(at, where);
}

function schedule() {
  clearTimeout(timer);
  const extra = energy > 0.85 ? rand(0, 1100) : rand(500, 2600);
  const gap = MIN_GAP + extra;
  timer = setTimeout(() => {
    burst();
    if (started) schedule();
  }, gap);
}

function applyEngineGains() {
  if (!ctx || !motoBus || !carBus) return;
  try {
    const boost = motorShow ? (motorProfile === "full" ? 1.35 : motorProfile === "loud" ? 1.15 : 0.95) : 0.9;
    motoBus.gain.setTargetAtTime(motoLevel * boost, ctx.currentTime, 0.05);
    carBus.gain.setTargetAtTime(carLevel * boost, ctx.currentTime, 0.05);
  } catch { /* closed */ }
}

function motorTick() {
  motorTimer = 0;
  if (!motorShow) return;
  if (live()) {
    const voices = motorProfile === "full" ? 2 + (Math.random() < 0.5 ? 1 : 0) : motorProfile === "loud" ? (Math.random() < 0.75 ? 1 : 2) : 1;
    for (let i = 0; i < voices; i++) {
      if (continuousRev || Math.random() < 0.4) motoRev();
      else passBy();
    }
    if (Math.random() < (motorProfile === "full" ? 0.18 : 0.08)) carRev();
    if (Math.random() < (motorProfile === "full" ? 0.06 : 0.025)) horn();
  }
  const gap = motorProfile === "full" ? rand(90, 280) : motorProfile === "loud" ? rand(220, 650) : rand(520, 1200);
  motorTimer = setTimeout(motorTick, muted ? 650 : gap);
}

function init(AudioContext) {
  const audio = new AudioContext({ latencyHint: "interactive" });
  const output = audio.createGain();
  output.gain.value = muted ? 0 : MASTER * level;
  const compressor = audio.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.knee.value = 10;
  compressor.ratio.value = 8;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.24;
  compressor.connect(output);
  output.connect(audio.destination);
  ctx = audio;
  master = output;
  bus = compressor;
  motoBus = audio.createGain();
  motoBus.connect(bus);
  carBus = audio.createGain();
  carBus.connect(bus);
  noiseBuf = makeNoise(audio);
  applyEngineGains();
}

export async function unlock() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return false;
    if (!ctx || ctx.state === "closed") init(AudioContext);
    if (ctx.state !== "running") await ctx.resume().catch(() => {});
    if (ctx.state !== "running") return false;
    if (!started) {
      started = true;
      schedule();
    }
    applyGain();
    return true;
  } catch {
    return false;
  }
}

export function mute(isMuted) {
  muted = !!isMuted;
  applyGain();
  return muted;
}

export function volume(value) {
  const next = Number(value);
  level = clamp(Number.isFinite(next) ? next : level, 0, 1);
  applyGain();
  return level;
}

export function intensity(value) {
  const next = Number(value);
  energy = clamp(Number.isFinite(next) ? next : energy, 0.2, 1.45);
  applyGain();
  return energy;
}

export function setMotorShow(on, profile = "loud", continuous = true) {
  motorShow = !!on;
  if (["normal", "loud", "full"].includes(profile)) motorProfile = profile;
  continuousRev = !!continuous;
  applyEngineGains();
  clearTimeout(motorTimer);
  motorTimer = 0;
  if (motorShow) motorTimer = setTimeout(motorTick, 60);
  return { on: motorShow, profile: motorProfile, continuous: continuousRev };
}

export function motorState() {
  return { on: motorShow, profile: motorProfile, continuous: continuousRev, moto: motoLevel, car: carLevel };
}

export function motoVolume(value) {
  const next = Number(value);
  if (Number.isFinite(next)) motoLevel = clamp(next, 0, 1);
  applyEngineGains();
  return motoLevel;
}

export function carVolume(value) {
  const next = Number(value);
  if (Number.isFinite(next)) carLevel = clamp(next, 0, 1);
  applyEngineGains();
  return carLevel;
}

export function cue(kind, where = 0, distance = 0.35) {
  if (!live()) return;
  const at = ctx.currentTime + 0.012;
  const side = clamp(where, -1, 1);
  if (kind === "crackle") crackle(at, side);
  else if (kind === "whistle") whistle(at, side);
  else if (kind === "rapid" || kind === "burst") rapid(at, side);
  else if (kind === "launch") whistle(at, side);
  else if (kind === "moto") passBy();
  else if (kind === "horn") horn();
  else boom(at, 0.72, side, distance);
}
