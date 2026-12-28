/* =========================================================
   keyControl.js — the one Key control (window.KeyControl). Pure (no DOM),
   unit-tested in tests/keyControl.test.mjs.

   Family design rule K (docs/FAMILY-DESIGN.md §5, 2026-12-18): choosing a key
   MOVES the chords there; naming the written key without moving anything is a
   separate, labelled correction ("Written in", Chart settings). Before this the
   Key chip renamed the "Key:" header while ▲▼ transposed — a chart in A♭ set to
   "G" kept its A♭ chords under a G header.

   Pro transposes the chart TEXT (exports, print, library all read it), so the
   key the chart is "written in" is remembered by an ANCHOR:
     { original, writtenKey, shift, text }
   — the text before the first move (every later move starts from it again, and
   "as written" and ↺ restore it exactly, so
   a chart written with D♭ gets its D♭ back, not the family C♯ a round trip
   spells), the key it was written in, the semitones moved since, and the text
   right after the last move. The anchor holds only while the chart text is
   exactly that text: any other change (typing, a new song loaded, a rename)
   makes the current key the written key again, for good (keepAnchor): a moved
   chart saved, left and opened again later is written in the key it was saved in.
========================================================= */
(function (root) {
  'use strict';

  var STEPS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
  var NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  // Horizontal space only: an empty "Key:" must not take the next line for its key.
  var KEY_LINE = /^[^\S\r\n]*Key[^\S\r\n]*:[^\S\r\n]*(.*?)[^\S\r\n]*$/gim;

  function signed(n) {
    return (n > 0 ? '+' : '\u2212') + Math.abs(n);
  }

  function mod12(n) {
    return ((n % 12) + 12) % 12;
  }

  /** The chart's key as written on its (last) "Key:" line, or ''. */
  function keyLineOf(text) {
    var m,
      last = '';
    KEY_LINE.lastIndex = 0;
    while ((m = KEY_LINE.exec(String(text == null ? '' : text)))) last = m[1];
    return last;
  }

  /** Semitones the chart has moved from its written key (0 when the anchor doesn't hold). */
  function anchorShift(anchor, text) {
    return anchor && anchor.text === text ? anchor.shift : 0;
  }

  /** The anchor to go on with: dropped for good once the chart shows any other text. */
  function keepAnchor(anchor, text) {
    return anchor && anchor.text === text ? anchor : null;
  }

  function defaultTranspose(name, step) {
    var g = typeof globalThis !== 'undefined' ? globalThis : root;
    if (g && typeof g.transposeChordSimple === 'function')
      return g.transposeChordSimple(name, step, 'default');
    return name;
  }

  /**
   * What the control shows and offers.
   * in: { text, anchor, detected (key inferred from the chords, '' if none), transpose? }
   * out: { current, written, shift, source: 'written'|'detected'|'none',
   *        options: [{ step, name, label, current }] }
   * `written` is the key the chart was written in; option step s is that key moved s
   * semitones — the same name the Key line gets when the chart goes there.
   */
  function keyState(opts) {
    var o = opts || {};
    var tr = o.transpose || defaultTranspose;
    var text = String(o.text == null ? '' : o.text);
    var shift = anchorShift(o.anchor, text);
    var line = keyLineOf(text);
    // A moved chart without a Key line is in the key that was chosen: reading the moved chords
    // again can settle a tie the other way and name a different one.
    var movedTo =
      shift && o.anchor && o.anchor.writtenKey ? tr(o.anchor.writtenKey, shift) : o.detected;
    var current = line || movedTo || '';
    var source = line ? 'written' : o.detected ? 'detected' : 'none';
    var written = shift && o.anchor && o.anchor.writtenKey ? o.anchor.writtenKey : current;
    if (shift && !written) written = '';
    var steps = STEPS.slice();
    if (steps.indexOf(shift) < 0) steps.push(shift);
    steps.sort(function (a, b) {
      return a - b;
    });
    var options = steps.map(function (s) {
      var name = written ? (s ? tr(written, s) : written) : '';
      var label;
      if (name) {
        label = s
          ? name + ' (' + signed(s) + ')'
          : name + ' \u00b7 as written' + (source === 'detected' && !shift ? ' (detected)' : '');
      } else {
        label = s
          ? signed(s) + (Math.abs(s) === 1 ? ' semitone' : ' semitones')
          : 'As written';
      }
      return { step: s, name: name, label: label, current: s === shift };
    });
    return { current: current, written: written, shift: shift, source: source, options: options };
  }

  /**
   * Move the chart to `step` semitones from its written key.
   * in: { text, anchor, step, transposeText(text, delta) → text }
   * out: null (already there) or { text, anchor } — the new chart text and anchor.
   * Step 0 (or a whole octave) restores the text the chart was written as, exactly.
   */
  function moveTo(opts) {
    var o = opts || {};
    var text = String(o.text == null ? '' : o.text);
    var shift = anchorShift(o.anchor, text);
    var step = Math.round(Number(o.step) || 0);
    if (step === shift) return null;
    if (shift && mod12(step) === 0) return { text: o.anchor.original, anchor: null };
    var delta = step - shift;
    if (!shift && mod12(delta) === 0) return null;
    // Always from the chart as written: a diagram or voicing one key had no room for comes back
    // in a key that has it, so the result never depends on the keys tried on the way.
    var next = shift ? o.transposeText(o.anchor.original, step) : o.transposeText(text, delta);
    if (next === text) return null;
    var anchor = shift
      ? { original: o.anchor.original, writtenKey: o.anchor.writtenKey, shift: step, text: next }
      : { original: text, writtenKey: keyLineOf(text) || o.detected || '', shift: step, text: next };
    return { text: next, anchor: anchor };
  }

  /** "Written in" choices: 12 major then 12 minor keys, family spelling (as TTP's list). */
  function writtenInChoices() {
    var major = NOTE_NAMES.slice();
    var minor = NOTE_NAMES.map(function (n) {
      return n + 'm';
    });
    return { major: major, minor: minor };
  }

  var api = {
    STEPS: STEPS.slice(),
    keyLineOf: keyLineOf,
    anchorShift: anchorShift,
    keepAnchor: keepAnchor,
    keyState: keyState,
    moveTo: moveTo,
    writtenInChoices: writtenInChoices,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.KeyControl = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
