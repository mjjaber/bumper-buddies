// Lists all modules the game starts with in index.html, so a phone fetches them side by side instead
// of finding out one after the other what else is needed. Run it after adding or removing a module:
//
//   npm run preload
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const page = join(root, 'index.html');

/** Every module that js/main.js needs before it can run, itself left out. */
export function needed() {
  const found = new Set();
  const visit = (file) => {
    if (found.has(file)) return;
    found.add(file);
    const text = readFileSync(join(root, file), 'utf8');
    for (const [, to] of text.matchAll(/(?:^import|[\s}]from)\s*['"](\.{1,2}\/[^'"]+)['"]/gm)) visit(join(dirname(file), to));
  };
  visit('js/main.js');
  // The minified library is written without a space after `from`.
  found.add('vendor/three.core.min.js');
  found.delete('js/main.js');
  return [...found];
}

/** What index.html lists. */
export const listed = () => [...readFileSync(page, 'utf8').matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tags = needed().map((file) => `<link rel="modulepreload" href="${file}">\n`).join('');
  const text = readFileSync(page, 'utf8').replace(/<link rel="modulepreload".*\n/g, '');
  writeFileSync(page, text.replace('</head>', `${tags}</head>`));
  console.log(`${needed().length} modules listed in ${relative(process.cwd(), page)}`);
}
