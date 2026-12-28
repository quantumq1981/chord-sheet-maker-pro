/* =========================================================
   chartPdf.js — the chart on screen as a PDF (window.ChartPdf), for Share → PDF file and Save to
   Band Maverick Pro.

   Slash-Rhythm View: one PDF page per page it already lays out. Fake book: a picture of the sheet, cut into
   Letter pages BETWEEN rows (a page used to end wherever the paper did, through the middle of a row).
   Pages are JPEG: jsPDF stores PNG uncompressed, and a two-page chart was a 26 MB file.
   pageBreaks and pictureScale are pure (tests/chartPdf.test.mjs).
========================================================= */
(function (root) {
  'use strict';

  var MARGIN = 36; // half an inch
  var QUALITY = 0.92;

  /**
   * Where the pages end. `total` = height of the content, `page` = height of one page, `starts` = the
   * tops of the blocks a page may begin with. → [[from, to], …] covering 0…total. A block taller
   * than a page is cut, because there is nowhere better.
   */
  function pageBreaks(total, page, starts) {
    var out = [];
    var from = 0;
    while (total - from > page) {
      var to = from + page;
      var best = 0;
      for (var i = 0; i < starts.length; i++)
        if (starts[i] > from && starts[i] <= to) best = Math.max(best, starts[i]);
      to = best || to;
      out.push([from, to]);
      from = to;
    }
    out.push([from, total]);
    return out;
  }

  /**
   * How much larger than on screen the sheet is drawn: about 1600 px across, so a chart exported on a
   * phone is sharp on an iPad, within what iOS allows a canvas to hold (16.7 million pixels).
   */
  function pictureScale(width, height) {
    var room = Math.sqrt(16000000 / (width * height));
    return Math.max(0.5, Math.min(Math.max(2, 1600 / width), 5, room));
  }

  /** Tops of the blocks a page may start with: never a row right under its section name. */
  function blockStarts(sheet, top) {
    var starts = [];
    var afterName = false;
    Array.prototype.forEach.call(sheet.children, function (el) {
      if (!afterName) starts.push(el.getBoundingClientRect().top - top);
      afterName = el.classList.contains('sectionBlock');
    });
    return starts;
  }

  function jpeg(canvas) {
    return canvas.toDataURL('image/jpeg', QUALITY);
  }

  async function rhythmPdf(d) {
    var laid = d.rhythmPages();
    if (!laid || !laid.svgs.length) return null;
    var lib = await d.load('jspdf');
    var size = [laid.width, laid.height];
    var pdf = new lib.jsPDF({ orientation: 'portrait', unit: 'px', format: size });
    for (var i = 0; i < laid.svgs.length; i++) {
      var pic = await d.drawSvg(laid.svgs[i], laid.width, laid.height, 2, d.background);
      if (i > 0) pdf.addPage(size, 'portrait');
      pdf.addImage(jpeg(pic), 'JPEG', 0, 0, laid.width, laid.height);
    }
    return { blob: pdf.output('blob'), pages: laid.svgs.length };
  }

  async function sheetPdf(d) {
    var libs = await Promise.all([d.load('html2canvas'), d.load('jspdf')]);
    // Let the export layout settle.
    await new Promise(function (r) {
      setTimeout(r, 50);
    });
    var preview = d.preview;
    var sheet = preview.querySelector('.sheet') || preview;
    if (!sheet.children.length) return null;
    var width = sheet.offsetWidth;
    var box = preview.getBoundingClientRect();
    var scale = pictureScale(width, box.height);
    var pic = await libs[0](preview, {
      scale: scale,
      width: width,
      backgroundColor: d.background,
      logging: false,
      useCORS: true,
      windowWidth: width,
    });
    var pdf = new libs[1].jsPDF({ orientation: d.orientation, unit: 'pt', format: 'letter' });
    var room = {
      w: pdf.internal.pageSize.getWidth() - MARGIN * 2,
      h: pdf.internal.pageSize.getHeight() - MARGIN * 2,
    };
    var perPt = pic.width / room.w; // picture pixels per point
    var starts = blockStarts(sheet, box.top).map(function (y) {
      return Math.floor(y * scale);
    });
    var pages = pageBreaks(pic.height, Math.floor(room.h * perPt), starts);
    pages.forEach(function (p, i) {
      var cut = document.createElement('canvas');
      cut.width = pic.width;
      cut.height = p[1] - p[0];
      var g = cut.getContext('2d');
      g.fillStyle = d.background;
      g.fillRect(0, 0, cut.width, cut.height);
      g.drawImage(pic, 0, p[0], cut.width, cut.height, 0, 0, cut.width, cut.height);
      if (i > 0) pdf.addPage();
      pdf.addImage(jpeg(cut), 'JPEG', MARGIN, MARGIN, room.w, cut.height / perPt);
    });
    return { blob: pdf.output('blob'), pages: pages.length };
  }

  /**
   * → { blob, pages }, or null when there is no chart. `d` = { rhythm, rhythmPages(), drawSvg(…),
   * load(name), preview, background, orientation }.
   */
  async function build(d) {
    document.body.classList.add('exporting');
    try {
      return await (d.rhythm ? rhythmPdf(d) : sheetPdf(d));
    } finally {
      document.body.classList.remove('exporting');
    }
  }

  root.ChartPdf = { build: build, pageBreaks: pageBreaks, pictureScale: pictureScale };
})(typeof window !== 'undefined' ? window : globalThis);
