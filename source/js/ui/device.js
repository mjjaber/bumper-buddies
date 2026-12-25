// What a browser may or may not have, and may refuse inside a frame. Nothing in here ever throws.

import { saved } from '../store.js';

export const isTouch = () => matchMedia('(pointer: coarse)').matches;
export const hasBuzz = !!navigator.vibrate && isTouch();

export function buzz(ms) {
  if (!saved.buzz || !hasBuzz) return;
  try {
    navigator.vibrate(ms);
  } catch {}
}

/** Puts text on the clipboard. Resolves to whether that worked. */
export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  // The old way, for pages without permission to use the clipboard.
  const box = document.createElement('textarea');
  box.value = text;
  box.readOnly = true;
  box.style.cssText = 'position:fixed;opacity:0;font-size:16px';
  document.body.append(box);
  box.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {}
  box.remove();
  return ok;
}

/** Opens the phone's own share sheet. Resolves to false when there is none, true otherwise. */
export async function share(data) {
  if (!navigator.share || !isTouch()) return false;
  try {
    await navigator.share(data);
    return true;
  } catch (err) {
    return err?.name === 'AbortError'; // closed again without sending: that is an answer too
  }
}

export const canFill = () => !!(document.fullscreenEnabled && document.documentElement.requestFullscreen);
export const isFull = () => !!document.fullscreenElement;

export async function fillScreen(on) {
  try {
    if (on) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    else if (isFull()) await document.exitFullscreen();
  } catch {}
}

// Keeps the screen from going dark during a round. The browser drops the lock whenever the page
// is hidden, so it has to be asked for again.
let wanted = false;
let lock = null;

export async function stayAwake(on) {
  wanted = on;
  try {
    if (on && !lock && navigator.wakeLock && !document.hidden) {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => (lock = null));
      if (!wanted) stayAwake(false);
    } else if (!on && lock) await lock.release();
  } catch {}
}
document.addEventListener('visibilitychange', () => wanted && !document.hidden && stayAwake(true));
