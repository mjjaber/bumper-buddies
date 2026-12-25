// The painted pictures effects use, all on one canvas: shouted words, impact stars and a ripple.
// The Chango font has to be loaded before this is painted.

import { THREE, canvasTexture } from './kit.js';

const W = 1024;
const H = 512;
const INK = '#1d1b26';
const TAU = Math.PI * 2;

// Where each picture is, in pixels: x, y, width, height.
const PLAN = {
  bonk: [0, 0, 340, 160],
  pow: [340, 0, 340, 160],
  wham: [680, 0, 340, 160],
  clonk: [0, 160, 340, 160],
  boing: [340, 160, 340, 160],
  boom: [680, 160, 340, 160],
  hit: [0, 322, 190, 190],
  bang: [190, 322, 190, 190],
  ripple: [380, 322, 190, 190],
  flare: [572, 322, 190, 190], // to be given somebody's colour, with `core` on top of it
  core: [764, 322, 190, 190],
};

/** Returns { map, cell } where cell.bonk and the others are [u, v, width, height] on the map. */
export function comicSheet() {
  const map = canvasTexture(W, H, (ctx) => {
    word(ctx, PLAN.bonk, 'BONK!', '#fff3a0', '#ffc21a', '#ff8a12');
    word(ctx, PLAN.pow, 'POW!', '#ffd0d8', '#ff5f74', '#e0203f');
    word(ctx, PLAN.wham, 'WHAM!', '#c9f6ff', '#3fc6ff', '#1779e8');
    word(ctx, PLAN.clonk, 'CLONK!', '#ffffff', '#cfdbe8', '#8ea3bb');
    word(ctx, PLAN.boing, 'BOING!', '#ffe0f6', '#ff7fd2', '#d6349f');
    word(ctx, PLAN.boom, 'BOOM!', '#ffef8a', '#ff9a1f', '#e8330f');
    const warm = [[8, '#ffb21a'], [22, '#ffe95a'], [34, '#ffffff']];
    spikes(ctx, PLAN.hit, 11, 0.5, true, warm);
    spikes(ctx, PLAN.bang, 17, 0.62, true, warm);
    spikes(ctx, PLAN.flare, 15, 0.6, true, [[8, '#ffffff']]);
    spikes(ctx, PLAN.core, 15, 0.6, false, [[8, '#ffffff']]);
    ripple(ctx, PLAN.ripple);
  });
  // The shader paints these colours as they are, and edges only blend cleanly with the cover
  // multiplied in.
  map.colorSpace = THREE.NoColorSpace;
  map.premultiplyAlpha = true;
  const cell = {};
  for (const name in PLAN) {
    const [x, y, w, h] = PLAN[name];
    cell[name] = [x / W, 1 - (y + h) / H, w / W, h / H];
  }
  return { map, cell };
}

function word(ctx, [x, y, w, h], text, top, mid, low) {
  ctx.save();
  ctx.font = '100px Chango, "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  const letters = [...text].map((c) => ({ c, w: ctx.measureText(c).width - 5 }));
  const wide = letters.reduce((s, l) => s + l.w, 0);
  const fit = Math.min((w - 34) / (wide + 14), (h - 34) / 112);
  ctx.translate(x + w / 2, y + h / 2 + 32 * fit);
  ctx.scale(fit, fit);
  let at = -wide / 2;
  letters.forEach((l, i) => {
    const t = (at + l.w / 2) / (wide / 2); // -1 at the left end, 1 at the right
    l.x = at + l.w / 2;
    l.y = t * t * 9 + (i % 2 ? 5 : -5);
    l.turn = t * 0.07 + (i % 2 ? 0.05 : -0.05);
    at += l.w;
  });
  const each = (draw) => letters.forEach((l) => {
    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.rotate(l.turn);
    draw(l.c);
    ctx.restore();
  });
  // A thick outline with a little depth under it, then the letters on top.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 25;
  for (let d = 12; d >= 0; d -= 3) each((c) => ctx.strokeText(c, 0, d));
  const paint = ctx.createLinearGradient(0, -74, 0, 4);
  paint.addColorStop(0, top);
  paint.addColorStop(0.46, mid);
  paint.addColorStop(1, low);
  ctx.fillStyle = paint;
  each((c) => ctx.fillText(c, 0, 0));
  // A shine along the upper edge of each letter.
  each((c) => {
    ctx.beginPath();
    ctx.rect(-90, -90, 180, 46);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.42)';
    ctx.fillText(c, 0, 0);
  });
  ctx.restore();
}

// A many-pointed star. `coats` are [how far in from the edge, colour]; the ink line round it
// makes it show on ice as well.
function spikes(ctx, [x, y, w, h], points, inner, inked, coats) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  coats.forEach(([inset, color], n) => {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const a = (i / points / 2) * TAU;
      const long = 0.86 + 0.14 * Math.sin(i * 2.3); // every point its own length
      const r = (w / 2 - inset) * (i % 2 ? inner : long);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    if (inked && !n) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = 9;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.fill();
  });
  ctx.restore();
}

function ripple(ctx, [x, y, w, h]) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#fff';
  // Broken arcs of different weight look like foam, an even ring looks like a target.
  for (const [r, a, len, line, cover] of [
    [80, 0.2, 1.7, 13, 1], [80, 2.2, 1.5, 11, 1], [80, 4.1, 1.9, 14, 1], [74, 0, TAU, 5, 0.75],
    [60, 1, 0.9, 6, 0.6], [58, 3.2, 0.7, 5, 0.6], [61, 5.1, 0.8, 6, 0.6],
  ]) {
    ctx.globalAlpha = cover;
    ctx.lineWidth = line;
    ctx.beginPath();
    ctx.arc(0, 0, r, a, a + len);
    ctx.stroke();
  }
  ctx.restore();
}
