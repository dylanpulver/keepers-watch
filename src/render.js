// Drawing the harbor: sea, fog, the lamp's beam, rocks the keeper has seen, berths and boats.
import { DX, DY, TICK_MS, tileAt, isSea, visible } from './sim.js';
import { BERTH_COLORS, CAPTAINS } from './levels.js';

const fogCanvas = document.createElement('canvas');
const fogCtx = fogCanvas.getContext('2d');
const noise = makeNoise(256);

function makeNoise(n) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), img = g.createImageData(n, n);
  // tileable value noise, a few octaves, as soft grey mist
  const grid = (s, seed) => { const a = []; let r = seed; for (let i = 0; i < s * s; i++) { r = (r * 16807) % 2147483647; a.push(r / 2147483647); } return a; };
  const oct = [[4, 0.5, 11], [8, 0.3, 23], [16, 0.2, 37]].map(([s, w, seed]) => ({ s, w, g: grid(s, seed) }));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0;
    for (const o of oct) {
      const fx = x / n * o.s, fy = y / n * o.s, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const at = (i, j) => o.g[((j % o.s) * o.s) + (i % o.s)];
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx, b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
      v += (a + (b - a) * sy) * o.w;
    }
    const i = (y * n + x) * 4; img.data[i] = 200; img.data[i + 1] = 212; img.data[i + 2] = 226; img.data[i + 3] = Math.max(0, (v - 0.35) * 255 * 1.6);
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function layout(cv, map, reserveRight, reserveBottom) {
  const W = cv.clientWidth, H = cv.clientHeight;
  const T = Math.floor(Math.min((W - reserveRight - 24) / map.w, (H - 70 - reserveBottom) / map.h));
  const bw = T * map.w, bh = T * map.h;
  return { T, ox: Math.floor((W - reserveRight - bw) / 2), oy: Math.floor(60 + (H - 60 - reserveBottom - bh) / 2), bw, bh };
}

const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);

// boat position between its last tile and its current one, smoothed
export function boatPos(b, st, frac) {
  const t = ease((st.tick + frac - b.moved) / b.period);
  return { x: lerp(b.px, b.x, t), y: lerp(b.py, b.y, t) };
}

