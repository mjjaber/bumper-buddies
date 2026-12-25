// Every picture on a button or a sign, drawn here as small vector shapes.
//   icon('gear')      one colour, takes the colour of the text around it
//   snack('giant')    the six power-ups, by id
//   scene('rink')     the four arenas, by id, and 'shuffle'

const INK = '#1d1b26';

// 24 units square, chunky, round corners. `S` marks shapes that are stroked instead of filled.
const S = 'fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"';

const ICONS = {
  play: '<path d="M7 4.6c0-1.6 1.7-2.5 3-1.7l10.3 7.3c1.2.8 1.2 2.6 0 3.5L10 21c-1.3 .9-3 0-3-1.7z"/>',
  back: `<path ${S} d="M14.5 5 7.5 12l7 7"/>`,
  next: `<path ${S} d="m9.5 5 7 7-7 7"/>`,
  close: `<path ${S} d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>`,
  check: `<path ${S} stroke-width="4" d="m5 12.8 4.8 4.7L19.5 7"/>`,
  plus: `<path ${S} stroke-width="4" d="M12 5.5v13M5.5 12h13"/>`,
  minus: `<path ${S} stroke-width="4" d="M5.5 12h13"/>`,
  pause: '<rect x="5.5" y="4" width="4.8" height="16" rx="1.8"/><rect x="13.7" y="4" width="4.8" height="16" rx="1.8"/>',
  gear: `<path fill-rule="evenodd" d="M10.3 1.8h3.4l.7 2.9 1.7.7 2.5-1.5 2.4 2.4-1.5 2.5.7 1.7 2.9.7v3.4l-2.9.7-.7 1.7 1.5 2.5-2.4 2.4-2.5-1.5-1.7.7-.7 2.9h-3.4l-.7-2.9-1.7-.7-2.5 1.5L3 19.5 4.5 17l-.7-1.7-2.9-.7v-3.4l2.9-.7.7-1.7L3 6.3l2.4-2.4 2.5 1.5 1.7-.7zM12 8.3a4 4 0 1 0 0 8.2 4 4 0 0 0 0-8.2z" stroke="currentColor" stroke-width="1" stroke-linejoin="round" transform="translate(.4 -.4) scale(.97)"/>`,
  help: `<path ${S} stroke-width="3.8" d="M7.2 8.4c.2-2.8 2.2-4.4 4.9-4.4 2.8 0 4.9 1.6 4.9 4.1 0 3.3-4.6 3.5-4.8 6.6"/><circle cx="12.1" cy="20" r="2.3"/>`,
  friends: '<circle cx="8.3" cy="7.6" r="4.1"/><path d="M1 19.3c0-4.3 3-6.7 7.3-6.7s7.3 2.4 7.3 6.7c0 1-.7 1.7-1.7 1.7H2.7c-1 0-1.7-.7-1.7-1.7z"/><path d="M15 3.9a4 4 0 0 1 .7 7.8 7.7 7.7 0 0 0-1.4-1.2 6.6 6.6 0 0 0 .7-6.6zM17.7 13.4c3.2.5 5.3 2.6 5.3 5.9 0 1-.7 1.7-1.7 1.7h-3.5c.2-.5.3-1.1.3-1.7 0-2.3-.8-4.3-2.2-5.7.6-.2 1.2-.3 1.8-.2z"/>',
  table: `<rect x="6.2" y="1.6" width="11.6" height="20.8" rx="3" fill="none" stroke="currentColor" stroke-width="2.8"/><path d="M12 5.2 14.7 9H9.3zM12 18.8 9.3 15h5.4z"/>`,
  shuffle: `<path ${S} stroke-width="3" d="M2.5 6.8h3.2c5 0 6 10.4 11 10.4h3.8M2.5 17.2h3.2c1.7 0 2.9-1.2 3.9-2.7M13 9.5c1-1.5 2.1-2.7 3.7-2.7h3.8"/><path d="m18.3 2.6 4.7 4.2-4.7 4.2zM18.3 13l4.7 4.2-4.7 4.2z"/>`,
  again: `<path ${S} d="M19.3 13a7.4 7.4 0 1 1-2.5-6.4"/><path d="M20.8 2.4v6.9h-6.9z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>`,
  share: `<path ${S} d="M12 14.5V4M7.7 7.6 12 3.3l4.3 4.3M5 12.5v5.7C5 19.7 6 21 7.6 21h8.8c1.6 0 2.6-1.3 2.6-2.8v-5.7"/>`,
  crown: '<path d="M2.3 7.4c-.2-1.3 1.2-2.1 2.2-1.3l3.7 3 2.5-5c.5-1.1 2-1.1 2.6 0l2.5 5 3.7-3c1-.8 2.4 0 2.2 1.3l-1.6 9.2H3.9zM4 18.4h16v1.2c0 .9-.7 1.6-1.6 1.6H5.6c-.9 0-1.6-.7-1.6-1.6z"/>',
  heart: '<path d="M12 21.2C5 16.3 1.6 12.6 1.6 8.3 1.6 5.1 4 2.8 7 2.8c2 0 3.9 1 5 2.7 1.1-1.7 3-2.7 5-2.7 3 0 5.4 2.3 5.4 5.5 0 4.3-3.4 8-10.4 12.9z"/>',
  eye: '<path fill-rule="evenodd" d="M12 4.2c5.2 0 9 3.6 10.6 7 .3.5.3 1.1 0 1.6-1.6 3.4-5.4 7-10.6 7s-9-3.6-10.6-7c-.3-.5-.3-1.1 0-1.6 1.6-3.4 5.4-7 10.6-7zm0 3.2a4.6 4.6 0 1 0 0 9.2 4.6 4.6 0 0 0 0-9.2z"/><circle cx="12" cy="12" r="2.3"/>',
  door: `<path d="M3.5 4.3c0-1.3 1-2.3 2.3-2.3h6.4c1.3 0 2.3 1 2.3 2.3v3.4h-2.9V5H6.4v14h5.2v-2.7h2.9v3.4c0 1.3-1 2.3-2.3 2.3H5.8a2.3 2.3 0 0 1-2.3-2.3z"/><path ${S} stroke-width="3" d="M10.5 12h10M17 8.2l3.8 3.8-3.8 3.8"/>`,
  pencil: '<path d="M15.6 3.3a2.7 2.7 0 0 1 3.8 0l1.3 1.3c1 1 1 2.7 0 3.8l-1.5 1.5-5.1-5.1zM12.7 6.2l5.1 5.1-8.7 8.7c-.3.3-.6.5-1 .6l-4.2 1c-.8.2-1.5-.5-1.3-1.3l1-4.2c0-.4.2-.7.5-1z"/>',
  // The boost: a car nose hitting something.
  ram: '<path d="M12 1.5l2.3 4.7 4.7-2.3-.9 5 5 .8-3.7 3.6 3.7 3.5-5 .9.8 5-4.7-2.3L12 25l-2.3-4.6L5 22.7l.9-5-5-.9 3.7-3.5L.9 9.7l5-.8-.9-5 4.7 2.3z" transform="translate(0 -1.2)"/>',
  medal: '<path d="M5.5 1.5h4.7l3 6.3a7.8 7.8 0 0 0-4.6.9zM18.5 1.5h-4.7l-1.5 3.1 1.8 3.7c.5.1.9.2 1.3.4z"/><path fill-rule="evenodd" d="M12 9.2a6.8 6.8 0 1 1 0 13.6 6.8 6.8 0 0 1 0-13.6zm0 3-1.2 2.4-2.6.4 1.9 1.9-.5 2.6 2.4-1.2 2.4 1.2-.5-2.6 1.9-1.9-2.6-.4z"/>',
  arrow: '<path d="M3.5 9.3h8.3V5.7c0-1.5 1.8-2.3 2.9-1.2l6.8 6.3c.7.7.7 1.8 0 2.4l-6.8 6.3c-1.1 1.1-2.9.3-2.9-1.2v-3.6H3.5c-1 0-1.7-.7-1.7-1.7v-2c0-1 .7-1.7 1.7-1.7z"/>',
  turn: `<path ${S} stroke-width="3.6" d="M4.3 14.5A8 8 0 1 0 7 5.7"/><path d="M9.7 1v8.3L2.3 6.7z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>`,
  crack: '<path d="M4 3h7l-2.3 4.6 3.5 3-3.9 3.7 1.7 6.7H4a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2zM14 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6.9l-1.7-5.7 4.2-4.5-3.7-3.2z"/>',
  clock: `<circle cx="12" cy="13" r="8.3" fill="none" stroke="currentColor" stroke-width="3.2"/><path ${S} stroke-width="3" d="M12 8.5V13l3 2"/><rect x="9" y="1" width="6" height="3" rx="1.3"/>`,
  versus: '<path d="M1.5 12 7 6.5V10h3v4H7v3.5zM22.5 12 17 17.5V14h-3v-4h3V6.5z"/>',
  pad: '<path fill-rule="evenodd" d="M7 5.5h10c3.3 0 5.2 2.3 5.7 5.7l.8 5.1c.3 2-1 3.2-2.5 3.2-1.3 0-2.1-.7-2.9-1.8L16.8 16H7.2l-1.3 1.7c-.8 1.1-1.6 1.8-2.9 1.8-1.5 0-2.8-1.2-2.5-3.2l.8-5.1C1.8 7.8 3.7 5.5 7 5.5zM6.7 8v1.7H5v2h1.7v1.7h2v-1.7h1.7v-2H8.7V8zm8.6 2.3a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm2.9-2.5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"/>',
};

