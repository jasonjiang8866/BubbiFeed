import assert from 'node:assert/strict';
import { test } from 'node:test';
import { palettes } from '../src/constants/palettes.ts';

function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
    const c = parseInt(pair, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const [theme, modes] of Object.entries(palettes)) {
  for (const [mode, p] of Object.entries(modes)) {
    test(`${theme} ${mode} text and filled controls have at least 4.5:1 contrast`, () => {
      const accents = ['primary', 'breast', 'bottle', 'solid'];
      function check(fg, bg) {
        const [low, high] = [luminance(p[fg]), luminance(p[bg])].sort((a, b) => a - b);
        assert.ok((high + 0.05) / (low + 0.05) >= 4.5, `${fg} on ${bg}`);
      }
      for (const surface of ['background', 'card', 'backgroundElement', 'backgroundSelected']) {
        for (const ink of ['text', 'textSecondary', ...accents.map(accent => accent + 'Ink')]) check(ink, surface);
      }
      for (const accent of accents) check('onAccent', accent);
    });
  }
}
