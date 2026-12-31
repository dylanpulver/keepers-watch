// The harbor test bot's planner: cooperative space-time search. Each boat, as it arrives, gets the
// fastest safe route to its berth that keeps clear of every boat planned before it, using waits
// (drop anchor) where it must. It knows where every rock is, which the player does not; it exists
// to prove each night can be won without a wreck, to measure par, and to drive the gameplay video.
import { DX, DY, DIRS, tileAt, isSea, command } from './sim.js';

const HORIZON = 4000; // ticks the reservation table covers

export function createPlanner(st) {
  const n = st.map.w * st.map.h;
  return { st, n, occ: new Uint8Array(HORIZON * n), plans: new Map(), failed: [] };
}

const free = (P, tick, tile) => tick >= HORIZON || !P.occ[tick * P.n + tile];

function plan(P, b) {
  const { st, n } = P, { map } = st, w = map.w, p = b.period;
  const goal = map.berths[b.berth];
  const born = b.next - p, start = b.y * w + b.x; // the boat's current move slot
  const maxK = Math.floor((HORIZON - born) / p) - 1;
  // A* over (tile, k) where k counts this boat's move slots; a move happens at tick born + k*p
  const h = t => (Math.abs((t % w) - goal.x) + Math.abs(Math.floor(t / w) - goal.y)) | 0;
  const key = (t, k) => k * n + t;
  const came = new Map();
  const open = [[h(start), 0, start]];
  came.set(key(start, 0), -1);
  while (open.length) {
    // small maps: a sorted array is plenty
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0] || (open[i][0] === open[bi][0] && open[i][1] > open[bi][1])) bi = i;
    const [, k, t] = open.splice(bi, 1)[0];
    if (k >= maxK) continue;
    const x = t % w, y = Math.floor(t / w);
    const t0 = born + k * p, t1 = t0 + p;
    // we sit on tile t through ticks t0+1 .. t1-1, so nobody else may be there then
    let stayOk = true;
    for (let tt = t0 + 1; tt < t1; tt++) if (!free(P, tt, t)) { stayOk = false; break; }
    if (!stayOk) continue;
    const opts = [[x, y]]; // wait in place
    for (let d = 0; d < 4; d++) opts.push([x + DX[d], y + DY[d]]);
    for (const [nx, ny] of opts) {
      const c = tileAt(map, nx, ny);
      if (c === null) continue;
      const nt = ny * w + nx;
      const isGoal = nx === goal.x && ny === goal.y;
      if (!isGoal && c !== '.') continue; // only open sea (rocks, shore and other berths are out)
      if (!isGoal && (!free(P, t1, nt) || !free(P, t1 - 1, nt) || !free(P, t1 + 1, nt))) continue;
      const kk = key(nt, k + 1);
      if (came.has(kk)) continue;
      came.set(kk, key(t, k));
      if (isGoal) {
        const path = [];
        for (let cur = kk; cur !== -1; cur = came.get(cur)) path.push(cur % n);
        path.reverse();
        return path; // path[k] = tile at the end of move slot k (path[0] = start)
      }
      open.push([k + 1 + h(nt), k + 1, nt]);
    }
  }
  return null;
}

function reserve(P, b, path) {
  const p = b.period, born = b.next - p;
  for (let k = 0; k < path.length - 1; k++) {
    for (let tt = born + k * p; tt < born + (k + 1) * p && tt < HORIZON; tt++) P.occ[tt * P.n + path[k]] = 1;
  }
}

// Call after every sim step: plans newly arrived boats.
export function planArrivals(P) {
  for (const b of P.st.boats) {
    if (P.plans.has(b.id) || b.state === 'wreck') continue;
    const path = plan(P, b);
    if (!path) { P.failed.push(b.id); P.plans.set(b.id, null); continue; }
    reserve(P, b, path);
    P.plans.set(b.id, { path, born: b.next - b.period });
  }
}

// Call before every sim step: sets each boat's heading or anchor for the move it is about to make.
export function steer(P) {
  const st = P.st, w = st.map.w;
  for (const b of st.boats) {
    const pl = P.plans.get(b.id);
    if (!pl || (b.state !== 'sail' && b.state !== 'hold')) continue;
    if (b.next !== st.tick + 1) continue;
    const k = Math.round((b.next - pl.born) / b.period);
    const want = pl.path[k];
    if (want === undefined) continue;
    const cur = b.y * w + b.x;
    if (want === cur) { command(st, b.id, 'anchor'); continue; }
    const wx = want % w, wy = Math.floor(want / w);
    const d = DX.findIndex((dx, i) => b.x + dx === wx && b.y + DY[i] === wy);
    command(st, b.id, DIRS[d]);
    if (b.state === 'hold') command(st, b.id, 'go');
  }
}
