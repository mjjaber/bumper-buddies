// Pictures of the bare stage (tools/stage.html) at chosen moments, tiled into one image.
//
//   node tools/shot.mjs out.png 'arena=rink&n=8&seed=3' --at 2,10,24 --size 390x700,844x390 --mode play
//
//   --at      seconds after GO, a list; negative for the countdown (GO is at 0, start at -3)
//   --size    screen sizes in CSS pixels, a list
//   --mode    play | menu | win | table, a list. `win` looks at car 0.
//   --scale   device pixels per CSS pixel (default 1)
//   --before  JavaScript run right after loading; b is window.__bb (b.stage, b.round.world, b.give(i, 'giant'))
//   --eval    JavaScript run just before each picture
//   --crop    x,y,w,h in CSS pixels, to look closely
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2);
const opt = (name, d) => {
  const i = args.indexOf('--' + name);
  return i < 0 ? d : args[i + 1];
};
const [out, query = ''] = args;
const ats = opt('at', '6').split(',').map(Number);
const sizes = opt('size', '390x700').split(',').map((s) => s.split('x').map(Number));
const modes = opt('mode', 'play').split(',');
const scale = +opt('scale', 1);
const crop = opt('crop', '') && opt('crop').split(',').map(Number);
const { server, url } = await serve();
const browser = await chromium.launch();
const shots = [];
try {
  for (const [w, h] of sizes) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('GPU stall') && console.log('[page]', m.text()));
    page.on('pageerror', (e) => console.log('[page error]', e.stack || e.message));
    for (const mode of modes) {
      await page.goto(`${url}tools/stage.html?${query}`);
      await page.waitForFunction(() => window.__bb?.round, null, { timeout: 30000 });
      await page.evaluate(({ mode, before, query }) => {
        const b = window.__bb;
        b.freeze = true;
        const q = new URLSearchParams(query);
        b.start({ arena: q.get('arena') || 'rink', n: +(q.get('n') || 8), seed: +(q.get('seed') || 3), people: +(q.get('people') || 0) });
        b.stage.mode = mode;
        b.stage.hero = b.stage.pose[0];
        if (before) new Function('b', before)(b);
      }, { mode, before: opt('before', ''), query });
      for (const at of ats) {
        const info = await page.evaluate(({ at, code }) => {
          const b = window.__bb;
          b.to(at);
          if (code) {
            new Function('b', code)(b);
            b.stage.draw(b.round.world, 1, 1 / 60);
          }
          const i = b.stage.gl.info;
          return { at, calls: i.render.calls, tris: i.render.triangles, textures: i.memory.textures, lives: b.round.world.cars.map((c) => c.lives).join('') };
        }, { at, code: opt('eval', '') });
        const png = await page.screenshot({ clip: crop ? { x: crop[0], y: crop[1], width: crop[2], height: crop[3] } : undefined });
        shots.push({ png, w: crop ? crop[2] : w, h: crop ? crop[3] : h });
        console.log(`${w}x${h} ${mode}`, JSON.stringify(info));
      }
    }
    await page.close();
  }
  if (shots.length === 1) await (await import('node:fs/promises')).writeFile(out, shots[0].png);
  else {
    const page = await browser.newPage({ viewport: { width: Math.min(2400, shots.reduce((s, x) => s + x.w + 8, 0)), height: 400 }, deviceScaleFactor: scale });
    await page.setContent(`<body style="margin:0;display:flex;flex-wrap:wrap;gap:8px;background:#777">${shots.map((s) => `<img width="${s.w}" height="${s.h}" src="data:image/png;base64,${s.png.toString('base64')}">`).join('')}</body>`);
    await page.screenshot({ path: out, fullPage: true });
  }
  console.log(out);
} finally {
  await browser.close();
  server.close();
}
