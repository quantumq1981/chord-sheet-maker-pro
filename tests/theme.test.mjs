/*
 * theme.test.mjs — Desk / Stage theme (theme.js), UI redesign Phase 6.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ctx = vm.createContext({ console });
vm.runInContext(readFileSync(new URL('../theme.js', import.meta.url), 'utf8'), ctx);
const T = ctx.Theme;

function mem(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

test('Desk is the default; anything unknown reads as Desk', () => {
  assert.equal(T.readTheme(mem()), 'desk');
  assert.equal(T.readTheme(mem({ csmpn_theme: 'stage' })), 'stage');
  assert.equal(T.readTheme(mem({ csmpn_theme: 'neon' })), 'desk');
  assert.equal(
    T.readTheme({
      getItem() {
        throw new Error('blocked');
      },
    }),
    'desk'
  );
  assert.equal(T.readTheme(null), 'desk');
});

test('save + toggle', () => {
  const s = mem();
  assert.equal(T.saveTheme(s, 'stage'), true);
  assert.equal(T.readTheme(s), 'stage');
  assert.equal(T.nextTheme('stage'), 'desk');
  assert.equal(T.nextTheme('desk'), 'stage');
  assert.equal(T.nextTheme('junk'), 'stage');
  assert.equal(
    T.saveTheme(
      {
        setItem() {
          throw new Error('quota');
        },
      },
      'stage'
    ),
    false
  );
});

test('a sheet colour left at its default follows the theme; a picked colour is kept', () => {
  assert.equal(T.sheetColor('bg', '#ffffff'), 'var(--paper, #ffffff)');
  assert.equal(T.sheetColor('bg', '#FFF'), 'var(--paper, #ffffff)');
  assert.equal(T.sheetColor('bg', ''), 'var(--paper, #ffffff)');
  assert.equal(T.sheetColor('fg', '#111111'), 'var(--paper-ink, #111111)');
  assert.equal(T.sheetColor('chord', '#20201c'), 'var(--chord-ink, #20201c)');
  assert.equal(T.sheetColor('bg', '#fffbe6'), '#fffbe6');
  assert.equal(T.sheetColor('chord', '#0044cc'), '#0044cc');
  assert.equal(T.sheetColor('other', '#123456'), '#123456');
});

test('applyTheme sets / clears data-theme and the browser bar colour', () => {
  const attrs = {};
  const meta = {
    content: '',
    setAttribute(k, v) {
      this[k] = v;
    },
  };
  const doc = {
    documentElement: {
      setAttribute: (k, v) => (attrs[k] = v),
      removeAttribute: (k) => delete attrs[k],
    },
    querySelector: () => meta,
  };
  assert.equal(T.applyTheme(doc, 'stage'), 'stage');
  assert.equal(attrs['data-theme'], 'stage');
  assert.equal(meta.content, '#0b0b0f');
  assert.equal(T.applyTheme(doc, 'desk'), 'desk');
  assert.equal(attrs['data-theme'], undefined);
  assert.equal(meta.content, '#20201c');
});
