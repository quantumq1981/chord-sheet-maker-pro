/* =========================================================
   hubSong.js — which Band Maverick Pro song the open chart belongs to, and what "Save to Band Maverick Pro"
   sends (window.HubSong). Pure (no DOM), unit-tested in tests/hubSong.test.mjs.

   A chart opened from Band Maverick Pro arrives with a song reference. It has to survive edits, a reload and the
   library, but never pass to another chart: about 25 places in the app load a chart, and none of them
   knows about this. So the reference is tied to the chart's TITLE, and counts only while the open
   chart still has it:
     - opening another chart (any way) leaves the tie behind: its title is different;
     - a chart that arrives or is opened from the library with the SAME title brings its own song, or none (arrived);
     - renaming the chart by hand moves the tie along; pasting a whole other chart does not.
   A lost reference costs little: Band Maverick Pro then finds the song by its title and asks.
========================================================= */
(function (root) {
  'use strict';

  function same(a, b) {
    return (
      String(a || '')
        .trim()
        .toLowerCase() ===
      String(b || '')
        .trim()
        .toLowerCase()
    );
  }

  /** A title that names a chart. Without one, every other nameless chart would match. */
  function named(title) {
    return !!String(title || '').trim() && !same(title, 'Untitled');
  }

  /** The tie for a chart that arrived with a reference; null without one, or without a name. */
  function tie(hub, title) {
    return hub && hub.bandId && hub.songId && named(title)
      ? { hub: hub, title: String(title).trim() }
      : null;
  }

  /** The tie once a chart has arrived from another app or was opened from the library: it brings its own song, or
      none. The same title without a reference is another chart. */
  function arrived(t, hub, title) {
    return hub ? tie(hub, title) : t && same(t.title, title) ? null : t;
  }

  /** The reference that belongs to a chart called `title` now, or null. */
  function hubFor(t, title) {
    return t && t.hub && named(title) && same(t.title, title) ? t.hub : null;
  }

  /** The tie after typing: `before` and `after` are the chart's title around the edit. */
  function afterEdit(t, before, after, pasted) {
    if (!t || pasted || same(before, after) || !same(t.title, before)) return t;
    return { hub: t.hub, title: String(after || '').trim() };
  }

  /** A stored tie (JSON) back, or null when it is missing or damaged. */
  function read(json) {
    try {
      var t = JSON.parse(json);
      return t && t.hub ? tie(t.hub, t.title) : null;
    } catch (_) {
      return null;
    }
  }

  /** The library's record of the open chart. It replaces an older one with the same title, but never takes that one's
      reference: that chart may have come from another song. */
  function libraryEntry(t, title, content, now) {
    var entry = { title: title, content: content, savedAt: now || new Date().toISOString() };
    var hub = hubFor(t, title);
    if (hub) entry.hub = hub;
    return entry;
  }

  var MAJOR_MINOR = /^([A-Ga-g][b#♭♯]?)\s*(m|min|minor|maj|major)?\.?$/;

  /** Song details (songDetails.js) → what Band Maverick Pro files the chart under. */
  function songMeta(details) {
    var d = details || {};
    var out = { title: String(d.title || '').trim() || 'Untitled' };
    if (String(d.composer || '').trim()) out.artist = d.composer.trim();
    var key = String(d.key || '')
      .trim()
      .match(MAJOR_MINOR);
    if (key) {
      var name = key[1].charAt(0).toUpperCase() + key[1].slice(1);
      name = name.replace('♭', 'b').replace('♯', '#');
      out.key = name + (/^m(in|inor)?$/.test(key[2] || '') ? 'm' : '');
    }
    var bpm = Number((String(d.tempo || '').match(/\d+(?:\.\d+)?(?!.*\d)/) || [])[0]);
    if (bpm >= 20 && bpm <= 400) out.bpm = Math.round(bpm);
    var time = String(d.time || '').match(/^\s*(\d{1,2}\/\d{1,2})\s*$/);
    if (time) out.timeSig = time[1];
    return out;
  }

  /** The two files: the chart to edit, and the page Stage Mode shows. */
  function artifacts(fileBase, csmpn, pdfBytes) {
    return [
      { kind: 'chart', format: 'csmpn', name: fileBase + '.csmpn', text: csmpn },
      {
        kind: 'chart',
        format: 'pdf',
        name: fileBase + '.pdf',
        type: 'application/pdf',
        bytes: pdfBytes,
        role: 'stage',
      },
    ];
  }

  var api = {
    tie: tie,
    arrived: arrived,
    hubFor: hubFor,
    afterEdit: afterEdit,
    read: read,
    libraryEntry: libraryEntry,
    songMeta: songMeta,
    artifacts: artifacts,
  };
  root.HubSong = api;
})(typeof window !== 'undefined' ? window : globalThis);
