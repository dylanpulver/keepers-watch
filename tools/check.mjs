// Proves every night: the test bot must bring every boat home with no wreck, and a player who does
// nothing must fail (so no night wins itself). Prints the bot's time, which sets par.
// usage: node tools/check.mjs
import { createState, step, stars } from '../src/sim.js';
import { createPlanner, planArrivals, steer } from '../src/planner.js';
import { NIGHTS } from '../src/levels.js';

let bad = 0;
function run(level, bot, limit = 3000) {
  const st = createState(level);
  const P = bot ? createPlanner(st) : null;
  while (!st.over && st.tick < limit) {
    if (P) steer(P);
    step(st);
    if (P) planArrivals(P);
  }
  return { st, P };
}

NIGHTS.forEach((n, i) => {
  const { st, P } = run(n, true);
  const lines = st.events.filter(e => e.type === 'say').length;
  const ok = st.over === 'won' && st.wrecked === 0 && !P.failed.length;
  const idle = run(n, false).st;
  // an idle player loses only by a wreck; boats that halt at the shore never finish, so time out = not won
  const idleWins = idle.over === 'won';
  if (!ok || idleWins) bad++;
  const suggestPar = Math.ceil(st.tick * 1.35 / 10) * 10;
  console.log(`night ${i + 1} ${n.name.padEnd(15)} bot: ${st.over || 'timeout'} in ${(st.tick / 10).toFixed(1)}s, ` +
    `${st.docked}/${n.boats.length} docked, ${st.wrecked} wrecks, ${lines} radio lines` +
    `${P.failed.length ? ', NO ROUTE for boats ' + P.failed : ''} | idle player: ${idle.over || 'stalled'} ` +
    `(${idle.wrecked} wrecks) | par ${n.par || 'unset'} (suggest ${suggestPar})${ok && !idleWins ? '' : '  <-- FAIL'}`);
  if (n.par && stars(st) !== 3) { console.log('   bot did not make par'); bad++; }
});
process.exit(bad ? 1 : 0);
