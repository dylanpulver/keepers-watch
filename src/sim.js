// Keeper's Watch: the rules. Pure and deterministic, no DOM, so the game, the test bot and the
// planner all run the exact same code. One tick is 100 ms of game time.
//
// Map characters: '.' sea, '#' rock (hidden by fog), '^' shore, 'L' lighthouse,
// 'a'..'e' berths (a boat may only tie up at the berth of its own letter).

export const TICK_MS = 100;
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];
export const DIRS = ['n', 'e', 's', 'w'];
export const FADE = 45;          // ticks a lit tile stays visible after the light leaves it
export const WARN_COOLDOWN = 40; // ticks between repeated warnings from one captain

export function parseMap(rows) {
  const h = rows.length, w = rows[0].length;
  const tiles = [];
  let lamp = null;
  const berths = {};
  for (let y = 0; y < h; y++) {
    if (rows[y].length !== w) throw new Error(`map row ${y} has length ${rows[y].length}, want ${w}`);
    for (let x = 0; x < w; x++) {
      const c = rows[y][x];
      tiles.push(c);
      if (c === 'L') lamp = { x, y };
      if (c >= 'a' && c <= 'e') berths[c] = { x, y };
    }
  }
  return { w, h, tiles, lamp, berths };
}

export const tileAt = (map, x, y) => (x < 0 || y < 0 || x >= map.w || y >= map.h) ? null : map.tiles[y * map.w + x];
export const isSea = c => c === '.' || c === '#';

// Make a fresh night from a level definition.
// charted: rocks the keeper has already seen on this night's map (kept across retries)
export function createState(level, charted) {
  const map = parseMap(level.map);
  return {
    level, map, tick: 0,
    boats: [],                         // boats on the water or finished
    queue: level.boats.map((b, i) => ({ ...b, id: i })).sort((a, b) => a.at - b.at),
    lit: new Float32Array(map.w * map.h).fill(-1e9), // last tick each tile was lit
    charted: charted || new Uint8Array(map.w * map.h), // 1 = a rock pencilled on the chart
    beam: level.beam ? level.beam.start || 0 : null, // beam angle in radians, null when the lamp is out
    docked: 0, wrecked: 0,
    events: [],                        // drained by whoever is listening (audio, captions, tests)
    over: null,                        // 'won' | 'lost'
  };
}

function emit(st, type, boat, extra) { st.events.push({ type, tick: st.tick, boat: boat && boat.id, captain: boat && boat.captain, ...extra }); }

const active = st => st.boats.filter(b => b.state === 'sail' || b.state === 'hold');

// Player (or bot) commands. Each returns true if it did something.
export function command(st, id, cmd) {
  const b = st.boats.find(b => b.id === id);
  if (!b || (b.state !== 'sail' && b.state !== 'hold') || st.over) return false;
  if (cmd === 'anchor') {
    if (b.state === 'hold') return false;
    b.state = 'hold'; emit(st, 'say', b, { line: 'anchor' }); return true;
  }
  if (cmd === 'go') {
    if (b.state !== 'hold') return false;
    b.state = 'sail'; emit(st, 'say', b, { line: 'go' }); return true;
  }
  const d = DIRS.indexOf(cmd);
  if (d < 0) return false;
  if (b.dir === d && b.state === 'sail') return false;
  b.dir = d;
  const wasHold = b.state === 'hold';
  b.state = 'sail';
  emit(st, 'say', b, { line: cmd, resumed: wasHold });
  return true;
}

function spawn(st, q) {
  const b = { id: q.id, captain: q.captain, berth: q.berth, x: q.x, y: q.y, dir: DIRS.indexOf(q.dir),
    period: q.period || 8, born: st.tick, next: st.tick + (q.period || 8), state: 'sail',
    px: q.x, py: q.y, moved: st.tick, warned: -1e9, halted: false };
  // a boat arriving on top of another is a collision
  const hit = active(st).find(o => o.x === b.x && o.y === b.y);
  st.boats.push(b);
  emit(st, 'arrive', b); emit(st, 'say', b, { line: 'hello' });
  if (hit) wreck(st, [b, hit], 'boat');
}

function wreck(st, boats, cause) {
  for (const b of boats) {
    if (b.state === 'wreck') continue;
    b.state = 'wreck'; b.endTick = st.tick; st.wrecked++;
    emit(st, 'wreck', b, { cause, x: b.x, y: b.y }); emit(st, 'say', b, { line: 'wreck' });
  }
}

function lightTile(st, x, y) {
  if (x < 0 || y < 0 || x >= st.map.w || y >= st.map.h) return;
  const i = y * st.map.w + x;
  st.lit[i] = st.tick;
  if (st.map.tiles[i] === '#' && !st.charted[i]) { st.charted[i] = 1; st.events.push({ type: 'chart', tick: st.tick, x, y }); }
}

