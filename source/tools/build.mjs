// Packs the game into dist/ for putting it on the web: one script, one style sheet and the fonts.
// Phones load that in a third of the time the many small files take. For working on the game this
// is not needed: `npm start` serves the files as they are.
//
//   npm install && npm run build
//
// Apps that show a picture next to a link only find it by its full address. To give them that:
//
//   SITE=https://example.com/bumper-buddies/ npm run build
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = `${root}dist/`;
const site = process.env.SITE ? process.env.SITE.replace(/\/*$/, '/') : '';
const target = ['es2021', 'safari15'];

// Only the parts of three.js that are used go in. js/view/kit.js passes all of it on as THREE, which
// hides from the packer what is used, so the names are collected here.
const names = new Set();
for (const f of await readdir(`${root}js`, { recursive: true })) {
  if (!f.endsWith('.js')) continue;
  for (const [, name] of (await readFile(`${root}js/${f}`, 'utf8')).matchAll(/\bTHREE\.(\w+)/g)) names.add(name);
}
const three = {
  name: 'three',
  setup(b) {
    const source = createRequire(import.meta.url).resolve('three/src/Three.js');
    b.onResolve({ filter: /vendor\/three\.module\.min\.js$/ }, () => ({ path: 'three', namespace: 'used' }));
    b.onLoad({ filter: /.*/, namespace: 'used' }, () => ({ contents: `export { ${[...names].join(', ')} } from ${JSON.stringify(source)};`, resolveDir: root }));
  },
};

const pack = async (options) => (await build({ bundle: true, minify: true, write: false, legalComments: 'none', target, ...options })).outputFiles[0].text;

/** The name changes with the contents, so a browser never mixes an old script with a new page. */
async function keep(name, ext, text) {
  const file = `${name}-${createHash('sha256').update(text).digest('hex').slice(0, 8)}.${ext}`;
  await writeFile(dist + file, text);
  console.log(file, Math.round(text.length / 1024), 'KB');
  return file;
}

function swap(text, from, to) {
  if (!text.includes(from)) throw new Error(`There is no ${from} where this tool expects it`);
  return text.replace(from, to);
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist);
const worker = await keep('sound', 'js', await pack({ entryPoints: [`${root}js/audio/worker.js`], format: 'esm' }));
const script = await keep('game', 'js', swap(await pack({ entryPoints: [`${root}js/main.js`], format: 'esm', plugins: [three] }), './worker.js', `./${worker}`));
const styles = await Promise.all(['fonts', 'game'].map((f) => readFile(`${root}css/${f}.css`, 'utf8')));
const css = (await pack({ stdin: { contents: styles.join('\n'), loader: 'css' }, bundle: false })).replaceAll('../', '');

let page = await readFile(`${root}index.html`, 'utf8');
page = page.replace(/<link rel="modulepreload".*\n/g, '');
page = swap(page, '<link rel="stylesheet" href="css/fonts.css">\n', '');
page = swap(page, 'css/game.css', await keep('game', 'css', css));
page = swap(page, 'js/main.js', script);
const about = /<meta name="claude:search" content="([^"]*)">/;
const [, text] = about.exec(page);
const first = text.split('. ').slice(0, 2).join('. ') + '.';
page = page.replace(about, `
<meta name="description" content="${text}">
<meta property="og:type" content="website">
<meta property="og:title" content="Bumper Buddies">
<meta property="og:description" content="${first}">
<meta property="og:image" content="${site}preview.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">${site && `\n<meta property="og:url" content="${site}">`}
<link rel="manifest" href="app.webmanifest">
<link rel="icon" type="image/png" sizes="192x192" href="icon-192.png">
<link rel="apple-touch-icon" href="icon-180.png">`);
await writeFile(`${dist}index.html`, page);
await cp(`${root}web`, dist, { recursive: true });
await cp(`${root}fonts`, `${dist}fonts`, { recursive: true });
await cp(`${root}THIRD-PARTY.txt`, `${dist}THIRD-PARTY.txt`);
