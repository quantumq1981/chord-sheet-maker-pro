/* =========================================================
   theme.js — Desk / Stage theme (window.Theme). UI redesign Phase 6.
   docs/FAMILY-DESIGN.md §2: two themes, one brand. Desk = writing, paper,
   print; Stage = dim rooms. Stage is a CSS-variable swap: <html data-theme=
   "stage"> switches the tokens (index.html :root + the Stage block next to it),
   so no rule needs to know which theme is on. Print is always black on white:
   the print stylesheet puts the Desk values back.

   Pure helpers (tested in tests/theme.test.mjs) + one browser call (apply).
   The chart sheet's colours are user settings (Chart settings → colours). A
   setting left at its default follows the theme (it becomes the token, whose
   Desk value IS that default); a colour the user picked is kept as picked.
========================================================= */
(function (root) {
  'use strict';

  var KEY = 'csmpn_theme';
  var THEMES = ['desk', 'stage'];

  function normalize(t) {
    return THEMES.indexOf(t) === -1 ? 'desk' : t;
  }

  function readTheme(storage) {
    try {
      return normalize(storage && storage.getItem(KEY));
    } catch (_) {
      return 'desk';
    }
  }

  function saveTheme(storage, theme) {
    try {
      storage.setItem(KEY, normalize(theme));
      return true;
    } catch (_) {
      return false;
    }
  }

  function nextTheme(theme) {
    return normalize(theme) === 'stage' ? 'desk' : 'stage';
  }

  // The sheet colours a default setting turns into, per setting.
  var SHEET_DEFAULTS = {
    bg: { value: '#ffffff', token: '--paper' },
    fg: { value: '#111111', token: '--paper-ink' },
    chord: { value: '#20201c', token: '--chord-ink' },
  };

  function sameColor(a, b) {
    var x = String(a || '').trim().toLowerCase();
    var y = String(b || '').trim().toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(x)) x = '#' + x[1] + x[1] + x[2] + x[2] + x[3] + x[3];
    return x === y;
  }

  /** A sheet colour setting → the CSS value to use: the theme token when it is
   *  the default (or empty), else the colour the user picked. */
  function sheetColor(kind, value) {
    var d = SHEET_DEFAULTS[kind];
    if (!d) return value;
    if (!value || sameColor(value, d.value)) return 'var(' + d.token + ', ' + d.value + ')';
    return value;
  }

  /** Put a theme on a document (browser). Returns the theme applied. */
  function applyTheme(doc, theme) {
    var t = normalize(theme);
    if (!doc || !doc.documentElement) return t;
    if (t === 'stage') doc.documentElement.setAttribute('data-theme', 'stage');
    else doc.documentElement.removeAttribute('data-theme');
    var meta = doc.querySelector && doc.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'stage' ? '#0b0b0f' : '#20201c');
    return t;
  }

  var api = {
    KEY: KEY,
    THEMES: THEMES.slice(),
    readTheme: readTheme,
    saveTheme: saveTheme,
    nextTheme: nextTheme,
    sheetColor: sheetColor,
    applyTheme: applyTheme,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.Theme = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