export function draw(g, cv, st, L, view) {
  const { T, ox, oy, bw, bh } = L, { map } = st;
  const now = performance.now() / 1000, frac = view.frac;
  const dpr = window.devicePixelRatio || 1;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#070b14'; g.fillRect(0, 0, cv.clientWidth, cv.clientHeight);
  g.save(); g.translate(ox, oy);

  // sea
  const sea = g.createLinearGradient(0, 0, 0, bh); sea.addColorStop(0, '#0d1a2b'); sea.addColorStop(1, '#0a1422');
  g.fillStyle = sea; g.fillRect(0, 0, bw, bh);
  g.strokeStyle = 'rgba(120,160,200,0.07)'; g.lineWidth = 1;
  for (let y = 0; y < map.h * 3; y++) {
    g.beginPath();
    for (let x = 0; x <= bw; x += 8) { const yy = (y + 0.5) * T / 3 + Math.sin(x / 23 + now * 0.8 + y * 1.7) * 2; x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
    g.stroke();
  }

  // rocks the light is on right now
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    if (tileAt(map, x, y) !== '#') continue;
    const v = visible(st, x, y);
    if (v > 0.01) rock(g, x, y, T, v);
  }

  // fog: one value per tile, drawn small and scaled up so it blurs; drifting mist on top
  fogCanvas.width = map.w; fogCanvas.height = map.h;
  const fd = fogCtx.createImageData(map.w, map.h);
  const thick = st.level.fog ?? 0.9;
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    const i = (y * map.w + x) * 4, c = tileAt(map, x, y);
    const v = isSea(c) ? visible(st, x, y) : 1;
    fd.data[i] = 52; fd.data[i + 1] = 64; fd.data[i + 2] = 82; fd.data[i + 3] = (1 - v) * thick * 255;
  }
  fogCtx.putImageData(fd, 0, 0);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.globalAlpha = 0.94; g.drawImage(fogCanvas, 0, 0, bw, bh); g.globalAlpha = 1;
  g.save(); g.beginPath(); g.rect(0, 0, bw, bh); g.clip();
  const drift = (now * 9) % 512;
  g.globalAlpha = 0.22;
  for (let i = -1; i < bw / 512 + 1; i++) for (let j = -1; j < bh / 512 + 1; j++) g.drawImage(noise, i * 512 + drift, j * 512 + drift * 0.3, 512, 512);
  g.globalAlpha = 1; g.restore();

  // rocks already pencilled on the chart show through the fog
  g.save(); g.setLineDash([3, 3]); g.lineWidth = 1.5;
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    const i = y * map.w + x;
    if (!st.charted[i]) continue;
    const cx = (x + 0.5) * T, cy = (y + 0.5) * T;
    g.strokeStyle = 'rgba(255,214,170,0.7)';
    g.beginPath(); g.moveTo(cx - T * 0.28, cy - T * 0.28); g.lineTo(cx + T * 0.28, cy + T * 0.28); g.moveTo(cx + T * 0.28, cy - T * 0.28); g.lineTo(cx - T * 0.28, cy + T * 0.28); g.stroke();
    g.beginPath(); g.arc(cx, cy, T * 0.38, 0, Math.PI * 2); g.stroke();
  }
  g.restore();

  // shore, berths, lighthouse
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    const c = tileAt(map, x, y);
    if (isSea(c)) continue;
    land(g, map, x, y, T);
    if (c >= 'a' && c <= 'e') berth(g, map, x, y, T, BERTH_COLORS[c], now);
  }
  if (map.lamp) tower(g, map.lamp.x, map.lamp.y, T, st.beam !== null, now);

  // the beam
  if (st.beam !== null && map.lamp) {
    const lx = (map.lamp.x + 0.5) * T, ly = (map.lamp.y + 0.5) * T, R = st.level.beam.range * T, w = st.level.beam.width;
    const a = st.beam + st.level.beam.speed * TICK_MS / 1000 * frac;
    g.save(); g.beginPath(); g.rect(0, 0, bw, bh); g.clip(); g.globalCompositeOperation = 'lighter';
    const gr = g.createRadialGradient(lx, ly, T * 0.3, lx, ly, R);
    gr.addColorStop(0, 'rgba(255,226,160,0.55)'); gr.addColorStop(0.5, 'rgba(255,214,140,0.18)'); gr.addColorStop(1, 'rgba(255,210,130,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(lx, ly); g.arc(lx, ly, R, a - w / 2, a + w / 2); g.closePath(); g.fill();
    g.restore();
  }

  // boats
  const order = view.order;
  for (const b of st.boats) {
    if (b.state === 'docked' && st.tick - b.endTick > 12) continue;
    if (b.state === 'wreck' && st.tick - b.endTick > 30) continue;
    const p = boatPos(b, st, frac);
    drawBoat(g, b, p, T, st, frac, now, b.id === view.selected, order.indexOf(b.id) + 1);
  }
  // effects
  for (const fx of view.effects) {
    const age = now - fx.t;
    if (age > 1.6) continue;
    g.strokeStyle = fx.color; g.globalAlpha = 1 - age / 1.6; g.lineWidth = 2;
    g.beginPath(); g.arc((fx.x + 0.5) * T, (fx.y + 0.5) * T, T * (0.3 + age * 0.9), 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
  }
  g.restore();
}

function rock(g, x, y, T, v) {
  const cx = (x + 0.5) * T, cy = (y + 0.5) * T;
  g.save(); g.globalAlpha = v;
  g.fillStyle = 'rgba(230,240,255,0.18)'; g.beginPath(); g.ellipse(cx, cy + T * 0.12, T * 0.46, T * 0.3, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#4a4f57';
  g.beginPath();
  const pts = 7;
  for (let i = 0; i < pts; i++) { const a = i / pts * Math.PI * 2, r = T * (0.3 + ((x * 7 + y * 13 + i * 5) % 5) * 0.03); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.85); }
  g.closePath(); g.fill();
  g.fillStyle = '#6d737c'; g.beginPath(); g.ellipse(cx - T * 0.07, cy - T * 0.08, T * 0.14, T * 0.09, -0.4, 0, Math.PI * 2); g.fill();
  g.restore();
}

function land(g, map, x, y, T) {
  const px = x * T, py = y * T;
  g.fillStyle = '#18231f'; g.fillRect(px, py, T + 0.5, T + 0.5);
  // a few small stones and tufts so the shore is not flat
  const h = (x * 73856093) ^ (y * 19349663);
  g.fillStyle = 'rgba(90,120,100,0.22)';
  for (let k = 0; k < 2; k++) { const r = ((h >> (k * 5)) & 31) / 31, q = ((h >> (k * 5 + 11)) & 31) / 31; g.beginPath(); g.arc(px + T * (0.15 + r * 0.7), py + T * (0.15 + q * 0.7), T * 0.05, 0, Math.PI * 2); g.fill(); }
  // a pale surf edge where the shore meets the sea
  g.strokeStyle = 'rgba(200,220,235,0.35)'; g.lineWidth = 1.5;
  for (let d = 0; d < 4; d++) {
    const c = tileAt(map, x + DX[d], y + DY[d]);
    if (c === null || !isSea(c)) continue;
    g.beginPath();
    if (d === 0) { g.moveTo(px, py + 1); g.lineTo(px + T, py + 1); }
    if (d === 1) { g.moveTo(px + T - 1, py); g.lineTo(px + T - 1, py + T); }
    if (d === 2) { g.moveTo(px, py + T - 1); g.lineTo(px + T, py + T - 1); }
    if (d === 3) { g.moveTo(px + 1, py); g.lineTo(px + 1, py + T); }
    g.stroke();
  }
}

function berth(g, map, x, y, T, color, now) {
  const px = x * T, py = y * T, cx = px + T / 2, cy = py + T / 2;
  g.fillStyle = '#5b4632'; g.fillRect(px + T * 0.12, py + T * 0.12, T * 0.76, T * 0.76);
  g.strokeStyle = '#3a2c1f'; g.lineWidth = 1;
  for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(px + T * 0.12, py + T * (0.12 + i * 0.19)); g.lineTo(px + T * 0.88, py + T * (0.12 + i * 0.19)); g.stroke(); }
  const glow = g.createRadialGradient(cx, cy, 1, cx, cy, T * 1.1);
  glow.addColorStop(0, color + 'cc'); glow.addColorStop(1, color + '00');
  g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.55 + 0.15 * Math.sin(now * 2 + x);
  g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, T * 1.1, 0, Math.PI * 2); g.fill(); g.restore();
  g.fillStyle = color; g.beginPath(); g.arc(cx, cy, T * 0.16, 0, Math.PI * 2); g.fill();
}

