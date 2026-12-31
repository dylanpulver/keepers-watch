// Keeper's Watch: screens, input, the fixed-step loop, and wiring sim events to sound and captions.
import { createState, step, command, stars, TICK_MS, DIRS } from './sim.js';
import { NIGHTS, CAPTAINS, BERTH_COLORS } from './levels.js';
import { createPlanner, planArrivals, steer } from './planner.js';
import { draw, layout, hitBoat, boatPos } from './render.js';
import * as audio from './audio.js';

const $ = id => document.getElementById(id);
const cv = $('game'), g = cv.getContext('2d');
let script = null;
const SAVE = 'keepers-watch-v1';
const save = (() => { try { return JSON.parse(localStorage.getItem(SAVE)) || { best: [] }; } catch { return { best: [] }; } })();
const persist = () => { try { localStorage.setItem(SAVE, JSON.stringify(save)); } catch {} };

let night = 0, st = null, L = null, running = false, paused = false, acc = 0, last = 0, muted = false;
let selected = null, effects = [], order = [], charted = {}, bot = null;
const view = { frac: 0, selected: null, effects, order };

function resize() {
  const dpr = window.devicePixelRatio || 1;
  cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr;
  if (st) L = layout(cv, st.map, innerWidth > 900 ? 330 : 0, innerWidth > 900 ? 40 : 230);
}
addEventListener('resize', resize);

function show(id) { for (const o of document.querySelectorAll('.overlay')) o.classList.toggle('on', o.id === id); }
function hud(on) { for (const id of ['hud', 'radio', 'tip', 'pad']) $(id).hidden = !on; }

// ---- nights ----
function startNight(i, { skipIntro = false } = {}) {
  night = i;
  const n = NIGHTS[i];
  if (skipIntro) return begin();
  $('intro-kicker').textContent = `NIGHT ${i + 1} OF ${NIGHTS.length}`;
  $('intro-name').textContent = n.name;
  $('intro-text').textContent = script.lines.hale[n.intro];
  $('intro-tip').textContent = n.tip;
  show('intro');
  audio.narrate(n.intro);
}

function begin() {
  audio.stopNarration();
  const n = NIGHTS[night];
  charted[night] = charted[night] || null;
  st = createState(n, charted[night]);
  charted[night] = st.charted;
  selected = null; effects.length = 0; order.length = 0;
  for (const m of [...$('radio').querySelectorAll('.msg')]) m.remove();
  $('hud-title').innerHTML = `${n.name}<small>Night ${night + 1} of ${NIGHTS.length}</small>`;
  $('tip').textContent = n.tip; $('tip').style.opacity = 1;
  setTimeout(() => { $('tip').style.opacity = 0.75; }, 9000);
  resize();
  show(null); hud(true);
  running = true; paused = false; acc = 0;
  audio.sfx('foghorn', { gain: 0.7 });
}

function finish() {
  running = false;
  const n = NIGHTS[night], won = st.over === 'won', s = stars(st);
  if (won) { save.best[night] = Math.max(save.best[night] || 0, s); persist(); }
  $('res-kicker').textContent = `NIGHT ${night + 1} · ${n.name.toUpperCase()}`;
  $('res-stars').innerHTML = won ? [1, 2, 3].map(k => `<span class="${k <= s ? '' : 'off'}">&#9733;</span>`).join('') : '';
  const secs = (st.tick * TICK_MS / 1000).toFixed(0), par = (n.par * TICK_MS / 1000).toFixed(0);
  if (won) {
    $('res-title').textContent = st.wrecked ? 'Home, mostly' : 'All home';
    $('res-text').textContent = `${st.docked} of ${n.boats.length} boats tied up in ${secs} seconds (par ${par}). ` +
      (s === 3 ? 'A perfect watch.' : st.wrecked ? 'One boat on the rocks; the crew are safe. No wrecks for two stars.' : `Beat ${par} seconds for the third star.`);
  } else {
    $('res-title').textContent = 'On the rocks';
    $('res-text').textContent = script.lines.hale.fail + ' Every rock you saw stays pencilled on your chart.';
    audio.narrate('fail');
  }
  const last = night === NIGHTS.length - 1;
  $('res-next').textContent = won ? (last ? 'Dawn' : 'Next night') : 'Try again';
  $('res-next').onclick = () => won ? (last ? ending() : startNight(night + 1)) : startNight(night, { skipIntro: true });
  $('res-retry').style.display = won ? '' : 'none';
  $('res-menu').style.display = '';
  setTimeout(() => show('result'), won ? 900 : 1400);
}

