import { applyCanvas2d } from "./blood-canvas2d.min.js?v=9";
import { unlock, mute, effect, volume } from "./sound.js?v=9";
import { unlock as wakeTown, mute as muteTown, volume as townVolume, intensity, cue, setMotorShow, motoVolume as motoGain, carVolume as carGain } from "./neighborhood.js?v=9";
import * as music from "./music.js?v=9";

const scene = document.querySelector(".scene");
const get = (selector) => scene.querySelector(selector);
const canvas = get("#sky");
const landscape = get(".landscape");
const ignite = get(".ignite");
const label = get(".ignite-label span");
const meter = get(".meter");
const noHold = get(".no-hold");
const instruction = get("#instruction");
const quote = get(".quote");
const greeting = get(".greeting");
const sound = get(".sound");
const report = get(".report");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const phases = ["idle", "charging", "show", "finale", "report"];
const release = 0, hold = 1, spark = 2, replay = 3, auto = 4;
const reactions = [
  [450, "Nanay", "Yung lumpia! Takpan n’yo, papasukan ng 2026!"],
  [4700, "Kuya Jun", "Pahinaan n’yo ’yan! Ako na next sa videoke."],
  [8850, "Aling Nena", "Akala ko brownout. Nag-day mode lang pala."],
  [14800, "Kapitbahay", "Ma, pati mga bituin nakiki-talón!"],
];
const booms = [420, 1250, 2710, 4090, 5700, 7450, 8830, 10500, 12000, 13700, 15100, 17200];
const discoveries = [
  ["Aling Nena", "May torotot pa. Yung sukli, kendi na lang ha?"],
  ["Kuya Jun", "I-reserve mo ’ko sa videoke. Pangatlong last song ko na ’to."],
];
const awards = [
  ["Marites, inter-barangay division. Naka-zoom pa.", "Certified Bituin ng Purok"],
  ["Si Kuya Jun. Nag-100 daw kahit naka-mute ang mic.", "Barangay Certified: Walang Kupas"],
  ["Si Tita Baby. Sinama na sa family group chat.", "Official Tagasindi ng 2027"],
];
let wasm;
let handle;
let canvasBuffer;
const canvasCapacity = 65535;
let phase = "idle";
let muted = false;
let cursor = 0;
let reaction = 0;
let quoteUntil = 0;
let rounds = Math.floor(Math.random() * awards.length);
let activePointer = null;
let lastSparkAt = -Infinity;
let sparks = 0;
let lastDraw = -Infinity;
let drawnProgress = 0;
let width = 0;
let height = 0;
let party = false;
let selected = -1;
let lastKind = -1;
let camera = "street";
let lastAuto = 0;
let autoGap = 1800;
let lookDrag = null;
let flashTimer = 0;
const flashColors = ["#ffd24a", "#ff3b5c", "#3dff8a", "#4aa6ff", "#d06bff", "#ff8a2a"];
const shellSounds = ["boom", "crackle", "whistle", "burst", "boom", "crackle", "burst", "rapid", "whistle", "burst", "burst", "boom"];
const lines = [
  ["Nanay", "Ingayan n’yo pa!"],
  ["Kuya Jun", "Isa pa! Isa pa!"],
  ["Aling Nena", "Lakasan n’yo pa!"],
  ["Kapitbahay", "Galingan n’yo!"],
  ["Tita Baby", "Grabe, ang lakas!"],
  ["Batang purok", "Ang ganda ng paputok!"],
  ["Kapitan", "Happy New Year, mga kabarangay!"],
  ["Kuya", "Ayos ’yan, boss!"],
  ["Marites", "Picture muna!"],
  ["Boss", "Grabe, solid!"],
];
let lastLine = 0;
let lineUntil = 0;
let lastVehicleAudio = 0;

function armAudio() {
  unlock();
  wakeTown();
}

const mix = { master: 0.8, music: 0.7, boom: 0.8, town: 0.7, moto: 1, car: 1, motorOn: false, motorProfile: "loud", continuous: true };
const repeatLabel = { off: "Ulit", all: "Ulit: lahat", one: "Ulit: ito" };

function applyMix() {
  volume(mix.master * mix.boom);
  townVolume(mix.master * mix.town);
  music.volume(mix.master * mix.music);
  motoGain(mix.master * mix.moto);
  carGain(mix.master * mix.car);
  setMotorShow(mix.motorOn, mix.motorProfile, mix.continuous);
}

