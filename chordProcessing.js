/* chordProcessing.js — Chord parsing, transposition, and rendering utilities
   Extracted from index.html (Sprint 3, item 2.1B).
   Depends on: utils.js (normalizeAccidentals, escapeHtml) — must load first.
   Depends on: fbSettings global (defined in inline script, accessed at call-time only).
   Depends on: validationWarnings global (defined in inline script, accessed at call-time only).
*/

function detectNotationPreferenceFromKeyOrText(key, text){
  const k = (key||'').toLowerCase();
  if (k.includes('b')) return 'flat';
  if (k.includes('#')) return 'sharp';
  // fallback: inspect chord tokens (require boundary to avoid matching words like "Above")
  if (/\b[A-G]b(?:[^a-z]|$)/m.test(text)) return 'flat';
  if (/\b[A-G]#/.test(text)) return 'sharp';
  return 'sharp';
}

// ---------------------------------------------------------
// Transposition helpers
// ---------------------------------------------------------
const NOTE_INDEX = new Map([
  ['C',0],['B#',0],
  ['C#',1],['DB',1],
  ['D',2],
  ['D#',3],['EB',3],
  ['E',4],['FB',4],
  ['F',5],['E#',5],
  ['F#',6],['GB',6],
  ['G',7],
  ['G#',8],['AB',8],
  ['A',9],
  ['A#',10],['BB',10],
  ['B',11],['CB',11],
]);

const NOTES_SHARP = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const NOTES_FLAT  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
// Family enharmonic DEFAULT (always): Bb, C#, Eb, F#, Ab — never A#/Db/D#/Gb/G#.
// Used whenever no explicit 'flat'/'sharp' override is requested. Matches the
// canonical spelling in fretToChord.ts / importGuitarPro.js across the family.
const NOTES_DEFAULT = ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];

function transposeNote(note, semis, pref){
  const n = normalizeAccidentals(note).toUpperCase().replace(/\s+/g,'');
  const idx = NOTE_INDEX.get(n);
  if (idx === undefined) return note;

  const t = (idx + (semis % 12) + 12) % 12;
  const arr = (pref === 'flat') ? NOTES_FLAT : (pref === 'sharp') ? NOTES_SHARP : NOTES_DEFAULT;
  return arr[t];
}

function normalizeBarlineDelimiters(line){
  // Accept UG/ChordSheet barline characters and normalize for tokenization
  // ǁ / ‖ / ∥ are treated as double barlines
  // Use placeholders to prevent cascade destruction of multi-char barlines
  return (line || '')
    .replace(/[ǁ‖∥]/g, '||')
    .replace(/\|\|:/g, ' \x01RSTART\x01 ')
    .replace(/:\|\|/g, ' \x01REND2\x01 ')
    .replace(/\|:/g, ' \x01RSINGLE\x01 ')
    .replace(/:\|/g, ' \x01REND1\x01 ')
    .replace(/\|\]/g, ' \x01FINAL\x01 ')
    .replace(/\|\|/g, ' \x01DOUBLE\x01 ')
    .replace(/\|/g, ' | ')
    .replace(/\x01RSTART\x01/g, '||:')
    .replace(/\x01REND2\x01/g, ':||')
    .replace(/\x01RSINGLE\x01/g, '|:')
    .replace(/\x01REND1\x01/g, ':|')
    .replace(/\x01FINAL\x01/g, '|]')
    .replace(/\x01DOUBLE\x01/g, '||')
    .replace(/\s+/g, ' ')
    .trim();
}


function normalizeUGProText(text){
  // Normalizes Ultimate Guitar / UG Pro text exports.
  let t = (text ?? "").toString();
  t = t.replace(/\r\n?/g, "\n");
  t = t.replace(/\u00A0/g, " ");
  t = t.replace(/[\u200B-\u200D\uFEFF]/g, ""); // zero-width
  // Normalize "times" repeat phrasing to xN
  t = t.replace(/\b(times)\s*(two|2)\b/gi, "x2");
  t = t.replace(/\b(times)\s*(three|3)\b/gi, "x3");
  t = t.replace(/\b(times)\s*(four|4)\b/gi, "x4");
  // Normalize unicode bars
  t = t.replace(/[ǁ∥]/g, "||");
  // Collapse duplicate repeat tokens
  t = t.replace(/\b(x[234])(\s+\1)+\b/gi, "$1");
  // UG sometimes emits "x2 x2)" etc
  t = t.replace(/(\)\s*)\b(x[234])\b\s*\b\2\b/gi, "$1$2");
  // Normalize common quote types
  t = t.replace(/[""]/g, "\"").replace(/['']/g, "'");
  return t.trim();
}

