/* =========================================================
   roadMapStore.js — what a Road Map keeps between visits, and the link that shares one (window.RoadMapStore).
   The rules are pure and unit-tested in tests/roadMapStore.test.mjs; openFiles() is the only browser part.

     localStorage 'csmp_roadmaps_v1' = { v: 1, songs: [record] }     in Backup, with the songs and setlists
       record = { song_id, title, master (chart text), source, hub, media: [asset], versions: [version], updated }
       asset  = { media_id, type, label, url, file?, is_default, times }
     localStorage 'csmp_forms_v1'   = each Band Maverick Pro song's form, in short: that app reads it (FORMS_KEY in the contract)
     IndexedDB 'csmp-media'          = the recordings themselves, by media_id    on this device only

   A record belongs to the Band Maverick Pro song in `hub`, else to a chart by its title, as the library's do. A version is a chart of its own with the
   gig in its title ("Song (Smith Wedding)"), so opening, saving or printing one never lands on the master.
========================================================= */
(function (root) {
  'use strict';

  const KEY = 'csmp_roadmaps_v1';
  const TYPES = ['LIVE_AUDIO', 'STUDIO_REFERENCE', 'MIDI_ARRANGEMENT', 'PLAY_ALONG_VIDEO'];
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

  function newId() {
    const c = root.crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    const h = () => Math.floor(Math.random() * 65536).toString(16).padStart(4, '0');
    return h() + h() + '-' + h() + '-4' + h().slice(1) + '-a' + h().slice(1) + '-' + h() + h() + h();
  }

  function cleanTimes(t) {
    const out = {};
    if (!t || typeof t !== 'object') return out;
    Object.keys(t).slice(0, 200).forEach((k) => {
      const v = t[k] || {};
      const n = (x) => (typeof x === 'number' && isFinite(x) && x >= 0 && x < 86400 ? x : null);
      if (/^[A-Z]{1,3}\d{0,3}$/.test(k)) out[k] = { start_sec: n(v.start_sec), end_sec: n(v.end_sec) };
    });
    return out;
  }

  /** Anything read back or received, made safe: unknown fields go, a damaged part goes, the rest stays. */
  function cleanRecord(r) {
    if (!r || typeof r !== 'object' || !str(r.title, 200).trim() || !str(r.master, 200000).trim()) return null;
    const media = (Array.isArray(r.media) ? r.media : []).slice(0, 24).map((m) => {
      if (!m || !TYPES.includes(m.type)) return null;
      const video = m.type === 'PLAY_ALONG_VIDEO' ? root.MediaSync.videoFrom(m.url) : null;
      if (m.type === 'PLAY_ALONG_VIDEO' && !video) return null;
      return {
        media_id: str(m.media_id, 64) || newId(), type: m.type, label: str(m.label, 120) || 'Recording',
        url: video ? root.MediaSync.videoPage(video) : null, file: str(m.file, 200) || null, is_default: !!m.is_default, times: cleanTimes(m.times),
        timing: ['auto', 'estimate', 'midi', 'hand'].includes(m.timing) ? m.timing : null,
      };
    }).filter(Boolean);
    if (media.length && !media.some((m) => m.is_default)) media[0].is_default = true;
    const id = str(r.song_id, 64) || newId();
    const versions = (Array.isArray(r.versions) ? r.versions : []).slice(0, 60).map((v) =>
      v && Array.isArray(v.patch) && str(v.chart, 200000).trim() ? {
        song_id: str(v.song_id, 64) || newId(), parent_song_id: id, is_master: false, gig_label: str(v.gig_label, 80) || 'Gig version',
        client_event_id: str(v.client_event_id, 80) || null, last_modified: str(v.last_modified, 40), patch: v.patch.slice(0, 2000),
        master_form: Array.isArray(v.master_form) ? v.master_form.slice(0, 500).map((s) => ({ id: str(s && s.id, 8), sum: str(s && s.sum, 12) })) : null, chart: str(v.chart, 200000),
      } : null).filter(Boolean);
    return { song_id: id, title: str(r.title, 200).trim(), master: str(r.master, 200000), source: ['text', 'notes', 'typed'].includes(r.source) ? r.source : null,
      hub: root.FamilyContract.readHubRef(r.hub), media, versions, updated: str(r.updated, 40),
      // a shared link brings the notes with it; at home they are read where they live
      ...(r.band && typeof r.band === 'object' ? { band: { key: str(r.band.key, 16), notes: root.FamilyContract.readNoteFields(r.band.notes) } } : null) };
  }

  function load(storage) {
    try {
      const d = JSON.parse(storage.getItem(KEY));
      return d && d.v === 1 && Array.isArray(d.songs) ? d.songs.map(cleanRecord).filter(Boolean) : [];
    } catch (_) {
      return [];
    }
  }

  /** false when the browser won't keep it (full, or private browsing): the caller says so. */
  function save(storage, songs) {
    try {
      storage.setItem(KEY, JSON.stringify({ v: 1, songs }));
      return true;
    } catch (_) {
      return false;
    }
  }

  const forTitle = (songs, title) => songs.find((r) => same(r.title, title)) || null;

  /** The song's own record. One without a song may be taken by title; another song's never is. */
  const forSong = (songs, hub, title) => songs.find((r) => r.hub && r.hub.bandId === hub.bandId && r.hub.songId === hub.songId) ||
    songs.find((r) => !r.hub && same(r.title, title)) || null;

  /** Which record's version the open chart is: a version opened in Chart isn't a new master. */
  function versionOf(songs, title) {
    for (const r of songs) {
      const v = r.versions.find((x) => same(versionTitle(r.title, x.gig_label), title));
      if (v) return { record: r, version: v };
    }
    return null;
  }

  const versionTitle = (title, label) => title + ' (' + label + ')';

  function put(songs, record) {
    const i = songs.findIndex((r) => r.song_id === record.song_id);
    return i < 0 ? songs.concat([record]) : songs.map((r, k) => (k === i ? record : r));
  }

  // ── What Band Maverick Pro shows ──────────────────────────────────────────

  function formView(song, diff) {
    const m = song.metadata;
    const sure = song.roadmap.every((s) => s.bar_count_confidence === 'HIGH');
    return {
      sections: song.roadmap.map((s) => ({
        id: s.section_id, name: s.display_name, type: s.section_type || undefined, bars: s.bar_count, guess: s.bar_count_confidence !== 'HIGH' || undefined,
        chords: s.bars.some((b) => !root.RoadMap.NO_CHORD.test(b.chords)) ? s.chord_progression_summary : undefined,
        cues: s.arrangement_cues.map((c) => (c.bar_offset ? { bar: c.bar_offset, text: c.instruction } : { text: c.instruction })),
        badge: (diff && diff.badges[s.section_id]) || undefined,
      })),
      key: m.key || undefined, bpm: m.tempo_bpm || undefined, time: m.time_signature || undefined,
      seconds: (sure && m.estimated_duration_sec) || undefined, countOff: m.count_off_notes || undefined, ending: m.ending_type || undefined,
    };
  }

  /** A record as the contract's SongForm: the master's form and each version's. Null for a chart with no bars. */
  function songForm(record) {
    const master = root.RoadMap.read(record.master, { source: record.source });
    if (!master.roadmap.length) return null;
    const versions = record.versions.filter((v) => v.patch.length).map((v) => {
      const song = root.Arrangement.resolveVersion(master, v).song;
      return Object.assign({ id: v.song_id, label: v.gig_label }, formView(song, root.Arrangement.compare(master, song)));
    });
    return Object.assign({ title: record.title, updated: record.updated || '' }, formView(master), { versions });
  }

  /** Puts the record's form where Band Maverick Pro reads it. false when the browser won't keep it. */
  function publish(storage, record, gone) {
    if (!record.hub) return true;
    const FC = root.FamilyContract;
    try {
      storage.setItem(FC.FORMS_KEY, FC.putSongForm(storage.getItem(FC.FORMS_KEY), record.hub, gone ? null : songForm(record)));
      return true;
    } catch (_) {
      return false;
    }
  }

  const unpublish = (storage, record) => publish(storage, record, true);

  // ── The song object: what Export writes ───────────────────────────────────

  /** A cue in the last section that says where the song goes: "SEGUE TO LET'S DANCE". */
  function segueOf(song) {
    const last = song.roadmap[song.roadmap.length - 1];
    const cue = last && last.arrangement_cues.map((c) => c.instruction).find((t) => /\bsegue\b/i.test(t));
    const to = cue && cue.match(/\bsegue\s+(?:in)?to\s+(.+)$/i);
    return { is_medley: !!cue, next_song_title: to ? to[1] : null, transition_mechanics: cue || null };
  }

  function songObject(record, song, info) {
    const o = info || {};
    const def = record.media.find((m) => m.is_default);
    const times = def && o.master ? root.MediaSync.forVersion(def.times, o.master, song) : {};
    const diff = o.diff || { badges: {}, form_modified: false, key_moved: 0 };
    return {
      song_id: o.version ? o.version.song_id : record.song_id,
      version_info: {
        is_master: !o.version, parent_song_id: o.version ? record.song_id : null, gig_label: o.version ? o.version.gig_label : 'Master chart',
        client_event_id: o.version ? o.version.client_event_id : null, last_modified: (o.version ? o.version.last_modified : record.updated) || null,
      },
      metadata: song.metadata,
      reference_media: record.media.map((m) => ({
        media_id: m.media_id, type: m.type, label: m.label, url: m.url, is_default: m.is_default,
        sync_status: diff.form_modified ? 'FORM_MODIFIED_WARNING' : 'SYNCED',
      })),
      roadmap: song.roadmap.map((s) => ({
        section_id: s.section_id, section_type: s.section_type, display_name: s.display_name, bar_count: s.bar_count,
        bar_count_confidence: s.bar_count_confidence, chord_progression_summary: s.chord_progression_summary, dynamic_level: s.dynamic_level,
        media_sync: times[s.section_id] || { start_sec: null, end_sec: null },
        arrangement_cues: s.arrangement_cues.map((c) => ({ bar_offset: c.bar_offset, cue_type: c.cue_type, instruction: c.instruction })),
        lyrics_incipit: s.lyrics_incipit, custom_edit_badge: diff.badges[s.section_id] || null,
      })),
      segue_out: segueOf(song),
      review: song.review,
    };
  }

  // ── One link for the band ─────────────────────────────────────────────────

  /* The road map travels inside the link itself (after the #, which browsers don't send to a server):
     charts, versions, videos and section times. Recordings stay on this device: they are too big, and not ours to publish. */
  const b64 = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return root.btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const unb64 = (s) => Uint8Array.from(root.atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

  async function pipe(bytes, stream) {
    const out = new root.Response(new root.Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await out.arrayBuffer());
  }

  /** `band` = the song's key and notes as they are now: they go with the link, the reference to the sender's library doesn't. */
  async function encodeLink(record, base, versionId, band) {
    const media = record.media.filter((m) => m.type === 'PLAY_ALONG_VIDEO');
    const versions = versionId ? record.versions.filter((v) => v.song_id === versionId) : record.versions;
    const bytes = new root.TextEncoder().encode(JSON.stringify({ v: 1, show: versionId || null, record: Object.assign({}, record, { media, versions, hub: null }, band ? { band } : null) }));
    const zip = typeof root.CompressionStream === 'function';
    const data = zip ? await pipe(bytes, new root.CompressionStream('deflate-raw')) : bytes;
    return base + '#roadmap=' + (zip ? 'z' : 'p') + b64(data);
  }

  /** The hash of a shared link → { record, show }, or null when it isn't one or is damaged. */
  async function decodeLink(hash) {
    const m = String(hash || '').match(/^#roadmap=([zp])([\w-]{1,400000})$/);
    if (!m) return null;
    try {
      let bytes = unb64(m[2]);
      if (m[1] === 'z') bytes = await pipe(bytes, new root.DecompressionStream('deflate-raw'));
      if (bytes.length > 2000000) return null;
      const d = JSON.parse(new root.TextDecoder().decode(bytes));
      const record = d && d.v === 1 && cleanRecord(d.record);
      return record ? { record, show: str(d.show, 64) || null } : null;
    } catch (_) {
      return null;
    }
  }

  // ── Recordings (IndexedDB) ────────────────────────────────────────────────

  function openFiles() {
    const run = (mode, work) => new Promise((resolve, reject) => {
      if (!root.indexedDB) { reject(new Error('no storage')); return; }
      const open = root.indexedDB.open('csmp-media', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('files');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('files', mode);
        const req = work(tx.objectStore('files'));
        tx.oncomplete = () => { db.close(); resolve(req.result); };
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
    return {
      // bytes, not a Blob: older Safari loses Blobs kept in IndexedDB
      put: (id, bytes) => run('readwrite', (s) => s.put(bytes, id)),
      get: (id) => run('readonly', (s) => s.get(id)),
      remove: (id) => run('readwrite', (s) => s.delete(id)),
    };
  }

  root.RoadMapStore = { KEY, TYPES, newId, cleanRecord, load, save, forTitle, forSong, songForm, publish, unpublish, versionOf, versionTitle, put, songObject, encodeLink, decodeLink, openFiles };
})(typeof window !== 'undefined' ? window : globalThis);