function saveMusicPrefs() {
  const state = music.current();
  localStorage.setItem("snb-player", JSON.stringify({
    ...mix,
    track: state.index,
    shuffle: state.shuffle,
    repeat: state.repeat,
    open: get(".player").dataset.open === "true",
  }));
}

function loadMusicPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem("snb-player") || "null");
    if (!saved) return;
    for (const key of ["master", "music", "boom", "town", "moto", "car"]) {
      if (Number.isFinite(saved[key])) mix[key] = Math.min(1, Math.max(0, saved[key]));
    }
    mix.motorOn = !!saved.motorOn;
    if (["normal", "loud", "full"].includes(saved.motorProfile)) mix.motorProfile = saved.motorProfile;
    mix.continuous = saved.continuous !== false;
    if (saved.shuffle) music.setShuffle(true);
    if (saved.repeat === "all" || saved.repeat === "one") {
      while (music.current().repeat !== saved.repeat) music.cycleRepeat();
    }
    if (Number.isInteger(saved.track)) music.select(saved.track);
    if (saved.open) setPlayerOpen(true);
  } catch { /* ignore a bad saved preference */ }
}

function setPlayerOpen(open) {
  const player = get(".player");
  const panel = get(".player-panel");
  player.dataset.open = String(open);
  panel.hidden = !open;
  get(".player-toggle").setAttribute("aria-expanded", String(open));
}

function paintPlayer() {
  const state = music.current();
  get(".now-playing small").textContent = state.track.style;
  get(".now-playing strong").textContent = state.track.title;
  get("[data-music='play']").textContent = state.playing ? "❚❚" : "▶";
  get("[data-music='play']").setAttribute("aria-label", state.playing ? "I-pause" : "Patugtugin");
  get("[data-music='shuffle']").setAttribute("aria-pressed", String(state.shuffle));
  const repeat = get("[data-music='repeat']");
  repeat.setAttribute("aria-pressed", String(state.repeat !== "off"));
  repeat.textContent = repeatLabel[state.repeat];
  get(".track-pick select").value = String(state.index);
}

function pointInSky(event) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - bounds.left) / bounds.width * width,
    y: (event.clientY - bounds.top) / bounds.height * height,
  };
}

function say(speaker, line, now = performance.now()) {
  get(".speaker").textContent = speaker;
  quote.querySelector("p").textContent = line;
  quote.hidden = false;
  quoteUntil = now + 3400;
}

function input(action, x = 0, y = 0) {
  wasm.snb_input(handle, action, performance.now(), x, y);
}

function changePhase(next, now) {
  const previous = phase;
  phase = next;
  scene.dataset.phase = next;
  greeting.hidden = next !== "finale";
  switch (next) {
    case "idle":
      if (previous === "charging") {
        effect("cancel");
        quote.hidden = true;
      }
      party = false;
      scene.dataset.party = "off";
      get(".dock").hidden = true;
      intensity(0.4);
      label.textContent = "Sindihan!";
      instruction.textContent = "Pindutin nang matagal para sindihan";
      break;
    case "charging":
      effect("charge");
      label.textContent = "Kapit lang…";
      say("Aling Nena", "Ay, teka. Ipasok n’yo muna ’yung sinampay!", now);
      break;
    case "show":
      effect("blast");
      party = true;
      scene.dataset.party = "on";
      get(".dock").hidden = false;
      intensity(1);
      quote.hidden = true;
      cursor = 0;
      reaction = 0;
      sparks = 0;
      instruction.textContent = "Tapikin ang langit para sa dagdag na kislap ✦";
      break;
    case "finale":
      effect("finale");
      intensity(1.2);
      get(".live span").textContent = "00:00 · Bagong Taon";
      break;
    case "report": {
      const [witness, award] = awards[rounds++ % awards.length];
      get(".witness").textContent = witness;
      get(".spark-count").textContent = sparks
        ? `${sparks} dagdag na kislap mula sa ’yo.`
        : "Sagot muna ng barangay.";
      get(".award strong").textContent = sparks >= 5 ? "Bituin Distributor ng Purok" : award;
      get(".share-status").textContent = "";
      quote.hidden = true;
      report.showModal();
      intensity(1.15);
      effect("chime");
      break;
    }
  }
}

