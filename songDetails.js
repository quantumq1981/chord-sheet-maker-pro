/* =========================================================
   songDetails.js — song details (Title, Composer, Key, Time, Tempo, Style) read
   from and written to the chart text's header lines (window.SongDetails).
   Pure (no DOM), unit-tested in tests/songDetails.test.mjs.

   UI redesign Phase 3: the chart text is the single source of truth. The chips
   above the chart show these values and an edit rewrites exactly one header line:
     - a field's line is changed in place (an "Artist:" line keeps its label);
     - a cleared field's line is removed (with the blank line it leaves at the top);
     - a new field is inserted in the header block, in the order
       Title · Composer · Style · Tempo · Time · Key (the order the old form wrote),
       and a blank line separates a new header from the chart below it;
     - a title read from the chart's first line (no "Title:" line) is replaced by
       a "Title:" line, so the old first line is not left behind as a stray bar.
   Every other line — other header lines (Capo:, Tuning:, Tempo Map:), sections,
   bars, comments — is left exactly as it was.
========================================================= */
(function (root) {
  'use strict';

  // Display order (chips) — the order of the old form.
  var FIELDS = [
    { id: 'title', label: 'Title', line: 'Title', names: ['Title'], placeholder: 'Song title' },
    {
      id: 'composer',
      label: 'Composer',
      line: 'Composer',
      names: ['Composer', 'Artist'],
      placeholder: 'Artist / composer',
    },
    { id: 'key', label: 'Key', line: 'Key', names: ['Key'], placeholder: 'e.g. Bb' },
    { id: 'time', label: 'Time', line: 'Time', names: ['Time'], placeholder: 'e.g. 4/4' },
    { id: 'tempo', label: 'Tempo', line: 'Tempo', names: ['Tempo'], placeholder: 'e.g. 120' },
    { id: 'style', label: 'Style', line: 'Style', names: ['Style'], placeholder: 'e.g. Swing' },
  ];
  // Header-line order for inserted lines.
  var LINE_ORDER = ['title', 'composer', 'style', 'tempo', 'time', 'key'];

  var BY_ID = {};
  FIELDS.forEach(function (f) {
    // "Tempo:" must not match "Tempo Map:" — the label is followed by optional
    // spaces and the colon, nothing else.
    f.re = new RegExp('^\\s*(?:' + f.names.join('|') + ')\\s*:\\s*(.*)$', 'i');
    BY_ID[f.id] = f;
  });

  // Any "Word:" / "Two words:" header line (Title:, Capo:, Tempo Map: …).
  var META_LINE = /^\s*[A-Za-z][A-Za-z ]{0,24}:\s/;
  var META_LINE_EMPTY = /^\s*[A-Za-z][A-Za-z ]{0,24}:\s*$/;
  // Lines that are chart structure, never a title.
  var MARKER = /^\s*[-=:#;[|{/%]/;
  // A chord / bar token (so "C G Am F" is not read as a title; "Amazing Grace" is).
  var CHORD_TOKEN =
    /^(?:[A-G](?:#|b|♯|♭)?(?:maj|min|dim|aug|sus|add|alt|m|M|Δ|°|ø|\+|-|\d|\(|\)|\/|[A-G]|#|b|♯|♭|_)*|%+|N\.?C\.?|x\d+|\|+:?|:?\|+)$/;

  function splitLines(text) {
    return String(text == null ? '' : text).split(/\r?\n/);
  }

  function isBlank(s) {
    return !s || !String(s).trim();
  }

  function looksLikeChords(s) {
    var toks = String(s).trim().split(/\s+/);
    for (var i = 0; i < toks.length; i++) if (!CHORD_TOKEN.test(toks[i])) return false;
    return true;
  }

  /** Index of the first line that is this field's header line, or -1. */
  function fieldLineIndex(lines, field) {
    var f = BY_ID[field];
    if (!f) return -1;
    for (var i = 0; i < lines.length; i++) if (f.re.test(lines[i])) return i;
    return -1;
  }

  /** Indexes of every line that is this field's header line. */
  function fieldLineIndices(lines, field) {
    var f = BY_ID[field];
    var out = [];
    if (!f) return out;
    for (var i = 0; i < lines.length; i++) if (f.re.test(lines[i])) out.push(i);
    return out;
  }

  /**
   * The line that counts: parseCSMPN lets a later line overwrite an earlier one
   * (two "Tempo:" lines, or "Composer:" and "Artist:"), so the chips read and
   * edit the LAST one — what the chart and playback actually use.
   */
  function effectiveLineIndex(lines, field) {
    var all = fieldLineIndices(lines, field);
    return all.length ? all[all.length - 1] : -1;
  }

  /** Remove one line; tidy the blank line a removed header line leaves behind. */
  function removeLine(lines, idx) {
    lines.splice(idx, 1);
    if (idx === 0 && lines.length && isBlank(lines[0])) lines.splice(0, 1);
    else if (idx > 0 && isBlank(lines[idx - 1]) && idx < lines.length && isBlank(lines[idx]))
      lines.splice(idx, 1);
  }

  /** Index of the first non-blank line if it can be read as the title, else -1. */
  function firstLineTitleIndex(lines) {
    for (var i = 0; i < lines.length; i++) {
      var s = lines[i].trim();
      if (!s) continue;
      if (MARKER.test(s) || s.indexOf(':') !== -1 || s.length > 80 || looksLikeChords(s)) return -1;
      return i;
    }
    return -1;
  }

  /** text → { title, composer, key, time, tempo, style, titleFromFirstLine }. */
  function readSongDetails(text) {
    var lines = splitLines(text);
    var out = { titleFromFirstLine: false };
    FIELDS.forEach(function (f) {
      var i = effectiveLineIndex(lines, f.id);
      out[f.id] = i >= 0 ? lines[i].match(f.re)[1].trim() : '';
    });
    if (fieldLineIndex(lines, 'title') < 0) {
      var t = firstLineTitleIndex(lines);
      if (t >= 0) {
        out.title = lines[t].trim();
        out.titleFromFirstLine = true;
      }
    }
    return out;
  }

  /** One line of plain text: no line breaks can be injected through a chip. */
  function cleanValue(value) {
    return String(value == null ? '' : value)
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  /** End (exclusive) of the leading header block: blank lines and "Word:" lines. */
  // A title read from the first line is part of the header block, so header
  // lines typed under it ("Amazing Grace\nComposer: …") are found and a new
  // line goes below the title, never above it.
  function headerBlockEnd(lines) {
    var i = 0;
    var t = firstLineTitleIndex(lines);
    if (t >= 0) i = t + 1;
    while (
      i < lines.length &&
      (isBlank(lines[i]) || META_LINE.test(lines[i]) || META_LINE_EMPTY.test(lines[i]))
    )
      i++;
    return i;
  }

  /**
   * Set one song detail in the chart text. Returns the new text (the input is
   * returned unchanged for an unknown field or a no-op edit).
   */
  function setSongDetail(text, field, value) {
    var f = BY_ID[field];
    var src = String(text == null ? '' : text);
    if (!f) return src;
    var v = cleanValue(value);
    var lines = splitLines(src);
    var all = fieldLineIndices(lines, field);

    if (all.length) {
      // Edit the line that counts (the last); earlier duplicates go, so the
      // chart has one line for this field and the chip and parser agree.
      var last = all[all.length - 1];
      if (v) {
        var label = lines[last].match(/^(\s*[A-Za-z]+)\s*:/)[1];
        lines[last] = label + ': ' + v;
        all.pop();
      }
      for (var r = all.length - 1; r >= 0; r--) removeLine(lines, all[r]);
      return lines.join('\n');
    }

    if (!v) {
      // Clearing a title read from the first line removes that line.
      if (field === 'title') {
        var ft = firstLineTitleIndex(lines);
        if (ft >= 0) {
          lines.splice(ft, 1);
          if (ft < lines.length && isBlank(lines[ft]) && (ft === 0 || isBlank(lines[ft - 1])))
            lines.splice(ft, 1);
          return lines.join('\n');
        }
      }
      return src;
    }

    var newLine = f.line + ': ' + v;

    if (field === 'title') {
      var t = firstLineTitleIndex(lines);
      if (t >= 0) {
        lines[t] = newLine;
        return lines.join('\n');
      }
    }

    // Insert inside the header block, next to the fields that come before/after it.
    var end = headerBlockEnd(lines);
    var at = -1;
    var order = LINE_ORDER.indexOf(field);
    for (var b = order - 1; b >= 0 && at < 0; b--) {
      var ib = effectiveLineIndex(lines.slice(0, end), LINE_ORDER[b]);
      if (ib >= 0) at = ib + 1;
    }
    for (var a = order + 1; a < LINE_ORDER.length && at < 0; a++) {
      var ia = fieldLineIndex(lines.slice(0, end), LINE_ORDER[a]);
      if (ia >= 0) at = ia;
    }
    if (at < 0) {
      // No song-detail lines yet: put the new line after any other header lines
      // (Capo:, Tuning:) or at the very top.
      var lastMeta = -1;
      for (var m = 0; m < end; m++) if (!isBlank(lines[m])) lastMeta = m;
      at = lastMeta + 1;
    }
    var hadContent = lines.some(function (l) {
      return !isBlank(l);
    });
    lines.splice(at, 0, newLine);
    // A new header directly above chart content gets a blank line between them.
    var next = lines[at + 1];
    if (
      hadContent &&
      next !== undefined &&
      !isBlank(next) &&
      !META_LINE.test(next) &&
      !META_LINE_EMPTY.test(next)
    ) {
      lines.splice(at + 1, 0, '');
    }
    if (!hadContent) return newLine + '\n';
    return lines.join('\n');
  }

  /** Chips for the UI: [{ id, label, value, empty, placeholder, aria }] in display order. */
  function songDetailChips(details) {
    var d = details || {};
    return FIELDS.map(function (f) {
      var value = cleanValue(d[f.id]);
      return {
        id: f.id,
        label: f.label,
        value: value,
        empty: !value,
        placeholder: f.placeholder,
        aria: value ? f.label + ': ' + value + '. Edit' : 'Add ' + f.label.toLowerCase(),
      };
    });
  }

  var api = {
    FIELDS: FIELDS.map(function (f) {
      return { id: f.id, label: f.label, line: f.line, placeholder: f.placeholder };
    }),
    readSongDetails: readSongDetails,
    setSongDetail: setSongDetail,
    songDetailChips: songDetailChips,
    cleanValue: cleanValue,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SongDetails = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
