// Opens the real game in headless Chrome, plays a night on autopilot, saves screenshots, reports page errors.
// usage: node tools/try.mjs <url> <outdir> [night=0] [width=1280] [height=720]
import { chromium } from 'playwright-core';
const [url, out, nightArg = '0', w = '1280', h = '720'] = process.argv.slice(2);
const exe = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const b = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-mock-keychain', '--password-store=basic', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
const errors = [];
p.on('pageerror', e => errors.push(String(e)));
p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
await p.goto(url); await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/0-title.png` });
await p.click('#play'); await p.waitForTimeout(800);
const night = +nightArg;
await p.evaluate(n => window.__kw.startNight(n), night); await p.waitForTimeout(600);
await p.screenshot({ path: `${out}/1-intro.png` });
await p.evaluate(() => { window.__kw.begin(); window.__kw.autopilot(true); });
for (let i = 0; i < 6; i++) {
  await p.waitForTimeout(i === 0 ? 4000 : 6000);
  await p.screenshot({ path: `${out}/2-play-${i}.png` });
  const s = await p.evaluate(() => { const st = window.__kw.state; return { tick: st.tick, over: st.over, docked: st.docked, wrecked: st.wrecked }; });
  console.log(JSON.stringify(s));
  if (s.over) break;
}
await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/3-result.png` });
console.log('errors:', errors.length ? errors.join('\n') : 'none');
await b.close();