function frame(now) {
  if (now - lastDraw < (reducedMotion.matches ? 64 : 24)) {
    requestAnimationFrame(frame);
    return;
  }
  lastDraw = now;
  streetLife(now);
  const result = wasm.snb_frame(handle, now, width, height, Number(reducedMotion.matches), canvasBuffer, canvasCapacity);
  const state = result >>> 16;
  const next = phases[Math.floor(state / 1000)];
  if (next !== phase) changePhase(next, now);
  const progress = phase === "charging" ? state % 1000 : 0;
  if (progress !== drawnProgress) {
    drawnProgress = progress;
    meter.style.transform = `scaleX(${progress / 100})`;
    scene.style.setProperty("--charge-light", String(.16 + progress * .004));
  }
  if (!quote.hidden && now >= quoteUntil) quote.hidden = true;

  if (phase === "show" || phase === "finale") {
    const elapsed = wasm.snb_elapsed(handle);
    let reachedBoom = false;
    while (cursor < booms.length && elapsed >= booms[cursor]) {
      reachedBoom = elapsed - booms[cursor++] < 350;
    }
    if (reachedBoom) {
      effect("blast", phase === "finale" ? 1 : .7);
      cue(Math.random() < .5 ? "boom" : "crackle", Math.random() * 2 - 1, .55);
      if (!reducedMotion.matches) {
        lightStreet(width * .5, height * .28, Math.floor(elapsed / 1400));
      }
    }
    while (reaction < reactions.length && elapsed >= reactions[reaction][0]) {
      const [time, speaker, line] = reactions[reaction++];
      if (elapsed - time < 900) {
        say(speaker, line, now);
        effect("chime");
      }
    }
  }
  if (party && (phase === "show" || phase === "finale" || phase === "report") && now - lastAuto > (phase === "report" ? autoGap : 2600)) {
    lastAuto = now;
    autoGap = reducedMotion.matches ? 2200 : 850 + Math.random() * 1100;
    launch(randomKind(), width * (.08 + Math.random() * .84), height * (.06 + Math.random() * .42), true);
  }
  const length = result & 0xffff;
  if (length) applyCanvas2d(canvas, new Uint8Array(wasm.memory.buffer, canvasBuffer, length));
  requestAnimationFrame(frame);
}

ignite.addEventListener("pointerdown", (event) => {
  if (phase !== "idle" || activePointer !== null || event.button !== 0) return;
  armAudio();
  activePointer = event.pointerId;
  ignite.setPointerCapture(activePointer);
  input(hold);
});
function releasePointer(event) {
  if (event.pointerId !== activePointer) return;
  activePointer = null;
  input(release);
}
for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
  ignite.addEventListener(event, releasePointer);
}
ignite.addEventListener("keydown", (event) => {
  if (event.code !== "Space" && event.code !== "Enter") return;
  event.preventDefault();
  if (!event.repeat && phase === "idle") {
    armAudio();
    input(hold);
  }
});
ignite.addEventListener("keyup", (event) => {
  if (event.code !== "Space" && event.code !== "Enter") return;
  event.preventDefault();
  input(release);
});
ignite.addEventListener("blur", () => { if (wasm && activePointer === null) input(release); });
ignite.addEventListener("click", (event) => {
  if (event.detail === 0 && phase === "idle") {
    armAudio();
    input(auto);
  }
});
noHold.addEventListener("click", () => {
  if (phase !== "idle") return;
  armAudio();
  input(auto);
});
function releaseWhenAway() {
  if (!wasm) return;
  activePointer = null;
  input(release);
}
window.addEventListener("blur", releaseWhenAway);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) releaseWhenAway();
});

