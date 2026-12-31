// Sound: ElevenLabs voice lines and effects (files in assets/), a radio filter for the captains,
// one radio channel so captains do not talk over each other, and a slow score generated live.
import { CAPTAINS } from './levels.js';

let ctx = null, master, musicBus, sfxBus, radioIn, voiceBus;
const buffers = new Map();
let started = false, musicOn = true;
const LINES = ['hello', 'n', 'e', 's', 'w', 'anchor', 'go', 'rocks', 'boat', 'halt', 'docked', 'wreck'];
const HALE = ['n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'end', 'fail'];
const SFX = ['foghorn', 'ambience', 'click', 'crash', 'docked', 'creak'];

async function load(name, url) {
  try {
    const r = await fetch(url);
    buffers.set(name, await ctx.decodeAudioData(await r.arrayBuffer()));
  } catch (e) { console.warn('audio', name, e); }
}

export async function start() {
  if (started) return; started = true;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.16; musicBus.connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.55; sfxBus.connect(master);
  voiceBus = ctx.createGain(); voiceBus.gain.value = 1.0; voiceBus.connect(master);
  // the radio: band-limited, a little saturated, like a VHF handset
  radioIn = ctx.createBiquadFilter(); radioIn.type = 'highpass'; radioIn.frequency.value = 320;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600;
  const sat = ctx.createWaveShaper(); const k = 2.2, c = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); }
  sat.curve = c;
  const rg = ctx.createGain(); rg.gain.value = 0.95;
  radioIn.connect(lp); lp.connect(sat); sat.connect(rg); rg.connect(voiceBus);
  const jobs = [];
  for (const s of SFX) jobs.push(load('sfx:' + s, `assets/sfx/${s}.mp3`));
  for (const cap of Object.keys(CAPTAINS)) for (const l of LINES) jobs.push(load(`${cap}:${l}`, `assets/voice/${cap}_${l}.mp3`));
  for (const l of HALE) jobs.push(load(`hale:${l}`, `assets/voice/hale_${l}.mp3`));
  await Promise.all(jobs);
  ambience();
  score();
}

function play(name, bus, { gain = 1, rate = 1, when = 0, loop = false } = {}) {
  const buf = buffers.get(name);
  if (!buf || !ctx) return null;
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = loop; src.playbackRate.value = rate;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(g); g.connect(bus); src.start(ctx.currentTime + when);
  return { src, g, dur: buf.duration / rate };
}

export const sfx = (name, opts) => play('sfx:' + name, sfxBus, opts);

function ambience() {
  const a = play('sfx:ambience', sfxBus, { gain: 0.55, loop: true });
  if (a) a.src.loopEnd = a.src.buffer.duration;
}

// One radio channel. Urgent calls (rocks, boat, wreck) cut in; routine acks are dropped when the
// channel is busy, so the radio never piles up behind the action.
const URGENT = new Set(['rocks', 'boat', 'wreck', 'halt']);
let onAir = null, onAirUntil = 0, onAirLine = null, queue = [];
let onCaption = () => {};
export function setCaptionHandler(fn) { onCaption = fn; }

export function radio(captain, line, text) {
  if (!ctx) { onCaption(captain, text); return; }
  const now = ctx.currentTime;
  const busy = onAir && now < onAirUntil;
  // urgent calls always cut in; a reply to the keeper's order cuts in over routine chatter
  const cut = busy && (URGENT.has(line) || !URGENT.has(onAirLine));
  if (busy && (line === 'hello' || line === 'docked')) { if (queue.length < 2) queue.push([captain, line, text]); return; }
  if (busy && !cut) return;
  if (cut) { try { onAir.src.onended = null; onAir.src.stop(); } catch {} if (URGENT.has(line)) queue = []; }
  transmit(captain, line, text);
}

