/*
   chordSheet.js — the chord sheet (window.ChordSheet). UI redesign Phase 7.

   Tap a chord on the chart → a bottom sheet: its notes and intervals, Hear it, Change chord
   (this one or every copy), "Could also be" (the recognition engine's other readings of the
   same notes) and a diagram. Family rule: docs/FAMILY-DESIGN.md §1 "A tapped chord".

   Pure core (headless-tested in tests/chordSheet.test.mjs):
     chordOccurrences(text)            → [{ token, start, end, line }] — every chord the chart
                                          text writes on its bar lines, in the order the fake book
                                          draws them (headers, lyrics, labels, {…} blocks skipped)
     isAligned(text, drawnTokens)      → whether the drawn chords are exactly those occurrences
                                          (a "(A B)x2" repeat is drawn twice: then only "every")
     replaceOccurrence(text, occ, to)  → text with that one chord replaced
     hybridOccurrences(text)           → the "(chord)" of every {hybrid} event, with addr "k.e.t"
     hybridOccurrenceAt(text, addr)    → the one a drawn Slash-Rhythm event chord points at | null
     replaceEvery(text, token, to)     → { text, count } — every copy of the same chord name, on the
                                          bar lines and inside {hybrid} blocks
     countEvery(text, token)
     describeChord(token)              → { symbol, notes:[{name, interval}], bass } | null
     hearSchedule(token, AudioPlayback)→ a one-strike schedule for createPlayer().play() | null
     alsoReadAs(token, readChord)      → other names for the same notes, from the engine
     chordCore(beat)                   → the chord a beat writes, marks and "annotations" off
                                          ("C?" → "C", '"soft"Am' → "Am") | null — what a drawn chord
                                          is tagged with, so the drawn list lines up with the text
   The sheet UI (open/close, buttons) lives in index.html and uses these.
*/
(function (root) {
  'use strict';

  function grammar() {
    return (
      (root && root.ChordGrammar) ||
      (typeof globalThis !== 'undefined' && globalThis.ChordGrammar) ||
      null
    );
  }

  function parse(token) {
    var G = grammar();
    if (!G || !token) return null;
    var r = G.parse(String(token));
    return r && r.ok ? r : null;
  }

  // Lines that never carry chords: blank, a header ("Key: C"), lyrics/comments (;), diagram
  // definitions (//), section markers (- : =), a page break (+).
  var SKIP_LINE = /^\s*(?:$|;|\/\/|[-:=+]|[A-Za-z][A-Za-z ]*:\s)/;
  // A bar-line token that is never a chord.
  var NOT_CHORD = /^(?:%+\d*|N\.?C\.?|x|[\d]+:[\d]+|r[1248]?|\d+\.|§|\$|o|O|segno|coda|fermata)$/i;

  /** The chord inside one beat as the renderer reads it: annotations, pushes and suffixes off. */
  function coreOf(beat, offset) {
    var s = beat;
    var start = 0;
    // "annotation" anywhere in the beat
    var ann;
    var annRe = /"[^"]*"/g;
    var cleaned = '';
    var last = 0;
    var map = [];
    while ((ann = annRe.exec(s))) {
      for (var i = last; i < ann.index; i++) {
        cleaned += s[i];
        map.push(i);
      }
      last = ann.index + ann[0].length;
    }
    for (var j = last; j < s.length; j++) {
      cleaned += s[j];
      map.push(j);
    }
    var a = 0;
    var b = cleaned.length;
    // leading group / push marks
    while (a < b && /[([<]/.test(cleaned[a])) a++;
    // trailing repeat count of a "(…)3x" / "(…)x3" group, then closers and suffix marks
    var tail = cleaned.slice(a, b).match(/\)(?:\d+x|x\d+)$/i);
    if (tail) b -= tail[0].length - 1;
    var changed = true;
    while (changed && b > a) {
      changed = false;
      if (cleaned.slice(a, b).endsWith('<>')) {
        b -= 2;
        changed = true;
      } else if (
        /[\]?^!,~]/.test(cleaned[b - 1]) ||
        // a ")" closes a group "(A B)" — but not a chord's own "(b9)": strip only an unmatched one
        (cleaned[b - 1] === ')' &&
          (cleaned.slice(a, b).match(/\)/g) || []).length >
            (cleaned.slice(a, b).match(/\(/g) || []).length)
      ) {
        b--;
        changed = true;
      } else if (cleaned[b - 1] === '.' && /^[A-G][b#]?[^.\s]*\.$/.test(cleaned.slice(a, b))) {
        b--;
        changed = true;
      }
    }
    if (b <= a) return null;
    start = map[a];
    var end = map[b - 1] + 1;
    return { token: s.slice(start, end), start: offset + start, end: offset + end };
  }

  function chordOccurrences(text) {
    var out = [];
    var src = String(text || '');
    var lines = src.split('\n');
    var pos = 0;
    var depth = 0; // inside a {…} block that spans lines
    for (var li = 0; li < lines.length; li++) {
      var line = lines[li];
      var lineStart = pos;
      pos += line.length + 1;
      var opens = (line.match(/\{/g) || []).length;
      var closes = (line.match(/\}/g) || []).length;
      if (depth > 0 || opens > 0) {
        depth = Math.max(0, depth + opens - closes);
        continue;
      }
      if (SKIP_LINE.test(line)) continue;
      var body = line;
      var bodyOff = 0;
      var lead = body.match(/^\s*\.\s?/); // a leading "." asks for diagrams on the line
      if (lead) bodyOff = lead[0].length;
      // a quoted annotation ("Play C softly") may hold spaces: it stays inside its token
      var tokRe = /(?:"[^"]*"|[^\s"])+|"[^"]*$/g;
      var m;
      tokRe.lastIndex = bodyOff;
      while ((m = tokRe.exec(body))) {
        var tok = m[0];
        if (/^[|:\]\[]+$/.test(tok) || (/^\|/.test(tok) && /^[|:\]]+$/.test(tok))) continue;
        // a barline glued to nothing else is skipped above; a token is split into beats on "_"
        var parts = tok.split('_');
        var off = m.index;
        for (var pi = 0; pi < parts.length; pi++) {
          var part = parts[pi];
          // strip barline characters glued on either side
          var lp = part.match(/^[|:]*/)[0].length;
          var rp = part.length - part.replace(/[|:]*$/, '').length;
          var inner = part.slice(lp, part.length - rp);
          if (inner) {
            var c = coreOf(inner, lineStart + off + lp);
            if (c && !NOT_CHORD.test(c.token) && parse(c.token)) {
              c.line = li;
              out.push(c);
            }
          }
          off += part.length + 1;
        }
      }
    }
    return out;
  }

  /** Chords written inside {hybrid} blocks: the "(chord)" of each event on a "barN:" line. The block,
      entry and token numbers are counted exactly as parseHybridChartFromCSMPN counts them (blocks in
      order, every non-empty line of a block but ";" lyric lines, whitespace tokens of the bar line), so `addr` matches the
      "k.e.t" address the Slash-Rhythm renderer puts on a drawn event chord. */
  function hybridOccurrences(text) {
    var out = [];
    var src = String(text || '');
    var lines = src.split('\n');
    var pos = 0;
    var block = -1;
    var inBlock = false;
    var entry = 0;
    var evRe1 = /^([^:]+):(r[whqes]?|[whqes])(?:\((.+)\))?([!~xt0-9]*)$/;
    var evRe2 = /^(\d+&?)(r[whqes]?|[whqes])(?:\((.+)\))?([!~xt0-9]*)$/;
    for (var li = 0; li < lines.length; li++) {
      var raw = lines[li];
      var lineStart = pos;
      pos += raw.length + 1;
      var line = raw.replace(/\r$/, '');
      var trimmed = line.trim();
      if (!trimmed) continue;
      if (/^\{hybrid\b/i.test(trimmed)) {
        inBlock = true;
        entry = 0;
        continue;
      }
      if (!inBlock) continue;
      if (trimmed === '}') {
        inBlock = false;
        block++;
        continue;
      }
      if (trimmed.charAt(0) === ';') continue; // a lyric line: not counted (the render may not have it)
      var e = entry++;
      var mBar = trimmed.match(/^(?:bar|b)(\d+)\s*:\s*(.+)$/i);
      if (!mBar) continue;
      var restOff = lineStart + line.indexOf(trimmed) + (trimmed.length - mBar[2].length);
      var tokRe = /\S+/g;
      var t;
      var ti = 0;
      while ((t = tokRe.exec(mBar[2]))) {
        var tok = t[0];
        var m = tok.match(evRe1) || tok.match(evRe2);
        if (m && m[3]) {
          var open = tok.indexOf('(');
          var c = coreOf(m[3], restOff + t.index + open + 1);
          if (c && !NOT_CHORD.test(c.token) && parse(c.token)) {
            // the block number is known when its closing "}" is read; blocks counted from 0
            c.block = block + 1;
            c.entry = e;
            c.tok = ti;
            c.addr = c.block + '.' + e + '.' + ti;
            c.hybrid = true;
            out.push(c);
          }
        }
        ti++;
      }
    }
    return out;
  }

  /** The {hybrid} chord at a renderer address "k.e.t", or null (the text changed since it was drawn). */
  function hybridOccurrenceAt(text, addr) {
    var hit = hybridOccurrences(text).filter(function (o) {
      return o.addr === String(addr);
    });
    return hit.length === 1 ? hit[0] : null;
  }

  /** Every place a chord is written: the bar lines and the {hybrid} event chords. */
  function allOccurrences(text) {
    return chordOccurrences(text)
      .concat(hybridOccurrences(text))
      .sort(function (a, b) {
        return a.start - b.start;
      });
  }

  function isAligned(text, drawnTokens) {
    var occ = chordOccurrences(text);
    var drawn = drawnTokens || [];
    if (occ.length !== drawn.length) return false;
    for (var i = 0; i < occ.length; i++) if (occ[i].token !== drawn[i]) return false;
    return true;
  }

  function replaceOccurrence(text, occ, to) {
    var src = String(text || '');
    if (!occ || src.slice(occ.start, occ.end) !== occ.token) return src;
    return src.slice(0, occ.start) + to + src.slice(occ.end);
  }

  function sameName(a, b) {
    var G = grammar();
    if (a === b) return true;
    try {
      return !!(G && G.same(a, b));
    } catch (e) {
      return false;
    }
  }

  function replaceEvery(text, token, to) {
    var src = String(text || '');
    var occ = allOccurrences(src).filter(function (o) {
      return sameName(o.token, token);
    });
    for (var i = occ.length - 1; i >= 0; i--)
      src = src.slice(0, occ[i].start) + to + src.slice(occ[i].end);
    return { text: src, count: occ.length };
  }

  function countEvery(text, token) {
    return allOccurrences(text).filter(function (o) {
      return sameName(o.token, token);
    }).length;
  }

  var SHARPS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  /** The name to write into the chart: validated, spaces removed (the chart splits tokens on spaces). */
  function chartToken(name) {
    var t = String(name == null ? '' : name).replace(/\s+/g, '');
    return t && parse(t) ? t : null;
  }

  function describeChord(token) {
    var r = parse(token);
    if (!r) return null;
    var names = /b/.test(r.root.slice(1)) ? FLATS : SHARPS;
    var tones = r.formula.tones.slice().sort(function (x, y) {
      return x.semi - y.semi;
    });
    return {
      symbol: String(token),
      root: r.root,
      notes: tones.map(function (t) {
        return { name: names[(r.rootPc + t.semi) % 12], interval: t.label };
      }),
      bass: r.bass || null,
    };
  }

  function hearSchedule(token, AP) {
    if (!AP || !parse(token)) return null;
    var v = AP.voiceChord(token);
    if (!v || !v.comp || !v.comp.length) return null;
    return {
      strikes: [{ t: 0, midi: v.comp, dur: 1.8, vel: 1 }],
      bass: v.bass == null ? [] : [{ t: 0, midi: v.bass, dur: 1.8, vel: 0.9 }],
      hats: [],
      barStarts: [0],
    };
  }

  /** Other names for exactly the written chord's notes (an exact fit), from the engine's readChord. */
  function alsoReadAs(token, readChord, AP) {
    var out = [];
    try {
      var midis = AP && AP.chordToMidi ? AP.chordToMidi(token) : [];
      var r = readChord(midis);
      if (!r) return out;
      var cands = [
        { symbol: r.symbol, confidence: r.confidence == null ? 1 : r.confidence },
      ].concat(r.alternatives || []);
      cands
        .filter(function (c) {
          return c && c.symbol && (c.confidence == null || c.confidence >= 0.999);
        })
        .sort(function (a, b) {
          return (b.confidence || 0) - (a.confidence || 0);
        })
        .forEach(function (c) {
          if (sameName(c.symbol, token)) return;
          if (out.indexOf(c.symbol) === -1) out.push(c.symbol);
        });
    } catch (e) {
      return [];
    }
    return out;
  }

  var api = {
    chordOccurrences: chordOccurrences,
    isAligned: isAligned,
    hybridOccurrences: hybridOccurrences,
    hybridOccurrenceAt: hybridOccurrenceAt,
    replaceOccurrence: replaceOccurrence,
    replaceEvery: replaceEvery,
    countEvery: countEvery,
    describeChord: describeChord,
    chartToken: chartToken,
    hearSchedule: hearSchedule,
    alsoReadAs: alsoReadAs,
    chordCore: function (beat) {
      var c = coreOf(String(beat == null ? '' : beat), 0);
      return c ? c.token : null;
    },
  };
  if (root) root.ChordSheet = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