sound.addEventListener("click", () => {
  muted = !muted;
  mute(muted);
  muteTown(muted);
  music.mute(muted);
  if (!muted) armAudio();
  sound.setAttribute("aria-pressed", String(muted));
  sound.querySelector("span").textContent = muted ? "Naka-mute" : "Tunog";
});
get(".volume input").addEventListener("input", (event) => {
  armAudio();
  mix.master = event.target.value / 100;
  applyMix();
  saveMusicPrefs();
});
for (const [i, button] of [...scene.querySelectorAll(".hotspot")].entries()) {
  button.addEventListener("click", () => {
    armAudio();
    effect("chime");
    say(...discoveries[i]);
  });
}
function streetLife(now) {
  const bubble = get(".bubble");
  if (bubble && now > lineUntil) {
    const people = [...scene.querySelectorAll(".person")];
    const person = people[Math.floor(Math.random() * people.length)];
    const [speaker, line] = lines[Math.floor(Math.random() * lines.length)];
    const spot = person.getBoundingClientRect();
    const host = scene.getBoundingClientRect();
    bubble.hidden = false;
    bubble.querySelector("b").textContent = speaker;
    bubble.querySelector("span").textContent = line;
    bubble.style.left = `${spot.left - host.left}px`;
    bubble.style.top = `${spot.top - host.top - 46}px`;
    lineUntil = now + 2800;
    lastLine = now;
  } else if (bubble && now > lastLine + 1700) bubble.hidden = true;
  if (now - lastVehicleAudio < 180) return;
  lastVehicleAudio = now;
  for (const vehicle of scene.querySelectorAll(".moto, .trike, .jeep")) {
    const anim = vehicle.getAnimations()[0];
    if (!anim?.effect) continue;
    const timing = anim.effect.getTiming();
    const duration = Number(timing.duration) || 1;
    const progress = (anim.currentTime % duration) / duration;
    if (progress > 0.46 && progress < 0.56 && vehicle.dataset.heard !== "1") {
      vehicle.dataset.heard = "1";
      const pan = vehicle.classList.contains("jeep") ? -0.35 : 0.25;
      cue(vehicle.classList.contains("jeep") ? "horn" : "moto", pan, 0.12);
      if (!vehicle.classList.contains("jeep")) cue("moto", pan, 0.08);
    } else if (progress < 0.12) vehicle.dataset.heard = "0";
  }
}
function lightStreet(x, y, kind) {
  scene.style.setProperty("--flash", flashColors[kind % flashColors.length]);
  scene.style.setProperty("--flash-x", `${(x / Math.max(width, 1)) * 100}%`);
  scene.style.setProperty("--flash-y", `${(y / Math.max(height, 1)) * 100}%`);
  scene.style.setProperty("--flash-a", reducedMotion.matches ? "0.16" : "0.34");
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => scene.style.setProperty("--flash-a", "0"), 900);
}
function randomKind() {
  let kind = Math.floor(Math.random() * shellSounds.length);
  while (kind === lastKind) kind = Math.floor(Math.random() * shellSounds.length);
  return kind;
}
function launch(kind, x, y, ambient = false) {
  const safeKind = Math.min(shellSounds.length - 1, Math.max(0, kind));
  lastKind = safeKind;
  input(10 + safeKind, x, y);
  lightStreet(x, y, safeKind);
  cue(shellSounds[safeKind], x / Math.max(width, 1) * 2 - 1, ambient ? .62 : .28);
  if (!ambient) {
    sparks++;
    effect(safeKind === 4 || safeKind === 6 ? "spark" : "blast", .55);
  }
}
function tryLaunch(event) {
  if (phase !== "show" && phase !== "finale" && phase !== "report") return;
  const { x, y } = pointInSky(event);
  if (y > height * .64 || y < 8 || performance.now() - lastSparkAt < 90) return;
  lastSparkAt = performance.now();
  armAudio();
  launch(selected < 0 ? randomKind() : selected, x, y);
}
canvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  if (camera === "free") {
    lookDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, ox: Number.parseFloat(getComputedStyle(scene).getPropertyValue("--look-x")) || 0, oy: Number.parseFloat(getComputedStyle(scene).getPropertyValue("--look-y")) || 0 };
    canvas.setPointerCapture(event.pointerId);
    return;
  }
  tryLaunch(event);
});
canvas.addEventListener("pointermove", (event) => {
  if (!lookDrag || event.pointerId !== lookDrag.id) return;
  const dx = event.clientX - lookDrag.x;
  const dy = event.clientY - lookDrag.y;
  if (Math.hypot(dx, dy) > 8) lookDrag.moved = true;
  scene.style.setProperty("--look-x", `${Math.max(-180, Math.min(180, lookDrag.ox + dx))}px`);
  scene.style.setProperty("--look-y", `${Math.max(-120, Math.min(140, lookDrag.oy + dy))}px`);
});
canvas.addEventListener("pointerup", (event) => {
  if (!lookDrag || event.pointerId !== lookDrag.id) return;
  const moved = lookDrag.moved;
  lookDrag = null;
  if (!moved) tryLaunch(event);
});
scene.addEventListener("click", (event) => {
  const shell = event.target.closest("[data-shell]");
  if (shell) {
    selected = Number(shell.dataset.shell);
    for (const button of scene.querySelectorAll("[data-shell]")) button.setAttribute("aria-pressed", String(button === shell));
    armAudio();
    return;
  }
  const nextCamera = event.target.closest("[data-camera]");
  if (!nextCamera) return;
  camera = nextCamera.dataset.camera;
  scene.dataset.camera = camera;
  if (camera !== "free") {
    scene.style.removeProperty("--look-x");
    scene.style.removeProperty("--look-y");
  }
  for (const button of scene.querySelectorAll("[data-camera]")) button.setAttribute("aria-pressed", String(button === nextCamera));
});
function reset() {
  armAudio();
  effect("replay");
  activePointer = null;
  input(replay);
  report.close();
  quote.hidden = true;
  get(".live span").textContent = "23:59 · Bisporas";
  changePhase("idle", performance.now());
  ignite.focus({ preventScroll: true });
}
function stay() {
  armAudio();
  intensity(1.25);
  report.close();
  get(".dock").hidden = false;
  scene.dataset.party = "on";
  party = true;
  instruction.textContent = "Pumili ng paputok, tapikin ang langit. Hindi pa tapos ang salubong.";
}
report.addEventListener("cancel", (event) => { event.preventDefault(); stay(); });
get(".stay").addEventListener("click", stay);
get(".again").addEventListener("click", reset);
get(".replay").addEventListener("click", reset);
get(".share").addEventListener("click", async () => {
  const url = new URL(location.pathname, location.origin).href;
  const status = get(".share-status");
  try {
    await navigator.clipboard.writeText(url);
    status.textContent = "Nakopya na. Send na sa family GC!";
  } catch {
    status.textContent = url;
  }
});