function transmit(captain, line, text) {
  const click = play('sfx:click', radioIn, { gain: 0.5 });
  const v = play(`${captain}:${line}`, radioIn, { when: 0.12 });
  onCaption(captain, text);
  if (!v) return;
  onAir = v; onAirLine = line; onAirUntil = ctx.currentTime + 0.12 + v.dur;
  v.src.onended = () => {
    play('sfx:click', radioIn, { gain: 0.35 });
    if (onAir === v) onAir = null;
    const nxt = queue.shift();
    if (nxt) setTimeout(() => transmit(...nxt), 250);
  };
  return click;
}

// Harbor master Hale speaks clean, not over the radio. Returns seconds of speech.
let hale = null;
export function narrate(key) {
  stopNarration();
  const h = play(`hale:${key}`, voiceBus, { gain: 0.95 });
  if (!h) return 0;
  hale = h; duck(0.35, h.dur);
  return h.dur;
}
export function stopNarration() { if (hale) { try { hale.src.stop(); } catch {} hale = null; duck(1, 0); } }

function duck(to, dur) {
  if (!ctx) return;
  const t = ctx.currentTime;
  musicBus.gain.cancelScheduledValues(t);
  musicBus.gain.setTargetAtTime(0.16 * to * (musicOn ? 1 : 0), t, 0.3);
  if (dur) musicBus.gain.setTargetAtTime(0.16 * (musicOn ? 1 : 0), t + dur, 0.8);
}

export function setMusic(on) { musicOn = on; if (ctx) musicBus.gain.setTargetAtTime(on ? 0.16 : 0, ctx.currentTime, 0.3); }
export function setMuted(m) { if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05); }

// The score: a slow, generative nocturne written in code. A low drone on D, and soft
// bell-like notes from D dorian placed by a seeded random walk, so it never loops audibly.
function score() {
  const drone = ctx.createOscillator(), drone2 = ctx.createOscillator(), dg = ctx.createGain();
  drone.type = 'sine'; drone.frequency.value = 73.42; drone2.type = 'triangle'; drone2.frequency.value = 110.0;
  dg.gain.value = 0.22; drone.connect(dg); drone2.connect(dg);
  const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 420; dg.connect(dl); dl.connect(musicBus);
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.05; lg.gain.value = 0.08;
  lfo.connect(lg); lg.connect(dg.gain); lfo.start(); drone.start(); drone2.start();
  // a soft reverb: noise impulse
  const rev = ctx.createConvolver(), len = ctx.sampleRate * 3.5, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
  rev.buffer = ir; const rg = ctx.createGain(); rg.gain.value = 0.6; rev.connect(rg); rg.connect(musicBus);
  const scale = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17, 19];
  let pos = 4, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let t = ctx.currentTime + 1.5;
  const sched = () => {
    while (t < ctx.currentTime + 4) {
      pos = Math.max(0, Math.min(scale.length - 1, pos + Math.round((rnd() - 0.5) * 4)));
      const f = 293.66 * Math.pow(2, scale[pos] / 12) / (rnd() < 0.3 ? 2 : 1);
      bell(f, t, rev);
      if (rnd() < 0.25) bell(f * 1.5, t + 0.02, rev, 0.4);
      t += [1.6, 2.4, 3.2, 4.0][Math.floor(rnd() * 4)];
    }
    setTimeout(sched, 1500);
  };
  sched();
}

function bell(f, t, rev, amp = 1) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 2.76;
  const g2 = ctx.createGain(); g2.gain.value = 0.12;
  o.connect(g); o2.connect(g2); g2.connect(g);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * amp, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + 3.2);
  g.connect(musicBus); g.connect(rev);
  o.start(t); o2.start(t); o.stop(t + 3.4); o2.stop(t + 3.4);
}

// For the gameplay video recorder: captures the game's own sound output.
export function tap() {
  const dest = ctx.createMediaStreamDestination(); master.connect(dest);
  const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm' }); const chunks = [];
  rec.ondataavailable = e => chunks.push(e.data); rec.start();
  return { stop: () => new Promise(r => { rec.onstop = () => r(new Blob(chunks, { type: 'audio/webm' })); rec.stop(); }) };
}