function tokenizeBars(line){
  // tokenization: keep quoted annotations intact; also supports UG-style barlines
  const s = normalizeBarlineDelimiters(line);
  if (!s) return [];
  const out = [];
  let cur = '';
  let inQuote = false;
  let inBracket = false; // chordsheet.com [A B_C] groups multiple chords into one bar

  for (let i=0;i<s.length;i++){
    const ch = s[i];
    if (ch === '"'){
      inQuote = !inQuote;
      cur += ch;
      continue;
    }
    if (!inQuote && ch === '['){ inBracket = true; cur += ch; continue; }
    if (!inQuote && ch === ']'){ inBracket = false; cur += ch; continue; }
    if (!inQuote && !inBracket && /\s/.test(ch)){
      if (cur){
        out.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur) out.push(cur);

  // If any token still contains barlines (rare PDF extraction cases), explode them.
  const exploded = [];
  for (const t of out){
    if (t.includes('|') && !isBarlineToken(t)){
      let buf = '';
      let i = 0;
      while (i < t.length){
        if (t[i] === '|'){
          if (buf){ exploded.push(buf); buf=''; }
          if (i+1 < t.length && t[i+1] === '|'){
            exploded.push('||'); i += 2; continue;
          } else {
            exploded.push('|'); i += 1; continue;
          }
        }
        buf += t[i];
        i++;
      }
      if (buf) exploded.push(buf);
    } else {
      exploded.push(t);
    }
  }

  return exploded;
}

function isBarlineToken(tok){
  return ['|', '||', '|:', ':|', '||:', ':||', '|]'].includes(tok);
}

function mapBarlineToken(tok){
  switch (tok){
    case '||':
      return 'double';
    case '|:':
    case '||:':
      return 'repeat-start';
    case ':|':
    case ':||':
      return 'repeat-end';
    case '|]':
      return 'final';
    default:
      return 'single';
  }
}

function transposeChordToken(tok, semis, pref){
  // structural tokens
  if (!tok) return tok;
  const upper = tok.toUpperCase();
  if (tok === '%' || tok === '%%' || /^%\d+$/.test(tok)) return tok;
  if (tok === '*' || isBarlineToken(tok)) return tok;
  if (upper === 'N.C.' || upper === 'NC') return tok;
  if (/^r[124]$/i.test(tok)) return tok; // rest tokens
  if (upper === 'FINE' || /^D\.?C\.?/i.test(tok) || /^D\.?S\.?/i.test(tok) || /^DACAPO/i.test(tok) || /^DALSEGNO/i.test(tok)) return tok;
  if (/^\d+\.$/.test(tok)) return tok; // endings marker token itself
  if (/^\d+:\d+$/.test(tok)) return tok; // per-bar time signature token (2:4)
  if (tok.startsWith('"') && tok.endsWith('"')) return tok; // annotation token

  // Square-bracket group [A B_C] — transpose the inner chords, keep the brackets + spacing.
  if (tok.startsWith('[') && tok.endsWith(']')){
    const inner = tok.slice(1, -1);
    const tr = inner
      .split(/(\s+)/)
      .map((seg) => (/^\s+$/.test(seg) || seg === '' ? seg : transposeChordToken(seg, semis, pref)))
      .join('');
    return `[${tr}]`;
  }

  // chordsheet.com signs before a chord: §C (Segno), oC / OC (Coda) — the chord after them moves
  const sign = tok.match(/^([§$oO])(?=[A-G])(.+)$/);
  if (sign) return sign[1] + transposeChordToken(sign[2], semis, pref);

  // handle repeats: keep punctuation
  const mRepeat = tok.match(/^(\()?(.*?)(\))?(x\d+)?$/);
  if (!mRepeat) return tok;

  const preL = mRepeat[1] || '';
  let core = mRepeat[2] || '';
  const preR = mRepeat[3] || '';
  const rep  = mRepeat[4] || '';

  // split by underscores, commas
  const parts = core.split('_').map(seg => {
    return seg.split(',').map(piece => transposeChordSimple(piece, semis, pref)).join(',');
  }).join('_');

  return preL + parts + preR + rep;
}

function transposeChordSimple(ch, semis, pref){
  const s = ch.trim();
  if (!s) return s;
  // allow directives embedded
  const upper = s.toUpperCase();
  if (upper === 'N.C.' || upper === 'NC') return s;

  const prefix = ['$', 'o', 'O'].includes(s[0]) ? s[0] : '';
  const body = prefix ? s.slice(1) : s;

  // Root and slash bass found by the family chord-name grammar (6/9 is not a bass; a
  // lowercase root is a minor chord and stays lowercase); the suffix is kept as written.
  const cg = typeof globalThis !== 'undefined' ? globalThis.ChordGrammar : null;
  if (cg){
    const g = cg.split(body);
    if (!g || g.noChord) return s;
    const lower = /^[a-g]/.test(body);
    let rest = body.slice(/^[A-Ga-g][#b♯♭]/.test(body) ? 2 : 1);
    let trBass = '';
    if (g.bass){
      rest = rest.replace(/\/[A-Ga-g][#b♯♭]?$/, '');
      trBass = transposeNote(g.bass, semis, pref);
    }
    let trRoot = transposeNote(g.root, semis, pref);
    if (lower) trRoot = trRoot[0].toLowerCase() + trRoot.slice(1);
    return `${prefix}${trRoot}${rest}${trBass ? '/' + trBass : ''}`;
  }

  const m = body.match(/^([A-G])([b#]?)(.*?)(?:\/([A-G])([b#]?))?$/);
  if (!m) return s;

  const root = m[1] + (m[2]||'');
  const qual = m[3]||'';
  const bass = m[4] ? (m[4] + (m[5]||'')) : '';

  const trRoot = transposeNote(root, semis, pref);
  const trBass = bass ? transposeNote(bass, semis, pref) : '';

  const transposed = trBass ? `${trRoot}${qual}/${trBass}` : `${trRoot}${qual}`;
  return `${prefix}${transposed}`;
}

/* ── Whole-chart transpose ────────────────────────────────────────────────────
   transposeWholeText moves EVERYTHING a chart holds by `semis` and breaks nothing
   (2026-12-18: choosing a key now moves the chart, so this is the Key control's
   engine as well as ▲▼'s):
     - the Key: header moves; every other "Word:" header line (Title, Capo, Tuning,
       Tempo Map, …) is kept — it used to be read as chords ("Capo: 2" → "Bapo: 2");
     - bar lines move, and keep their indentation (the parser reads indent);
     - {hybrid} blocks: the chord in each bar event "(…)" moves; bar labels, beats,
       durations, flags, pm, cues stay ("bar1:" used to come back "bbar1:");
     - {tab} voicings and {hybrid} tabN shapes move their FRETS with the chord: the
       same shape `semis` frets along, or an octave the other way when that would
       leave the neck (an open chord down a semitone); a voicing neither fits is left
       out rather than left wrong;
     - "// Name frets" diagram definitions move the same way, in single-digit frets
       (a fingering is kept only when no open string becomes fretted);
     - lyric / comment / marker lines, {vt} notation and anything unknown are kept. */
// "Word: value" / "Two words: value" — the colon followed by a space or the line end, so a
// bar line ending in a repeat ("C G :|") is never read as a header; no word of the label
// may be a chord.
const _TR_HEADER = /^(\s*)([A-Za-z][A-Za-z ]{0,24}?)(\s*:(?:\s+|$))(.*)$/;
// The fields parseCSMPN reads as headers (its metaRE), which it also reads with no space
// after the colon ("Key:C", "Capo:2") — so the transpose must too.
const _TR_FIELD = /^(\s*)(Title|Composer|Artist|Style|Tempo Map|Tempo|Time|Key|Capo|Tuning)(\s*:\s*)(.*)$/i;
const _TR_CHORD_WORD = /^[A-G](?:#|b)?(?:m|maj|min|dim|aug|sus|add|M|\d)*$/;
const _trIsHeader = (label) => !label.trim().split(/\s+/).some((w) => _TR_CHORD_WORD.test(w));
const _TR_HYBRID_LINE = /^(\s*)(bar\d+|b\d+|tab\d+|t\d+)(\s*:\s*)(.*)$/i;

/** Frets (numbers / 'x' / '-') moved by semis, or by semis ∓ 12 if that alone fits
 *  [0, maxFret]; null when neither does. */
function _shiftFrets(frets, semis, maxFret){
  const tryShift = (d) => {
    const out = [];
    for (const f of frets){
      if (typeof f !== 'number'){ out.push(f); continue; }
      const n = f + d;
      if (n < 0 || n > maxFret) return null;
      out.push(n);
    }
    return out;
  };
  const first = tryShift(semis);
  if (first) return first;
  if (semis === 0) return null;
  return tryShift(semis < 0 ? semis + 12 : semis - 12);
}

/** "4,x,3,5,4,4" → moved list string, or null. Keeps the separator spacing. */
function _shiftFretList(list, semis){
  const parts = list.split(',');
  const vals = parts.map((p) => {
    const t = p.trim();
    if (/^\d+$/.test(t)) return parseInt(t, 10);
    return t;
  });
  const moved = _shiftFrets(vals, semis, 24);
  if (!moved) return null;
  return parts.map((p, i) => {
    const lead = p.match(/^\s*/)[0], trail = p.match(/\s*$/)[0];
    return lead + String(moved[i]) + trail;
  }).join(',');
}

/** One {tab} entry "Name: frets" moved, or null when it can't be. */
function _transposeTabEntry(entry, semis, pref){
  const m = entry.match(/^(\s*)([A-G][^:]*?)(\s*:\s*)(.+?)(\s*)$/);
  if (!m) return entry;
  const frets = _shiftFretList(m[4], semis);
  if (frets == null) return null;
  return m[1] + transposeChordSimple(m[2], semis, pref) + m[3] + frets + m[5];
}

/** One line of {tab} entries moved. parseTabVoicings separates entries with ";" as well as
 *  line ends, so each is moved on its own; one that can't be is left out with its ";".
 *  null when none is left. */
function _transposeTabEntries(line, semis, pref){
  const kept = line.split(';')
    .map((e) => (e.trim() ? _transposeTabEntry(e, semis, pref) : e))
    .filter((e) => e != null);
  return kept.some((e) => e.trim()) ? kept.join(';') : null;
}

/** "// Name x32010[fingers]" moved (single-digit frets), or null. */
function _transposeDiagramLine(line, semis, pref){
  const m = line.match(/^(\s*\/\/\s*)(\S+)(\s+)([0-9xX]{6})([0-9]{6})?(\s*)$/);
  if (!m) return line;
  const frets = m[4].split('').map((c) => (c === 'x' || c === 'X' ? c : parseInt(c, 10)));
  const moved = _shiftFrets(frets, semis, 9);
  if (!moved) return null;
  const openFretted = frets.some((f, i) => f === 0 && moved[i] !== 0);
  const fingers = m[5] && !openFretted ? m[5] : '';
  return m[1] + transposeChordSimple(m[2], semis, pref) + m[3] + moved.join('') + fingers + m[6];
}

/** A {hybrid} bar line's events: the chord inside each "(…)" moves (one level of
 *  nested parentheses kept, e.g. "(F7(13))"). */
function _transposeHybridEvents(rest, semis, pref){
  return rest.replace(/\(((?:[^()]|\([^()]*\))*)\)/g, (all, chord) => {
    const c = chord.trim();
    if (!c) return all;
    return '(' + transposeChordSimple(c, semis, pref) + ')';
  });
}

function transposeWholeText(text, semis){
  // Family default: always spell with the canonical enharmonics (Bb C# Eb F# Ab),
  // regardless of key. (detectNotationPreferenceFromKeyOrText kept for callers/tests.)
  const pref = 'default';
  if (!semis) return text;

  const lines = text.split(/\r?\n/);
  const out = [];
  let block = null; // 'tab' | 'hybrid' | 'other' while inside a multi-line {…} block

  for (const line of lines){
    const trimmed = line.trim();

    if (block){
      if (trimmed === '}' ){ out.push(line); block = null; continue; }
      const closes = trimmed.endsWith('}');
      const body = closes ? line.slice(0, line.lastIndexOf('}')) : line;
      const tail = closes ? line.slice(line.lastIndexOf('}')) : '';
      let moved = body;
      if (block === 'tab'){
        moved = body.trim() ? _transposeTabEntries(body, semis, pref) : body;
      } else if (block === 'hybrid'){
        const h = body.match(_TR_HYBRID_LINE);
        if (h){
          if (/^t/i.test(h[2])){
            const sh = h[4].match(/^(.*?)(\s*@.*)?$/);
            const frets = _shiftFretList(sh[1], semis);
            moved = frets == null ? null : h[1] + h[2] + h[3] + frets + (sh[2] || '');
          } else {
            moved = h[1] + h[2] + h[3] + _transposeHybridEvents(h[4], semis, pref);
          }
        }
      }
      if (moved == null){
        if (closes) out.push(line.match(/^\s*/)[0] + tail.trim());
      } else {
        out.push(moved + tail);
      }
      if (closes) block = null;
      continue;
    }

    if (!trimmed){ out.push(line); continue; }

    // {tab …} voicings — single line or the start of a block
    if (trimmed.startsWith('{tab')){
      if (trimmed.endsWith('}')){
        const lead = line.match(/^\s*/)[0];
        const inner = trimmed.slice(4, -1).trim();
        const entries = inner.replace(/\s+(?=[A-G][^\s:]*\s*:)/g, '\n').split('\n')
          .map((e) => _transposeTabEntries(e, semis, pref)).filter((e) => e != null);
        out.push(lead + '{tab' + (entries.length ? ' ' + entries.join(' ') : '') + '}');
      } else {
        block = 'tab';
        const after = line.slice(line.indexOf('{tab') + 4);
        if (after.trim()){
          const e = _transposeTabEntries(after, semis, pref);
          out.push(line.slice(0, line.indexOf('{tab') + 4) + (e == null ? '' : e));
        } else out.push(line);
      }
      continue;
    }
    if (trimmed.startsWith('{hybrid')){
      if (!trimmed.endsWith('}')) block = 'hybrid';
      out.push(line);
      continue;
    }
    if (trimmed.startsWith('{')){
      // {vt …} notation and other directives: kept as they are
      if (!trimmed.endsWith('}')) block = 'other';
      out.push(line);
      continue;
    }

    // chord-diagram definition: "// Name x32010"
    if (trimmed.startsWith('//')){
      const d = _transposeDiagramLine(line, semis, pref);
      if (d != null) out.push(d);
      continue;
    }

    // header lines: only Key moves
    const field = line.match(_TR_FIELD);
    const hm = field || line.match(_TR_HEADER);
    if (field || (hm && _trIsHeader(hm[2]))){
      if (/^key$/i.test(hm[2].trim())) out.push(hm[1] + hm[2] + hm[3] + transposeChordSimple(hm[4].trim(), semis, pref));
      else out.push(line);
      continue;
    }

    // marker lines (sections, lyrics, comments, page breaks)
    if (/^[-:=;#\+]/.test(trimmed)){
      out.push(line);
      continue;
    }

    // chord lines: transpose tokens, keep the indentation
    const indent = line.match(/^\s*/)[0];
    const tokens = tokenizeBars(line);
    const t2 = tokens.map(tok => transposeChordToken(tok, semis, pref));
    out.push(indent + t2.join(' '));
  }
  return out.join('\n');
}

/* =========================================================
   Q1 FIX: Repeat Expansion Logic (CRITICAL)
   Expands repeat groups fully to maintain 4-bar-per-row grid
========================================================= */
function parseBarStructures(tokens){
  // Returns flat array of bar objects after expanding repeats.
  // Also consumes UG-style barline tokens: '|' (single) and repeat/final variants.
  const out = [];
  let i = 0;

  let pendingLeft = null;
  let pendingTimeSig = null; // chordsheet.com "2:4 A" → next bar gets a 2/4 time sig

  // Build a bar object, consuming the pending left-barline + time-signature state.
  const makeBar = (token, extra) => {
    const bar = {
      type: 'bar',
      token,
      leftBar: pendingLeft || 'single',
      rightBar: 'single',
    };
    if (pendingTimeSig){ bar.timeSig = pendingTimeSig; pendingTimeSig = null; }
    if (extra) Object.assign(bar, extra);
    pendingLeft = null;
    return bar;
  };

  const setBoundary = (type) => {
    const prev = out[out.length - 1];
    if (prev && type !== 'repeat-start'){
      prev.rightBar = type;
    }
    pendingLeft = type === 'repeat-end' || type === 'final' ? null : type;
  };

  // Repeat count: accepts both "x3" and the chordsheet.com "3x" order.
  const readTimes = (tok) => {
    const m = (tok || '').match(/x(\d+)$/i) || (tok || '').match(/(\d+)x$/i);
    return m ? parseInt(m[1],10) : null;
  };

  const skipBarlines = () => {
    while (i < tokens.length && isBarlineToken(tokens[i])){
      setBoundary(mapBarlineToken(tokens[i]));
      i++;
    }
  };

  while (i < tokens.length){
    let tok = tokens[i];

    if (isBarlineToken(tok)){
      setBoundary(mapBarlineToken(tok));
      i++;
      continue;
    }

    // Per-bar time signature token: "2:4" → 2/4 on the next bar.
    const tsMatch = tok.match(/^(\d+):(\d+)$/);
    if (tsMatch){
      pendingTimeSig = `${tsMatch[1]}/${tsMatch[2]}`;
      i++;
      continue;
    }

    if (/^".*"$/.test(tok) && out.length){
      const prev = out[out.length - 1];
      prev.token = `${prev.token || ''} ${tok}`.trim();
      i++;
      continue;
    }

    // Square-bracket group: [A B_C] → ONE bar holding multiple chords (inner
    // spaces become beat separators, like "_").
    if (tok.startsWith('[')){
      const inner = tok.replace(/^\[/, '').replace(/\]$/, '').trim();
      const barTok = inner.split(/\s+/).filter(Boolean).join('_');
      out.push(makeBar(barTok));
      i++;
      continue;
    }

    // Endings token - associate with next bar (skipping delimiters)
    if (/^\d+\.$/.test(tok)){
      const endingLabel = tok;
      i++;
      skipBarlines();
      if (i < tokens.length){
        const nextTok = tokens[i];
        out.push(makeBar(nextTok, { endingLabel }));
        i++;
      }
      continue;
    }

    // Repeat group ( ... )xN
    if (tok.startsWith('(')){
      const groupTokens = [];
      let times = 2;
      let closed = false;

      tok = tok.slice(1);
      if (tok) groupTokens.push(tok);

      i++;
      while (i < tokens.length){
        const t = tokens[i];

        if (isBarlineToken(t)){ i++; continue; }

        if (t.endsWith(')') || /\)(?:x\d+|\d+x)$/i.test(t)){
          const before = t.replace(/\)(?:x\d+|\d+x)$/i,'').replace(/\)$/,'');
          const after = t.match(/\)x(\d+)$/i) || t.match(/\)(\d+)x$/i);
          if (before) groupTokens.push(before);
          if (after) times = parseInt(after[1],10);
          const tIn = readTimes(before) || readTimes(t) || null;
          if (tIn) times = tIn;
          closed = true;
          i++;
          break;
        } else {
          groupTokens.push(t);
          i++;
        }
      }

      if (!closed){
        validationWarnings.push(`⚠️ Unclosed repeat parenthesis - auto-closing`);
      }

      for (let rep=0; rep<times; rep++){
        for (const gt of groupTokens){
          out.push(makeBar(gt));
        }
      }
      continue;
    }

    out.push(makeBar(tok));
    i++;
  }

  return out;
}


/* =========================================================
   Rendering (ChordSheet-style only)
========================================================= */
function formatChordQuality(quality){
  if (!quality) return '';
  let q = quality;

  // Half-diminished — recognized UNIVERSALLY from any common notation and
  // normalized to the chosen style so the setting applies to every chart no
  // matter how the source spelled it. Accepts:
  //   m7b5 · mi7b5 · min7b5 · -7b5 · −7b5 · m7-5 · m7♭5 (unicode) · ø · ø7 · Ø7
  // Output: ø7 (default) or m7♭5 (true flat glyph) per fbSettings.halfDimStyle.
  if (/^(?:m|mi|min|-|−)7(?:b|♭|-)5$/i.test(q) || /^[øØ]/.test(q)){
    if (fbSettings.halfDimStyle === 'm7b5'){
      return 'm7♭5';
    }
    return 'ø7';
  }

  // Diminished — respect settings
  if (/^dim/i.test(q)){
    if (fbSettings.dimStyle === 'dim'){
      // keep as-is (dim7, dim, etc.)
    } else {
      q = q.replace(/^dim/i, '°');
    }
  }

  // Augmented
  q = q.replace(/^aug/i, '+');

  // Major 7th / extended major chords - respect settings
  // Accepts: maj7, ma7, Δ7, M7, j7 (all with numeric extension)
  // Case-insensitive for maj/ma, case-sensitive for M/j to avoid conflicts with minor
  const maj7Re = /^(maj|ma|Δ)(\d.*)$/i;
  const maj7Re2 = /^(M|j)(\d.*)$/;
  const maj7Match = q.match(maj7Re) || q.match(maj7Re2);
  if (maj7Match){
    const suffix = maj7Match[2] || '';
    if (fbSettings.maj7Style === 'triangle'){
      return 'Δ' + suffix;
    } else if (fbSettings.maj7Style === 'maj'){
      return 'maj' + suffix;
    } else {
      return 'MA' + suffix;
    }
  }

  // Minor chord - respect settings
  // Accepts: m, mi, min, ami, amin at start (but not maj)
  // Also handles "-" as minor indicator
  if (q === '-' || q.startsWith('-')){
    const suffix = q.length > 1 ? q.slice(1) : '';
    if (fbSettings.minorStyle === 'min'){
      return 'min' + suffix;
    } else if (fbSettings.minorStyle === 'minus'){
      return '−' + suffix;
    } else {
      return 'm' + suffix;
    }
  }
  const minRe = /^(amin|ami|min|mi|m)(\d.*|$)/i;
  const minMatch = q.match(minRe);
  if (minMatch && !/^ma/i.test(q)){
    const suffix = minMatch[2] || '';
    if (fbSettings.minorStyle === 'min'){
      return 'min' + suffix;
    } else if (fbSettings.minorStyle === 'minus'){
      return '−' + suffix;
    } else {
      return 'm' + suffix;
    }
  }

  // Convert accidentals in numeric tension/alteration contexts:
  //   7b9 → 7♭9, maj13(#11) → maj13(♯11), 7(b9,#11) → 7(♭9,♯11)
  // Pattern: 'b'/'#' that follows a digit, '(' or ',' and precedes a digit.
  q = q.replace(/([\d(,])b(?=\d)/g, '$1♭').replace(/([\d(,])#(?=\d)/g, '$1♯');

  return q;
}

/* Performance: memoize chord parsing — same token returns cached result */
const _chordParseCache = new Map();
const CHORD_CACHE_MAX = 512;

// Cached "style signature" — the chord-style settings only change when the user
// edits Fake Book Settings (which calls _chordParseCache.clear() in settings.js).
// Recomputing it lazily here avoids re-concatenating 5 fields on every call.
let _chordStyleSig = null;
function _chordStyleSignature(){
  if (_chordStyleSig === null){
    _chordStyleSig = '|' + fbSettings.maj7Style + '|' + fbSettings.minorStyle +
      '|' + fbSettings.dimStyle + '|' + fbSettings.halfDimStyle;
  }
  return _chordStyleSig;
}

function parseChordToken(token){
  let raw = token || '';
  const cacheKey = raw + _chordStyleSignature();
  if (_chordParseCache.has(cacheKey)) return _chordParseCache.get(cacheKey);

  // Lowercase root = minor: a → Am, bb → Bbm, etc.
  let impliedMinor = false;
  if (/^[a-g]/.test(raw)){
    raw = raw[0].toUpperCase() + raw.slice(1);
    // Only add minor if quality doesn't already start with m/min/dim/aug/etc.
    const rest = raw.slice(1).replace(/^[b#]/, '');
    if (!rest || /^\d/.test(rest) || rest === '-'){
      impliedMinor = true;
    }
  }

  const normalized = normalizeAccidentals(raw);
  // Support */G blank chord with bass
  const blankBassMatch = normalized.match(/^\*(?:\/([A-G])([b#]?))?$/);
  if (blankBassMatch){
    const bass = blankBassMatch[1] ? (blankBassMatch[1] + (blankBassMatch[2] || '')) : '';
    const displayBass = bass.replace(/b/g, '♭').replace(/#/g, '♯');
    const result = { root: '', quality: '', bass: displayBass, isBlank: true };
    _chordParseCache.set(cacheKey, result);
    return result;
  }

  // Root / quality / slash bass exactly as the family chord-name grammar splits them
  // (chordGrammar.js — the same block Tab Translator Pro reads with): only a trailing
  // "/" + note letter is a bass, so 6/9 · 7/9 · sus2/4 stay in the quality.
  const cg = typeof globalThis !== 'undefined' ? globalThis.ChordGrammar : null;
  const g = cg ? cg.split(normalized) : null;
  let match = null;
  if (cg){
    if (g && !g.noChord){
      const acc = g.root.slice(1);
      const bassAcc = g.bass ? g.bass.slice(1) : '';
      // (the root was upper-cased above, so the lowercase-minor rule is applied below, once)
      match = [normalized, g.root[0], acc, g.written, g.bass ? g.bass[0] : undefined, bassAcc];
    }
  } else {
    match = normalized.match(/^([A-G])([b#]?)(.*?)(?:\/([A-G])([b#]?))?$/);
  }
  if (!match){ _chordParseCache.set(cacheKey, null); return null; }
  const root = match[1] + (match[2] || '');
  let quality = match[3] || '';
  // Lowercase root implied minor: prepend 'm' if no quality or numeric-only
  if (impliedMinor && !quality) quality = 'm';
  else if (impliedMinor && /^\d/.test(quality)) quality = 'm' + quality;
  const bass = match[4] ? (match[4] + (match[5] || '')) : '';
  const displayRoot = root.replace(/b/g, '♭').replace(/#/g, '♯');
  const displayBass = bass.replace(/b/g, '♭').replace(/#/g, '♯');
  const result = {
    root: displayRoot,
    quality: formatChordQuality(quality),
    bass: displayBass,
  };
  // Evict the single oldest entry instead of clearing the whole cache — a full
  // flush at every 512th miss throws away the hot working set and forces a cold
  // re-parse of the entire chart. Map preserves insertion order, so the first
  // key is the oldest.
  if (_chordParseCache.size >= CHORD_CACHE_MAX){
    _chordParseCache.delete(_chordParseCache.keys().next().value);
  }
  _chordParseCache.set(cacheKey, result);
  return result;
}

function renderChordToken(token){
  const parsed = parseChordToken(token);
  if (!parsed) return `<span class="chord">${escapeHtml(token)}</span>`;
  // Blank chord with bass (*/G) — show slash only
  if (parsed.isBlank){
    const bass = parsed.bass ? `<span class="chord-bass">${escapeHtml(parsed.bass)}</span>` : '';
    return `<span class="chord">${bass}</span>`;
  }
  const quality = parsed.quality ? `<span class="chord-quality">${escapeHtml(parsed.quality)}</span>` : '';
  const bass = parsed.bass ? `<span class="chord-bass">${escapeHtml(parsed.bass)}</span>` : '';
  // The root's accidental gets its own span so the Real Book style can raise it
  // (B♭ with a superscript flat); in the standard style it renders inline as before.
  const rootLetter = escapeHtml(parsed.root.charAt(0));
  const rootAcc = parsed.root.length > 1 ? `<span class="chord-acc">${escapeHtml(parsed.root.slice(1))}</span>` : '';
  // data-chord: the token as written in the chart text — the chord sheet (Phase 7) opens on it.
  return `<span class="chord" data-chord="${escapeHtml(token)}"><span class="chord-root">${rootLetter}${rootAcc}</span>${quality}${bass}</span>`;
}

function renderBeatContent(rawBeat){
  const beat = (rawBeat || '').trim();
  if (!beat) return `<span class="beat"><span class="chord">&nbsp;</span></span>`;

  const annotationMatch = beat.match(/"([^"]+)"/);
  const annotation = annotationMatch ? annotationMatch[1] : '';
  const beatWithoutAnnotation = beat.replace(/"[^"]+"/g, '').trim();

  const renderSymbol = (symbol) => `<span class="musicSymbol">${symbol}</span>`;
  // Navigation glyphs. chordsheet.com uses § for Segno and o/O for coda-from/coda-to;
  // $ is kept as a legacy Segno alias for back-compat with earlier CSMPN charts.
  const symbolMap = {
    '§': '𝄋',
    '$': '𝄋',
    'segno': '𝄋',
    'o': '𝄌',
    'O': '𝄌',
    'coda': '𝄌',
    'fermata': '𝄐',
  };

  let chordHtml = '';
  let normalizedBeat = beatWithoutAnnotation.trim();

  // --- Push notation: < or << before a chord ---
  let pushHtml = '';
  if (normalizedBeat.startsWith('<<')){
    pushHtml = '<span class="musicSymbol pushMark">&laquo;</span>';
    normalizedBeat = normalizedBeat.slice(2).trim();
  } else if (normalizedBeat.startsWith('<') && normalizedBeat.length > 1 && normalizedBeat[1] !== '>'){
    pushHtml = '<span class="musicSymbol pushMark">&lsaquo;</span>';
    normalizedBeat = normalizedBeat.slice(1).trim();
  }

  // --- Suffix detection: diamond(<>), fermata, stroke(,), tie(^), optional(?) ---
  let suffixHtml = '';
  let optional = false; // trailing ? → render the chord inside parentheses
  let chordPart = normalizedBeat;

  // Optional chord: trailing ? (chordsheet.com "A?" / "B_C?")
  if (chordPart.endsWith('?')){
    chordPart = chordPart.slice(0, -1).trim();
    optional = true;
  }

  // Chord-diagram trigger: a single trailing "." on a chord (chordsheet.com "B7.").
  // Guard: only for chord-like tokens (no internal dots — excludes N.C./D.C./D.S.).
  let wantDiagram = false;
  if (/^[A-G][b#]?[^.\s]*\.$/.test(chordPart)){
    chordPart = chordPart.slice(0, -1);
    wantDiagram = true;
  }

  // Diamond: "Cm7<>" or "Cm7 diamond"
  if (chordPart.endsWith('<>')){
    chordPart = chordPart.slice(0, -2).trim();
    suffixHtml += '<span class="musicSymbol diamondMark">&#9671;</span>';
  } else if (/\s+diamond$/i.test(chordPart)){
    chordPart = chordPart.replace(/\s+diamond$/i, '').trim();
    suffixHtml += '<span class="musicSymbol diamondMark">&#9671;</span>';
  }

  // Fermata suffix: "E7 fermata"
  if (/\s+fermata$/i.test(chordPart)){
    chordPart = chordPart.replace(/\s+fermata$/i, '').trim();
    suffixHtml += '<span class="musicSymbol fermataMark">𝄐</span>';
  }

  // Tie: trailing ^
  if (chordPart.endsWith('^')){
    chordPart = chordPart.slice(0, -1).trim();
    suffixHtml += '<span class="musicSymbol tieMark">&#8978;</span>';
  }

  // Stroke: trailing commas (count them for multiple strokes)
  const strokeMatch = chordPart.match(/(,+)$/);
  if (strokeMatch){
    chordPart = chordPart.slice(0, -strokeMatch[1].length).trim();
    const strokeCount = strokeMatch[1].length;
    suffixHtml += '<span class="strokeMarks">' + '&#x2215;'.repeat(strokeCount) + '</span>';
  }

  normalizedBeat = chordPart;
  const prefixSymbol = normalizedBeat[0];
  const trailingChord = normalizedBeat.slice(1).trim();

  if (!normalizedBeat){
    chordHtml = `<span class="chord">&nbsp;</span>`;
  // --- Rests: r1 (whole), r2 (half), r4 (quarter) ---
  } else if (/^r[1248]$/i.test(normalizedBeat)){
    const restMap = { 'r1': '𝄻', 'r2': '𝄼', 'r4': '𝄽', 'r8': '𝄾' };
    const restSym = restMap[normalizedBeat.toLowerCase()] || '𝄽';
    chordHtml = `<span class="musicSymbol restSymbol">${restSym}</span>`;
  } else if (normalizedBeat === '%'){
    chordHtml = `<span class="musicSymbol repeatSymbol">𝄎</span>`;
  } else if (normalizedBeat === '%%'){
    chordHtml = `<span class="musicSymbol repeatSymbol">𝄏</span>`;
  } else if (/^%\d+$/.test(normalizedBeat)){
    chordHtml = `<span class="musicSymbol repeatSymbol">𝄎<sup>${normalizedBeat.slice(1)}</sup></span>`;
  } else if (symbolMap[normalizedBeat]){
    chordHtml = renderSymbol(symbolMap[normalizedBeat]);
  } else if (symbolMap[prefixSymbol] && trailingChord){
    chordHtml = `${renderSymbol(symbolMap[prefixSymbol])}${renderChordToken(trailingChord)}`;
  } else if (normalizedBeat.toUpperCase() === 'N.C.' || normalizedBeat.toUpperCase() === 'NC'){
    chordHtml = `<span class="chord">${escapeHtml(normalizedBeat)}</span>`;
  } else if (normalizedBeat.toLowerCase() === 'fine'){
    chordHtml = `<span class="musicSymbol"><em>Fine</em></span>`;
  // --- D.C. and D.S. variants ---
  } else if (/^d\.?c\.?(?=\.|al\b|\s|$)/i.test(normalizedBeat) || /^dacapo/i.test(normalizedBeat)){
    chordHtml = `<span class="musicSymbol"><em>${escapeHtml(normalizedBeat)}</em></span>`;
  } else if (/^d\.?s\.?(?=\.|al\b|\s|$)/i.test(normalizedBeat) || /^dalsegno/i.test(normalizedBeat)){
    chordHtml = `<span class="musicSymbol"><em>${escapeHtml(normalizedBeat)}</em></span>`;
  } else {
    chordHtml = renderChordToken(normalizedBeat);
    // chordsheet.com chord diagram: trailing "." on the chord, or a "."-leading
    // line that turns diagrams on throughout.
    if (wantDiagram || _csDiagramThroughout){
      const diag = renderChordDiagramHtml(normalizedBeat);
      if (diag) chordHtml = diag + chordHtml;
    }
  }

  if (optional){
    chordHtml = `<span class="optionalChord">${chordHtml}</span>`;
  }

  const annotationHtml = annotation ? `<span class="beatAnnotation">${escapeHtml(annotation)}</span>` : '';
  return `<span class="beat">${annotationHtml}${pushHtml}${chordHtml}${suffixHtml}</span>`;
}

/* =========================================================
   Chord diagrams (chordsheet.com "B7." / ". A B" / "// C7 x32310")
   - _csDiagramDefs: explicit "//" definitions, set by renderDoc from doc.diagrams
   - _csDiagramThroughout: true while rendering a "."-leading bars block
   Frets are ordered low-E → high-e (standard chord-chart order).
========================================================= */
let _csDiagramDefs = {};
let _csDiagramThroughout = false;

// Built-in shapes for common open chords (low-E → high-e). Used when no explicit
// "// Name frets" definition is supplied. 'x' = muted, 0 = open.
const _CS_DIAGRAM_BUILTIN = {
  C:['x',3,2,0,1,0], A:['x',0,2,2,2,0], G:[3,2,0,0,0,3], E:[0,2,2,1,0,0],
  D:['x','x',0,2,3,2], F:[1,3,3,2,1,1], B:['x',2,4,4,4,2],
  Am:['x',0,2,2,1,0], Em:[0,2,2,0,0,0], Dm:['x','x',0,2,3,1],
  Bm:['x',2,4,4,3,2], 'F#m':[2,4,4,2,2,2],
  A7:['x',0,2,0,2,0], B7:['x',2,1,2,0,2], C7:['x',3,2,3,1,0],
  D7:['x','x',0,2,1,2], E7:[0,2,0,1,0,0], G7:[3,2,0,0,0,1],
  Am7:['x',0,2,0,1,0], Dm7:['x','x',0,2,1,1], Em7:[0,2,2,0,3,0],
  Cmaj7:['x',3,2,0,0,0], Fmaj7:['x','x',3,2,1,0], Gmaj7:[3,2,0,0,0,2],
};

function lookupDiagramVoicing(name){
  const raw = (name || '').trim();
  if (!raw) return null;
  const norm = normalizeAccidentals(raw).trim();
  const defs = _csDiagramDefs || {};
  if (defs[raw]) return defs[raw];
  if (defs[norm]) return defs[norm];
  if (_CS_DIAGRAM_BUILTIN[norm]) return { frets: _CS_DIAGRAM_BUILTIN[norm], fingers: null };
  return null;
}

// Compact inline SVG fretbox. currentColor follows the chord color.
function chordDiagramSvgHtml(frets){
  if (!frets || !frets.length) return '';
  const SG = 7, FG = 8, STRINGS = 6, NF = 4, PADX = 6, PADTOP = 10, PADBOT = 3;
  const w = (STRINGS - 1) * SG, h = NF * FG;
  const W = w + PADX * 2, H = h + PADTOP + PADBOT;
  const fretted = frets.filter((f) => typeof f === 'number' && f > 0);
  const minF = fretted.length ? Math.min(...fretted) : 1;
  const maxF = fretted.length ? Math.max(...fretted) : 1;
  const base = maxF > NF ? minF : 1;
  const x0 = PADX, y0 = PADTOP;
  let s = `<svg class="diagSvg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">`;
  for (let i = 0; i < STRINGS; i++){
    const x = x0 + i * SG;
    s += `<line x1="${x}" y1="${y0}" x2="${x}" y2="${y0 + h}" stroke="currentColor" stroke-width="0.7"/>`;
  }
  for (let j = 0; j <= NF; j++){
    const y = y0 + j * FG;
    const sw = (j === 0 && base === 1) ? 2 : 0.7;
    s += `<line x1="${x0}" y1="${y}" x2="${x0 + w}" y2="${y}" stroke="currentColor" stroke-width="${sw}"/>`;
  }
  if (base > 1){
    s += `<text x="${x0 - 2}" y="${y0 + FG - 1}" font-size="6" text-anchor="end" fill="currentColor">${base}</text>`;
  }
  for (let i = 0; i < STRINGS; i++){
    const f = frets[i];
    const x = x0 + i * SG;
    if (f === 'x'){
      s += `<text x="${x}" y="${y0 - 3}" font-size="7" text-anchor="middle" fill="currentColor">×</text>`;
    } else if (f === 0){
      s += `<circle cx="${x}" cy="${y0 - 4}" r="2" fill="none" stroke="currentColor" stroke-width="0.7"/>`;
    } else if (typeof f === 'number'){
      const rel = f - base + 1;
      if (rel >= 1 && rel <= NF){
        const cy = y0 + (rel - 0.5) * FG;
        s += `<circle cx="${x}" cy="${cy}" r="2.6" fill="currentColor"/>`;
      }
    }
  }
  s += `</svg>`;
  return s;
}

function renderChordDiagramHtml(name){
  const v = lookupDiagramVoicing(name);
  if (!v || !v.frets) return '';
  return `<span class="chordDiag">${chordDiagramSvgHtml(v.frets)}</span>`;
}

function renderBarline(type){
  const t = type || 'single';
  const hidden = fbSettings.barLines === 'hidden' && t === 'single';
  const cls = hidden ? 'barline hidden' : `barline ${t}`;
  if (t === 'repeat-start' || t === 'repeat-end'){
    return `<div class="${cls}"><span class="dot-top"></span><span class="dot-bot"></span></div>`;
  }
  return `<div class="${cls}"></div>`;
}

function renderEndingSegments(segments){
  return segments.map((segment) => {
    const startCol = 2 + segment.start * 2;
    const endCol = 2 + segment.end * 2 + 1;
    return `
      <div class="endingBracket" style="grid-column:${startCol} / ${endCol};">
        <span class="endingLabel">${escapeHtml(segment.label)}.</span>
      </div>`;
  }).join('');
}