async function start() {
  const response = await fetch("./sky.wasm?v=9");
  if (!response.ok) throw new Error(`sky.wasm: HTTP ${response.status}`);
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());
  wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
  canvasBuffer = wasm.blood_alloc(canvasCapacity, 16);
  if (!canvasBuffer) throw new Error("Could not allocate the Canvas 2D buffer");
  handle = wasm.snb_init();
  const resize = () => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
  if (muted) {
    mute(true);
    muteTown(true);
  }
  const menu = get(".track-pick select");
  for (const [i, track] of music.tracks.entries()) {
    const option = document.createElement("option");
    option.value = String(i);
    option.textContent = `${track.title} · ${track.style}`;
    menu.append(option);
  }
  loadMusicPrefs();
  get(".volume input").value = String(Math.round(mix.master * 100));
  get(".mix-music").value = String(Math.round(mix.music * 100));
  get(".mix-boom").value = String(Math.round(mix.boom * 100));
  get(".mix-town").value = String(Math.round(mix.town * 100));
  get('[data-motor="on"]').checked = mix.motorOn;
  get('[data-motor="profile"]').value = mix.motorProfile;
  get('[data-motor="continuous"]').checked = mix.continuous;
  get('[data-motor="motoVol"]').value = String(Math.round(mix.moto * 100));
  get('[data-motor="carVol"]').value = String(Math.round(mix.car * 100));
  applyMix();
  music.onChange(() => { paintPlayer(); saveMusicPrefs(); });
  paintPlayer();
  get(".player-toggle").addEventListener("click", () => {
    setPlayerOpen(get(".player").dataset.open !== "true");
    saveMusicPrefs();
  });
  get(".player").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-music]");
    if (!button) return;
    const action = button.dataset.music;
    if (action === "play") await music.toggle();
    else if (action === "next") music.next();
    else if (action === "prev") music.previous();
    else if (action === "shuffle") music.setShuffle(button.getAttribute("aria-pressed") !== "true");
    else music.cycleRepeat();
    saveMusicPrefs();
  });
  menu.addEventListener("change", () => music.select(Number(menu.value)));
  for (const [selector, key] of [[".mix-music", "music"], [".mix-boom", "boom"], [".mix-town", "town"]]) {
    get(selector).addEventListener("input", (event) => {
      if (key !== "music") armAudio();
      mix[key] = event.target.value / 100;
      applyMix();
      saveMusicPrefs();
    });
  }
  const motorBox = get(".motor-box");
  const readMotor = (event) => {
    armAudio();
    if (event.target.dataset.motor === "motoVol") mix.moto = event.target.value / 100;
    if (event.target.dataset.motor === "carVol") mix.car = event.target.value / 100;
    mix.motorOn = get('[data-motor="on"]').checked;
    mix.motorProfile = get('[data-motor="profile"]').value;
    mix.continuous = get('[data-motor="continuous"]').checked;
    applyMix();
    saveMusicPrefs();
  };
  motorBox.addEventListener("change", readMotor);
  motorBox.addEventListener("input", readMotor);
  intensity(0.4);
  frame(performance.now());
  label.textContent = "Sindihan!";
  for (const button of scene.querySelectorAll("button:disabled")) button.disabled = false;
}

start().catch((error) => {
  console.error(error);
  scene.dataset.phase = "error";
  get(".startup-error").hidden = false;
});