export function visible(st, x, y) {
  const c = tileAt(st.map, x, y);
  if (c === null) return 0;
  if (!isSea(c)) return 1; // the shore, the lamp and the berths are always known
  const age = st.tick - st.lit[y * st.map.w + x];
  return age < 0 ? 0 : Math.max(0, 1 - age / FADE);
}

function updateLight(st) {
  const { map, level } = st;
  // every boat's own lamp lights the tiles around it
  for (const b of active(st)) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) lightTile(st, b.x + dx, b.y + dy);
  if (st.beam === null || !map.lamp) return;
  const bm = level.beam;
  st.beam = (st.beam + bm.speed * TICK_MS / 1000) % (Math.PI * 2);
  // the beam: a narrow cone from the lamp; it stops at the first rock it reaches
  for (let a = -bm.width / 2; a <= bm.width / 2; a += 0.04) {
    const ang = st.beam + a, cx = Math.cos(ang), cy = Math.sin(ang);
    for (let r = 1; r <= bm.range; r += 0.35) {
      const x = Math.round(map.lamp.x + cx * r), y = Math.round(map.lamp.y + cy * r);
      const c = tileAt(map, x, y);
      if (c === null) break;
      lightTile(st, x, y);
      if (c === '#') break;
    }
  }
}

// Captains call out what they can see: rocks or a boat within two tiles of their bow.
function warnings(st) {
  for (const b of active(st)) {
    if (b.state !== 'sail' || st.tick - b.warned < WARN_COOLDOWN) continue;
    for (let k = 1; k <= 2; k++) {
      const x = b.x + DX[b.dir] * k, y = b.y + DY[b.dir] * k;
      const c = tileAt(st.map, x, y);
      if (c === '#') { b.warned = st.tick; lightTile(st, x, y); emit(st, 'say', b, { line: 'rocks', x, y }); break; }
      if (c === null || !isSea(c)) break;
      if (active(st).some(o => o !== b && o.x === x && o.y === y)) { b.warned = st.tick; emit(st, 'say', b, { line: 'boat', x, y }); break; }
    }
  }
}

function moveBoats(st) {
  const movers = [];
  for (const b of active(st)) {
    if (st.tick < b.next) continue;
    b.next += b.period;
    if (b.state !== 'sail') continue;
    const x = b.x + DX[b.dir], y = b.y + DY[b.dir];
    const c = tileAt(st.map, x, y);
    if (c === b.berth) { movers.push({ b, x, y, dock: true }); continue; }
    if (c === '#') { b.px = b.x; b.py = b.y; b.x = x; b.y = y; b.moved = st.tick; wreck(st, [b], 'rock'); continue; }
    if (c === null || !isSea(c)) {
      // the shore, the open sea edge or someone else's berth: the captain refuses and stops
      b.state = 'hold';
      emit(st, 'say', b, { line: 'halt' });
      continue;
    }
    movers.push({ b, x, y });
  }
  // collisions: two boats into one tile, two boats swapping tiles, or a boat into a boat that stays put
  const moving = new Set(movers.map(m => m.b));
  const crash = new Set();
  for (const m of movers) {
    if (m.dock) continue;
    for (const o of movers) if (o !== m && !o.dock && o.x === m.x && o.y === m.y) crash.add(m.b);
    for (const o of movers) if (o !== m && o.b.x === m.x && o.b.y === m.y && o.x === m.b.x && o.y === m.b.y) crash.add(m.b);
    for (const o of active(st)) if (o !== m.b && !moving.has(o) && o.x === m.x && o.y === m.y) { crash.add(m.b); crash.add(o); }
  }
  for (const m of movers) {
    const b = m.b;
    b.px = b.x; b.py = b.y; b.x = m.x; b.y = m.y; b.moved = st.tick;
    if (m.dock && !crash.has(b)) { b.state = 'docked'; b.endTick = st.tick; st.docked++; emit(st, 'dock', b); emit(st, 'say', b, { line: 'docked' }); }
  }
  if (crash.size) wreck(st, [...crash], 'boat');
}

// Advance one tick.
export function step(st) {
  if (st.over) return;
  st.tick++;
  while (st.queue.length && st.queue[0].at <= st.tick) spawn(st, st.queue.shift());
  moveBoats(st);
  updateLight(st);
  warnings(st);
  const total = st.level.boats.length;
  if (st.wrecked > (st.level.spare ?? 0)) { st.over = 'lost'; emit(st, 'lost'); }
  else if (!st.queue.length && !active(st).length) { st.over = 'won'; emit(st, 'won', null, { docked: st.docked, total }); }
}

// Stars for a won night: 3 with no wrecks inside par, 2 with no wrecks, 1 otherwise.
export function stars(st) {
  if (st.over !== 'won') return 0;
  if (st.wrecked) return 1;
  return st.tick <= st.level.par ? 3 : 2;
}