function ending() {
  running = false;
  $('res-kicker').textContent = 'DAWN';
  $('res-title').textContent = 'The fog lifts';
  $('res-stars').innerHTML = '';
  $('res-text').textContent = script.lines.hale.end;
  $('res-next').textContent = 'Nights'; $('res-next').onclick = openNights;
  $('res-retry').style.display = 'none';
  $('res-menu').style.display = 'none';
  show('result'); hud(false);
  audio.narrate('end');
}

function openNights() {
  running = false; audio.stopNarration(); hud(false);
  const grid = $('nights-grid'); grid.innerHTML = '';
  NIGHTS.forEach((n, i) => {
    const b = document.createElement('button');
    const best = save.best[i] || 0;
    b.innerHTML = `${i + 1}. ${n.name}<small>${best ? '&#9733;'.repeat(best) + '<span style="color:#3a4150">' + '&#9733;'.repeat(3 - best) + '</span>' : '&nbsp;'}</small>`;
    b.disabled = i > 0 && !save.best[i - 1];
    b.onclick = () => startNight(i);
    grid.appendChild(b);
  });
  show('nights');
}

// ---- events from the sim ----
function handleEvents() {
  for (const e of st.events) {
    if (e.type === 'arrive') { order.push(e.boat); if (selected === null || !alive(selected)) select(e.boat); }
    if (e.type === 'say') {
      const text = script.lines[e.captain][e.line];
      audio.radio(e.captain, e.line, text);
      if (['n', 'e', 's', 'w'].includes(e.line)) audio.sfx('creak', { gain: 0.35, rate: 0.9 + Math.random() * 0.2 });
    }
    if (e.type === 'dock') { audio.sfx('docked', { gain: 0.7 }); const b = boat(e.boat); effects.push({ x: b.x, y: b.y, t: performance.now() / 1000, color: BERTH_COLORS[b.berth] }); }
    if (e.type === 'wreck') { audio.sfx('crash', { gain: 0.9 }); effects.push({ x: e.x, y: e.y, t: performance.now() / 1000, color: '#ff9a7a' }); }
    if (e.type === 'chart') effects.push({ x: e.x, y: e.y, t: performance.now() / 1000, color: 'rgba(255,214,170,.8)' });
  }
  st.events.length = 0;
  if (selected !== null && !alive(selected)) { const nxt = order.find(alive); selected = nxt ?? null; }
}

const boat = id => st.boats.find(b => b.id === id);
const alive = id => { const b = boat(id); return b && (b.state === 'sail' || b.state === 'hold'); };
function select(id) { selected = id; }
function orderAlive() { return order.filter(alive); }

audio.setCaptionHandler((captain, text) => {
  const cap = CAPTAINS[captain]; if (!cap || !st) return;
  const b = st.boats.find(b => b.captain === captain && (b.state !== 'docked' || st.tick - b.endTick < 30)) || st.boats.find(b => b.captain === captain);
  const color = b ? BERTH_COLORS[b.berth] : '#f2b544';
  const el = document.createElement('div'); el.className = 'msg'; el.style.borderLeftColor = color;
  el.innerHTML = `<b style="color:${color}">${cap.name.toUpperCase()} · ${cap.boat}</b><br>${text}`;
  const box = $('radio'); box.appendChild(el);
  const msgs = box.querySelectorAll('.msg');
  msgs.forEach((m, i) => m.classList.toggle('old', i < msgs.length - 1));
  if (msgs.length > 7) msgs[0].remove();
});

