/* =========================================================
   arrangeCommands.js — "Make Verse 2 8 bars, add a 4-bar drum breakdown before Chorus 3" → the changes in
   arrangement.js (window.ArrangeCommands). Tests: tests/arrangeCommands.test.mjs. docs/ROAD-MAP.md.

     parse(text, song) → { commands } or { error, unread }
     askClaude({ text, song, apiKey, model, fetch, signal }) → the same, for wording parse can't read

   The grammar comes first: it is instant, free, works offline and gives the same answer every time. It either
   reads the whole request or changes nothing. Claude is asked only when the player taps for it, with their own
   key; it picks from the same commands, by section id, and never writes the chart or a patch itself, so
   every rule in arrangement.js still holds.

   Section names mean the song as it is when the request is typed: "delete Verse 2 and jump from Chorus 1 to
   Bridge" is read before anything moves.
========================================================= */
(function (root) {
  'use strict';

  const ORD = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5, last: -1, final: -1 };
  const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, sixteen: 16,
    twenty: 20, 'twenty-four': 24, 'thirty-two': 32 };
  const SHORT = { v: 'verse', vs: 'verse', ch: 'chorus', chor: 'chorus', cho: 'chorus', br: 'bridge', pc: 'pre-chorus', int: 'intro', out: 'outro' };
  const KIND_WORDS = /^(pre ?chorus|post ?chorus|chorus|hook|refrain|verse|bridge|middle (8|eight)|solo|instrumental|interlude|break ?down|break|intro|outro|coda|tag|vamp|segue)$/;
  const NUMBER = '(\\d+|' + Object.keys(NUM).join('|') + ')';
  const toNum = (s) => (/^\d+$/.test(s) ? +s : NUM[String(s).toLowerCase()]);

  const norm = (s) => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9#]+/g, ' ').trim();

  /** "verse 2", "the 2nd verse", "last chorus", "V2", "guitar solo", "bridge" → a section, or why not. */
  function section(text, song) {
    const t = norm(text).replace(/^(the|that|our|this)\s+/, '').replace(/\s+section$/, '');
    if (!t) return { error: 'Which section?' };
    const list = song.roadmap;
    const exact = list.filter((s) => norm(s.display_name) === t);
    if (exact.length) return { s: exact[0] };
    const byId = list.find((s) => s.section_id.toLowerCase() === t.replace(/\s/g, ''));
    if (byId) return { s: byId };
    let words = t.split(' ');
    let which = 0;
    if (ORD[words[0]]) which = ORD[words.shift()];
    const tail = words[words.length - 1].match(/^([a-z]*)(\d+)$/);
    if (tail) {
      words.pop();
      if (tail[1]) words.push(tail[1]);
      which = +tail[2];
    } else if (words.length > 1 && NUM[words[words.length - 1]] > 0 && words[words.length - 1].length > 1) which = NUM[words.pop()];
    const name = words.map((w) => SHORT[w] || w).join(' ');
    if (!name) return { error: 'I can’t find “' + text.trim() + '” in this song.' };
    const kind = root.RoadMap.kindOf(name);
    const same = list.filter((s) => {
      const n = norm(s.display_name).replace(/ (again|part)\b.*$/, '').replace(/ \d+$/, '');
      return n === name || n.split(' ').join('') === name.split(' ').join('');
    });
    // "the solo" for "Guitar Solo": the bare kind, when the exact name isn't there. Anything more in the words
    // ("everything but the chorus") is not a section's name.
    const bare = kind && KIND_WORDS.test(name);
    const pool = same.length ? same : bare ? list.filter((s) => s.section_type === kind.type) : [];
    if (!pool.length) return { error: 'I can’t find “' + text.trim() + '” in this song.' };
    if (which > 0) {
      const named = pool.find((s) => new RegExp('\\b' + which + '$').test(norm(s.display_name)));
      if (named || pool[which - 1]) return { s: named || pool[which - 1] };
      return { error: 'There is no “' + text.trim() + '”: this song has ' + pool.map((s) => s.display_name).join(', ') + '.' };
    }
    if (which < 0) return { s: pool[pool.length - 1] };
    if (pool.length > 1) return { error: '“' + text.trim() + '” could be ' + pool.map((s) => s.display_name).join(' or ') + '.' };
    return { s: pool[0] };
  }

  /** "Verse 2 and the guitar solo, and Intro" → sections. One name that itself holds "and" is tried whole first. */
  function sections(text, song) {
    const all = norm(text).match(/^(?:all|both|every)(?: the| of the)? (.+)$/);
    if (all) {
      const name = [all[1], all[1].replace(/s$/, ''), all[1].replace(/es$/, '')].find((n) => KIND_WORDS.test(n));
      const kind = name && root.RoadMap.kindOf(name);
      const list = kind ? song.roadmap.filter((s) => s.section_type === kind.type) : [];
      if (list.length) return { list };
    }
    const one = section(text, song);
    if (one.s) return { list: [one.s] };
    const parts = text.split(/\s*(?:,|&|\band\b)\s*/i).filter(Boolean);
    if (parts.length < 2) return { error: one.error };
    const list = [];
    for (const p of parts) {
      const r = section(p, song);
      if (r.error) return r;
      list.push(r.s);
    }
    return { list };
  }

  const id = (s) => s.section_id;
  const title = (s) => s.trim().replace(/\s+/g, ' ').replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());

  // Each rule: [pattern, (match, song) → commands | { error }]. The first that fits the whole clause wins.
  const RULES = [
    [/^(?:jump|go|skip|cut)\s+(?:straight |right |directly )?from (.+?) (?:straight |right |directly )?(?:in)?to (?:the )?(.+)$/i, (m, song) => {
      const a = section(m[1], song);
      const b = section(m[2], song);
      if (a.error || b.error) return { error: a.error || b.error };
      const i = song.roadmap.indexOf(a.s);
      const j = song.roadmap.indexOf(b.s);
      if (j <= i) return { error: b.s.display_name + ' comes before ' + a.s.display_name + ': move it instead.' };
      return song.roadmap.slice(i + 1, j).map((s) => ({ op: 'delete_section', section_id: id(s) }));
    }],
    [new RegExp('^(?:add|insert|put|drop in|throw in)\\s+(?:in )?(?:a |an )?' + NUMBER + '[\\s-]*bars?\\s+(?:of )?(.+?)\\s+(before|after|between)\\s+(.+)$', 'i'), addSection],
    [new RegExp('^(?:add|insert|put)\\s+(?:a |an )?(.+?)\\s+(?:of |for )?' + NUMBER + '[\\s-]*bars?\\s+(before|after|between)\\s+(.+)$', 'i'),
      (m, song) => addSection([m[0], m[2], m[1], m[3], m[4]], song)],
    [new RegExp('^(?:make|cut|shorten|extend|trim|set|stretch|reduce|lengthen|take)\\s+(.+?)\\s+(?:down |out |only |just |be |is )*(?:to |= ?)?' + NUMBER +
      '[\\s-]*bars?(?:\\s+(?:long|instead of|rather than|not|from)\\b.*)?$', 'i'), setBars],
    [new RegExp('^(.+?)\\s+(?:is |should be |to |= ?)' + NUMBER + '[\\s-]*bars?(?:\\s+(?:long|instead of|rather than|not)\\b.*)?$', 'i'), setBars],
    [/^(?:cut|halve|make|shorten)\s+(.+?)\s+(?:in |by )?half(?: as long)?$/i, (m, song) => each(m[1], song, (s) =>
      s.bar_count > 1 ? { op: 'set_bars', section_id: id(s), bars: Math.round(s.bar_count / 2) } : null)],
    [/^(?:double|make)\s+(?:the length of )?(.+?)(?:\s+twice as long| length)?$/i, (m, song) => /twice|length/i.test(m[0]) ? each(m[1], song, (s) =>
      ({ op: 'set_bars', section_id: id(s), bars: s.bar_count * 2 })) : /^double/i.test(m[0]) ? each(m[1], song, (s) => ({ op: 'duplicate_section', section_id: id(s) })) : null],
    [/^(fade out|end cold|cold (?:stop|end(?:ing)?)|big finish)(?: at the end)?$/i, (m) => ({ op: 'set_ending', text: /cold/i.test(m[1]) ? 'cold stop' : m[1] })],
    [/^(?:change |make |set )?(?:the )?end(?:ing)?\s+(?:to |is |be |with |on |as )*(?:a |an )?(.+)$/i, (m) => ({ op: 'set_ending', text: m[1] })],
    [new RegExp('^(?:transpose|move|shift|take|bring|put)?\\s*(?:it |the song |everything |the key )?(up|down)\\s+(?:by )?(?:a )?(half|whole|' +
      NUMBER.slice(1, -1) + ')(?:[\\s-]*(step|tone|semitone)s?)?$', 'i'), (m) => {
      const w = m[2].toLowerCase();
      const unit = (m[3] || '').toLowerCase();
      const n = w === 'half' ? 1 : w === 'whole' ? 2 : toNum(w) * (unit === 'step' || unit === 'tone' ? 2 : 1);
      return { op: 'transpose', semitones: /up/i.test(m[1]) ? n : -n };
    }],
    [/^(?:transpose|move|shift|change|put|set|play)\s*(?:it |the song |everything |the key )?(?:in|to|key)?\s*(?:the key of |key of )?([a-g](?:#|b| sharp| flat)?)\s*(m|min|minor|maj|major)?$/i, (m) =>
      ({ op: 'set_key', key: m[1][0].toUpperCase() + (/sharp|#/i.test(m[1]) ? '#' : / flat|b$/i.test(m[1].slice(1)) ? 'b' : '') + (/^m(in|inor)?$/i.test(m[2] || '') ? 'm' : '') })],
    [/^(?:set |change |make |take )?(?:the |it )?(?:tempo|bpm|speed)?\s*(?:to |at |= ?)?(\d{2,3}(?:\.\d+)?)\s*(bpm)?$/i, (m) =>
      /tempo|bpm|speed/i.test(m[0]) ? { op: 'set_tempo', bpm: +m[1] } : null],
    [new RegExp('^(?:move|put|place)\\s+(.+?)\\s+(before|after)\\s+(.+)$', 'i'), (m, song) => {
      const a = section(m[1], song);
      const b = section(m[3], song);
      if (a.error || b.error) return { error: a.error || b.error };
      return { op: 'move_section', section_id: id(a.s), [m[2].toLowerCase()]: id(b.s) };
    }],
    [new RegExp('^(?:repeat|duplicate|copy|play)\\s+(.+?)(?:\\s+(twice|once more|again|' + NUMBER.slice(1, -1) + ')(?:\\s+(?:more )?times?)?)?$', 'i'), (m, song) => {
      const w = (m[2] || '').toLowerCase();
      // "repeat chorus 3" names a section, it doesn't count to three
      const named = section(m[0].replace(/^\S+\s+/, ''), song);
      if (named.s) return { op: 'duplicate_section', section_id: id(named.s) };
      // "play it twice" is one more time; "repeat it 3 times" is three times in all
      const total = w === 'twice' ? 2 : toNum(w) && !/more/i.test(m[0]) ? toNum(w) : 0;
      const times = total ? total - 1 : toNum(w) || 1;
      return times < 1 ? null : each(m[1], song, (s) => ({ op: 'duplicate_section', section_id: id(s), times }));
    }],
    [new RegExp('^(?:split|divide)\\s+(.+?)\\s+(?:at|after)\\s+bar\\s+' + NUMBER + '$', 'i'), (m, song) => each(m[1], song, (s) =>
      ({ op: 'split_section', section_id: id(s), at_bar: toNum(m[2]) + (/ after /i.test(m[0]) ? 1 : 0) }))],
    [/^(?:merge|join|combine)\s+(.+?)\s+(?:and|with|&)\s+(.+)$/i, (m, song) => {
      const a = section(m[1], song);
      const b = section(m[2], song);
      return a.error || b.error ? { error: a.error || b.error } : { op: 'merge_sections', first: id(a.s), second: id(b.s) };
    }],
    [new RegExp('^(?:add|put|insert|give me)\\s+(?:a |an |the )?(.+)\\s+(?:in|on|at|to|into)\\s+(?:bar\\s+' + NUMBER + '\\s+of\\s+)?(?:the (?:start|top|beginning) of\\s+)?(.+?)(?:\\s+bar\\s+' + NUMBER + ')?$', 'i'),
      (m, song) => {
        const r = section(m[3], song);
        if (r.error) return r;
        const bar = m[2] || m[4] ? toNum(m[2] || m[4]) : /the (start|top|beginning) of/i.test(m[0]) ? 1 : null;
        return { op: 'insert_cue', section_id: id(r.s), bar_offset: bar, text: m[1] };
      }],
    [/^(?:delete|remove|drop|cut|skip|lose|omit|take out|leave out|no)\s+(.+?)(?:\s+(?:completely|entirely|altogether|out))?$/i, (m, song) =>
      each(m[1], song, (s) => ({ op: 'delete_section', section_id: id(s) }))],
  ];

  function each(text, song, make) {
    const r = sections(text, song);
    return r.error ? r : r.list.map(make).filter(Boolean);
  }

  function setBars(m, song) {
    return each(m[1], song, (s) => ({ op: 'set_bars', section_id: id(s), bars: toNum(m[2]) }));
  }

  function addSection(m, song) {
    const bars = toNum(m[1]);
    let ref = m[4];
    let where = m[3].toLowerCase();
    if (where === 'between') {
      ref = ref.split(/\s+and\s+/i).pop();
      where = 'before';
    }
    const r = section(ref, song);
    if (r.error) return r;
    const name = title(m[2]);
    const cmd = { op: 'add_section', name, bars, [where]: id(r.s) };
    if (/drum/i.test(name)) cmd.cue = 'drums only';
    else if (/bass/i.test(name) && /break/i.test(name)) cmd.cue = 'bass and drums only';
    else if (/solo/i.test(name)) cmd.cue = name;
    return cmd;
  }

  /** Where one instruction ends and the next begins: a separator followed by a word that starts one. */
  const VERB = '(?:make|cut|shorten|extend|trim|set|stretch|reduce|lengthen|halve|double|delete|remove|drop|skip|lose|omit|take|leave|add|insert|put|throw|jump|go|' +
    'move|shift|bring|transpose|change|repeat|duplicate|copy|play|split|divide|merge|join|combine|end|fade|cold|big finish|give me|tempo|no)';
  const BREAK = new RegExp('\\s*(?:[.;\\n]+\\s*(?:and |then |also )*|,?\\s+(?:and then|then|and also|and|also)\\s+(?=' + VERB + '\\b)|,\\s*(?:and |then |also )*(?=' + VERB + '\\b))', 'i');

  function clauses(text) {
    return String(text || '').replace(/(\d)\.(\d)/g, '$1\u0001$2').split(BREAK).map((s) => (s || '').replace(/\u0001/g, '.')
      .replace(/^(?:please|can you|could you|lets|let’s|let's|we need to|i want to|and|then|also)\s+/i, '').replace(/[\s,.!]+$/, '').trim()).filter(Boolean);
  }

  function parse(text, song) {
    const list = clauses(text);
    if (!list.length) return { error: 'Type what to change.', unread: [] };
    const out = [];
    for (const c of list) {
      let got = null;
      let why = null;
      for (const [re, make] of RULES) {
        const m = c.match(re);
        const r = m && make(m, song);
        if (!r) continue;
        if (r.error) { why = why || r.error; continue; }
        got = Array.isArray(r) ? r : [r];
        break;
      }
      if (!got) return { error: why || 'I can’t read “' + c + '”.', unread: [c] };
      out.push(...got);
    }
    // the same section named twice ("delete Verse 2 … jump from Chorus 1 to Bridge") goes once
    const seen = new Set();
    const commands = out.filter((c) => c.op !== 'delete_section' || (!seen.has(c.section_id) && seen.add(c.section_id)));
    return commands.length ? { commands } : { error: 'Nothing to change there.', unread: [] };
  }

  // ── Claude, for wording the grammar can't read ────────────────────────────

  /* The settings Chord Sheet Maker's Ask saves (its src/agent/aiSettings.ts): one key for both apps on this address. */
  const SETTINGS_KEY = 'csm:ai:v1';
  const MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];

  function readSettings(json) {
    try {
      const s = JSON.parse(json);
      if (!s || s.v !== 1 || keyProblem(s.apiKey)) return null;
      return { v: 1, apiKey: s.apiKey.trim(), model: MODELS.includes(s.model) ? s.model : MODELS[0] };
    } catch (_) {
      return null;
    }
  }

  function keyProblem(raw) {
    const key = String(raw || '').trim();
    if (!key) return 'Paste your Claude API key.';
    if (/\s/.test(key)) return 'A key has no spaces: copy it again from the Claude Console.';
    if (!key.startsWith('sk-ant-') || key.length < 24) return 'That isn’t a Claude API key: they start with sk-ant-.';
    return null;
  }

  const FIELDS = {
    transpose: ['semitones'], set_key: ['key'], set_tempo: ['bpm'], set_ending: ['text'], set_bars: ['section_id', 'bars'],
    duplicate_section: ['section_id', 'times'], delete_section: ['section_id'], move_section: ['section_id', 'before', 'after'],
    split_section: ['section_id', 'at_bar'], merge_sections: ['first', 'second'], insert_cue: ['section_id', 'bar_offset', 'cue_type', 'text'],
    add_section: ['name', 'bars', 'before', 'after', 'cue'],
  };
  const NUMERIC = ['semitones', 'bpm', 'bars', 'times', 'at_bar', 'bar_offset'];

  function schema() {
    const one = (op) => ({
      type: 'object', additionalProperties: false, required: ['op'].concat(FIELDS[op]),
      properties: FIELDS[op].reduce((p, f) => Object.assign(p, { [f]: { type: [NUMERIC.includes(f) ? (f === 'bpm' ? 'number' : 'integer') : 'string', 'null'] } }),
        { op: { type: 'string', enum: [op] } }),
    });
    return {
      type: 'object', additionalProperties: false, required: ['commands', 'problem'],
      properties: { commands: { type: 'array', items: { anyOf: Object.keys(FIELDS).map(one) } }, problem: { type: ['string', 'null'] } },
    };
  }

  const SYSTEM = 'You turn a bandleader’s request into changes to a song’s form. The song is given as JSON: its sections in played order, each with an id, ' +
    'a name and a bar count. Answer only with the commands.\n' +
    '- Name sections by their id, exactly as given. Commands run in order; ids do not change.\n' +
    '- set_bars keeps the first bars when it shortens and repeats the pattern when it lengthens. bar numbers count from 1.\n' +
    '- duplicate_section adds `times` more playings right after the section. add_section and move_section take either before or after, the other null.\n' +
    '- insert_cue is a note to the band (cue_type STOP, HIT, SOLO, INSTRUMENTATION or TRANSITION; bar_offset null for the whole section).\n' +
    '- set_ending is how the song stops. Unused fields are null.\n' +
    '- If part of the request can’t be done with these commands or it isn’t clear which section is meant, return no commands and say why in `problem`, in one short sentence.';

  /** The model's answer, checked as if a stranger wrote it. */
  function checkAnswer(json, song) {
    let a;
    try { a = JSON.parse(json); } catch (_) { return { error: 'Claude’s answer couldn’t be read. Try again.' }; }
    if (!a || !Array.isArray(a.commands)) return { error: 'Claude’s answer couldn’t be read. Try again.' };
    if (!a.commands.length) return { error: typeof a.problem === 'string' && a.problem ? a.problem.slice(0, 300) : 'Claude found nothing to change.' };
    const commands = [];
    for (const c of a.commands.slice(0, 60)) {
      if (!c || !Object.prototype.hasOwnProperty.call(FIELDS, c.op)) return { error: 'Claude asked for a change this app doesn’t have.' };
      const out = { op: c.op };
      for (const f of FIELDS[c.op]) {
        if (c[f] == null) continue;
        if (typeof c[f] !== (NUMERIC.includes(f) ? 'number' : 'string')) return { error: 'Claude’s answer couldn’t be read. Try again.' };
        out[f] = c[f];
      }
      commands.push(out);
    }
    const r = root.Arrangement.run(song, commands);
    return r.error ? { error: r.error } : { commands };
  }

  const HTTP = {
    401: 'That API key wasn’t accepted.', 402: 'Your Claude account is out of credit.', 403: 'This key isn’t allowed to use that model.',
    404: 'That model isn’t available to this key.', 429: 'Too many requests at once. Wait a moment and try again.',
  };

  /** One request. Only section names, bar counts, cues, key and tempo are sent: no lyrics, no recording. */
  async function askClaude(o) {
    const form = {
      title: o.song.metadata.title, key: o.song.metadata.key, tempo: o.song.metadata.tempo_bpm,
      sections: o.song.roadmap.map((s) => ({ id: s.section_id, name: s.display_name, bars: s.bar_count, cues: s.arrangement_cues.map((c) => c.instruction) })),
    };
    const model = MODELS.includes(o.model) ? o.model : MODELS[0];
    const fallback = !/haiku/.test(model);
    const headers = {
      'content-type': 'application/json', 'x-api-key': o.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true',
    };
    if (fallback) headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
    let res;
    try {
      res = await o.fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers, signal: o.signal,
        body: JSON.stringify(Object.assign({
          model, max_tokens: 16000, system: SYSTEM, output_config: { effort: 'low', format: { type: 'json_schema', schema: schema() } },
          messages: [{ role: 'user', content: 'Song:\n' + JSON.stringify(form) + '\n\nRequest:\n' + String(o.text).slice(0, 2000) }],
        }, fallback ? { fallbacks: 'default' } : null)),
      });
    } catch (e) {
      return { error: e && e.name === 'AbortError' ? 'Stopped.' : 'Couldn’t reach Claude. Check the connection.' };
    }
    if (!res.ok) return { error: HTTP[res.status] || (res.status >= 500 ? 'Claude is busy right now. Try again in a moment.' : 'Claude couldn’t take this request (' + res.status + ').') };
    let body;
    try { body = await res.json(); } catch (_) { return { error: 'Claude’s answer couldn’t be read. Try again.' }; }
    if (body.stop_reason !== 'end_turn') return { error: 'Claude couldn’t answer that. Try other words.' };
    const text = (body.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    return checkAnswer(text, o.song);
  }

  root.ArrangeCommands = { parse, clauses, section, askClaude, checkAnswer, schema, readSettings, keyProblem, SETTINGS_KEY, MODELS };
})(typeof window !== 'undefined' ? window : globalThis);
