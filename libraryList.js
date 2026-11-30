/* =========================================================
   libraryList.js — the Library place's song list (window.LibraryList).
   Pure (no DOM), unit-tested in tests/libraryList.test.mjs.

   UI redesign Phase 5 replaced the Load button's prompt() ("Enter number:")
   with a list in the Library place. This module turns the saved library
   (localStorage 'csmpn_library': [{ title, content, savedAt }]) into the rows
   that list shows:
     - newest first (savedAt), titles A–Z for equal or missing dates;
     - each row keeps `index`, its position in the stored array, so a tap loads
       exactly that entry whatever order the list is shown in;
     - the line under the title reads the song's own header lines (composer,
       key) through SongDetails when it is loaded, else a small fallback;
     - an optional query keeps rows whose title, composer or key contain every
       word (case- and accent-insensitive);
     - Phase 6: rows carry `key` (songKey: title + saved time, which stays the
       same while indices shift), `hidden` keys are left out (a delete waiting
       for its Undo toast to end), and removeSong drops one entry by key.
========================================================= */
(function (root) {
  'use strict';

  function fold(s) {
    return String(s == null ? '' : s)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  }

  function headerOf(content) {
    var SD = root && root.SongDetails;
    if (SD && typeof SD.readSongDetails === 'function') return SD.readSongDetails(content);
    var out = {};
    ['Composer', 'Key'].forEach(function (f) {
      var m = String(content || '').match(new RegExp('^\\s*' + f + '\\s*:\\s*(.*)$', 'im'));
      out[f.toLowerCase()] = m ? m[1].trim() : '';
    });
    return out;
  }

  /** ISO date → "2026-11-29" (the stored day), '' when missing or invalid. */
  function savedDay(savedAt) {
    var m = String(savedAt || '').match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : '';
  }

  /** A saved song's identity: its title + saved time (indices shift on delete). */
  function songKey(entry) {
    if (!entry || typeof entry !== 'object') return '';
    return String(entry.title || '') + '\u0001' + String(entry.savedAt || '');
  }

  /** library without the first entry whose songKey is `key` (a new array). */
  function removeSong(library, key) {
    var list = Array.isArray(library) ? library.slice() : [];
    for (var i = 0; i < list.length; i++) {
      if (songKey(list[i]) === key) {
        list.splice(i, 1);
        break;
      }
    }
    return list;
  }

  /**
   * library → [{ index, songKey, title, composer, key, day, meta }] newest first,
   * filtered by `query` when given; entries whose songKey is in `hidden` are left out.
   */
  function listSongs(library, query, hidden) {
    var hide = {};
    (Array.isArray(hidden) ? hidden : []).forEach(function (k) {
      hide[k] = true;
    });
    var rows = (Array.isArray(library) ? library : [])
      .map(function (s, index) {
        if (!s || typeof s !== 'object') return null;
        if (hide[songKey(s)]) return null;
        var h = headerOf(s.content);
        var title = String(s.title || '').trim() || 'Untitled';
        var composer = String(h.composer || '').trim();
        var key = String(h.key || '').trim();
        var day = savedDay(s.savedAt);
        var meta = [composer, key ? 'Key ' + key : '', day].filter(Boolean).join(' · ');
        return { index: index, songKey: songKey(s), title: title, composer: composer, key: key, day: day, at: String(s.savedAt || ''), meta: meta };
      })
      .filter(Boolean);
    var words = fold(query).split(/\s+/).filter(Boolean);
    if (words.length) {
      rows = rows.filter(function (r) {
        var hay = fold(r.title + ' ' + r.composer + ' ' + r.key);
        return words.every(function (w) {
          return hay.indexOf(w) !== -1;
        });
      });
    }
    rows.sort(function (a, b) {
      if (a.at !== b.at) return a.at < b.at ? 1 : -1;
      return a.title.localeCompare(b.title);
    });
    return rows.map(function (r) {
      return { index: r.index, songKey: r.songKey, title: r.title, composer: r.composer, key: r.key, day: r.day, meta: r.meta };
    });
  }

  var api = { listSongs: listSongs, savedDay: savedDay, songKey: songKey, removeSong: removeSong };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.LibraryList = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
