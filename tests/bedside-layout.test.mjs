import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bedsideSplit } from '../src/utils/bedside-layout.ts';

test('divides the measured safe area at the fold in either orientation', () => {
  assert.deepEqual(bedsideSplit({ x: 324, y: -40, width: 16, height: 880 }, 720, 800),
    { across: true, start: 324, gap: 16 });
  assert.deepEqual(bedsideSplit({ x: -20, y: 280, width: 780, height: 0 }, 720, 600),
    { across: false, start: 280, gap: 0 });
});

test('a compact or partially resized window without an interior division stacks the controls', () => {
  assert.equal(bedsideSplit(undefined, 450, 600), null);
  assert.equal(bedsideSplit({ x: 484, y: 0, width: 0, height: 669 }, 594, 432), null);
  assert.equal(bedsideSplit({ x: 0, y: 403, width: 594, height: 0 }, 594, 432), null);
  assert.equal(bedsideSplit({ x: 600, y: 0, width: 10, height: 800 }, 450, 600), null);
  assert.equal(bedsideSplit({ x: 0, y: -3, width: 720, height: 4 }, 720, 650), null);
});