function tower(g, x, y, T, lit, now) {
  const cx = (x + 0.5) * T, cy = (y + 0.5) * T;
  g.fillStyle = '#d9d3c7'; g.beginPath(); g.arc(cx, cy, T * 0.36, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#a63d32'; g.beginPath(); g.arc(cx, cy, T * 0.24, 0, Math.PI * 2); g.fill();
  g.fillStyle = lit ? '#ffe3a1' : '#3b3a36'; g.beginPath(); g.arc(cx, cy, T * 0.13, 0, Math.PI * 2); g.fill();
  if (lit) {
    g.save(); g.globalCompositeOperation = 'lighter';
    const gr = g.createRadialGradient(cx, cy, 1, cx, cy, T * 1.4); gr.addColorStop(0, 'rgba(255,220,150,0.5)'); gr.addColorStop(1, 'rgba(255,220,150,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, T * 1.4, 0, Math.PI * 2); g.fill(); g.restore();
  }
}

function drawBoat(g, b, p, T, st, frac, now, selected, num) {
  const cx = (p.x + 0.5) * T, cy = (p.y + 0.5) * T;
  const color = BERTH_COLORS[b.berth], cap = CAPTAINS[b.captain];
  let alpha = 1, sink = 0;
  if (b.state === 'wreck') { const a = (st.tick + frac - b.endTick) / 30; alpha = 1 - a; sink = a; }
  if (b.state === 'docked') alpha = 1 - (st.tick + frac - b.endTick) / 12;
  g.save(); g.globalAlpha = Math.max(0, alpha);
  // own lamp
  g.save(); g.globalCompositeOperation = 'lighter';
  const lg = g.createRadialGradient(cx, cy, 1, cx, cy, T * 1.5); lg.addColorStop(0, 'rgba(255,205,130,0.45)'); lg.addColorStop(1, 'rgba(255,205,130,0)');
  g.fillStyle = lg; g.beginPath(); g.arc(cx, cy, T * 1.5, 0, Math.PI * 2); g.fill(); g.restore();
  // heading: a dotted line two tiles ahead
  if (b.state === 'sail') {
    g.strokeStyle = color; g.globalAlpha = Math.max(0, alpha) * 0.7; g.setLineDash([2, 5]); g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + DX[b.dir] * T * 2.2, cy + DY[b.dir] * T * 2.2); g.stroke(); g.setLineDash([]);
    g.globalAlpha = Math.max(0, alpha);
  }
  if (selected) {
    g.strokeStyle = '#fff4dc'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, T * 0.62 + Math.sin(now * 5) * 1.5, 0, Math.PI * 2); g.stroke();
  }
  // hull, turned to its heading, eased toward it
  const target = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][b.dir];
  if (b.ang === undefined) b.ang = target;
  let d = target - b.ang; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  b.ang += d * 0.18;
  g.translate(cx, cy + sink * T * 0.2); g.rotate(b.ang + sink * 0.6);
  const s = T * (0.34 + (cap.period >= 9 ? 0.05 : 0));
  g.fillStyle = cap.hull; g.strokeStyle = '#0b0f16'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(s * 1.25, 0); g.quadraticCurveTo(s * 0.6, -s * 0.62, -s * 0.9, -s * 0.5); g.lineTo(-s * 0.9, s * 0.5); g.quadraticCurveTo(s * 0.6, s * 0.62, s * 1.25, 0); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#e8e1d2'; g.fillRect(-s * 0.45, -s * 0.26, s * 0.6, s * 0.52);
  g.fillStyle = '#ffd38a'; g.beginPath(); g.arc(s * 0.35, 0, s * 0.13, 0, Math.PI * 2); g.fill();
  // pennant in the berth colour
  g.fillStyle = color; g.beginPath(); g.moveTo(-s * 0.85, 0); g.lineTo(-s * 1.5, -s * 0.28 + Math.sin(now * 6 + b.id) * s * 0.08); g.lineTo(-s * 1.5, s * 0.28); g.closePath(); g.fill();
  g.rotate(-(b.ang + sink * 0.6));
  // number and anchor
  if (num > 0 && b.state !== 'docked') {
    g.fillStyle = 'rgba(7,11,20,0.85)'; g.beginPath(); g.arc(s * 1.1, -s * 1.1, T * 0.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = color; g.font = `700 ${Math.round(T * 0.26)}px "IBM Plex Mono", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(num), s * 1.1, -s * 1.1 + 1);
  }
  if (b.state === 'hold') {
    g.strokeStyle = '#fff4dc'; g.lineWidth = 1.6; const a = T * 0.16, ay = s * 1.25;
    g.beginPath(); g.moveTo(0, ay - a); g.lineTo(0, ay + a); g.moveTo(-a * 0.7, ay); g.lineTo(a * 0.7, ay);
    g.moveTo(-a, ay + a * 0.4); g.quadraticCurveTo(0, ay + a * 1.6, a, ay + a * 0.4); g.stroke();
  }
  g.restore();
}

export function hitBoat(st, L, mx, my, frac) {
  let best = null, bd = 0.85;
  for (const b of st.boats) {
    if (b.state !== 'sail' && b.state !== 'hold') continue;
    const p = boatPos(b, st, frac);
    const d = Math.hypot(mx / L.T - (p.x + 0.5), my / L.T - (p.y + 0.5));
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}
