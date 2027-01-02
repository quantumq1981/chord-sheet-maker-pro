/* =========================================================
   arrangement.js — changes to a Road Map, and the versions made of them (window.Arrangement). Pure,
   unit-tested in tests/arrangement.test.mjs. docs/ROAD-MAP.md.

     ops.<name>(song, args) → { song, note }  or { error }      never changes the song it is given
     run(song, commands)    → { song, notes } or { error }      all of them, or none
     diff(a, b) / applyPatch(a, patch)                          RFC 6902 (JSON Patch), all or nothing
     history(song)                                              undo and redo
     makeVersion / resolveVersion                               a gig's version = a patch on the master
     compare(master, song)                                      what differs: the badges, and whether
                                                                a recording of the master still fits

   A version never touches the master: it is stored as the patch that turns the master into it. Every
   patch step on a section is guarded by a `test` of its id, so a master edited later can't have the
   change land on the wrong section: it is refused, and the version's own saved chart is used.
========================================================= */
(function (root) {
  'use strict';

  const RM = () => root.RoadMap;
  const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const fail = (error) => ({ error });
  const find = (song, id) => song.roadmap.findIndex((s) => s.section_id === id);
  const barsWord = (n) => n + (n === 1 ? ' bar' : ' bars');

  // ── The part of the master a section plays ────────────────────────────────

  /** origin = [{ id, from, bars }]: which played bars of which master section these bars came from. */
  function sliceOrigin(origin, from, count) {
    const out = [];
    let at = 0;
    for (const o of origin || []) {
      const a = Math.max(from, at);
      const b = Math.min(from + count, at + o.bars);
      if (b > a) out.push({ id: o.id, from: o.from + a - at, bars: b - a });
      at += o.bars;
    }
    return out;
  }

  /** Neighbouring pieces of one section become one piece again. */
  function joinOrigin(list) {
    const out = [];
    list.forEach((o) => {
      const p = out[out.length - 1];
      if (p && p.id === o.id && p.from + p.bars === o.from) p.bars += o.bars;
      else out.push(Object.assign({}, o));
    });
    return out;
  }

  /** A section with its repeats written out, so bars can be counted and cut. Cues follow their bar's first playing. */
  function unrolled(section) {
    const order = RM().playOrder(section.bars).order;
    const s = copy(section);
    s.arrangement_cues = s.arrangement_cues.map((c) => c.bar_offset == null ? c
      : Object.assign(c, { bar_offset: Math.max(1, order.indexOf(c.bar_offset - 1) + 1) }));
    // the ending belongs to the last time through
    s.arrangement_cues.forEach((c) => { if (c.is_ending) c.bar_offset = order.length; });
    s.bars = RM().playedBars(section.bars).map(copy);
    // "%" at the start of a cut or moved piece would repeat the wrong bar
    let last = null;
    s.bars.forEach((b) => {
      if (/^%+\d*$/.test(b.chords) && last) b.chords = last;
      else last = b.chords;
    });
    return s;
  }

  /** A new id and name for a section like `s` that no section of `song` has. */
  function fresh(song, s, name) {
    const ids = new Set(song.roadmap.map((x) => x.section_id));
    const names = new Set(song.roadmap.map((x) => x.display_name));
    const stem = s.section_id.replace(/\d+$/, '') || 'S';
    let n = 2;
    while (ids.has(stem + n)) n++;
    let label = name;
    for (let i = 2; names.has(label); i++) label = name.replace(/\)$/, '') + (/\)$/.test(name) ? ' ' + i + ')' : ' ' + i);
    return { section_id: stem + n, display_name: label };
  }

  /** The ending belongs on the last bar, whichever section is last now. */
  function placeEnding(song) {
    let ending = null;
    song.roadmap.forEach((s) => {
      if (!s.arrangement_cues.some((c) => c.is_ending)) return;
      s.arrangement_cues = s.arrangement_cues.filter((c) => !(c.is_ending && (ending = c)));
    });
    const last = song.roadmap[song.roadmap.length - 1];
    const text = song.metadata.ending_type;
    if (!last || !text) return;
    last.arrangement_cues = last.arrangement_cues.concat({
      bar_offset: last.bars.length, cue_type: ending ? ending.cue_type : RM().cueType(text), instruction: text, is_ending: true,
    });
  }

  function done(song, note) {
    placeEnding(song);
    song.roadmap.forEach((s) => s.arrangement_cues.sort((a, b) => (a.bar_offset || 0) - (b.bar_offset || 0)));
    return { song: RM().recount(song), note };
  }

  const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

  // ── The changes ───────────────────────────────────────────────────────────

  const ops = {
    transpose(song, { semitones }) {
      if (!whole(semitones, -11, 11)) return fail('Move the key by 1 to 11 semitones.');
      const s = copy(song);
      const move = (text) => root.transposeWholeText(text, semitones);
      s.metadata.key = s.metadata.key ? move('Key: ' + s.metadata.key).replace(/^Key:\s*/, '') : null;
      s.chart.diagrams = s.chart.diagrams.map(move).filter(Boolean);
      s.roadmap.forEach((sec) => {
        sec.bars.forEach((b) => {
          b.chords = move(b.chords);
          if (!b.hybrid) return;
          const lines = ['{hybrid', 'bar1: ' + (b.hybrid.bar || '')].concat((b.hybrid.tab || []).map((t) => 'tab1: ' + t), '}');
          const out = move(lines.join('\n')).split('\n');
          const bar = (out.find((l) => /^bar1:/.test(l)) || '').replace(/^bar1:\s*/, '');
          const tab = out.filter((l) => /^tab1:/.test(l)).map((l) => l.replace(/^tab1:\s*/, ''));
          b.hybrid = Object.assign({}, bar ? { bar } : null, tab.length ? { tab } : null);
        });
        sec.tab = sec.tab.map((t) => move(['{tab'].concat(t, '}').join('\n')).split('\n').slice(1, -1).map((l) => l.trim()).filter(Boolean))
          .filter((t) => t.length);
      });
      s.metadata.transposed = (((s.metadata.transposed || 0) + semitones + 17) % 12 + 12) % 12 - 5;
      return done(s, 'Moved ' + (semitones > 0 ? 'up ' : 'down ') + Math.abs(semitones) + (s.metadata.key ? ', to ' + s.metadata.key : '') + '.');
    },

    set_key(song, { key }) {
      const m = String(key || '').trim().replace('♭', 'b').replace('♯', '#').match(/^([A-Ga-g][b#]?)\s*(m(?:in(?:or)?)?|maj(?:or)?)?$/);
      const now = String(song.metadata.key || '').match(/^([A-G][b#]?)\s*(m(?!aj)(?:in(?:or)?)?)?/);
      if (!m) return fail('“' + key + '” isn’t a key.');
      if (!now) return fail('The chart has no key to move from: set Key above the chart first.');
      const pc = (n) => ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 })[n[0].toUpperCase()] + (n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0);
      if (m[2] && /^m(?!aj)/.test(m[2]) !== !!now[2]) return fail('The chart is in ' + song.metadata.key + ': moving it to ' + key + ' would change major to minor.');
      const step = ((pc(m[1]) - pc(now[1])) % 12 + 12) % 12;
      if (!step) return { song, note: 'It is already in ' + song.metadata.key + '.' };
      return ops.transpose(song, { semitones: step > 6 ? step - 12 : step });
    },

    set_tempo(song, { bpm }) {
      if (!(bpm >= 20 && bpm <= 400)) return fail('A tempo is between 20 and 400.');
      const s = copy(song);
      const was = s.metadata.tempo_bpm;
      s.metadata.tempo_bpm = Math.round(bpm * 10) / 10;
      // a tempo map keeps its shape: every bar scales with the new tempo
      s.roadmap.forEach((x) => x.bars.forEach((b) => { if (b.bpm) b.bpm = Math.round(b.bpm * (was ? bpm / was : 1) * 10) / 10; }));
      return done(s, 'Tempo ' + s.metadata.tempo_bpm + '.');
    },

    set_ending(song, { text }) {
      const s = copy(song);
      const words = RM().cueText(text);
      if (!words) return fail('Say how it ends: cold stop, fade, ritard …');
      // whatever ending the last bars name now is replaced, marked as one or not
      const last = s.roadmap[s.roadmap.length - 1];
      last.arrangement_cues = last.arrangement_cues.filter((c) =>
        !(RM().ENDING_CUE.test(c.instruction) && (c.is_ending || c.bar_offset === last.bars.length)));
      s.metadata.ending_type = words;
      return done(s, 'Ending: ' + words.toLowerCase() + '.');
    },

    set_count_off(song, { text }) {
      const s = copy(song);
      s.metadata.count_off_notes = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120) || null;
      return done(s, s.metadata.count_off_notes ? 'Count-off: ' + s.metadata.count_off_notes + '.' : 'Count-off removed.');
    },

    set_bars(song, { section_id, bars }) {
      const i = find(song, section_id);
      if (i < 0) return fail('That section isn’t in this version.');
      if (!whole(bars, 1, 256)) return fail('A section has 1 to 256 bars.');
      const s = copy(song);
      const sec = unrolled(s.roadmap[i]);
      const had = sec.bars.length;
      if (had === bars) return { song, note: sec.display_name + ' already has ' + barsWord(bars) + '.' };
      let lost = 0;
      if (bars < had) {
        sec.arrangement_cues = sec.arrangement_cues.filter((c) => c.bar_offset == null || c.is_ending || c.bar_offset <= bars || !++lost);
        sec.bars = sec.bars.slice(0, bars);
        sec.origin = sliceOrigin(sec.origin, 0, bars);
      } else for (let k = had; k < bars; k++) sec.bars.push(copy(sec.bars[k % had]));
      s.roadmap[i] = sec;
      return done(s, sec.display_name + ': ' + had + ' to ' + barsWord(bars) +
        (lost ? '; ' + lost + (lost === 1 ? ' cue was' : ' cues were') + ' in the bars cut' : '') + '.');
    },

    duplicate_section(song, { section_id, times }) {
      const i = find(song, section_id);
      const n = times == null ? 1 : times;
      if (i < 0) return fail('That section isn’t in this version.');
      if (!whole(n, 1, 16)) return fail('Repeat a section 1 to 16 times.');
      const s = copy(song);
      for (let k = 0; k < n; k++) {
        const c = copy(s.roadmap[i]);
        Object.assign(c, fresh(s, c, c.display_name.replace(/ \(again.*\)$/, '') + ' (again)'));
        s.roadmap.splice(i + 1 + k, 0, c);
      }
      return done(s, s.roadmap[i].display_name + (n === 1 ? ' repeated.' : ' repeated ' + n + ' times.'));
    },

    delete_section(song, { section_id }) {
      const i = find(song, section_id);
      if (i < 0) return fail('That section isn’t in this version.');
      if (song.roadmap.length === 1) return fail('A song needs at least one section.');
      const s = copy(song);
      const gone = s.roadmap.splice(i, 1)[0];
      return done(s, gone.display_name + ' removed.');
    },

    reorder_sections(song, { order }) {
      const ids = song.roadmap.map((s) => s.section_id);
      if (!Array.isArray(order) || order.length !== ids.length || new Set(order).size !== ids.length || !order.every((x) => ids.includes(x)))
        return fail('The new order must name every section once.');
      const s = copy(song);
      s.roadmap = order.map((id) => s.roadmap[find(s, id)]);
      return done(s, 'Sections reordered.');
    },

    move_section(song, { section_id, before, after }) {
      const ref = before || after;
      if (find(song, section_id) < 0 || find(song, ref) < 0 || section_id === ref) return fail('Say which section to move, and before or after which other one.');
      const order = song.roadmap.map((s) => s.section_id).filter((id) => id !== section_id);
      order.splice(order.indexOf(ref) + (before ? 0 : 1), 0, section_id);
      const r = ops.reorder_sections(song, { order });
      const name = (id) => song.roadmap[find(song, id)].display_name;
      return r.error ? r : { song: r.song, note: name(section_id) + ' moved ' + (before ? 'before ' : 'after ') + name(ref) + '.' };
    },

    split_section(song, { section_id, at_bar }) {
      const i = find(song, section_id);
      if (i < 0) return fail('That section isn’t in this version.');
      const s = copy(song);
      const a = unrolled(s.roadmap[i]);
      const n = a.bars.length;
      if (!whole(at_bar, 2, n)) return fail(n < 2 ? a.display_name + ' has one bar.' : 'Split ' + a.display_name + ' at a bar from 2 to ' + n + '.');
      const b = copy(a);
      Object.assign(b, fresh(s, b, a.display_name + ' (part 2)'));
      const cut = at_bar - 1;
      b.bars = a.bars.slice(cut);
      b.origin = sliceOrigin(a.origin, cut, n - cut);
      b.arrangement_cues = a.arrangement_cues.filter((c) => c.bar_offset > cut).map((c) => Object.assign({}, c, { bar_offset: c.bar_offset - cut }));
      Object.assign(b, { lyrics: [], lyrics_incipit: '', extra: [] });
      a.bars = a.bars.slice(0, cut);
      a.origin = sliceOrigin(a.origin, 0, cut);
      a.arrangement_cues = a.arrangement_cues.filter((c) => c.bar_offset == null || c.bar_offset <= cut);
      s.roadmap.splice(i, 1, a, b);
      return done(s, a.display_name + ' split into ' + barsWord(cut) + ' and ' + barsWord(n - cut) + '.');
    },

    merge_sections(song, { first, second }) {
      const i = find(song, first);
      if (i < 0 || find(song, second) !== i + 1) return fail('Only two sections next to each other can be joined.');
      const s = copy(song);
      const a = unrolled(s.roadmap[i]);
      const b = unrolled(s.roadmap[i + 1]);
      const n = a.bars.length;
      // an extended section has more bars than its origin: keep the count honest by joining only what follows on
      const covered = a.origin.reduce((sum, o) => sum + o.bars, 0) === n;
      a.origin = covered ? joinOrigin(a.origin.concat(b.origin)) : a.origin;
      a.arrangement_cues = a.arrangement_cues.concat(b.arrangement_cues.map((c) => Object.assign({}, c, { bar_offset: (c.bar_offset || 1) + n })));
      a.bars = a.bars.concat(b.bars);
      a.lyrics = a.lyrics.concat(b.lyrics);
      a.lyrics_incipit = a.lyrics_incipit || b.lyrics_incipit;
      a.tab = a.tab.concat(b.tab);
      a.extra = a.extra.concat(b.extra);
      s.roadmap.splice(i, 2, a);
      return done(s, a.display_name + ' and ' + b.display_name + ' joined.');
    },

    insert_cue(song, { section_id, bar_offset, cue_type, text }) {
      const i = find(song, section_id);
      if (i < 0) return fail('That section isn’t in this version.');
      const words = RM().cueText(text);
      if (!words) return fail('Type what should happen.');
      const s = copy(song);
      let sec = s.roadmap[i];
      if (bar_offset != null) {
        if (!whole(bar_offset, 1, sec.bar_count)) return fail(sec.display_name + ' has bars 1 to ' + sec.bar_count + '.');
        // a cue on one playing of a repeat: write the repeat out, so it isn't played both times
        if (sec.bars.length !== sec.bar_count) s.roadmap[i] = sec = unrolled(sec);
      }
      const type = ['STOP', 'HIT', 'SOLO', 'INSTRUMENTATION', 'TRANSITION'].includes(cue_type) ? cue_type : RM().cueType(words);
      sec.arrangement_cues.push({ bar_offset: bar_offset == null ? null : bar_offset, cue_type: type, instruction: words });
      return done(s, words + ' in ' + sec.display_name + (bar_offset ? ', bar ' + bar_offset : '') + '.');
    },

    remove_cue(song, { section_id, index }) {
      const i = find(song, section_id);
      const s = copy(song);
      const cue = i >= 0 && s.roadmap[i].arrangement_cues[index];
      if (!cue) return fail('That cue is already gone.');
      s.roadmap[i].arrangement_cues.splice(index, 1);
      if (cue.is_ending) s.metadata.ending_type = null;
      return done(s, cue.instruction + ' removed.');
    },

    /** A section the master doesn't have. A solo is played over the chords of the section it follows; anything
        else gets no chords (N.C.) until someone writes them. */
    add_section(song, { name, bars, before, after, cue }) {
      const ref = before || after;
      const at = ref ? find(song, ref) : song.roadmap.length - 1;
      if (at < 0) return fail('Say where the new section goes.');
      if (!whole(bars, 1, 256)) return fail('A section has 1 to 256 bars.');
      const label = String(name || '').replace(/["|{}\n]+/g, ' ').trim().slice(0, 40);
      if (!label) return fail('Give the new section a name.');
      const s = copy(song);
      const kind = RM().kindOf(label);
      const pos = before ? at : at + 1;
      const near = unrolled(s.roadmap[Math.max(0, pos - 1)]);
      const solo = kind && kind.type === 'SOLO_INSTRUMENTAL';
      const list = Array.from({ length: bars }, (_, k) => {
        const from = near.bars[k % near.bars.length];
        const b = { chords: solo ? from.chords : 'N.C.', left: 'single', right: 'single', ending: null, meter: from.meter };
        return from.bpm ? Object.assign(b, { bpm: from.bpm }) : b;
      });
      const sec = {
        section_id: (kind ? kind.prefix : 'S') + '1', section_type: kind ? kind.type : null, display_name: label, marker: '-',
        bar_count: bars, bar_count_confidence: 'HIGH', chord_progression_summary: '', dynamic_level: kind && kind.type === 'BREAKDOWN' ? 'DROP' : null,
        arrangement_cues: cue ? [{ bar_offset: 1, cue_type: RM().cueType(cue), instruction: RM().cueText(cue) }] : [],
        lyrics_incipit: '', lyrics: [], bars: list, tab: [], extra: [], dots: false, origin: [],
      };
      Object.assign(sec, fresh(s, sec, label));
      s.roadmap.splice(pos, 0, sec);
      return done(s, sec.display_name + ' added, ' + barsWord(bars) + (solo ? ', over the chords of ' + near.display_name : '') + '.');
    },
  };

  function run(song, commands) {
    let now = song;
    const notes = [];
    for (const c of commands) {
      if (!c || !Object.prototype.hasOwnProperty.call(ops, c.op)) return fail('Unknown change: ' + (c && c.op));
      const r = ops[c.op](now, c);
      if (r.error) return r;
      now = r.song;
      notes.push(r.note);
    }
    return { song: now, notes };
  }

  // ── JSON Patch (RFC 6902) ─────────────────────────────────────────────────

  function equal(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && equal(a[k], b[k]));
  }

  const esc = (k) => String(k).replace(/~/g, '~0').replace(/\//g, '~1');

  function diffObject(a, b, path, out) {
    new Set(Object.keys(a).concat(Object.keys(b))).forEach((k) => {
      const p = path + '/' + esc(k);
      if (!(k in b) || b[k] === undefined) { if (a[k] !== undefined) out.push({ op: 'remove', path: p }); }
      else if (!(k in a) || a[k] === undefined) out.push({ op: 'add', path: p, value: copy(b[k]) });
      else if (!equal(a[k], b[k])) out.push({ op: 'replace', path: p, value: copy(b[k]) });
    });
  }

  /** The patch that turns song `a` into song `b`: sections are matched by id, and each step tests that id first. */
  function diff(a, b) {
    const out = [];
    diffObject(a.metadata, b.metadata, '/metadata', out);
    diffObject(a.chart, b.chart, '/chart', out);
    const now = a.roadmap.slice();
    const keep = new Set(b.roadmap.map((s) => s.section_id));
    const guard = (i) => out.push({ op: 'test', path: '/roadmap/' + i + '/section_id', value: now[i].section_id });
    for (let i = now.length - 1; i >= 0; i--) {
      if (keep.has(now[i].section_id)) continue;
      guard(i);
      out.push({ op: 'remove', path: '/roadmap/' + i });
      now.splice(i, 1);
    }
    b.roadmap.forEach((s, j) => {
      const k = now.findIndex((x) => x.section_id === s.section_id);
      if (k < 0) {
        out.push({ op: 'add', path: '/roadmap/' + j, value: copy(s) });
        now.splice(j, 0, s);
        return;
      }
      if (k !== j) {
        guard(k);
        out.push({ op: 'move', from: '/roadmap/' + k, path: '/roadmap/' + j });
        now.splice(j, 0, now.splice(k, 1)[0]);
      }
      if (equal(now[j], s)) return;
      guard(j);
      diffObject(now[j], s, '/roadmap/' + j, out);
    });
    return out;
  }

  function pointer(path) {
    if (path === '') return [];
    if (typeof path !== 'string' || path[0] !== '/') throw new Error('bad path ' + path);
    return path.slice(1).split('/').map((k) => {
      const key = k.replace(/~1/g, '/').replace(/~0/g, '~');
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new Error('bad path ' + path);
      return key;
    });
  }

  function holder(doc, keys) {
    let at = doc;
    for (const k of keys.slice(0, -1)) {
      if (at == null || typeof at !== 'object' || !Object.prototype.hasOwnProperty.call(at, k)) throw new Error('nothing at /' + keys.join('/'));
      at = at[k];
    }
    if (at == null || typeof at !== 'object') throw new Error('nothing at /' + keys.join('/'));
    return at;
  }

  function index(list, key, max) {
    if (!/^(0|[1-9]\d*)$/.test(key) || +key > max) throw new Error('no item ' + key);
    return +key;
  }

  function get(doc, path) {
    const keys = pointer(path);
    if (!keys.length) return doc;
    const at = holder(doc, keys);
    const k = keys[keys.length - 1];
    if (Array.isArray(at)) return at[index(at, k, at.length - 1)];
    if (!Object.prototype.hasOwnProperty.call(at, k)) throw new Error('nothing at ' + path);
    return at[k];
  }

  function add(doc, path, value) {
    const keys = pointer(path);
    if (!keys.length) return value;
    const at = holder(doc, keys);
    const k = keys[keys.length - 1];
    if (Array.isArray(at)) at.splice(k === '-' ? at.length : index(at, k, at.length), 0, value);
    else at[k] = value;
    return doc;
  }

  function remove(doc, path) {
    const keys = pointer(path);
    if (!keys.length) throw new Error('can’t remove everything');
    get(doc, path);
    const at = holder(doc, keys);
    const k = keys[keys.length - 1];
    if (Array.isArray(at)) at.splice(+k, 1);
    else delete at[k];
  }

  /** → { doc } or { error }. The input is never changed, and a patch that fails anywhere changes nothing. */
  function applyPatch(input, patch) {
    let doc = copy(input);
    try {
      if (!Array.isArray(patch)) throw new Error('a patch is a list');
      patch.forEach((p) => {
        if (p.op === 'test') { if (!equal(get(doc, p.path), p.value)) throw new Error('expected ' + JSON.stringify(p.value) + ' at ' + p.path); }
        else if (p.op === 'add') doc = add(doc, p.path, copy(p.value));
        else if (p.op === 'replace') {
          get(doc, p.path);
          const keys = pointer(p.path);
          if (keys.length) holder(doc, keys)[keys[keys.length - 1]] = copy(p.value);
          else doc = copy(p.value);
        } else if (p.op === 'remove') remove(doc, p.path);
        else if (p.op === 'copy') doc = add(doc, p.path, copy(get(doc, p.from)));
        else if (p.op === 'move') {
          if ((p.path + '/').startsWith(p.from + '/') && p.path !== p.from) throw new Error('can’t move into itself');
          const v = get(doc, p.from);
          remove(doc, p.from);
          doc = add(doc, p.path, v);
        } else throw new Error('unknown step ' + p.op);
      });
      return { doc };
    } catch (e) {
      return fail(e.message);
    }
  }

  // ── Undo and redo ─────────────────────────────────────────────────────────

  function history(song, limit) {
    const max = limit || 100;
    let past = [];
    let next = [];
    let now = song;
    return {
      get song() { return now; },
      get canUndo() { return past.length > 0; },
      get canRedo() { return next.length > 0; },
      push(changed) {
        if (changed === now) return;
        past = past.concat([now]).slice(-max);
        next = [];
        now = changed;
      },
      undo() { if (past.length) { next.push(now); now = past.pop(); } return now; },
      redo() { if (next.length) { past.push(now); now = next.pop(); } return now; },
    };
  }

  // ── Versions ──────────────────────────────────────────────────────────────

  /** What a version keeps: the patch, and its own chart for the day the patch no longer fits. */
  /** Each section's id and a short sum of its chords and first words: enough to see that an id has moved to other music. */
  function formOf(master) {
    return master.roadmap.map((s) => {
      let h = 5381;
      for (const c of chordList(s) + '|' + (s.lyrics_incipit || '')) h = (h * 33 + c.codePointAt(0)) >>> 0;
      return { id: s.section_id, sum: h.toString(36) };
    });
  }

  /** Ids count sections by kind, so taking out the first Verse makes the second one V1. True when that may have happened. */
  function idsMoved(was, now) {
    if (was.map((s) => s.id).join() !== now.map((s) => s.id).join()) return true;
    return now.some((s, i) => s.sum !== was[i].sum && was.some((x) => x.id !== s.id && x.sum === s.sum));
  }

  function makeVersion(master, song, info) {
    return {
      song_id: info.id, parent_song_id: info.parent_id, is_master: false,
      gig_label: String(info.label || '').trim().slice(0, 80) || 'Gig version',
      client_event_id: info.client_event_id || null, last_modified: info.now,
      patch: diff(master, song), master_form: formOf(master), chart: RM().write(song),
    };
  }

  /** The version as a song. `conflict` = the master has changed so much that the patch can't be placed: the
      chart saved with the version is shown, so what the band agreed for the gig is never lost. */
  function resolveVersion(master, version) {
    const moved = version.patch.length && version.master_form && idsMoved(version.master_form, formOf(master));
    const r = moved ? { error: 'sections moved' } : applyPatch(master, version.patch);
    if (!r.error) return { song: RM().recount(r.doc), conflict: null };
    const song = RM().read(version.chart);
    const byName = {};
    master.roadmap.forEach((s) => (byName[s.display_name] = s));
    song.roadmap.forEach((s) => {
      const m = byName[s.display_name.replace(/ \(again.*\)$/, '')];
      s.origin = m ? [{ id: m.section_id, from: 0, bars: Math.min(m.bar_count, s.bar_count) }] : [];
    });
    return { song, conflict: 'The master chart has changed since this version was saved. This is the version as it was saved.' };
  }

  // ── What differs from the master ──────────────────────────────────────────

  /** Longest run of `list` (positions in the master) that is still in order: the rest were moved. */
  function inOrder(list) {
    const best = list.map(() => 1);
    const prev = list.map(() => -1);
    let end = 0;
    list.forEach((v, i) => {
      for (let j = 0; j < i; j++) if (list[j] < v && best[j] + 1 > best[i]) { best[i] = best[j] + 1; prev[i] = j; }
      if (best[i] > best[end]) end = i;
    });
    const keep = new Set();
    for (let i = list.length ? end : -1; i >= 0; i = prev[i]) keep.add(i);
    return keep;
  }

  const chordList = (s) => {
    let last = '';
    return RM().playedBars(s.bars).map((b) => (last = /^%+\d*$/.test(b.chords) ? last : b.chords)).join('|');
  };
  const cueList = (s) => s.arrangement_cues.map((c) => (c.bar_offset || 0) + c.instruction).sort().join('|');

  /** In a section of another length only a cue the master doesn't have at all is news. */
  const newCues = (m, s) => s.arrangement_cues.some((c) => !m.arrangement_cues.some((x) => x.instruction === c.instruction));

  function compare(master, song) {
    const step = (song.metadata.transposed || 0) - (master.metadata.transposed || 0);
    // Splitting or joining sections renames the form without changing what is played: the recording still fits.
    const plays = joinOrigin([].concat(...song.roadmap.map((s) => (s.origin || []).map((o) => Object.assign({}, o)))));
    const whole = master.roadmap.map((s) => ({ id: s.section_id, from: 0, bars: s.bar_count }));
    const bars = (x) => x.roadmap.reduce((n, s) => n + s.bar_count, 0);
    const same = equal(plays, whole) && bars(song) === bars(master);
    const base = step ? ops.transpose(master, { semitones: step }).song : master;
    const at = {};
    base.roadmap.forEach((s, i) => (at[s.section_id] = i));
    const badges = {};
    const known = song.roadmap.filter((s) => s.section_id in at);
    const kept = inOrder(known.map((s) => at[s.section_id]));
    let form = false;
    song.roadmap.forEach((s) => {
      const say = [];
      if (!(s.section_id in at)) {
        const from = s.origin && s.origin[0] && master.roadmap.find((m) => m.section_id === s.origin[0].id);
        if (!same) say.push(from ? 'EXTRA ' + from.display_name.toUpperCase() : 'ADDED ' + s.bar_count + (s.bar_count === 1 ? ' BAR' : ' BARS'));
        form = true;
      } else {
        const m = base.roadmap[at[s.section_id]];
        if (m.bar_count !== s.bar_count && !same) {
          say.push((s.bar_count < m.bar_count ? 'CUT FROM ' : 'EXTENDED FROM ') + m.bar_count + ' TO ' + s.bar_count + (s.bar_count === 1 ? ' BAR' : ' BARS'));
          form = true;
        } else if (m.bar_count === s.bar_count && chordList(m) !== chordList(s)) say.push('NEW CHORDS');
        if (!kept.has(known.indexOf(s))) {
          say.push('MOVED');
          form = true;
        }
        if (m.bar_count === s.bar_count ? cueList(m) !== cueList(s) : !same && newCues(m, s)) say.push('NEW CUES');
      }
      if (say.length) badges[s.section_id] = say.join(' · ');
    });
    const here = new Set(song.roadmap.map((s) => s.section_id));
    const removed = master.roadmap.filter((s) => !here.has(s.section_id)).map((s) => s.display_name);
    if (same) removed.length = 0;
    return { badges, removed, form_modified: !same && (form || removed.length > 0), key_moved: step, tempo_changed: master.metadata.tempo_bpm !== song.metadata.tempo_bpm };
  }

  root.Arrangement = { ops, run, diff, applyPatch, equal, history, makeVersion, resolveVersion, formOf, compare, unrolled, sliceOrigin };
})(typeof window !== 'undefined' ? window : globalThis);
