/* =========================================================
   roadMapSheet.js — the Road Map on one page for the stand (window.RoadMapSheet). Pure, unit-tested in
   tests/roadMapStore.test.mjs.

     toMarkdown(song, diff) → text to paste into a message or a notes app
     toHtml(song, opts)     → a page of its own: black on white, one Letter or A4 sheet (two for a very long song)

   The page is written straight from the song, not from the Markdown: the sheet needs the chord grid, the
   cue boxes and the badges in places Markdown has no words for. Type size and columns come from how much
   there is to fit (`fit`), so the same song always prints the same way, on every device.
========================================================= */
(function (root) {
  'use strict';

  const esc = (s) => root.escapeHtml(s == null ? '' : String(s));
  const clock = (x) => root.RoadMap.clock(x);

  function facts(song) {
    const m = song.metadata;
    return [m.key && 'Key ' + m.key, m.tempo_bpm && m.tempo_bpm + ' BPM', m.time_signature, m.estimated_duration_sec && clock(m.estimated_duration_sec), m.groove_feel]
      .filter(Boolean);
  }

  const cueLine = (c) => (c.bar_offset ? 'Bar ' + c.bar_offset + ': ' : '') + c.instruction;

  /** The band's notes for one section, or for the whole song (`at` = -1), as lines. `placed` = BandNotes.placeNotes. */
  function noteLines(placed, song, at) {
    const list = !placed ? [] : at < 0 ? placed.whole : placed.sections[at] || [];
    return list.map((i) => root.BandNotes.ideaText(i, at < 0 ? '' : song.roadmap[at].display_name));
  }

  function toMarkdown(song, info) {
    const o = info || {};
    const badges = (o.diff && o.diff.badges) || {};
    const plainText = (s) => String(s == null ? '' : s).replace(/([*_#`[\]<>\\])/g, '\\$1');
    const out = ['# ' + plainText(song.metadata.title || 'Untitled') + (o.label ? ' (' + plainText(o.label) + ')' : ''), ''];
    if (song.metadata.reference_artist) out.push(plainText(song.metadata.reference_artist), '');
    out.push(facts(song).map(plainText).join(' · '), '');
    song.roadmap.forEach((s, i) => {
      out.push((i + 1) + '. **' + plainText(s.display_name) + '**, ' + s.bar_count + (s.bar_count === 1 ? ' bar' : ' bars') + (s.bar_count_confidence === 'LOW' ? ' (guess)' : '') +
        (badges[s.section_id] ? ' · ' + badges[s.section_id] : ''));
      out.push('   `' + s.chord_progression_summary.replace(/`/g, '') + '`');
      s.arrangement_cues.forEach((c) => out.push('   - ' + plainText(cueLine(c))));
      noteLines(o.notes, song, i).forEach((t) => out.push('   - ' + plainText(t)));
    });
    const whole = noteLines(o.notes, song, -1);
    if (whole.length) out.push('', '**Whole song**', '', ...whole.map((t) => '- ' + plainText(t)));
    if (o.diff && o.diff.removed.length) out.push('', 'Left out: ' + o.diff.removed.map(plainText).join(', '));
    return out.join('\n') + '\n';
  }

  /** Chord rows of a section, four bars each, after dropping what repeats exactly: 16 bars of one 4-bar pattern print once, "×4". */
  function chordRows(section) {
    if (section.unwritten) return { rows: [], times: 1 };
    const cells = section.bars.map((b, i) => ({
      text: (b.ending ? b.ending + ' ' : '') + (b.chords.replace(/_/g, '  ') || 'N.C.'), open: b.left === 'repeat-start', close: b.right === 'repeat-end',
      cue: section.arrangement_cues.some((c) => c.bar_offset === i + 1),
    }));
    const rows = [];
    for (let i = 0; i < cells.length; i += 4) rows.push(cells.slice(i, i + 4));
    const key = (r) => JSON.stringify(r);
    for (const size of [1, 2]) {
      const times = rows.length / size;
      if (times < 2 || !Number.isInteger(times) || rows.some((r) => r.length !== 4 || r.some((c) => c.cue || c.open || c.close))) continue;
      if (rows.every((r, i) => key(r) === key(rows[i % size]))) return { rows: rows.slice(0, size), times };
    }
    return { rows, times: 1 };
  }

  /** Lines on the page → columns and type size. Numbers from rendering 4 to 24 sections to Letter and A4 (tests/roadMapSheet). */
  function fit(song, notes) {
    const noted = [-1].concat(song.roadmap.map((_, i) => i)).reduce((n, i) => n + noteLines(notes, song, i).reduce((k, t) => k + Math.ceil(t.length / 60), 0), 0);
    const lines = noted + song.roadmap.reduce((n, s) => n + 1.6 + chordRows(s).rows.length * 1.35 + s.arrangement_cues.length * 1.1 + (s.lyrics_incipit ? 0.9 : 0), 0);
    if (lines <= 29) return { columns: 1, pt: 15 };
    if (lines <= 36) return { columns: 1, pt: 12 };
    if (lines <= 58) return { columns: 2, pt: 12.5 };
    // under 7 pt nobody reads it on a stand: a longer song takes a second page
    return { columns: 2, pt: Math.max(7, Math.min(11, Math.floor(7250 / lines) / 10)) };
  }

  function sectionHtml(s, badge, notes) {
    const c = chordRows(s);
    const rows = c.rows.map((r) => '<div class="row">' + r.map((b) =>
      '<span class="bar' + (b.open ? ' open' : '') + (b.close ? ' close' : '') + '">' + esc(b.text) + '</span>').join('') + '</div>').join('');
    const cues = s.arrangement_cues.map((q) => '<p class="cue"><b>' + (q.bar_offset ? 'Bar ' + q.bar_offset : 'All') + '</b> ' + esc(q.instruction) + '</p>').join('');
    return '<section><h2><span>' + esc(s.display_name) + '</span><span class="n">' + s.bar_count + (s.bar_count_confidence === 'LOW' ? '?' : '') + '</span></h2>' +
      (badge ? '<p class="badge">' + esc(badge) + '</p>' : '') + (s.lyrics_incipit ? '<p class="words">“' + esc(s.lyrics_incipit) + '…”</p>' : '') +
      '<div class="chords">' + rows + (c.times > 1 ? '<span class="times">×' + c.times + '</span>' : '') + '</div>' + cues + noteHtml(notes) + '</section>';
  }

  const noteHtml = (lines) => (lines.length ? '<ul class="notes">' + lines.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '');

  function toHtml(song, opts) {
    const o = opts || {};
    const f = fit(song, o.notes);
    const whole = noteLines(o.notes, song, -1);
    const badges = (o.diff && o.diff.badges) || {};
    const m = song.metadata;
    const css = '@page{margin:12mm}*{box-sizing:border-box}html{color-scheme:light}body{margin:0;background:#fff;color:#000;font:' + f.pt + 'pt/1.25 system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;' +
      '-webkit-print-color-adjust:exact;print-color-adjust:exact}main{max-width:186mm;margin:0 auto;padding:12mm 0}@media print{main{max-width:none;padding:0}.no-print{display:none!important}}' +
      'header{border-bottom:2pt solid #000;margin-bottom:.6em;padding-bottom:.35em}h1{font-size:1.75em;line-height:1.1;margin:0}h1 small{font-size:.6em;font-weight:600}' +
      '.facts{margin:.25em 0 0;font-weight:700}.by{margin:0}.map{columns:' + f.columns + ';column-gap:9mm}' +
      'section{break-inside:avoid;-webkit-column-break-inside:avoid;border-bottom:.6pt solid #000;padding:.35em 0 .45em}' +
      'h2{display:flex;justify-content:space-between;align-items:baseline;font-size:1.12em;margin:0;text-transform:uppercase;letter-spacing:.03em}' +
      '.n{border:1.4pt solid #000;border-radius:.25em;padding:0 .4em;min-width:2em;text-align:center}p{margin:.12em 0}.words{font-style:italic}' +
      '.chords{position:relative;font:700 1.12em/1.35 "EB Garamond",Georgia,"Times New Roman",serif}.row{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-left:1pt solid #000}' +
      '.bar{border-right:1pt solid #000;padding:0 .3em;overflow-wrap:anywhere}.bar.open{border-left:3pt double #000}.bar.close{border-right:3pt double #000}.times{position:absolute;right:.2em;bottom:0;background:#fff;padding-left:.3em}' +
      '.cue{display:inline-block;border:1.4pt solid #000;border-radius:.2em;padding:0 .4em;margin:.2em .3em 0 0;font-weight:700}.cue b{font-weight:400}' +
      '.notes{margin:.25em 0 0;padding-left:1.1em}.badge{font-size:.8em;font-weight:700;background:#000;color:#fff;display:inline-block;padding:0 .45em;border-radius:.2em}footer{margin-top:.6em;font-weight:700}' +
      'button{font:600 16px system-ui;min-height:44px;padding:0 18px;margin:12px}';
    const end = m.ending_type ? 'Ending: ' + m.ending_type : '';
    const out = o.diff && o.diff.removed.length ? 'Left out: ' + o.diff.removed.join(', ') : '';
    return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc((m.title || 'Road Map') + (o.label ? ' (' + o.label + ')' : '')) +
      '</title><style>' + css + '</style></head><body>' + (o.button ? '<button class="no-print" onclick="print()">Print or save as PDF</button>' : '') + '<main><header><h1>' + esc(m.title || 'Untitled') + (o.label ? ' <small>' + esc(o.label) + '</small>' : '') + '</h1>' +
      (m.reference_artist ? '<p class="by">' + esc(m.reference_artist) + '</p>' : '') + '<p class="facts">' + esc(facts(song).join('  ·  ')) + '</p>' + (m.count_off_notes ? '<p>Count-off: ' + esc(m.count_off_notes) + '</p>' : '') +
      '</header><div class="map">' + song.roadmap.map((s, i) => sectionHtml(s, badges[s.section_id], noteLines(o.notes, song, i))).join('') +
      (whole.length ? '<section><h2><span>Whole song</span></h2>' + noteHtml(whole) + '</section>' : '') + '</div>' +
      (end || out ? '<footer>' + [end, out].filter(Boolean).map((x) => '<p>' + esc(x) + '</p>').join('') + '</footer>' : '') + '</main></body></html>';
  }

  root.RoadMapSheet = { toMarkdown, toHtml, chordRows, fit };
})(typeof window !== 'undefined' ? window : globalThis);
