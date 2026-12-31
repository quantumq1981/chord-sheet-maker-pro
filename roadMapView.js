/* =========================================================
   roadMapView.js — the Road Map on screen (window.RoadMapView). Browser glue only: every rule it applies is
   in roadMap.js, arrangement.js, arrangeCommands.js, mediaSync.js, roadMapStore.js and roadMapSheet.js.

     init(host) — host = { chart(), title(), hub(), fromText(), openChart(text, title, hub), toast(spec), download(blob, name) }
     open()     — the Road Map of the chart that is open
     openSong(o) — the Road Map of a Band Maverick Pro song, with or without a chart of it
     sync()     — the open chart is this song's form now (Save to Band Maverick Pro)
     openLink(hash) — a road map somebody shared

   Changing the master starts a new version by itself, and a version saves itself after every change:
   there is no way to overwrite the band's chart from here, and nothing to forget to save.

   A song's notes belong to Band Maverick Pro. They are read where they live each time the screen is drawn
   (vendor/band-notes.js puts them on their sections) and never kept here; the form goes the other way (ST.publish).
========================================================= */
(function (root) {
  'use strict';

  const doc = root.document;
  const $ = (id) => doc.getElementById(id);
  const RM = root.RoadMap, A = root.Arrangement, AC = root.ArrangeCommands, MS = root.MediaSync, ST = root.RoadMapStore, SH = root.RoadMapSheet, PL = root.RoadMapPlayers, FC = root.FamilyContract, BN = root.BandNotes;
  const TYPE_NAME = { LIVE_AUDIO: 'Live recording', STUDIO_REFERENCE: 'Studio reference', MIDI_ARRANGEMENT: 'MIDI', PLAY_ALONG_VIDEO: 'Video' };
  const TIMING = { auto: 'Section times found by listening.', estimate: 'Section times are estimated.', midi: 'Section times from the file’s bar lines.', hand: 'Section times set by you.' };
  const NEW = 'New version';

  let host = null;
  let files = null;
  let S = null; // { record, master, version, hist, shared, diff, times, media, player, loop, at, edit, timing, stop }

  // ── Small helpers ─────────────────────────────────────────────────────────

  function el(tag, props, ...kids) {
    const n = doc.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k === 'on') Object.entries(v).forEach(([e, fn]) => n.addEventListener(e, fn));
      else if (k === 'icon') n.innerHTML = root.Icons.svg(v, 18);
      else if (k in n && typeof v !== 'string') n[k] = v;
      else n.setAttribute(k, v === true ? '' : v);
    });
    n.append(...kids.filter((x) => x != null && x !== false));
    return n;
  }
  const btn = (label, on, props) => el('button', Object.assign({ type: 'button', class: 'rmBtn', on: { click: on } }, props), label);
  const iconBtn = (icon, label, on, props) => el('button', Object.assign({ type: 'button', class: 'rmBtn rmIcon', icon, 'aria-label': label, title: label, on: { click: on } }, props));

  /** One line for the player, with an action when there is one. Toasts sit under an open dialog. */
  function say(text, action) {
    const box = $('rmStatus');
    box.replaceChildren(text || '');
    if (action) box.append(' ', btn(action.label, action.fn, { class: 'rmBtn rmLink' }));
  }

  const song = () => S.hist.song;

  const keep = (record) => ST.save(root.localStorage, ST.put(ST.load(root.localStorage), record)) && ST.publish(root.localStorage, record);

  function persist() {
    if (S.shared) return;
    S.record.updated = new Date().toISOString();
    if (!keep(S.record)) say('This browser didn’t keep the change: its storage is full or off. Share the link or the file to keep it.');
  }

  function refresh() {
    S.diff = A.compare(S.master, song());
    S.media = S.record.media.find((m) => m.is_default) || null;
    S.times = S.media ? MS.forVersion(S.media.times, S.master, song()) : {};
    S.band = bandOf(S.record);
    S.notes = S.band && BN.placeNotes(S.band.read.ideas, song().roadmap.map((s) => ({ name: s.display_name, type: s.section_type })));
  }

  /** The song as Band Maverick Pro has it now: { card, read }. A shared link carries its own; null when there is neither. */
  function bandOf(record) {
    let card = null;
    try { card = record.hub ? FC.readHubSong(root.localStorage.getItem(FC.hubSongsKey(record.hub.bandId)), record.hub.songId) : null; } catch (_) { /* storage off */ }
    card = card || record.band || null;
    return card ? { card, read: BN.readNotes(card.notes, { key: card.key }) } : null;
  }

  // ── Opening ───────────────────────────────────────────────────────────────

  /** Leave the song that is open: its player, removed files, and a version nobody named or changed. */
  function leave() {
    stopPlayer();
    (S.drops || []).forEach((fn) => fn());
    const v = S.version;
    if (v && !v.patch.length && v.gig_label.startsWith(NEW)) {
      S.record.versions = S.record.versions.filter((x) => x !== v);
      persist();
    }
    S = null;
  }

  function start(record, versionId, shared, gig) {
    const master = RM.read(record.master, { source: record.source });
    if (!master.roadmap.length) return false;
    if (S) leave(); // a link opened while another song is playing here
    S = { record, master, version: null, hist: A.history(master), shared: !!shared, gig: gig || null, player: null, loop: null, at: '', edit: false, timing: false, stop: null };
    const dialog = $('roadMapDialog');
    dialog.classList.remove('rmBlank');
    $('rmStart').replaceChildren();
    if (!dialog.open) dialog.showModal();
    say('');
    pick(versionId || null);
    loadPlayer();
    return true;
  }

  /** The record of a chart: the song's own when it has one. Its recordings' section times follow the music. */
  function recordOf(text, title, hub) {
    const songs = ST.load(root.localStorage);
    const known = hub ? ST.forSong(songs, hub, title) : ST.forTitle(songs, title);
    const record = known || { song_id: ST.newId(), title, master: text, source: host.fromText() ? 'text' : null, hub: null, media: [], versions: [], updated: null };
    const changed = !known || record.master !== text || (hub && !record.hub);
    if (known && record.master !== text) {
      if (record.media.length) {
        const was = RM.read(record.master, { source: record.source });
        const now = RM.read(text, { source: record.source });
        record.media.forEach((m) => (m.times = MS.carry(m.times, was, now)));
      }
      if (record.source !== 'text') record.source = null; // it was a form in words; now it is a chart
      record.master = text;
    }
    if (hub) Object.assign(record, { hub, title });
    return { record, changed };
  }

  function open(gig) {
    const text = host.chart();
    if (!String(text || '').trim()) { host.toast({ text: 'Open or write a chart first.' }); return; }
    const songs = ST.load(root.localStorage);
    const title = host.title() || 'Untitled';
    const own = ST.versionOf(songs, title);
    if (own) {
      start(own.record, own.version.song_id);
      const asSaved = RM.write(RM.read(own.version.chart)).replace(/^Title:.*\n/m, '');
      if (RM.write(RM.read(text)).replace(/^Title:.*\n/m, '') !== asSaved) say('The open chart has changes of its own. This is the version as it was saved here.');
      return;
    }
    const { record, changed } = recordOf(text, title, host.hub());
    if (!start(record, null, false, gig && gig.set ? gig : null)) { host.toast({ text: 'This chart has no bars yet.' }); return; }
    if (record.hub ? changed : changed && record.updated) persist();
  }

  /** Save to Band Maverick Pro sends the chart; its form goes too, so the two never tell different stories. */
  function sync() {
    const text = host.chart();
    const title = host.title();
    const hub = host.hub();
    if (!hub || !title || ST.versionOf(ST.load(root.localStorage), title)) return;
    const { record } = recordOf(text, title, hub);
    if (!ST.songForm(record)) return;
    record.updated = new Date().toISOString();
    keep(record);
  }

  /** What the notes say the form is, as a chart; '' when they don't. The key and tempo are the song's own. */
  function fromNotes(o, form) {
    const f = form || (bandOf({ hub: o.hub }) || { read: {} }).read.form;
    return f ? BN.formChart({ title: o.title, artist: o.artist, key: o.key, bpm: o.bpm, style: o.style }, f) : '';
  }

  /**
   * o = { hub, title, artist, key, bpm, style, gig }: a song opened from Band Maverick Pro that has no chart to send, or has a
   * Road Map here already. The open chart is left alone. False when a chart sent along should be used instead.
   */
  function openSong(o, hasChart) {
    const record = ST.forSong(ST.load(root.localStorage), o.hub, o.title);
    if (!record && hasChart) return false;
    if (!record) { startForm(o); return true; }
    const untouched = record.source === 'notes' && !record.versions.length && !record.media.length;
    const now = untouched ? fromNotes(o) : '';
    if (now) record.master = now; // nothing was built on it yet, so it follows the notes
    Object.assign(record, { hub: o.hub, title: o.title });
    const version = o.gig && record.versions.some((v) => v.song_id === o.gig.version) ? o.gig.version : null;
    if (!start(record, version, false, o.gig)) return false;
    persist();
    if (hasChart && o.chart && RM.write(RM.read(o.chart)) !== RM.write(S.master))
      say('The chart attached to this song in Band Maverick Pro is a different one.', { label: 'Use that one', fn: () => { $('roadMapDialog').close(); host.openChart(o.chart, o.title, o.hub); open(o.gig); } });
    return true;
  }

  /** No chart yet: the form out of the notes, or the one somebody types. */
  function startForm(o) {
    const band = bandOf({ hub: o.hub });
    const form = band && band.read.form;
    const make = (chart, source) => {
      const record = { song_id: ST.newId(), title: o.title, master: chart, source, hub: o.hub, media: [], versions: [], updated: null };
      if (start(record, null, false, o.gig)) persist();
    };
    if (form) {
      make(fromNotes(o, form), 'notes');
      say('This form comes from the band’s notes' + (form.of ? ', which only give it for “' + form.of + '”' : '') + '.' +
        (form.sections.some((s) => s.guess && s.chords) ? ' The chords are the usual ones for it, not written anywhere.' : ''), { label: 'Type another', fn: () => askForm(o, make) });
      return;
    }
    askForm(o, make);
  }

  function askForm(o, make) {
    if (S) {
      // the form from the notes was only an offer: typing one takes its place
      const old = S.record;
      leave();
      ST.save(root.localStorage, ST.load(root.localStorage).filter((r) => r.song_id !== old.song_id));
      ST.unpublish(root.localStorage, old);
    }
    const dialog = $('roadMapDialog');
    const input = el('input', { type: 'text', class: 'rmField rmGrow', id: 'rmForm', maxlength: '600', enterkeyhint: 'go', autocomplete: 'off', placeholder: 'Intro 4, Verse 16, Chorus 8 x2, Solo 16, Outro 4', 'aria-label': 'The form: each section and its bars' });
    const go = (e) => {
      e.preventDefault();
      const form = BN.readForm(input.value);
      if (!form) { input.setCustomValidity('Name the sections in order, with their bars: Verse 16, Chorus 8.'); input.reportValidity(); return; }
      make(fromNotes(o, form), 'typed');
    };
    input.addEventListener('input', () => input.setCustomValidity(''));
    const band = bandOf({ hub: o.hub });
    const ideas = band ? band.read.ideas : [];
    dialog.classList.add('rmBlank');
    $('rmTitle').textContent = o.title;
    $('rmStatus').replaceChildren();
    $('rmStart').replaceChildren(
      el('p', {}, 'This song has no chart, and its notes don’t spell out the form. Type it once: the notes go on their sections, and Band Maverick Pro shows it.'),
      el('form', { class: 'rmRow', on: { submit: go } }, input, el('button', { class: 'rmBtn rmMain', type: 'submit' }, 'Make the Road Map')),
      ideas.length ? el('div', { class: 'rmWhole' }, el('h3', {}, 'The band’s notes'), noteList(ideas)) : '');
    if (!dialog.open) dialog.showModal();
    input.focus();
  }

  async function openLink(hash) {
    const got = await ST.decodeLink(hash);
    if (!got) { host.toast({ text: 'That road map link is damaged or incomplete.' }); return; }
    if (start(got.record, got.show, true)) say('Shared with you. Nothing of yours has changed.', { label: 'Keep it', fn: keepShared });
  }

  function keepShared() {
    const songs = ST.load(root.localStorage);
    const mine = ST.forTitle(songs, S.record.title);
    if (mine && mine.song_id !== S.record.song_id) S.record.title += ' (shared)';
    S.shared = false;
    persist();
    host.openChart(S.record.master, S.record.title, null);
    render();
    say('Kept. The chart is open under Chart: Save it in Library to keep it with your songs.');
  }

  function pick(id) {
    const v = S.record.versions.find((x) => x.song_id === id) || null;
    S.version = v;
    const r = v ? A.resolveVersion(S.master, v) : { song: S.master, conflict: null };
    S.hist = A.history(r.song);
    S.conflict = r.conflict;
    setLoop(null);
    refresh();
    render();
  }

  // ── Changing ──────────────────────────────────────────────────────────────

  function change(result) {
    if (result.error) { say(result.error); return false; }
    if (result.song === song()) { say((result.notes || [result.note]).join(' ')); return true; }
    const fresh = !S.version;
    if (fresh) {
      const stem = (S.gig && S.gig.label) || NEW;
      let label = stem;
      for (let i = 2; S.record.versions.some((v) => v.gig_label === label); i++) label = stem + ' ' + i;
      S.version = { song_id: ST.newId(), gig_label: label };
    }
    S.hist.push(result.song);
    store();
    say((result.notes || [result.note]).join(' ') + (fresh ? ' Your master chart is unchanged: this is “' + S.version.gig_label + '”.' : ''), { label: 'Undo', fn: undo });
    return true;
  }

  /** The version as it is now, into the record. */
  function store() {
    const v = A.makeVersion(S.master, song(), {
      id: S.version.song_id, parent_id: S.record.song_id, label: S.version.gig_label, client_event_id: S.version.client_event_id, now: new Date().toISOString(),
    });
    const i = S.record.versions.findIndex((x) => x.song_id === v.song_id);
    if (i < 0) S.record.versions.push(v);
    else S.record.versions[i] = v;
    S.version = v;
    S.conflict = null;
    persist();
    refresh();
    // a loop follows its section; a section that is gone or has no time ends it
    if (S.loop) setLoop(S.times[S.loop] && S.times[S.loop].end_sec != null ? S.loop : null);
    render();
  }

  function undo() { if (S.hist.canUndo) { S.hist.undo(); store(); say('Undone.'); } }
  function redo() { if (S.hist.canRedo) { S.hist.redo(); store(); say('Redone.'); } }
  const op = (name, args) => change(A.ops[name](song(), args));

  function removeVersion() {
    const v = S.version;
    const i = S.record.versions.indexOf(v);
    S.record.versions.splice(i, 1);
    persist();
    pick(null);
    say('“' + v.gig_label + '” deleted.', { label: 'Undo', fn: () => { S.record.versions.splice(i, 0, v); persist(); pick(v.song_id); say('Back again.'); } });
  }

  async function command(text) {
    const words = String(text || '').trim();
    if (!words) return;
    const read = AC.parse(words, song());
    if (read.commands) {
      if (change(A.run(song(), read.commands))) $('rmCommand').value = '';
      return;
    }
    say(read.error + ' Nothing was changed.', { label: 'Ask Claude', fn: () => ask(words) });
  }

  async function ask(words) {
    let settings = null;
    try { settings = AC.readSettings(root.localStorage.getItem(AC.SETTINGS_KEY)); } catch (_) { /* storage off */ }
    if (!settings) { askKey(words); return; }
    const stop = new root.AbortController();
    const from = song();
    say('Claude is reading it…', { label: 'Stop', fn: () => stop.abort() });
    const r = await AC.askClaude({ text: words, song: from, apiKey: settings.apiKey, model: settings.model, fetch: root.fetch.bind(root), signal: stop.signal });
    if (!S || !$('roadMapDialog').open) return;
    if (r.error) { say(r.error + ' Nothing was changed.'); return; }
    if (song() !== from) { say('The song changed while Claude was reading, so nothing was applied. Ask again.'); return; }
    if (change(A.run(from, r.commands))) $('rmCommand').value = '';
  }

  /** The key is the player's own, kept on this device, and shared with Chord Sheet Maker's Ask. */
  function askKey(words) {
    const input = el('input', { type: 'password', class: 'rmField', placeholder: 'sk-ant-…', 'aria-label': 'Claude API key', autocomplete: 'off' });
    const save = () => {
      const problem = AC.keyProblem(input.value);
      if (problem) { input.setCustomValidity(problem); input.reportValidity(); return; }
      try { root.localStorage.setItem(AC.SETTINGS_KEY, JSON.stringify({ v: 1, apiKey: input.value.trim(), model: AC.MODELS[0] })); } catch (_) { say('This browser doesn’t keep settings.'); return; }
      ask(words);
    };
    input.addEventListener('input', () => input.setCustomValidity(''));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    $('rmStatus').replaceChildren('Asking Claude needs your own API key. It stays on this device; Claude gets the section names, bar counts, cues, title, key and tempo. ', input, btn('Save and ask', save));
    input.focus();
  }

  /** ⌘K / Ctrl K here: a cue, typed or picked, on a section and a bar. */
  function cueBox(sectionId) {
    const list = song().roadmap;
    const pickSection = el('select', { class: 'rmField', 'aria-label': 'Section' }, ...list.map((s) => el('option', { value: s.section_id }, s.display_name)));
    pickSection.value = sectionId || S.at || list[0].section_id;
    const bar = el('input', { type: 'number', min: '1', class: 'rmField rmNum', placeholder: 'all', 'aria-label': 'Bar (empty for the whole section)', inputmode: 'numeric' });
    const text = el('input', { type: 'text', class: 'rmField', placeholder: 'Hard stop on 4', 'aria-label': 'Cue', maxlength: '80', enterkeyhint: 'done' });
    const add = (words) => {
      if (op('insert_cue', { section_id: pickSection.value, bar_offset: bar.value ? parseInt(bar.value, 10) : null, text: words || text.value })) box.close();
      else { box.close(); }
    };
    const box = $('rmCueBox');
    box.replaceChildren(
      el('form', { method: 'dialog', on: { submit: (e) => { e.preventDefault(); add(); } } },
        el('h3', {}, 'Add a cue'),
        el('div', { class: 'rmRow' }, el('label', {}, 'Section', pickSection), el('label', {}, 'Bar', bar)),
        el('label', {}, 'What happens', text),
        el('div', { class: 'rmRow' }, ...['Hard stop on 4', 'Drums and bass only', 'Sax solo', 'Build', 'Segue to '].map((t) =>
          btn(t.trim(), () => { if (t.endsWith(' ')) { text.value = t; text.focus(); } else add(t); }))),
        el('div', { class: 'rmRow' }, el('button', { class: 'rmBtn rmMain', type: 'submit' }, 'Add cue'), btn('Cancel', () => box.close()))));
    box.showModal();
    text.focus();
  }

  // ── Playing ───────────────────────────────────────────────────────────────

  function stopPlayer() {
    root.cancelAnimationFrame(S.raf);
    S.token = {}; // anything still loading is no longer wanted
    if (S.player) S.player.close();
    S.player = null;
    S.loop = null;
    $('rmVideo').replaceChildren();
  }

  async function loadPlayer() {
    stopPlayer();
    const m = S.media;
    renderDock();
    if (!m) return;
    const token = S.token;
    try {
      let p;
      if (m.type === 'PLAY_ALONG_VIDEO') {
        const v = MS.videoFrom(m.url);
        const frame = el('iframe', { src: MS.videoSrc(v, root.location.origin), title: m.label, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', referrerpolicy: 'strict-origin-when-cross-origin' });
        $('rmVideo').replaceChildren(frame);
        p = PL.videoPlayer(frame, v);
        p.onError(() => say('This video can’t be played here. Its owner may not allow it outside ' + (v.provider === 'youtube' ? 'YouTube' : 'Vimeo') + '.'));
      } else {
        const bytes = await files.get(m.media_id).catch(() => null);
        if (token !== S.token) return;
        if (!bytes) { S.missing = m.media_id; renderDock(); return; }
        p = m.type === 'MIDI_ARRANGEMENT' ? PL.midiPlayer(PL.midiClock(root.MidiImport.parseMidi(bytes))) : await root.AudioCapture.createFilePlayer(bytes);
        if (token !== S.token) { p.close(); return; }
      }
      S.player = p;
      S.missing = null;
      p.onEnded(() => { S.at = ''; renderDock(); mark(); });
      renderDock();
    } catch (e) {
      if (token === S.token) say('“' + m.label + '” can’t be played: ' + (e.message || e));
    }
  }

  function frameLoop() {
    root.cancelAnimationFrame(S.raf);
    const step = () => {
      if (!S || !S.player) return;
      const t = S.player.currentTime();
      $('rmClock').textContent = RM.clock(t) + (S.player.duration || S.player.durationSec ? ' / ' + RM.clock(S.player.duration || S.player.durationSec) : '');
      const at = S.loop || MS.sectionAt(S.times, song(), t, S.at);
      if (at !== S.at) { S.at = at; mark(); }
      const on = S.player.isPlaying();
      if (on !== S.shown) { S.shown = on; dockPlay(); }
      S.raf = root.requestAnimationFrame(step);
    };
    step();
  }

  async function playFrom(id) {
    const t = S.times[id];
    if (!S.media) { say('Add a recording, a MIDI file or a video, and a tap on a section plays it from there.'); return; }
    if (!S.player) { say(S.missing ? 'That recording isn’t on this device.' : 'Still loading…'); return; }
    if (!t || t.start_sec == null) {
      const s = song().roadmap.find((x) => x.section_id === id);
      say(s.origin && s.origin.length ? s.display_name + ' has no start time yet. Play the recording, tap Set times (under Recordings and times), then Starts here the moment it begins.' : s.display_name + ' was added in this version, so it isn’t in the recording.');
      return;
    }
    if (S.loop && S.loop !== id) await setLoop(null);
    S.at = id;
    try {
      await S.player.seek(t.start_sec);
      await S.player.play();
    } catch (e) { say('Playback was blocked: ' + (e.message || e)); }
    mark();
  }

  async function setLoop(id) {
    S.loop = id;
    if (S.player) {
      const t = id && S.times[id];
      await S.player.setLoop(t ? t.start_sec : null, t ? t.end_sec : null);
    }
    mark();
  }

  async function toggleLoop(id) {
    if (S.loop === id) { await setLoop(null); say('Loop off.'); return; }
    const t = S.times[id];
    if (!t || t.start_sec == null || t.end_sec == null) { playFrom(id); return; }
    if (!S.player) { playFrom(id); return; }
    await setLoop(id);
    await playFrom(id);
    say('Looping ' + song().roadmap.find((s) => s.section_id === id).display_name + '.');
  }

  /** "Starts here": times belong to the master, whichever version is on screen. */
  function setTime(s) {
    const o = s.origin && s.origin[0];
    if (!o || o.from || !S.player) return;
    const sec = S.player.currentTime();
    const blank = !Object.values(S.media.times).some((t) => t.start_sec != null);
    let base = S.media.times;
    if (blank && S.master.roadmap[0].section_id === o.id) base = MS.fromTempo(S.master, sec) || base; // the first start places the rest by the chart's tempo
    S.media.times = MS.setStart(base, S.master, o.id, sec);
    S.media.timing = blank && base !== S.media.times && Object.values(base).some((t) => t.start_sec != null) ? 'estimate' : 'hand';
    persist();
    refresh();
    render();
    say(s.display_name + ' starts at ' + RM.clock(sec) + '.' + (S.media.timing === 'estimate' ? ' The others are placed by the chart’s tempo.' : ''));
  }

  // ── Recordings ────────────────────────────────────────────────────────────

  function addMedia(asset, bytes) {
    S.record.media.forEach((m) => (m.is_default = false));
    S.record.media.push(Object.assign({ media_id: ST.newId(), label: 'Recording', url: null, file: null, is_default: true, times: {}, timing: null }, asset));
    persist();
    refresh();
    render();
    if (bytes) loadPlayer();
  }

  /** The master as it is played, written as a chart, and each section's chords: what the aligner listens for. */
  function forListening() {
    const played = Object.assign({}, S.master, { roadmap: S.master.roadmap.map((s) => A.unrolled(s)) });
    const text = RM.write(played);
    let last = '';
    const chords = root.parseHybridChartFromCSMPN(text).sections.map((s) => [].concat(...s.bars.map((b) => {
      const list = root.AudioCapture.chartChordList(b);
      const [num, den] = String(b.timeSig || '4/4').split('/').map(Number);
      return list.map((c) => ({ name: (last = /^%/.test(c) ? last : c), len: (num * 4) / den / list.length }));
    })));
    return { text, chords };
  }

  async function addFile(file) {
    const here = S;
    say('Reading ' + file.name + '…');
    const id = ST.newId();
    const label = file.name.replace(/\.[^.]+$/, '');
    try {
      const bytes = await file.arrayBuffer();
      const head = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength));
      let asset;
      let note;
      if (String.fromCharCode(...head) === 'MThd') {
        const clock = PL.midiClock(root.MidiImport.parseMidi(bytes));
        if (!clock.tracks.length) throw new Error('it has no notes besides drums');
        const bars = S.master.roadmap.reduce((n, s) => n + s.bar_count, 0);
        asset = { type: 'MIDI_ARRANGEMENT', times: MS.fromDownbeats(S.master, clock.downbeats, clock.duration), timing: 'midi' };
        note = clock.downbeats.length === bars ? '' : ' The file has ' + clock.downbeats.length + ' bars and the chart ' + bars + ': check where sections start.';
      } else {
        const pcm = await root.AudioCapture.decodeToPcm(bytes);
        if (S !== here) return;
        say('Listening for the sections…');
        await new Promise((r) => setTimeout(r, 30)); // let the line above be drawn: the next step holds the page
        const chart = forListening();
        const heard = await root.AudioCapture.alignReference(pcm, chart.text, {}).catch(() => null);
        const found = heard && heard.useDtw && MS.fromSegments(S.master, heard.dtw, chart.chords, pcm.durationSec);
        asset = { type: 'LIVE_AUDIO', times: found || MS.fromLength(S.master, pcm.durationSec) || {}, timing: found ? 'auto' : 'estimate' };
        note = found ? '' : ' The chords weren’t clear enough to follow, so section times are a guess from the chart.';
      }
      if (S !== here) return;
      let kept = true;
      try { await files.put(id, bytes); } catch (_) { kept = false; }
      if (S !== here) return;
      if (!kept) { say('There is no room on this device to keep “' + file.name + '”.'); return; }
      addMedia(Object.assign(asset, { media_id: id, label, file: file.name }), true);
      say('“' + label + '” added.' + note);
    } catch (e) {
      if (S !== here) return;
      say(e && e.decodeFailed ? root.AudioCapture.decodeFailureMessage(file.name, 'The Road Map') : 'Couldn’t read ' + file.name + ': ' + (e.message || e));
    }
  }

  function addVideo() {
    const input = el('input', { type: 'url', class: 'rmField', placeholder: 'https://youtu.be/…', 'aria-label': 'YouTube or Vimeo link' });
    const add = () => {
      const v = MS.videoFrom(input.value);
      if (!v) { input.setCustomValidity('Paste a link to a YouTube or Vimeo video.'); input.reportValidity(); return; }
      addMedia({ type: 'PLAY_ALONG_VIDEO', label: v.provider === 'youtube' ? 'YouTube video' : 'Vimeo video', url: MS.videoPage(v) }, true);
      S.timing = true;
      render();
      say('Video added. Play it, and tap Starts here on the first section when the song begins.');
    };
    input.addEventListener('input', () => input.setCustomValidity(''));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    $('rmStatus').replaceChildren(input, btn('Add video', add));
    input.focus();
  }

  function removeMedia() {
    const m = S.media;
    const i = S.record.media.indexOf(m);
    const here = S;
    S.record.media.splice(i, 1);
    if (S.record.media.length) S.record.media[0].is_default = true;
    persist();
    refresh();
    render();
    loadPlayer();
    // the file goes when the Road Map closes: until then Undo has it
    const drop = () => { if (m.file) files.remove(m.media_id).catch(() => {}); };
    (S.drops = S.drops || []).push(drop);
    say('“' + m.label + '” removed.', { label: 'Undo', fn: () => {
      if (S !== here) return;
      S.drops.splice(S.drops.indexOf(drop), 1);
      S.record.media.forEach((x) => (x.is_default = false));
      m.is_default = true;
      S.record.media.splice(i, 0, m);
      persist();
      refresh();
      render();
      loadPlayer();
      say('Back again.');
    } });
  }

  // ── Out ───────────────────────────────────────────────────────────────────

  const label = () => (S.version ? S.version.gig_label : '');
  const fullTitle = () => (S.version ? ST.versionTitle(S.record.title, label()) : S.record.title);

  function print() {
    const w = root.open('', '_blank');
    if (!w) { say('The print page was blocked. Allow pop-ups for this site and try again.'); return; }
    w.document.write(SH.toHtml(song(), { label: label(), diff: S.diff, notes: S.notes, button: true }));
    w.document.close();
    w.focus();
    setTimeout(() => { try { w.print(); } catch (_) { /* its own button prints */ } }, 250);
  }

  async function copy(text, done) {
    try { await root.navigator.clipboard.writeText(text); say(done); } catch (_) {
      const area = el('textarea', { class: 'rmField', readonly: true, 'aria-label': 'Copy this' });
      area.value = text;
      $('rmStatus').replaceChildren('Copy this: ', area);
      area.select();
    }
  }

  async function shareLink() {
    const url = await ST.encodeLink(S.record, root.location.origin + root.location.pathname, S.version && S.version.song_id, S.band && { key: S.band.card.key, notes: S.band.card.notes });
    const local = S.record.media.filter((m) => m.type !== 'PLAY_ALONG_VIDEO').length;
    const note = (local ? ' Recordings and MIDI files stay on this device; videos travel with the link.' : '') + (url.length > 8000 ? ' It is a long link: some message apps may cut it.' : '');
    if (root.navigator.share && root.matchMedia('(pointer: coarse)').matches) {
      try { await root.navigator.share({ title: fullTitle(), url }); say('Sent.' + note); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    copy(url, 'Link copied: the chart' + (S.version ? ' and this version' : ', its versions') + ' and section times are inside it' + (S.notes && S.band.read.ideas.length ? ', with the band’s notes.' : '.') + note);
  }

  function exportJson() {
    const data = ST.songObject(S.record, song(), { version: S.version, master: S.master, diff: S.diff });
    host.download(new root.Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), root.safeFilename(fullTitle()) + '.roadmap.json');
    say('Road map file saved.');
  }

  function openInChart() {
    const s = song();
    const text = S.version ? RM.write(Object.assign({}, s, { metadata: Object.assign({}, s.metadata, { title: fullTitle() }) })) : /notes|typed/.test(S.record.source) ? RM.write(S.master) : S.record.master;
    const title = fullTitle();
    const hub = S.record.hub;
    $('roadMapDialog').close();
    host.openChart(text, title, hub);
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  function render() {
    renderHead();
    renderList();
    renderDock();
  }

  function renderHead() {
    const s = song();
    const m = s.metadata;
    $('rmTitle').textContent = S.record.title;
    $('rmFacts').textContent = [m.key && 'Key ' + m.key, m.tempo_bpm ? m.tempo_bpm + ' BPM' : 'No tempo', m.time_signature,
      m.estimated_duration_sec ? 'about ' + RM.clock(m.estimated_duration_sec) : null, m.ending_type && 'Ending: ' + m.ending_type.toLowerCase()].filter(Boolean).join(' · ');
    const g = S.gig;
    $('rmGig').textContent = !g ? '' : [[g.set && 'Set ' + g.set, g.position && 'song ' + g.position].filter(Boolean).join(', '), g.previous && 'after ' + g.previous, g.next && 'then ' + g.next].filter(Boolean).join(' · ');
    const pickV = $('rmVersion');
    pickV.replaceChildren(el('option', { value: '' }, 'Master chart'), ...S.record.versions.map((v) => el('option', { value: v.song_id }, v.gig_label)));
    pickV.value = S.version ? S.version.song_id : '';
    const name = $('rmName');
    name.hidden = !S.version || !(S.edit || S.version.gig_label.startsWith(NEW)); // a new version asks for its name
    if (S.version && doc.activeElement !== name) name.value = S.version.gig_label;
    $('rmDelete').hidden = !S.version;
    $('rmUndo').disabled = !S.hist.canUndo;
    $('rmRedo').disabled = !S.hist.canRedo;
    $('rmEdit').setAttribute('aria-pressed', String(S.edit));
    $('rmMacros').hidden = !S.edit;
    const count = $('rmCountOff');
    if (doc.activeElement !== count) count.value = m.count_off_notes || '';

    const warn = $('rmWarn');
    const d = S.diff;
    const lines = [];
    if (S.conflict) lines.push(S.conflict);
    if (d.removed.length) lines.push('Left out: ' + d.removed.join(', ') + '.');
    if (S.media && d.form_modified) lines.push('The recording follows the master form. This version doesn’t: watch the marked sections.');
    if (S.media && d.key_moved) lines.push('The recording is in ' + (S.master.metadata.key || 'the master’s key') + '; this version is in ' + (m.key || 'another key') + '.');
    if (S.media && d.tempo_changed) lines.push('The recording keeps its own tempo.');
    // the song's own key and tempo are Band Maverick Pro's to change: say so, change nothing
    if (S.band && S.record.hub) BN.disagreements(S.band.card, S.band.read, { key: S.master.metadata.key, bpm: S.master.metadata.tempo_bpm }).forEach((x) => lines.push(x.text));
    warn.hidden = !lines.length;
    warn.replaceChildren(...lines.map((t) => el('p', {}, t)));
    // what the chart didn't say belongs to the master, not to one gig
    const notes = $('rmReview');
    notes.hidden = !!S.version || !S.master.review.length;
    notes.replaceChildren(el('summary', {}, S.master.review.length + (S.master.review.length === 1 ? ' thing to check' : ' things to check')),
      el('ul', {}, ...S.master.review.map((r) => el('li', {}, r.message))));
  }

  function sectionRow(s, i) {
    const t = S.times[s.section_id];
    const list = song().roadmap;
    const c = SH.chordRows(s);
    const badge = S.diff.badges[s.section_id];
    const guess = s.bar_count_confidence;
    const main = el('button', { type: 'button', class: 'rmPlay', on: { click: () => playFrom(s.section_id) }, 'aria-label': 'Play from ' + s.display_name },
      el('span', { class: 'rmName' }, s.display_name),
      el('span', { class: 'rmBars' + (guess === 'HIGH' ? '' : ' rmGuess'), title: guess === 'HIGH' ? null : guess === 'LOW' ? 'A guess: check it' : 'Likely, not written in the chart' }, s.bar_count + (s.bar_count === 1 ? ' bar' : ' bars') + (guess === 'HIGH' ? '' : guess === 'LOW' ? ' ??' : ' ?')),
      el('span', { class: 'rmTime' }, t && t.start_sec != null ? RM.clock(t.start_sec) : ''));
    const loop = iconBtn('loop', 'Loop ' + s.display_name, () => toggleLoop(s.section_id), { class: 'rmBtn rmIcon rmLoop', 'aria-pressed': 'false' });
    const grid = el('div', { class: 'rmChords' }, ...c.rows.map((r) => el('div', { class: 'rmChordRow' }, ...r.map((b) => el('span', { class: (b.open ? 'open ' : '') + (b.close ? 'close' : '') }, b.text)))),
      c.times > 1 ? el('span', { class: 'rmTimes' }, '×' + c.times) : null);
    const cues = s.arrangement_cues.map((q, k) => el('span', { class: 'rmCue' }, (q.bar_offset ? 'Bar ' + q.bar_offset + ': ' : '') + q.instruction,
      S.edit ? iconBtn('close', 'Remove ' + q.instruction, () => op('remove_cue', { section_id: s.section_id, index: k }), { class: 'rmCueX' }) : null));
    const id = s.section_id;
    const step = 4;
    const tools = S.edit ? el('div', { class: 'rmTools', role: 'group', 'aria-label': 'Change ' + s.display_name },
      btn('−' + step, () => op('set_bars', { section_id: id, bars: s.bar_count - step }), { disabled: s.bar_count <= step, 'aria-label': 'Four bars shorter' }),
      btn('+' + step, () => op('set_bars', { section_id: id, bars: s.bar_count + step }), { 'aria-label': 'Four bars longer' }),
      btn('Repeat', () => op('duplicate_section', { section_id: id })),
      btn('Split', () => op('split_section', { section_id: id, at_bar: Math.floor(s.bar_count / 2) + 1 }), { disabled: s.bar_count < 2, title: 'In the middle; “split ' + s.display_name + ' at bar 5” splits anywhere' }),
      btn('Join next', () => op('merge_sections', { first: id, second: list[i + 1].section_id }), { disabled: i === list.length - 1 }),
      btn('Cue', () => cueBox(id)),
      iconBtn('up', 'Move ' + s.display_name + ' up', () => op('move_section', { section_id: id, before: list[i - 1].section_id }), { disabled: i === 0 }),
      iconBtn('down', 'Move ' + s.display_name + ' down', () => op('move_section', { section_id: id, after: list[i + 1].section_id }), { disabled: i === list.length - 1 }),
      iconBtn('trash', 'Delete ' + s.display_name, () => op('delete_section', { section_id: id }), { disabled: list.length === 1 })) : null;
    const o = s.origin && s.origin[0];
    return el('li', { class: 'rmSection', 'data-id': id },
      el('div', { class: 'rmTop' }, main, S.timing && S.media && o && !o.from ? btn('Starts here', () => setTime(s), { class: 'rmBtn rmHere' }) : null, S.media ? loop : null),
      badge ? el('span', { class: 'rmBadge' }, badge) : null,
      s.dynamic_level ? el('span', { class: 'rmDyn' }, s.dynamic_level.toLowerCase()) : null,
      s.lyrics_incipit ? el('p', { class: 'rmWords' }, '“' + s.lyrics_incipit + '…”') : null,
      grid, cues.length ? el('div', { class: 'rmCues' }, ...cues) : null, S.notes && S.notes.sections[i].length ? noteList(S.notes.sections[i], s.display_name) : null, tools);
  }

  const noteList = (ideas, on) => el('ul', { class: 'rmNotes' }, ...ideas.map((n) => el('li', {}, BN.ideaText(n, on))));

  /** The notes that aren't about one section. Closed on a phone when they would push the song off the screen. */
  function wholeNotes() {
    const list = S.notes ? S.notes.whole : [];
    if (!list.length) return [];
    const long = list.length > 4 && root.matchMedia('(max-width: 999px)').matches;
    return [el('li', { class: 'rmWhole' }, el('details', { open: S.openNotes == null ? !long : S.openNotes, on: { toggle: (e) => { if (S) S.openNotes = e.target.open; } } },
      el('summary', {}, 'Whole song: ' + list.length + (list.length === 1 ? ' note' : ' notes')), noteList(list)))];
  }

  function renderList() {
    const box = $('rmList');
    // the button that was tapped is redrawn: keep the keyboard where it was
    const held = doc.activeElement && box.contains(doc.activeElement) && doc.activeElement.closest('.rmSection') ? doc.activeElement : null;
    const key = held && [held.closest('.rmSection').dataset.id, held.getAttribute('aria-label') || held.textContent];
    box.replaceChildren(...wholeNotes(), ...song().roadmap.map(sectionRow));
    if (key) {
      const row = box.querySelector('[data-id="' + key[0] + '"]');
      const again = row && Array.from(row.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') || b.textContent) === key[1] && !b.disabled);
      (again || $('rmEdit')).focus({ preventScroll: true });
    }
    mark();
  }

  /** What is sounding and what loops, without redrawing the list. */
  function mark() {
    $('rmList').querySelectorAll('.rmSection').forEach((row) => {
      const now = !!S.at && row.dataset.id === S.at;
      const was = row.classList.contains('rmNow');
      row.classList.toggle('rmNow', now);
      if (now) row.setAttribute('aria-current', 'true');
      else row.removeAttribute('aria-current');
      if (now && !was && S.player && S.player.isPlaying()) row.scrollIntoView({ block: 'nearest' });
      const loop = row.querySelector('.rmLoop');
      if (loop) loop.setAttribute('aria-pressed', String(row.dataset.id === S.loop));
    });
  }

  function dockPlay() {
    const b = $('rmPlayBtn');
    if (!b) return;
    const on = !!S.player && S.player.isPlaying();
    b.innerHTML = root.Icons.svg(on ? 'pause' : 'play', 18);
    b.setAttribute('aria-label', on ? 'Pause' : 'Play');
  }

  function renderDock() {
    const dock = $('rmDock');
    const m = S.media;
    const pickFile = btn('Add recording or MIDI', () => { $('rmFile').value = ''; $('rmFile').click(); });
    const link = btn('Add video link', addVideo);
    if (S.shared) { pickFile.hidden = true; link.hidden = true; }
    if (!m) {
      dock.replaceChildren(el('p', { class: 'rmHint' }, S.shared ? 'No video came with this road map.' : 'Add a recording and tap any section to hear it from there, or loop it.'), el('div', { class: 'rmRow' }, pickFile, link));
      return;
    }
    const choose = el('select', { class: 'rmField', 'aria-label': 'Recording', on: { change: () => {
      S.record.media.forEach((x) => (x.is_default = x.media_id === choose.value));
      persist();
      refresh();
      render();
      loadPlayer();
    } } }, ...S.record.media.map((x) => el('option', { value: x.media_id }, x.label + ' (' + TYPE_NAME[x.type].toLowerCase() + ')')));
    choose.value = m.media_id;
    const ready = !!S.player;
    const play = el('button', { type: 'button', class: 'rmBtn rmTransport', id: 'rmPlayBtn', disabled: !ready, on: { click: async () => {
      if (S.player.isPlaying()) S.player.pause();
      else try { await S.player.play(); } catch (e) { say('Playback was blocked: ' + (e.message || e)); }
      dockPlay();
    } } });
    const kind = /AUDIO|STUDIO/.test(m.type) ? btn(m.type === 'LIVE_AUDIO' ? 'Mark as studio reference' : 'Mark as live recording', () => {
      m.type = m.type === 'LIVE_AUDIO' ? 'STUDIO_REFERENCE' : 'LIVE_AUDIO';
      persist();
      renderDock();
    }) : null;
    const tracks = ready && S.player.tracks ? el('div', { class: 'rmTracks', role: 'group', 'aria-label': 'Parts' }, ...S.player.tracks.map((t, i) =>
      el('span', { class: 'rmTrack' }, el('span', {}, t.name),
        ...['mute', 'solo'].map((w) => btn(w === 'mute' ? 'Mute' : 'Solo', (e) => { S.player.setTrack(i, { [w]: !t[w] }); e.currentTarget.setAttribute('aria-pressed', String(t[w])); }, { 'aria-pressed': String(t[w]), 'aria-label': (w === 'mute' ? 'Mute ' : 'Solo ') + t.name }))))) : null;
    dock.replaceChildren(
      el('div', { class: 'rmRow' }, play, el('span', { id: 'rmClock', class: 'rmClock' }, '0:00'), choose),
      el('p', { class: 'rmHint' }, S.missing === m.media_id ? 'This recording isn’t on this device: add it again here to play it.' : (TIMING[m.timing] || 'No section times yet: tap Set times.') +
        (m.type === 'MIDI_ARRANGEMENT' ? ' Drum parts aren’t played.' : '')),
      tracks || '', el('details', { class: 'rmMore', open: S.timing }, el('summary', {}, 'Recordings and times'), el('div', { class: 'rmRow' },
        btn('Set times', () => { S.timing = !S.timing; render(); if (S.timing) say('Play, and tap Starts here on a section the moment it begins.'); }, { 'aria-pressed': String(S.timing) }), pickFile, link, kind, btn('Remove this one', removeMedia))));
    dockPlay();
    if (ready) frameLoop();
  }

  // ── Wiring ────────────────────────────────────────────────────────────────

  function init(h) {
    host = h;
    files = ST.openFiles();
    const dialog = $('roadMapDialog');
    const on = (id, type, fn) => $(id).addEventListener(type, fn);
    on('rmClose', 'click', () => dialog.close());
    dialog.addEventListener('close', () => {
      if (S) leave();
    });
    on('rmVersion', 'change', (e) => { pick(e.target.value || null); say(''); });
    on('rmName', 'change', (e) => {
      const name = e.target.value.trim().slice(0, 80);
      if (!name || S.record.versions.some((v) => v !== S.version && v.gig_label.toLowerCase() === name.toLowerCase())) {
        e.target.value = S.version.gig_label;
        say(name ? 'Another version already has that name.' : 'A version needs a name.');
        return;
      }
      S.version.gig_label = name;
      persist();
      renderHead();
      say('Saved as “' + name + '”.');
    });
    on('rmDelete', 'click', removeVersion);
    on('rmUndo', 'click', undo);
    on('rmRedo', 'click', redo);
    on('rmEdit', 'click', () => { S.edit = !S.edit; render(); });
    on('rmDown', 'click', () => op('transpose', { semitones: -1 }));
    on('rmUp', 'click', () => op('transpose', { semitones: 1 }));
    on('rmAddCue', 'click', () => cueBox());
    on('rmCountOff', 'change', (e) => op('set_count_off', { text: e.target.value }));
    on('rmAsk', 'submit', (e) => { e.preventDefault(); command($('rmCommand').value); });
    on('rmPrint', 'click', print);
    on('rmLink', 'click', shareLink);
    on('rmJson', 'click', exportJson);
    on('rmText', 'click', () => copy(SH.toMarkdown(song(), { label: label(), diff: S.diff, notes: S.notes }), 'Road map copied as text.'));
    on('rmOpenChart', 'click', openInChart);
    on('rmFile', 'change', (e) => { const f = e.target.files && e.target.files[0]; if (f) addFile(f); });
    // the notes were edited in Band Maverick Pro, in another tab
    root.addEventListener('storage', (e) => {
      if (S && S.record.hub && e.key === FC.hubSongsKey(S.record.hub.bandId)) { refresh(); renderHead(); renderList(); }
    });
    dialog.addEventListener('keydown', (e) => {
      if (!S) return;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      const cmd = (e.metaKey || e.ctrlKey) && !e.altKey;
      const k = e.key.toLowerCase();
      if (cmd && k === 'k') {
        e.preventDefault();
        e.stopPropagation(); // the page's own ⌘K opens Tools, under this dialog
        if (!$('rmCueBox').open) cueBox();
      } else if (cmd && k === 'z' && !typing) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    });
  }

  root.RoadMapView = { init, open, openSong, openLink, sync };
})(window);
