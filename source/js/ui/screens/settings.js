// What this device remembers about how somebody likes to play.

import { panel } from '../menus.js';
import { choice, row, slider, toggle } from '../controls.js';
import { canFill, fillScreen, hasBuzz, isFull, isTouch } from '../device.js';
import { saved } from '../../store.js';

export function settings(app) {
  const flip = (key) => toggle({ buzz: 'Vibration', lefty: 'Left-handed', fps: 'Show frames per second' }[key], saved[key], (on) => app.set({ [key]: on }));
  const node = panel(app, 'Settings', { back: true },
    row('Sound', slider('Sound', saved.sound, 10, (sound) => {
      app.set({ sound });
      app.sound.play('pick');
    })),
    row('Music', slider('Music', saved.music, 10, (music) => app.set({ music }))),
    hasBuzz && row('Vibration', flip('buzz')),
    isTouch() && row('Left-handed', flip('lefty'), 'Stick on the right, boost on the left'),
    row('Picture', choice('Picture quality', [['auto', 'Auto'], ['low', 'Low'], ['high', 'High']], saved.quality, (quality) => app.set({ quality }))),
    row('Smoothness', choice('Smoothness', [[true, '60 a second'], [false, 'Fastest']], saved.cool, (cool) => app.set({ cool })),
      isTouch() ? 'Fastest uses more battery' : 'Fastest keeps the fan busy'),
    row('Frames per second', flip('fps'), 'A small number in the corner'),
    canFill() && row('Full screen', toggle('Full screen', isFull(), (on) => fillScreen(on))));
  return {
    name: 'settings', el: node,
    update() {
      const full = node.querySelector('[aria-label="Full screen"]');
      if (full) full.checked = isFull();
    },
  };
}