// 40 units square with an ink outline, the same six toys that lie on the floor.
const L = `stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"`;
const SNACKS = {
  giant: `<g ${L}><path fill="#e08a2e" d="M5.5 28h29v2.5c0 2.8-2.2 5-5 5h-19c-2.8 0-5-2.2-5-5z"/><rect x="4" y="22.5" width="32" height="6.5" rx="3.2" fill="#7a4023"/><path fill="#ffd23f" d="M5 19.5h30l-5.5 5-4-2.5-5.5 4.5-5.5-4.5-4 2.5z"/><path fill="#6cc644" d="M3.8 18.5c0-1.2 1-2.2 2.2-2.2h28c1.2 0 2.2 1 2.2 2.2s-1.1 2.2-2.2 2.2c-1.7 0-1.9-1-3.5-1s-1.9 1-3.5 1-1.9-1-3.5-1-1.9 1-3.5 1-1.9-1-3.5-1-1.9 1-3.5 1-1.9-1-3.5-1-1.8 1-3.5 1c-1.2 0-2.2-1-2.2-2.2z"/><path fill="#f2a648" d="M5.5 16.3C5.5 9 11.5 4.5 20 4.5S34.5 9 34.5 16.3z"/></g><g fill="#fff2cf"><ellipse cx="13.5" cy="11" rx="1.7" ry="1.1"/><ellipse cx="20" cy="8.6" rx="1.7" ry="1.1"/><ellipse cx="26.5" cy="11" rx="1.7" ry="1.1"/></g>`,
  turbo: `<g ${L}><path fill="#e8352b" d="M10.5 11c5-3 11.5-1 13.5 4.5 2.3 6.5 4.5 12.5 12 16.5.8.5.5 1.7-.4 1.8C20 35.5 6.5 28 6 17c-.1-2.5 2-4.8 4.5-6z"/><path fill="#4fb23c" d="M6.3 16.5c-.8-5 3.2-8.5 8.2-8.5 4 0 7.5 2 9 5.5-2.5-.7-4.2-.3-5.7 1.2-2-1.5-4-1.5-5.8.3-1.9-.6-3.9-.2-5.7 1.5z"/><path fill="none" stroke-width="5.4" d="M12.5 8c.2-2-.5-3.5-2.3-4.5"/></g><path fill="none" stroke="#7bd04f" stroke-width="1.8" stroke-linecap="round" d="M12.5 7.6c.1-1.7-.5-3.1-2.1-4"/><path fill="none" stroke="#ff9a85" stroke-width="2" stroke-linecap="round" d="M10.5 20c1.3 3.5 3.7 6.2 7 8"/>`,
  spring: `<g ${L}><path fill="#fff" d="M3.5 31.5h33c0 2.5-2 4-4.5 4H8c-2.5 0-4.5-1.5-4.5-4z"/><path fill="#ff5fb0" d="M9.5 15.5c.3-2 1.8-3 3.8-3h13.4c2 0 3.5 1 3.8 3l3 16h-27z"/><circle cx="20" cy="8" r="4.3" fill="#e8352b"/></g><path fill="none" stroke="#c02a7c" stroke-width="2.2" stroke-linecap="round" d="M16 18l-1.5 9M24 18l1.5 9"/><path fill="none" stroke="#ffc4e4" stroke-width="2" stroke-linecap="round" d="M11.8 18.5l-1 6"/>`,
  blast: `<g ${L}><path fill="#2f8ff0" d="M11 9.5h18l2 3.5v17l-2 3.5c-.5 1-1.5 1.5-2.5 1.5h-13c-1 0-2-.5-2.5-1.5L9 30V13z"/><path fill="#fff" d="M9 20.5c4-4 7.5 3.5 11.5.5s7-3 10.5-.5v6c-4 3-7-2.5-10.5 0S12.5 23 9 26.5z"/><path fill="#dfe6ee" d="M11 9.5 12 7h16l1 2.5z"/></g><path fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" d="M14.5 3.5 13 1.3M20 3V.8M25.5 3.5 27 1.3"/><path fill="none" stroke="#a9d8ff" stroke-width="2" stroke-linecap="round" d="M12.8 14.5v2.5"/>`,
  grip: `<g ${L}><path fill="#46a53a" d="M20 16c-6 0-9.5-3.5-10.5-8 2.5 0 4.5.7 6 2-.8-3 .5-6.5 4.5-9 4 2.5 5.3 6 4.5 9 1.5-1.3 3.5-2 6-2-1 4.5-4.5 8-10.5 8z"/><ellipse cx="20" cy="25" rx="10.8" ry="12.2" fill="#ffc629"/></g><path fill="none" stroke="#c98500" stroke-width="2" stroke-linecap="round" d="m12.5 20.5 11.8 14M19 14.3l10.3 12.2M27.5 20.5l-11.8 14M21 14.3 10.7 26.5"/>`,
  bomb: `<g ${L}><path fill="#c98a4b" d="M10 13.5c4-4.5 12-5.5 17.5-2 6.5 4 8.5 11.5 5 17.5-3 5-9.5 7-16 5.5C9 33 4 27.5 5 21c.5-3 2.5-5.2 5-7.5z"/><path fill="none" d="M26 10.5c.5-3.5 2.5-5 5.5-4.5"/></g><path fill="#ff8a1f" stroke="${INK}" stroke-width="2" stroke-linejoin="round" d="m33.5 1 1.3 3 3.2.2-2.3 2.2 1 3.1-3-1.6-2.7 1.8.4-3.2-2.6-2 3.2-.7z"/><g fill="#7a4a1f"><ellipse cx="13" cy="19" rx="2" ry="1.3"/><ellipse cx="23.5" cy="17" rx="2" ry="1.3"/><ellipse cx="27" cy="26" rx="2" ry="1.3"/><ellipse cx="17" cy="28" rx="2" ry="1.3"/></g>`,
};

