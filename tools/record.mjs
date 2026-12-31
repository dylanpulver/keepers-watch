// Records the gameplay video: the real game on autopilot (the test bot gives the orders), the game's
// own sound output, short captions on screen. No voice-over, no face.
// usage: node tools/record.mjs <url> <outdir>   then tools/mux.sh <outdir>
import { chromium } from 'playwright-core';
import { writeFileSync, readdirSync, renameSync } from 'node:fs';
const [url, out] = process.argv.slice(2);
const exe = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const b = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-mock-keychain', '--password-store=basic', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: out, size: { width: 1280, height: 720 } } });
const tVideo0 = Date.now();
const p = await ctx.newPage();
await p.goto(url); await p.waitForTimeout(1500);
await p.evaluate(() => localStorage.clear());
await p.evaluate(() => {
  const c = document.createElement('div'); c.id = 'cap';
  c.style.cssText = 'position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:20;max-width:80vw;padding:9px 20px;border-radius:12px;background:rgba(7,11,20,.88);color:#f1e7d3;font:700 21px Nunito,sans-serif;text-align:center;opacity:0;transition:opacity .4s;pointer-events:none;box-shadow:0 6px 30px rgba(0,0,0,.5);border:1px solid rgba(242,181,68,.4)';
  document.body.appendChild(c);
  window.cap = t => { if (!t) { c.style.opacity = 0; return; } c.textContent = t; c.style.opacity = 1; };
});
const tAudio0 = await p.evaluate(async () => { await window.__kw.audio.start(); window.__rec = window.__kw.audio.tap(); return Date.now(); });
const cap = t => p.evaluate(t => window.cap(t), t);
const W = ms => p.waitForTimeout(ms);
const waitOver = async (max) => { const t0 = Date.now(); while (Date.now() - t0 < max) { if (await p.evaluate(() => window.__kw.state && window.__kw.state.over)) return; await W(250); } };
const night = async (i, introMs) => {
  await p.evaluate(i => window.__kw.startNight(i), i);
  await W(introMs);
  await p.evaluate(() => { window.__kw.begin(); window.__kw.autopilot(true); });
};

await W(3800);                                    // title, key art, music
await cap('Keeper\u2019s Watch · an original strategy game · code by Claude · voices and sound by ElevenLabs');
await W(4200); await cap('');
await night(0, 9500);                              // the harbor master sets the scene
await cap('Boats come in blind. Pick one and give it a heading.');
await W(5500); await cap('Each boat ties up at the berth with its colour.');
await W(5000); await cap('Rocks hide in the fog. The lamp shows them as it sweeps.');
await W(6000); await cap('');
await waitOver(25000); await W(2600);

await night(2, 1200);
await cap('Night 3: The Narrows. Every captain has a voice and answers every order.');
await W(6000); await cap('They call out rocks and boats two lengths ahead.');
await W(6000); await cap('Once you have seen a rock, it stays pencilled on your chart.');
await W(5500); await cap('');
await waitOver(25000); await W(2600);

await night(3, 1200);
await cap('Market night: five boats, all wanting home at once.');
await W(7000); await cap('');
await W(9000);
await cap('A test bot gives the orders in this video. It plans in space and time and proves every night can be won.');
await W(7000); await cap('');
await waitOver(30000); await W(2200);

await night(5, 1200);
await cap('Night 6: the lamp is out. Only their lights, and their voices.');
await W(8000); await cap('');
await W(9000); await cap('They warn of rocks two lengths ahead. Here the bot finishes the night.');
await W(6000); await cap('');
await waitOver(45000); await W(2200);
await p.evaluate(() => window.__kw.ending()); await W(500);
await cap('');
await W(11000);
await p.evaluate(() => window.__kw.show('title')); await W(400);
await p.evaluate(() => { for (const id of ['play', 'open-nights', 'open-how']) document.getElementById(id).style.visibility = 'hidden'; document.querySelector('.credit').style.visibility = 'hidden'; });
await cap('Keeper\u2019s Watch · free in your browser');
await W(4500);

const audioB64 = await p.evaluate(async () => { const blob = await window.__rec.stop(); const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode(...buf.subarray(i, i + 32768)); return btoa(s); });
writeFileSync(out + '/audio.webm', Buffer.from(audioB64, 'base64'));
await ctx.close(); await b.close();
const vid = readdirSync(out).find(f => f.endsWith('.webm') && f !== 'audio.webm');
renameSync(out + '/' + vid, out + '/video.webm');
writeFileSync(out + '/offset.txt', String((tAudio0 - tVideo0) / 1000));
console.log('offset', (tAudio0 - tVideo0) / 1000);
