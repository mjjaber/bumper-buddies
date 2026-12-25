import test from 'node:test';
import assert from 'node:assert/strict';
import { needed, listed } from '../tools/preload.mjs';

test('index.html lists the modules the game starts with (npm run preload)', () => {
  assert.deepEqual(listed().sort(), needed().sort());
});
