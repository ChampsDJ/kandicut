// Every theme has to be easy to read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, themesCss } from '../public/js/themes.js';

const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

test('text is readable in every theme (WCAG AA, 4.5 to 1)', () => {
  const bad = [];
  for (const { id, colors: c } of THEMES) {
    for (const text of ['ink', 'ink-soft', 'ink-faint', 'link', 'green', 'amber', 'red', 'rec']) {
      for (const under of ['bg', 'panel', 'panel-2', 'well']) if (contrast(c[text], c[under]) < 4.5) bad.push(`${id}: ${text} on ${under} is ${contrast(c[text], c[under]).toFixed(2)}`);
    }
    if (contrast(c['on-accent'], c.accent) < 4.5) bad.push(`${id}: on-accent on accent is ${contrast(c['on-accent'], c.accent).toFixed(2)}`);
  }
  assert.deepEqual(bad, []);
});

test('there is a light and a dark one, and all have the same colors', () => {
  assert.deepEqual(THEMES.slice(0, 2).map((t) => [t.id, t.light]), [['dark', false], ['light', true]]);
  for (const t of THEMES) assert.deepEqual(Object.keys(t.colors), Object.keys(THEMES[0].colors), t.id);
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length);
  assert.ok(themesCss().includes(':root[data-theme="light"] { color-scheme: light; --bg: '));
});
