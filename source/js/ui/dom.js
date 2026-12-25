// Building blocks for everything that is not drawn in 3D. Text always goes in as text and never
// as markup, because names come from other people.

/**
 * el('button.btn.red', { onclick, 'aria-label': 'Play' }, icon('play'), 'Play')
 * Props that start with "on" are listeners, `style` is an object (custom properties too), and
 * null or false leaves a prop or a child out.
 */
export function el(spec, props, ...kids) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const s in v) v[s] && node.style.setProperty(s, v[s]);
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...kids.flat(2).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const keys = new WeakMap();

/** Fills `node` again only when `key` differs from last time, so nothing flickers and focus stays. */
export function fill(node, key, build) {
  if (keys.get(node) === key) return;
  keys.set(node, key);
  node.replaceChildren(...[build()].flat(2).filter(Boolean));
}

/** Sets text or a class only when that changes something. Both are safe to call every frame. */
export function say(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

export function flag(node, name, on) {
  if (node.classList.contains(name) !== !!on) node.classList.toggle(name, !!on);
}

/**
 * Plays a CSS animation class, which goes away at the end so that it can be played again. For things
 * that may come again at once, put in a new node instead: a new node starts its animation by itself.
 */
export function once(node, name) {
  flag(node, name, true);
  node.onanimationend = (e) => e.target === node && flag(node, name, false);
}

const pen = document.createElement('canvas').getContext('2d');

/** Largest size in px, `most` at the top, at which `text` in Chango is no wider than `room` px. */
export function fitSize(text, room, most) {
  pen.font = '100px Chango, Rubik, sans-serif';
  return Math.floor(Math.min(most, (room / Math.max(1, pen.measureText(text).width)) * 100));
}

/**
 * How wide a box must be so that `text` in the font `font` fills it well: null when it fits into
 * `room` px on one line, else about half its length. CSS alone leaves wrapped text in a box that
 * is far too wide.
 */
export function snug(text, font, room) {
  pen.font = font;
  const w = pen.measureText(text).width;
  return w <= room ? null : Math.min(room, Math.ceil(w / 2 + 26));
}

/** A ring that shows a share between 0 and 1. The rubber of a clock, of the boost, of a snack. */
export function gauge(spec, props, ...kids) {
  const t = document.createElement('template');
  t.innerHTML = '<svg class="rim" viewBox="0 0 100 100" aria-hidden="true" focusable="false">'
    + '<circle class="track" cx="50" cy="50" r="44"/><circle class="arc" cx="50" cy="50" r="44" pathLength="100"/></svg>';
  const rim = t.content.firstChild;
  const arc = rim.lastChild;
  const node = el(`${spec}.gauge`, props, rim, ...kids);
  let shown = -1;
  node.level = (v) => {
    const k = Math.round(Math.max(0, Math.min(1, v)) * 200) / 2;
    if (k === shown) return;
    shown = k;
    arc.style.strokeDasharray = `${k} 200`;
    arc.style.opacity = k > 0 ? 1 : 0;
  };
  node.level(0);
  return node;
}
