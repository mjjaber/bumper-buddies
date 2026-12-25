// The buddies' pictures.

import * as cars from '../view/cars.js';
import { BUDDIES } from '../sim/config.js';
import { hex } from '../view/kit.js';

const FULL = 192; // device pixels of the one good picture everything else is scaled from
const masters = [];

function master(i) {
  if (masters[i]) return masters[i];
  let c = null;
  try {
    c = cars.portrait?.(i, FULL);
  } catch (err) {
    console.error('No portrait', err);
  }
  return (masters[i] = c || disc(BUDDIES[i]));
}

// Stands in when a picture cannot be drawn.
function disc(b) {
  const c = document.createElement('canvas');
  c.width = c.height = FULL;
  const g = c.getContext('2d');
  g.fillStyle = hex(b.body);
  g.fillRect(0, 0, FULL, FULL);
  g.fillStyle = hex(b.dark);
  g.font = `${FULL * 0.62}px Chango, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(b.name[0], FULL / 2, FULL * 0.54);
  return c;
}

/** A round picture of buddy `i`, `size` CSS pixels at its largest. */
export function face(i, size = 48) {
  const px = Math.min(FULL, Math.round(size * Math.min(3, devicePixelRatio || 1)));
  const c = document.createElement('canvas');
  c.width = c.height = px;
  c.className = 'face';
  c.style.setProperty('--tint', hex(BUDDIES[i].body));
  c.style.setProperty('--shade', hex(BUDDIES[i].dark));
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(master(i), 0, 0, px, px);
  return c;
}
