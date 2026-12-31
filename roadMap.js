/* =========================================================
   roadMap.js — a chart as a Road Map: the song's sections in played order, how long each is, and what
   happens in it (window.RoadMap). Pure (no DOM), unit-tested in tests/roadMap.test.mjs. docs/ROAD-MAP.md.

     read(csmpn, { source, confidence }) → song      the chart text, whatever importer wrote it
     write(song) → csmpn                             a chart every view, player and export here can use
     playOrder(bars) → { order, jumped, warnings }   repeats, endings, D.C. / D.S., Fine and Coda

   One rule runs through it: say what the chart says. A missing tempo is null and listed in `review`, a
   guessed bar count is marked MEDIUM or LOW, and a label that isn't a known kind of section stays as
   written (section_type null) instead of being forced into one.

   Each section keeps its `bars`, so an edited road map is still a chart that plays:
     bar = { chords, left, right, ending, meter, bpm?, marks?, hybrid? }
   `bar_count` counts PLAYED bars (a repeat counts twice); `bar_offset` of a cue is 1 for the first.
   Uses tokenizeBars, parseBarStructures (chordProcessing.js) and parseTempoMap (csmpnParser.js).
========================================================= */
(function (root) {
  'use strict';

  const KINDS = [
    // order matters: "Pre-Chorus" before "Chorus", "Guitar Break" before "Break"
    ['PRE_CHORUS', 'PC', 'Pre-Chorus', /\bpre[\s-]*(chorus|hook)\b|\b(lift|climb)\b/i],
    ['POST_CHORUS', 'PO', 'Post-Chorus', /\bpost[\s-]*(chorus|hook)\b/i],
    ['SEGUE', 'SG', 'Segue', /\bsegue\b|\btransition\b|\bmedley\b/i],
    ['SOLO_INSTRUMENTAL', 'SO', 'Solo', /\bsolos?\b|\binstrumental\b|\binterlude\b|\b(guitar|sax|horn|piano|keys?|bass) break\b/i],
    ['BREAKDOWN', 'BD', 'Breakdown', /\bbreak[\s-]*down\b|\bbreak\b|\bdrop\b/i],
    ['INTRO', 'IN', 'Intro', /\bintro(duction)?\b|\bpick[\s-]*up\b/i],
    ['OUTRO', 'OUT', 'Outro', /\boutro\b|\bcoda\b|\bending\b|\btag\b|\bvamp\b/i],
    ['BRIDGE', 'BR', 'Bridge', /\bbridge\b|\bmiddle\s*(8|eight)\b/i],
    ['CHORUS', 'CH', 'Chorus', /\bchorus(es)?\b|\bhook\b|\brefrain\b/i],
    ['VERSE', 'V', 'Verse', /\bverses?\b/i],
  ];
  const ALWAYS_NUMBERED = { VERSE: true, CHORUS: true };
  // "1st Ending" is a volta, not the song's ending
  const VOLTA_LABEL = /\b(1st|2nd|3rd|first|second|third|\d)\.?\s*ending\b/i;

  const CUES = [
    ['STOP', /\bstops?\b|\btacet\b|\bcut ?off\b|\bbutton\b/i],
    ['HIT', /\bhits?\b|\bdiamonds?\b|\bstabs?\b|\bpunch(es)?\b/i],
    ['SOLO', /\bsolos?\b/i],
    ['TRANSITION', /\bbuild\b|\bsegue\b|\brit(ard|\.|\b)|\bfade\b|\bvamp\b|\bkey change\b|\bmodulat|\bpick ?up\b|\bhalf[- ]time\b|\bdouble[- ]time\b/i],
    ['INSTRUMENTATION', /\bfills?\b|\ba ?capp?ell?a\b|\bonly\b|\bbreak ?down\b|\bdrop\b|\bno (drums|bass|band)\b/i],
  ];
  const ENDING_CUE = /\bcold\b|\bfade\b|\bbutton\b|\bvamp out\b|\brit(ard)?\b|\bring out\b|\bbig finish\b/i;

  const JUMP = /\bD\.?\s?[CS]\.?(?=\s|$)(\s*al\s+(fine|coda))?|\b(da capo|dal segno)\b(\s*al\s+(fine|coda))?/i;
  const HEADER = /^(Title|Composer|Artist|Style|Tempo Map|Tempo|Time|Key|Capo|Tuning)\s*:\s*(.*)$/i;
  const NO_CHORD = /^n\.?c\.?$/i;

  const upper = (s) => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();

  function kindOf(label) {
    const s = String(label || '');
    if (VOLTA_LABEL.test(s)) return null;
    return KINDS.find((k) => k[3].test(s)) || null;
  }

  function cueType(text) {
    const hit = CUES.find((c) => c[1].test(text));
    return hit ? hit[0] : 'INSTRUMENTATION';
  }

  /** Text safe inside a chart's "quotes": no barlines, braces or beat separators. */
  function cueText(text) {
    return upper(String(text || '').replace(/["|{}_]+/g, ' ').replace(/·/g, '-')).slice(0, 80);
  }

  // ── Written signs → marks on a bar ────────────────────────────────────────

  /** "D.S. al Coda" → { jump: { to: 'segno', al: 'coda' } }; null when the text is no sign. */
  function signOf(text) {
    const s = String(text || '').trim();
    const j = s.match(JUMP);
    if (j) {
      const al = (j[2] || j[5] || '').toLowerCase();
      return { jump: { to: /^d\.?\s?s|segno/i.test(j[0]) ? 'segno' : 'start', al: al || null } };
    }
    if (/^to coda\b/i.test(s)) return { to_coda: true };
    if (/^coda\b/i.test(s)) return { coda: true };
    if (/^(dal )?segno\b/i.test(s)) return { segno: true };
    if (/^fine\b/i.test(s)) return { fine: true };
    const x = s.match(/^(?:play\s*)?(\d{1,2})\s*x$/i) || s.match(/^(?:play\s*)?x\s*(\d{1,2})$/i);
    return x ? { plays: Math.min(16, Math.max(1, +x[1])) } : null;
  }

  function signText(m) {
    const out = [];
    if (m.segno) out.push('SEGNO');
    if (m.coda) out.push('CODA');
    if (m.to_coda) out.push('TO CODA');
    if (m.fine) out.push('FINE');
    if (m.plays) out.push('PLAY ' + m.plays + 'X');
    if (m.jump) out.push((m.jump.to === 'segno' ? 'D.S.' : 'D.C.') + (m.jump.al ? ' AL ' + upper(m.jump.al) : ''));
    return out;
  }

  function mark(bar, sign) {
    bar.marks = Object.assign({}, bar.marks, sign);
  }

  /** One parsed bar token → { bar, notes }: chords, signs and quoted cues taken apart. */
  function splitToken(token) {
    const notes = [];
    let signs = null;
    const take = (text) => {
      String(text).split('·').forEach((part) => {
        const sign = signOf(part);
        if (sign) signs = Object.assign(signs || {}, sign);
        else if (part.trim()) notes.push(cueText(part));
      });
    };
    let chords = String(token || '').replace(/"([^"]*)"/g, (_, t) => (take(t), ' ')).trim();
    // chordsheet.com beat signs: § or $ = Segno, o = to the Coda, O = the Coda itself
    chords = chords.replace(/(^|_)([§$oO])(?=[A-G%]|$|_)/g, (_, pre, c) => {
      signs = Object.assign(signs || {}, c === 'o' ? { to_coda: true } : c === 'O' ? { coda: true } : { segno: true });
      return pre;
    });
    if (/<>|\bdiamond\b/i.test(chords)) notes.push('DIAMOND');
    return { chords: chords.replace(/\s+/g, ' ').trim(), signs, notes };
  }

  // ── Played order ──────────────────────────────────────────────────────────

  const endings = (bar) => (bar.ending ? (bar.ending.match(/\d+/g) || []).map(Number) : []);

  /** How often the repeat starting at `from` is played: its count, else its endings, else twice. */
  function repeatPasses(bars, from) {
    let most = 2;
    let closed = false;
    for (let i = from; i < bars.length; i++) {
      const b = bars[i];
      if (i > from && b.left === 'repeat-start') break;
      const e = endings(b);
      if (closed && !e.length) break;
      most = Math.max(most, (b.marks && b.marks.plays) || 0, ...e);
      if (b.right === 'repeat-end') closed = true;
    }
    return most;
  }

  /**
   * The order the written bars are played in. After a D.C. or D.S. repeats are not taken again and the
   * last ending is played. A jump whose sign is missing is reported and not taken: guessing where the
   * band goes is worse than saying so.
   */
  function playOrder(bars) {
    const order = [];
    const warnings = [];
    const at = (key) => bars.findIndex((b) => b.marks && b.marks[key]);
    let start = 0;
    let pass = 1;
    let jump = null; // the D.C. / D.S. being played
    let jumpAt = -1; // how many bars had been played when it was taken
    let i = 0;
    while (i < bars.length && order.length < 4000) {
      const b = bars[i];
      const m = b.marks || {};
      const left = i > 0 && endings(bars[i - 1]).length && !endings(b).length;
      if (i !== start && (b.left === 'repeat-start' || left)) {
        start = i;
        pass = 1;
      }
      if (jump) pass = repeatPasses(bars, start);
      const e = endings(b);
      if (e.length && !e.includes(pass)) {
        i++;
        continue;
      }
      order.push(i);
      if (jump && jump.al === 'fine' && m.fine) break;
      if (jump && jump.al === 'coda' && m.to_coda) {
        const coda = at('coda');
        if (coda > i) {
          i = start = coda;
          pass = 1;
          jump = { al: null };
          continue;
        }
        warnings.push('“To Coda” has no Coda to go to: played straight on.');
      }
      if (b.right === 'repeat-end' && !jump) {
        if (pass < repeatPasses(bars, start)) {
          pass++;
          i = start;
          continue;
        }
        if (!endings(bars[i + 1] || {}).length) {
          start = i + 1;
          pass = 1;
        }
      }
      if (m.jump && !jump) {
        const to = m.jump.to === 'segno' ? at('segno') : 0;
        const missing =
          to < 0 ? 'no Segno sign'
          : m.jump.al === 'coda' && (at('to_coda') < 0 || at('coda') < 0) ? 'no “To Coda” or no Coda'
          : m.jump.al === 'fine' && at('fine') < 0 ? 'no Fine' : '';
        if (missing) warnings.push(signText({ jump: m.jump })[0] + ': the chart has ' + missing + ', so the jump isn’t written out.');
        else {
          jump = { al: m.jump.al };
          jumpAt = order.length;
          i = start = to;
          continue;
        }
      }
      i++;
    }
    return { order, jumped: !!jump, jumpAt, warnings };
  }

  const plain = (bar) => {
    const b = Object.assign({}, bar, { left: 'single', right: 'single', ending: null });
    delete b.marks;
    return b;
  };

  /** A section's bars as they are played, every repeat written out. */
  function playedBars(bars) {
    return playOrder(bars).order.map((i) => plain(bars[i]));
  }

  // ── Reading a chart ───────────────────────────────────────────────────────

  const newSection = (label, marker) => ({
    label: label || '', marker: marker || '-', bars: [], cues: [], lyrics: [], tab: [], extra: [], hybrid: null, dots: false,
  });

  /** Chart text → { header, diagrams, sections } — the same line rules as parseCSMPN, with nothing dropped. */
  function readLines(text) {
    const header = {};
    const diagrams = [];
    const sections = [];
    const blocks = [];
    let cur = newSection('', '-');
    let block = null; // the {tab} / {hybrid} being read
    let pending = null; // a sign written on its own line that belongs to the next bar
    let meter = null;
    const keep = () => {
      if (cur.label || cur.bars.length || cur.lyrics.length) sections.push(cur);
    };
    const lastBar = () => {
      for (const s of [cur, ...sections.slice().reverse()]) if (s.bars.length) return s.bars[s.bars.length - 1];
      return null;
    };
    for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
      const line = raw.trim();
      if (block) {
        const end = line.endsWith('}');
        const body = end ? line.slice(0, -1).trim() : line;
        if (body) block.lines.push(body);
        if (end) block = null;
        continue;
      }
      if (!line) continue;
      const h = line.match(HEADER);
      if (h) {
        header[h[1].toLowerCase() === 'artist' ? 'composer' : h[1].toLowerCase()] = h[2].trim();
        continue;
      }
      if (line.startsWith('+')) continue; // page breaks are the reader's own layout
      if (/^\{(tab|hybrid)\b/.test(line)) {
        const kind = line.slice(1).match(/^\w+/)[0];
        const lines = [];
        const one = line.endsWith('}');
        const rest = line.slice(kind.length + 1, one ? -1 : undefined).trim();
        if (kind === 'tab') cur.tab.push(lines);
        else blocks.push(lines);
        if (rest) lines.push(...(kind === 'tab' ? rest.replace(/\s+(?=[A-G][^\s:]*\s*:)/g, '\n').split('\n') : [rest]));
        if (!one) block = { lines };
        continue;
      }
      if (line.startsWith('{')) {
        cur.extra.push(line);
        continue;
      }
      if (line.startsWith('//')) {
        diagrams.push(line);
        continue;
      }
      if (/^[;#]/.test(line)) {
        const words = line.slice(1).trim();
        const aside = words.match(/^[([]\s*(.+?)\s*[)\]]$/);
        // A sung line may say "stop"; only a line that is wholly an aside is a cue.
        if (line[0] === '#' || (aside && CUES.some((c) => c[1].test(aside[1]))))
          cur.cues.push({ bar_offset: null, text: cueText(aside ? aside[1] : words) });
        else if (words) cur.lyrics.push(words);
        continue;
      }
      if (/^[-:=]/.test(line) && !/^:[|]/.test(line)) {
        const label = line.replace(/^={1,2}|^[-:]/, '').trim();
        const sign = signOf(label);
        if (sign && !sign.coda) {
          // "- D.S. al Coda" or "- Fine" on its own line belongs to the bar before it, Segno to the next
          if (sign.segno) pending = sign;
          else if (lastBar()) mark(lastBar(), sign);
          continue;
        }
        keep();
        cur = newSection(label, line[0]);
        if (sign) pending = sign;
        else if (JUMP.test(label)) cur.closing = signOf(label.match(JUMP)[0]);
        continue;
      }
      let bars = line;
      if (/^\.(\s|$)/.test(bars)) {
        cur.dots = true;
        bars = bars.replace(/^\.\s*/, '');
      }
      bars = bars.replace(/^X+\s+/, '');
      for (const p of root.parseBarStructures(root.tokenizeBars(bars))) {
        const t = splitToken(p.token);
        if (p.timeSig) meter = p.timeSig;
        const bar = { chords: t.chords, left: p.leftBar, right: p.rightBar, ending: p.endingLabel || null, meter };
        if (t.signs) mark(bar, t.signs);
        if (pending) mark(bar, pending);
        pending = null;
        cur.bars.push(bar);
        t.notes.forEach((n) => cur.cues.push({ bar_offset: cur.bars.length, text: n }));
      }
    }
    keep();
    sections.forEach((s) => s.closing && s.bars.length && mark(s.bars[s.bars.length - 1], s.closing));
    // the k-th {hybrid} block belongs to the k-th section that has bars
    sections.filter((s) => s.bars.length).forEach((s, k) => attachHybrid(s, blocks[k]));
    return { header, diagrams, sections };
  }

  function attachHybrid(section, lines) {
    for (const line of lines || []) {
      const m = line.match(/^(bar|b|tab|t|cue|c)(\d+)\s*:\s*(.+)$/i);
      const sc = !m && line.match(/^(?:sectionCue|sc)\s*:\s*(.+)$/i);
      if (sc) section.cues.push({ bar_offset: null, text: cueText(sc[1]) });
      const bar = m && section.bars[+m[2] - 1];
      if (!bar) continue;
      const what = m[1][0].toLowerCase();
      if (what === 'c') section.cues.push({ bar_offset: +m[2], text: cueText(m[3]) });
      else {
        bar.hybrid = bar.hybrid || {};
        if (what === 'b') bar.hybrid.bar = m[3].trim();
        else (bar.hybrid.tab = bar.hybrid.tab || []).push(m[3].trim());
      }
    }
  }

  // ── Sections without bars, and charts without sections ────────────────────

  const baseName = (label) => String(label || '').toLowerCase().replace(/[\d().:]+/g, '').trim();

  /** A label with words but no chords plays the changes of the last section of its kind; failing that, two
      bars a sung line, marked LOW. `named` = the chart is only a form somebody named: a section without bars is one
      whose length nobody wrote. */
  function fillEmpty(sections, review, named) {
    sections.forEach((s, i) => {
      if (s.bars.length) return;
      const like = sections.slice(0, i).reverse().find((o) => o.bars.length && !o.guessed && baseName(o.label) === baseName(s.label));
      if (like) {
        s.bars = like.bars.map((b) => { const c = Object.assign({}, b); delete c.marks; return c; });
        s.confidence = 'MEDIUM';
        review.push({ field: 'bar_count', message: 'A “' + s.label + '” with no chords of its own plays the ones of the “' + like.label + '” before it.' });
      } else if (s.lyrics.length) {
        s.guessed = true;
        s.bars = Array.from({ length: s.lyrics.length * 2 }, () => ({ chords: 'N.C.', left: 'single', right: 'single', ending: null, meter: null }));
        s.confidence = 'LOW';
        review.push({ field: 'bar_count', message: (s.label || 'The words') + ': bars guessed from ' + s.lyrics.length + ' sung lines.' });
      } else if (named && s.label) {
        s.guessed = true;
        s.bars = Array.from({ length: 8 }, () => ({ chords: 'N.C.', left: 'single', right: 'single', ending: null, meter: null }));
        s.confidence = 'LOW';
        review.push({ field: 'bar_count', message: s.label + ': nobody wrote how long it is. 8 bars is a guess.' });
      }
    });
    return sections.filter((s) => s.bars.length);
  }

  /** Similes spelled out, so equal phrases compare equal. */
  function chordsOf(bars) {
    let last = 'N.C.';
    return bars.map((b) => {
      if (/^%+\d*$/.test(b.chords) || !b.chords) return last;
      last = b.chords;
      return last;
    });
  }

  /** One long unnamed run of bars → lettered phrases (A, B, A …) of the length that repeats most. */
  function letterPhrases(section) {
    const bars = section.bars;
    if (bars.length < 12 || bars.some((b) => b.marks || b.ending || /repeat/.test(b.left + b.right))) return [section];
    const names = chordsOf(bars);
    let best = null;
    for (const len of [8, 12, 16, 4]) {
      if (bars.length < len * 2) continue;
      const parts = [];
      for (let i = 0; i < bars.length; i += len) parts.push(names.slice(i, i + len).join('|'));
      const again = parts.length - new Set(parts).size;
      if (again && (!best || (again * len) / bars.length > best.score + 0.01)) best = { len, parts, score: (again * len) / bars.length };
    }
    if (!best) return [section];
    const letters = {};
    return best.parts.map((p, k) => {
      if (!letters[p]) letters[p] = String.fromCharCode(65 + (Object.keys(letters).length % 26));
      const s = newSection(letters[p], '=');
      const from = k * best.len;
      s.bars = bars.slice(from, from + best.len);
      s.bars.forEach((b, i) => { if (b.chords[0] === '%') s.bars[i] = Object.assign({}, b, { chords: names[from + i] }); });
      s.cues = section.cues.filter((c) => c.bar_offset > from && c.bar_offset <= from + best.len)
        .map((c) => ({ bar_offset: c.bar_offset - from, text: c.text }));
      if (!k) Object.assign(s, { lyrics: section.lyrics, tab: section.tab, extra: section.extra });
      s.confidence = 'LOW';
      return s;
    });
  }

  /** D.C. / D.S. and repeats that run across sections: write the form out in played order. */
  function writeOut(sections, review) {
    const flat = [];
    sections.forEach((s, si) => s.bars.forEach((bar, bi) => flat.push({ si, bi, bar })));
    const { order, jumped, jumpAt, warnings } = playOrder(flat.map((f) => f.bar));
    warnings.forEach((message) => review.push({ field: 'form', message }));
    // a repeat that starts in one section and comes back from another
    const crosses = order.some((o, k) => k && o <= order[k - 1] && flat[o].si !== flat[order[k - 1]].si);
    if (!crosses && !jumped) return sections;
    const out = [];
    const seen = {};
    order.forEach((o, k) => {
      const f = flat[o];
      const prev = k ? flat[order[k - 1]] : null;
      if (!prev || prev.si !== f.si || k === jumpAt) {
        const from = sections[f.si];
        seen[f.si] = (seen[f.si] || 0) + 1;
        const s = newSection(from.label, from.marker);
        Object.assign(s, { extra: seen[f.si] > 1 ? [] : from.extra, tab: from.tab, lyrics: seen[f.si] > 1 ? [] : from.lyrics,
          confidence: from.confidence, dots: from.dots, again: seen[f.si] > 1 });
        s.cues = from.cues.filter((c) => c.bar_offset == null).slice();
        out.push(s);
      }
      const s = out[out.length - 1];
      s.bars.push(plain(f.bar));
      sections[f.si].cues.forEach((c) => c.bar_offset === f.bi + 1 && s.cues.push({ bar_offset: s.bars.length, text: c.text }));
    });
    review.push({ field: 'form', message: jumped ? 'The D.C. or D.S. is written out: sections are in the order they are played.'
      : 'A repeat runs across sections, so it is written out in the order it is played.' });
    return out;
  }

  /** Every bar in its own meter; signs that no jump uses are only names ("Coda" as a section) and go. */
  function settle(sections, time) {
    const first = /^\d+\/\d+$/.test(time || '') ? time : '4/4';
    const jumps = sections.some((s) => s.bars.some((b) => b.marks && b.marks.jump));
    sections.forEach((s) => {
      s.bars.forEach((b) => {
        b.meter = b.meter || first;
        if (!b.marks || jumps) return;
        const plays = b.marks.plays;
        delete b.marks;
        if (plays) b.marks = { plays };
      });
      s.cues.sort((a, b) => (a.bar_offset || 0) - (b.bar_offset || 0));
    });
  }

  // ── Names ─────────────────────────────────────────────────────────────────

  /** Gives every section its type, id and a display name that no other section has. */
  function nameSections(sections) {
    const total = {};
    const count = {};
    const ids = new Set();
    const names = new Set();
    const key = (s) => { const k = kindOf(s.label); return k ? k[0] + '|' + baseName(s.label) : 'x|' + baseName(s.label); };
    sections.forEach((s) => (total[key(s)] = (total[key(s)] || 0) + 1));
    return sections.map((s) => {
      const k = kindOf(s.label);
      const n = (count[key(s)] = (count[key(s)] || 0) + 1);
      const written = +(String(s.label).match(/\b(\d{1,2})\b/) || [])[1] || 0;
      const label = s.label || 'Main';
      let name = !written && total[key(s)] > 1 && !s.again && k ? label + ' ' + n : label;
      if (s.again) name = label + ' (again)';
      for (let i = 2; names.has(name); i++) name = label + (s.again ? ' (again ' + i + ')' : ' (' + i + ')');
      names.add(name);
      const stem = k ? k[1] : (label.match(/^[A-Z](?![A-Za-z])/) || ['S'])[0];
      let num = k ? written || n : 1;
      let id = num === 1 && !(k && ALWAYS_NUMBERED[k[0]]) && stem !== 'S' ? stem : stem + num;
      while (ids.has(id)) id = stem + ++num;
      ids.add(id);
      return { id, name, type: k ? k[0] : null };
    });
  }

  // ── Numbers the road map shows ────────────────────────────────────────────

  function meterOf(ts) {
    const m = String(ts || '').match(/^(\d{1,2})\s*[/:]\s*(\d{1,2})$/);
    return m && +m[1] && +m[2] ? [+m[1], +m[2]] : [4, 4];
  }

  /** Seconds each PLAYED bar of a section lasts; null without a tempo. The tempo counts quarter notes, as ▶ Play does. */
  function barSeconds(song, section) {
    const bpm = song.metadata.tempo_bpm;
    return playedBars(section.bars).map((b) => {
      const t = b.bpm || bpm;
      const [num, den] = meterOf(b.meter || song.metadata.time_signature);
      return t > 0 ? (num * 4 / den) * (60 / t) : null;
    });
  }

  function summary(bars) {
    const names = bars.map((b) => (b.left === 'repeat-start' ? ': ' : '') + (b.ending ? b.ending + ' ' : '') +
      (b.chords.replace(/_/g, ' ') || 'N.C.') + (b.right === 'repeat-end' ? ' :' : ''));
    return '|' + names.map((n) => (n[0] === ':' ? n : ' ' + n) + (n.endsWith(' :') ? '' : ' ')).join('|') + '|';
  }

  /** Recounts everything that follows from the bars. Returns the same song, for chaining. */
  function recount(song) {
    let total = 0;
    song.roadmap.forEach((s) => {
      s.bar_count = playOrder(s.bars).order.length;
      s.chord_progression_summary = summary(s.bars);
      barSeconds(song, s).forEach((sec) => (total = sec == null || total == null ? null : total + sec));
    });
    song.metadata.estimated_duration_sec = total ? Math.round(total) : null;
    return song;
  }

  const number = (s) => { const n = parseFloat((String(s || '').match(/\d+(?:\.\d+)?(?!.*\d)/) || [])[0]); return n >= 20 && n <= 400 ? n : null; };

  /** Words from the first sung line, for the singer's cue. */
  const incipit = (lyrics) => (lyrics[0] || '').split(/\s+/).slice(0, 6).join(' ');

  function dynamicOf(section, type) {
    const t = section.label + ' ' + section.cues.map((c) => c.text).join(' ');
    if (/\bbuild\b/i.test(t)) return 'BUILD';
    if (type === 'BREAKDOWN' || /\bdrop\b/i.test(t)) return 'DROP';
    if (/\b(soft|quiet|down|half volume)\b/i.test(t)) return 'LOW';
    if (/\b(big|loud|full band)\b/i.test(t)) return 'HIGH';
    return null; // not written, so not claimed
  }

  /**
   * Chart text → song (the schema in docs/ROAD-MAP.md).
   * opts.source 'text' = the chart was made from chords over lyrics, where one chord is only assumed to be one bar;
   * 'notes' / 'typed' = only the form, from the band's notes or typed here (vendor/band-notes.js formChart): a
   * section whose chords nobody wrote is `unwritten`, which is not the same as "no chord".
   */
  function read(text, opts) {
    const o = opts || {};
    const got = readLines(text);
    const review = [];
    let sections = fillEmpty(got.sections, review, o.source === 'notes' || o.source === 'typed');
    const unnamed = sections.length === 1 && (!sections[0].label || /^main$/i.test(sections[0].label));
    if (unnamed) {
      sections = letterPhrases(sections[0]);
      if (sections.length > 1)
        review.push({ field: 'sections', message: 'The chart names no sections: phrases that repeat are lettered A, B, C.' });
    }
    // Tempo Map counts the written bars: pin it to them before anything moves
    const map = got.header['tempo map'] && root.parseTempoMap ? root.parseTempoMap(got.header['tempo map']) : [];
    if (map.length) {
      let n = 0;
      let bpm = null;
      sections.forEach((s) => s.bars.forEach((b) => {
        n++;
        const hit = map.find((m) => m.bar === n);
        if (hit) bpm = hit.bpm;
        if (bpm) b.bpm = bpm;
      }));
    }
    sections = writeOut(sections, review);
    settle(sections, got.header.time);
    const names = nameSections(sections);
    const h = got.header;
    const last = sections[sections.length - 1];
    if (last) {
      const end = playedBars(last.bars).length;
      last.cues.forEach((c) => { if (ENDING_CUE.test(c.text) && (c.bar_offset == null || c.bar_offset >= Math.min(end, last.bars.length))) c.ending = true; });
    }
    const endingCue = last && last.cues.find((c) => c.ending);
    const song = {
      metadata: {
        title: h.title || null, reference_artist: h.composer || null, key: h.key || null, tempo_bpm: number(h.tempo),
        time_signature: /^\d+\/\d+$/.test(h.time || '') ? h.time : '4/4', estimated_duration_sec: null,
        groove_feel: h.style || null, count_off_notes: null, ending_type: endingCue ? endingCue.text : null, transposed: 0,
      },
      chart: { capo: h.capo || null, tuning: h.tuning || null, diagrams: got.diagrams },
      roadmap: sections.map((s, i) => {
        const lines = s.lyrics.length;
        const text = o.source === 'text';
        const out = {
          section_id: names[i].id, section_type: names[i].type, display_name: names[i].name, marker: s.marker,
          bar_count: 0,
          bar_count_confidence: s.confidence || (text ? (lines > s.bars.length ? 'LOW' : 'MEDIUM') : 'HIGH'),
          chord_progression_summary: '', dynamic_level: dynamicOf(s, names[i].type),
          arrangement_cues: s.cues.map((c) => Object.assign({ bar_offset: c.bar_offset, cue_type: cueType(c.text), instruction: c.text },
            c.ending ? { is_ending: true } : null)),
          ...((o.source === 'notes' || o.source === 'typed') && s.bars.every((b) => NO_CHORD.test(b.chords)) ? { unwritten: true } : null),
          lyrics_incipit: incipit(s.lyrics), lyrics: s.lyrics, bars: s.bars, tab: s.tab, extra: s.extra, dots: s.dots,
        };
        return out;
      }),
      review,
    };
    recount(song);
    song.roadmap.forEach((s) => (s.origin = [{ id: s.section_id, from: 0, bars: s.bar_count }]));
    const need = { title: 'title', key: 'key', tempo_bpm: 'tempo (so no running time)', reference_artist: 'artist' };
    Object.keys(need).forEach((f) => song.metadata[f] == null && review.push({ field: f, message: 'No ' + need[f] + ' in the chart.' }));
    if (!h.time) review.push({ field: 'time_signature', message: 'No time signature in the chart: 4/4 assumed.' });
    return song;
  }

  // ── Writing a chart ───────────────────────────────────────────────────────

  const LEFT = { 'repeat-start': '|:', double: '||' };
  const RIGHT = { 'repeat-end': ':|', double: '||', final: '|]' };

  function writeBars(section, meterIn) {
    let meter = meterIn;
    const notes = {};
    section.arrangement_cues.forEach((c) => {
      if (c.bar_offset == null) return;
      const at = Math.min(Math.max(1, c.bar_offset), section.bars.length);
      (notes[at] = notes[at] || []).push(cueText(c.instruction));
    });
    const cells = section.bars.map((b, i) => {
      let t = '';
      if (b.meter && b.meter !== meter) {
        meter = b.meter;
        t += meter.replace('/', ':') + ' ';
      }
      if (b.ending) t += b.ending + ' ';
      t += b.chords || 'N.C.';
      const say = signText(b.marks || {}).concat(notes[i + 1] || []);
      return t + (say.length ? ' "' + say.join(' · ') + '"' : '');
    });
    const lines = [];
    for (let i = 0; i < cells.length; i += 4) {
      const row = section.bars.slice(i, i + 4);
      let out = LEFT[row[0].left] || '|';
      row.forEach((b, k) => {
        const next = row[k + 1];
        const right = RIGHT[b.right] || (next && LEFT[next.left]) || '|';
        out += ' ' + cells[i + k] + ' ' + right;
        if (next && next.left === 'repeat-start' && b.right === 'repeat-end') out += ' |:';
      });
      lines.push((section.dots ? '. ' : '') + out);
    }
    return { lines, meter };
  }

  /** The song as chart text. A repeat stays a repeat; everything the sections carry comes with them. */
  function write(song) {
    const m = song.metadata;
    const out = [];
    const put = (k, v) => v != null && v !== '' && out.push(k + ': ' + v);
    put('Title', m.title);
    put('Composer', m.reference_artist);
    put('Style', m.groove_feel);
    put('Key', m.key);
    put('Time', m.time_signature);
    put('Tempo', m.tempo_bpm);
    const map = [];
    let n = 0;
    song.roadmap.forEach((s) => s.bars.forEach((b) => { n++; if (b.bpm && (!map.length || map[map.length - 1][1] !== b.bpm)) map.push([n, b.bpm]); }));
    if (map.length) put('Tempo Map', map.map((x) => x.join('=')).join(' '));
    put('Capo', song.chart.capo);
    put('Tuning', song.chart.tuning);
    out.push(...song.chart.diagrams);
    const rhythm = song.roadmap.some((s) => s.bars.some((b) => b.hybrid));
    let meter = m.time_signature;
    song.roadmap.forEach((s) => {
      out.push('', (s.marker || '-') + ' ' + s.display_name);
      const w = writeBars(s, meter);
      meter = w.meter;
      out.push(...w.lines, ...s.extra);
      s.arrangement_cues.forEach((c) => c.bar_offset == null && out.push('# ' + cueText(c.instruction)));
      s.lyrics.forEach((l) => out.push('; ' + l));
      s.tab.forEach((t) => out.push('{tab', ...t.map((l) => '  ' + l), '}'));
      if (rhythm) {
        out.push('{hybrid'); // one block per section, empty ones too: blocks are matched by position
        s.bars.forEach((b, i) => {
          if (!b.hybrid) return;
          if (b.hybrid.bar) out.push('bar' + (i + 1) + ': ' + b.hybrid.bar);
          (b.hybrid.tab || []).forEach((t) => out.push('tab' + (i + 1) + ': ' + t));
        });
        out.push('}');
      }
    });
    return out.join('\n').trim() + '\n';
  }

  /** 154 → "2:34"; "–" when unknown. */
  function clock(sec) {
    if (sec == null || !isFinite(sec) || sec < 0) return '–';
    const s = Math.round(sec);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  root.RoadMap = {
    KINDS: KINDS.map((k) => ({ type: k[0], prefix: k[1], name: k[2] })),
    kindOf: (label) => { const k = kindOf(label); return k ? { type: k[0], prefix: k[1], name: k[2] } : null; },
    ENDING_CUE, NO_CHORD, cueType, cueText, signOf, signText, playOrder, playedBars, barSeconds, recount, read, write, clock,
  };
})(typeof window !== 'undefined' ? window : globalThis);