// 48 units square, seen the way the arenas are: a floor with what makes it awkward.
const SCENES = {
  rink: `<g ${L}><rect x="4" y="9" width="40" height="30" rx="14" fill="#dff3fc"/></g><path fill="none" stroke="#e8352b" stroke-width="2.4" d="M24 10.3v27.4"/><circle cx="24" cy="24" r="6.5" fill="none" stroke="#4f9fd0" stroke-width="2.2"/><ellipse cx="31.5" cy="29.5" rx="5" ry="3.2" fill="#3a3646" ${L}/><path fill="none" stroke="#9fd3ea" stroke-width="2.2" stroke-linecap="round" d="M36 20l5-3M36.5 25l5-1.5"/>`,
  roof: `<g ${L}><path fill="#6d5b8f" d="M5 43V27h9v-6h10v22zM24 43V30h9v-5h10v18z"/><path fill="none" d="M16.5 21V5"/><path fill="#ff8a1f" d="M16.5 5.5 41 9v7l-24.5 2z"/></g><path fill="#fff" d="M23.5 7.7l5.5.8v8l-5.5.5zM35 9.4l4.7.7v5l-4.7.4z"/><g fill="#ffd23f"><rect x="8" y="31" width="3.4" height="3.8" rx=".8"/><rect x="17.5" y="27" width="3.4" height="3.8" rx=".8"/><rect x="17.5" y="34.5" width="3.4" height="3.8" rx=".8"/><rect x="36" y="30" width="3.4" height="3.8" rx=".8"/><rect x="28" y="35" width="3.4" height="3.8" rx=".8"/></g>`,
  ship: `<g ${L} transform="rotate(-7 24 24)"><rect x="12" y="14" width="13" height="9" fill="#2f7df0"/><rect x="25" y="14" width="12" height="9" fill="#ffc629"/><rect x="18" y="5.5" width="13" height="8.5" fill="#3fb950"/><path fill="#d8412f" d="M4 23h41l-5 13H11c-3.5 0-6-6-7-13z"/></g><path fill="#3aa0c8" ${L} d="M2.5 36c3.5-3 6.5-3 10 0 3.8 3 7.7 3 11.5 0 3.8-3 7.7-3 11.5 0 3.5 3 6.5 3 10 0v7.5h-43z"/>`,
  table: `<g ${L}><ellipse cx="24" cy="31" rx="21" ry="12.5" fill="#a8261d"/><ellipse cx="24" cy="28.5" rx="21" ry="12.5" fill="#e2503f"/><path fill="#4b4a57" d="M14.5 17.5h19v8c0 3-4 5-9.5 5s-9.5-2-9.5-5z"/><ellipse cx="24" cy="17.5" rx="9.5" ry="3.6" fill="#ffb03a"/></g><path fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" d="M20 11.5c-2-2 2-3.5 0-6M27.5 11.5c-2-2 2-3.5 0-6"/><ellipse cx="38" cy="29" rx="3.6" ry="2.2" fill="#fff"/><ellipse cx="10" cy="29" rx="3.6" ry="2.2" fill="#fff"/>`,
  shuffle: `<g ${L}><rect x="6" y="6" width="17" height="17" rx="4.5" fill="#dff3fc"/><rect x="25" y="6" width="17" height="17" rx="4.5" fill="#ff8a1f"/><rect x="6" y="25" width="17" height="17" rx="4.5" fill="#e2503f"/><rect x="25" y="25" width="17" height="17" rx="4.5" fill="#3aa0c8"/></g>`,
};

const draw = (box, body, name) => {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="${name}" viewBox="0 0 ${box} ${box}" fill="currentColor" aria-hidden="true" focusable="false">${body}</svg>`;
  return t.content.firstChild;
};

export const icon = (id) => draw(24, ICONS[id], 'icon');
export const snack = (id) => draw(40, SNACKS[id], 'snack');
export const scene = (id) => draw(48, SCENES[id], 'scene');
