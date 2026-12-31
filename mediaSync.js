/* =========================================================
   mediaSync.js — where each Road Map section sits in a recording (window.MediaSync). Pure,
   unit-tested in tests/mediaSync.test.mjs. docs/ROAD-MAP.md.

     fromTempo / fromDownbeats / fromSegments  → times = { section_id: { start_sec, end_sec } }
     forVersion(times, master, song)           → the same recording under a version's sections
     videoFrom(url)                            → { provider, id, hash? } for YouTube and Vimeo, else null

   A recording is always timed against the MASTER. A version's sections remember which master bars they
   play (`origin`), so their times follow from the master's: a verse cut to 8 bars loops its first 8, and
   a section the band added has no time at all, instead of a wrong one.
========================================================= */
(function (root) {
  'use strict';

  const round = (x) => Math.round(x * 100) / 100;

  function build(song, starts, end) {
    const out = {};
    song.roadmap.forEach((s, i) => {
      const a = starts[i];
      const b = i + 1 < starts.length ? starts[i + 1] : end;
      out[s.section_id] = a != null && b != null && b > a ? { start_sec: round(a), end_sec: round(b) } : { start_sec: null, end_sec: null };
    });
    return out;
  }

  /** From the chart's own tempo, starting `offset` seconds in. Null without a tempo. */
  function fromTempo(song, offset) {
    let t = offset || 0;
    const starts = [];
    for (const s of song.roadmap) {
      starts.push(t);
      for (const sec of root.RoadMap.barSeconds(song, s)) {
        if (sec == null) return null;
        t += sec;
      }
    }
    return build(song, starts, t);
  }

  /** The chart's proportions stretched over the whole recording: the honest guess when nothing better is known. */
  function fromLength(song, duration) {
    const known = song.metadata.tempo_bpm ? song : Object.assign({}, song, { metadata: Object.assign({}, song.metadata, { tempo_bpm: 100 }) });
    const starts = [];
    let t = 0;
    known.roadmap.forEach((s) => { starts.push(t); root.RoadMap.barSeconds(known, s).forEach((x) => (t += x)); });
    return t > 0 && duration > 0 ? build(song, starts.map((x) => (x / t) * duration), duration) : null;
  }

  /** From bar lines (a MIDI file's, or a beat tracker's downbeats). `firstBar` = the downbeat the song starts on. */
  function fromDownbeats(song, downbeats, duration, firstBar) {
    let bar = firstBar || 0;
    const starts = song.roadmap.map((s) => {
      const at = downbeats[bar];
      bar += s.bar_count;
      return at == null ? null : at;
    });
    return build(song, starts, downbeats[bar] != null ? downbeats[bar] : duration);
  }

  /** Where the music stops: the silence after the last chord, or the end of the recording. */
  function soundEnd(segments, duration) {
    const tail = segments[segments.length - 1];
    return tail && tail.ci < 0 ? tail.sec : duration;
  }

  /**
   * From the chart's chords found in a recording. segments = [{ sec, ci }] (ci: which chord of the chart, −1
   * for silence); chords = per section, its chords in order as { name, len } (len in quarter notes). A section starts
   * where its first chord is first heard. Two cases can't be heard: a section that starts on the chord the one before
   * it ended on is placed by the lengths of the chords held there, and one whose first chord was missed is
   * placed between its neighbours by its length in bars.
   */
  function fromSegments(song, segments, chords, duration) {
    const flat = [].concat(...chords);
    const heardAt = (i) => { const x = segments.find((s) => s.ci === i); return x ? x.sec : null; };
    const starts = [];
    let ci = 0;
    chords.forEach((list) => {
      let at = null;
      const n = list.length;
      if (n && ci && flat[ci].name === flat[ci - 1].name) {
        let a = ci - 1;
        let b = ci;
        while (a > 0 && flat[a - 1].name === flat[ci].name) a--;
        while (b < flat.length && flat[b].name === flat[ci].name) b++;
        const from = heardAt(a);
        const to = b < flat.length ? heardAt(b) : soundEnd(segments, duration);
        const len = (x, y) => flat.slice(x, y).reduce((sum, c) => sum + c.len, 0);
        if (from != null && to > from) at = from + ((to - from) * len(a, ci)) / len(a, b);
      } else if (n) {
        const hit = segments.find((x) => x.ci >= ci && x.ci < ci + n);
        // heard only from its third chord on: that is not where it starts
        if (hit && hit.ci <= ci + 1) at = hit.sec;
      }
      starts.push(at);
      ci += n;
    });
    if (!starts.some((x) => x != null)) return null;
    const sung = segments.filter((x) => x.ci >= 0);
    const end = soundEnd(segments, duration);
    const bars = song.roadmap.map((s) => s.bar_count);
    if (starts[0] == null) starts[0] = sung[0].sec;
    for (let i = 1; i < starts.length; i++) {
      if (starts[i] != null && starts[i] > starts[i - 1]) continue;
      let j = i;
      while (j < starts.length && !(starts[j] != null && starts[j] > starts[i - 1])) j++;
      const stop = j < starts.length ? starts[j] : end;
      const span = bars.slice(i - 1, j).reduce((a, b) => a + b, 0);
      starts[i] = starts[i - 1] + ((stop - starts[i - 1]) * bars[i - 1]) / span;
    }
    return build(song, starts, end);
  }

  /** Moves one section's start (what the player heard), and the end of the section before it with it. */
  function setStart(times, master, sectionId, sec) {
    const out = JSON.parse(JSON.stringify(times));
    const ids = master.roadmap.map((s) => s.section_id);
    const i = ids.indexOf(sectionId);
    if (i < 0 || !(sec >= 0)) return times;
    const here = out[sectionId] || (out[sectionId] = { start_sec: null, end_sec: null });
    here.start_sec = round(sec);
    if (here.end_sec != null && here.end_sec <= here.start_sec) here.end_sec = null;
    if (here.end_sec == null && out[ids[i + 1]] && out[ids[i + 1]].start_sec > sec) here.end_sec = out[ids[i + 1]].start_sec;
    const prev = out[ids[i - 1]];
    if (prev && prev.start_sec != null && prev.start_sec < here.start_sec) prev.end_sec = here.start_sec;
    return out;
  }

  function forVersion(times, master, song) {
    const size = {};
    master.roadmap.forEach((s) => (size[s.section_id] = s.bar_count));
    const none = { start_sec: null, end_sec: null };
    const out = {};
    song.roadmap.forEach((s) => {
      const parts = (s.origin || []).map((o) => {
        const t = times[o.id];
        if (!t || t.start_sec == null || !size[o.id]) return null;
        const per = t.end_sec == null ? null : (t.end_sec - t.start_sec) / size[o.id];
        return per == null ? (o.from ? null : { a: t.start_sec, b: null }) : { a: t.start_sec + per * o.from, b: t.start_sec + per * (o.from + o.bars) };
      });
      if (!parts.length || !parts[0]) { out[s.section_id] = none; return; }
      let end = parts[0].b;
      // joined sections loop as one only if the recording plays them one after the other
      for (let i = 1; i < parts.length && parts[i] && end != null && Math.abs(parts[i].a - end) < 0.5; i++) end = parts[i].b;
      out[s.section_id] = { start_sec: round(parts[0].a), end_sec: end == null ? null : round(end) };
    });
    return out;
  }

  /** The section sounding at `sec`; '' when none is. A section played twice is told apart by `near`, the one before. */
  function sectionAt(times, song, sec, near) {
    const hits = song.roadmap.filter((s) => {
      const t = times[s.section_id];
      return t && t.start_sec != null && sec >= t.start_sec && (t.end_sec == null || sec < t.end_sec);
    }).map((s) => s.section_id);
    return hits.includes(near) ? near : hits[0] || '';
  }

  function videoFrom(url) {
    let u;
    try { u = new URL(String(url || '').trim()); } catch (_) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    const path = u.pathname.split('/').filter(Boolean);
    if (host === 'youtu.be' || /^youtube(-nocookie)?\.com$/.test(host)) {
      const id = host === 'youtu.be' ? path[0] : u.searchParams.get('v') || (/^(embed|shorts|live|v)$/.test(path[0] || '') ? path[1] : '');
      return /^[\w-]{11}$/.test(id || '') ? { provider: 'youtube', id } : null;
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const i = path.findIndex((p) => /^\d{5,12}$/.test(p));
      if (i < 0) return null;
      const hash = u.searchParams.get('h') || path[i + 1];
      return Object.assign({ provider: 'vimeo', id: path[i] }, /^[0-9a-f]{6,20}$/i.test(hash || '') ? { hash } : null);
    }
    return null;
  }

  /** Only ever built from checked ids, so a shared road map can't point the frame anywhere else. */
  function videoSrc(v, origin) {
    if (v.provider === 'youtube')
      return 'https://www.youtube-nocookie.com/embed/' + v.id + '?enablejsapi=1&playsinline=1&rel=0&origin=' + encodeURIComponent(origin);
    return 'https://player.vimeo.com/video/' + v.id + '?api=1&dnt=1' + (v.hash ? '&h=' + v.hash : '');
  }

  const videoPage = (v) => (v.provider === 'youtube' ? 'https://www.youtube.com/watch?v=' + v.id : 'https://vimeo.com/' + v.id + (v.hash ? '/' + v.hash : ''));

  /** The master chart was edited: each start goes with its section's music, not with an id that now means another one. */
  function carry(times, was, now) {
    const a = root.Arrangement.formOf(was);
    const b = root.Arrangement.formOf(now);
    const kind = (s) => s.id.replace(/\d+$/, '');
    const like = (x, y) => x.sum === y.sum && kind(x) === kind(y);
    // longest run of unchanged sections, in order
    const n = a.map(() => b.map(() => 0).concat(0)).concat([b.map(() => 0).concat(0)]);
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) n[i][j] = like(a[i], b[j]) ? n[i + 1][j + 1] + 1 : Math.max(n[i + 1][j], n[i][j + 1]);
    const out = {};
    const used = new Set();
    for (let i = 0, j = 0; i < a.length && j < b.length;) {
      if (like(a[i], b[j])) { if (times[a[i].id]) out[b[j].id] = times[a[i].id]; used.add(a[i].id); used.add('>' + b[j].id); i++; j++; }
      else if (n[i + 1][j] >= n[i][j + 1]) i++;
      else j++;
    }
    // an edited section keeps its time when its id still names it
    if (a.map((s) => s.id).join() === b.map((s) => s.id).join()) b.forEach((s) => { if (!used.has(s.id) && !used.has('>' + s.id) && times[s.id]) out[s.id] = times[s.id]; });
    return out;
  }

  root.MediaSync = { carry, fromTempo, fromLength, fromDownbeats, fromSegments, setStart, forVersion, sectionAt, videoFrom, videoSrc, videoPage };
})(typeof window !== 'undefined' ? window : globalThis);