// ---- input ----
function order1(n) { const list = orderAlive(); if (list[n]) select(list[n]); }
function give(cmd) {
  if (!running || paused || selected === null) return;
  const b = boat(selected);
  if (cmd === 'anchor') return command(st, selected, b.state === 'hold' ? 'go' : 'anchor');
  command(st, selected, cmd);
}
const KEYS = { ArrowUp: 'n', KeyW: 'n', ArrowRight: 'e', KeyD: 'e', ArrowDown: 's', KeyS: 's', ArrowLeft: 'w', KeyA: 'w' };
addEventListener('keydown', e => {
  if (e.code === 'KeyM') { muted = !muted; audio.setMuted(muted); return; }
  if (!running) { if (e.code === 'Enter' && $('intro').classList.contains('on')) begin(); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); e.preventDefault(); return; }
  if (paused) return;
  if (KEYS[e.code]) { give(KEYS[e.code]); e.preventDefault(); }
  else if (e.code === 'Space') { give('anchor'); e.preventDefault(); }
  else if (/^Digit[1-9]$/.test(e.code)) order1(+e.code.slice(5) - 1);
  else if (e.code === 'Tab') { const list = orderAlive(); if (list.length) select(list[(list.indexOf(selected) + 1) % list.length]); e.preventDefault(); }
});
cv.addEventListener('pointerdown', e => {
  if (!running || paused || !L) return;
  const mx = e.clientX - L.ox, my = e.clientY - L.oy;
  const hit = hitBoat(st, L, mx, my, view.frac);
  if (hit) { select(hit.id); return; }
  // a click on the sea steers the selected boat toward that side
  if (selected === null) return;
  const b = boat(selected), p = boatPos(b, st, view.frac);
  const dx = mx / L.T - (p.x + 0.5), dy = my / L.T - (p.y + 0.5);
  if (Math.hypot(dx, dy) < 0.5) return;
  give(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : (dy > 0 ? 's' : 'n'));
});
for (const b of document.querySelectorAll('#pad button')) b.addEventListener('pointerdown', e => { e.preventDefault(); give(b.dataset.cmd); });

function togglePause(force) {
  if (!running) return;
  paused = force ?? !paused;
  show(paused ? 'pause' : null);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) togglePause(true); });

// ---- the loop: fixed 100 ms steps, drawn every frame ----
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(250, t - (last || t)); last = t;
  if (st && running && !paused) {
    acc += dt;
    while (acc >= TICK_MS && running) {
      acc -= TICK_MS;
      if (bot) steer(bot);
      step(st);
      if (bot) planArrivals(bot);
      handleEvents();
      if (st.over) finish();
    }
    view.frac = acc / TICK_MS;
    updateHud();
  }
  if (st && L) { view.selected = selected; draw(g, cv, st, L, view); }
  else { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#070b14'; g.fillRect(0, 0, cv.width, cv.height); }
}

function updateHud() {
  const n = NIGHTS[night];
  const secs = Math.floor(st.tick * TICK_MS / 1000), par = Math.round(n.par * TICK_MS / 1000);
  const left = n.boats.length - st.docked - st.wrecked;
  $('hud-stats').innerHTML = `HOME ${st.docked}/${n.boats.length} <span>·</span> AT SEA ${left} <span>·</span> WRECKS ${st.wrecked}/${n.spare} <span>·</span> ${secs}s <span>(par ${par}s)</span>`;
  const b = selected !== null && boat(selected);
  $('pad').querySelector('.anchor').textContent = b && b.state === 'hold' ? 'Go' : 'Anchor';
}

// ---- buttons ----
async function boot() {
  script = await (await fetch('src/script.json')).json();
  $('play').onclick = async () => { await audio.start(); const first = NIGHTS.findIndex((n, i) => !save.best[i]); startNight(first < 0 ? 0 : first); };
  $('open-nights').onclick = async () => { await audio.start(); openNights(); };
  $('open-how').onclick = () => show('how');
  $('how-close').onclick = () => show('title');
  $('nights-close').onclick = () => { show('title'); };
  $('intro-go').onclick = begin;
  $('intro-skip').onclick = () => audio.stopNarration();
  $('res-retry').onclick = () => startNight(night, { skipIntro: true });
  $('res-menu').onclick = openNights;
  $('pause-resume').onclick = () => togglePause(false);
  $('pause-restart').onclick = () => { paused = false; startNight(night, { skipIntro: true }); };
  $('pause-menu').onclick = () => { paused = false; openNights(); };
  $('btn-pause').onclick = () => togglePause();
  $('btn-sound').onclick = () => { muted = !muted; audio.setMuted(muted); };
  resize();
  requestAnimationFrame(frame);
}
boot();

// For tests and the gameplay recorder: drive the real game from outside.
window.__kw = {
  audio, NIGHTS, startNight, begin, give, select: id => select(id), order1, show, openNights, ending,
  get state() { return st; }, get selected() { return selected; },
  autopilot(on) { bot = on && st ? createPlanner(st) : null; if (bot) planArrivals(bot); },
};
