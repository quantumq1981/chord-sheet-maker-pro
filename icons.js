/* =========================================================
   icons.js — the family icon set (window.Icons). UI redesign Phase 6.
   docs/FAMILY-DESIGN.md §2: one inline stroke-SVG set, 24 px box, 2 px stroke,
   round caps and joins, the same path data in every repo; no emoji as icons.
   The stroke style lives in CSS (.btnIcon in index.html), so an icon here is
   just path data.

   Use: <button data-icon="print">Print</button> — decorate() puts the icon in
   front of the label once the page has parsed; code that writes a button's
   label itself uses Icons.svg(name) + ' Label'.
========================================================= */
(function (root) {
  'use strict';

  // Core set first (FAMILY-DESIGN §2), then this app's extras.
  var PATHS = {
    open: 'M4 7h6l2 2h8v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',
    chart: 'M4 5h16M4 12h16M4 19h16M9 5v14M15 5v14',
    listen: 'M3 14v-2a9 9 0 0 1 18 0v2M3 14a2 2 0 0 1 2-2h1v7H5a2 2 0 0 1-2-2zM21 14a2 2 0 0 0-2-2h-1v7h1a2 2 0 0 0 2-2z',
    perform: 'M8 18V6l11-2v12M8 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    library: 'M5 4h4v16H5zM11 4h4v16h-4zM17 5l3 1-3 14-3-1z',
    share: 'M12 15V3M7 8l5-5 5 5M5 13v7h14v-7',
    settings:
      'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M18 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM12 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM20 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
    tuner: 'M12 21a8 8 0 1 0-8-8M12 13l4-5M4 13h2M12 5v2M20 13h-2',
    play: 'M7 4.5v15l12-7.5z',
    loop: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
    close: 'M6 6l12 12M18 6 6 18',
    tools: 'M5 12h.01M12 12h.01M19 12h.01',
    // Chord Sheet Maker's own place (FAMILY-DESIGN §1, added 2026-12-02)
    write: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3',
    // extras
    stop: 'M6 6h12v12H6z',
    pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
    zoomIn: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5M8 11h6M11 8v6',
    zoomOut: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5M8 11h6',
    expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
    redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
    left: 'M15 6l-6 6 6 6',
    right: 'M9 6l6 6-6 6',
    print: 'M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z',
    book: 'M4 19V5a2 2 0 0 1 2-2h14v14H6a2 2 0 0 0-2 2zm0 0a2 2 0 0 0 2 2h14M8 7h8',
    mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
    download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
    upload: 'M12 15V3M7 8l5-5 5 5M5 21h14',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
    up: 'M6 15l6-6 6 6',
    down: 'M6 9l6 6 6-6',
    reset: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  };

  var CORE = ['open', 'chart', 'listen', 'perform', 'library', 'share', 'settings', 'tuner', 'play', 'loop', 'close', 'tools', 'write'];

  /** Inline SVG markup for an icon ('' for an unknown name). Decorative: the
   *  button's text or aria-label names it. */
  function svg(name, size) {
    var d = PATHS[name];
    if (!d) return '';
    var px = Number(size) > 0 ? Number(size) : 18;
    return (
      '<svg class="btnIcon" width="' + px + '" height="' + px + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' +
      d +
      '"/></svg>'
    );
  }

  /** Put each [data-icon] element's icon in front of its label (once). */
  function decorate(scope) {
    if (!scope || typeof scope.querySelectorAll !== 'function') return 0;
    var n = 0;
    Array.prototype.forEach.call(scope.querySelectorAll('[data-icon]'), function (el) {
      if (el.querySelector('svg.btnIcon')) return;
      var html = svg(el.getAttribute('data-icon'));
      if (!html) return;
      el.insertAdjacentHTML('afterbegin', html + (el.textContent.trim() ? ' ' : ''));
      n++;
    });
    return n;
  }

  var api = { PATHS: PATHS, CORE: CORE.slice(), svg: svg, decorate: decorate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) {
    root.Icons = api;
    var doc = root.document;
    if (doc && typeof doc.addEventListener === 'function') {
      if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { decorate(doc); });
      else decorate(doc);
    }
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
