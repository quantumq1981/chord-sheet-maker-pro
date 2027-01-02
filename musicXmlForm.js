/* =========================================================
   musicXmlForm.js — the form of a MusicXML score: sections, repeats, endings, D.C. / D.S., Fine, Coda, meter and
   tempo changes (window.MusicXmlForm). Pure apart from the DOM it is given; tests/roadMap.test.mjs.

     readForm(xmlDocument) → [{ section, left, right, plays, ending, meter, bpm, signs[] }] per measure, or null
     writeChart(meta, bars, form, barsPerRow) → CSMPN

   importMusicXML read the chords of each measure and nothing else, so every score arrived as one section called
   Main, played once. Rehearsal marks and barlines sit in the first part (sometimes in another one), so all parts
   are read, measure by measure.
========================================================= */
(function (root) {
  'use strict';

  const all = (node, name) => Array.from(node.getElementsByTagName(name));
  const text = (node) => (node && node.textContent ? node.textContent.trim() : '');
  const attr = (node, name) => (node.getAttribute && node.getAttribute(name)) || '';
  const clean = (s) => String(s || '').replace(/["|{}_·]+/g, ' ').replace(/\s+/g, ' ').trim();

  function readMeasure(meas, m) {
    all(meas, 'rehearsal').forEach((r) => { if (!m.section) m.section = clean(text(r)); });
    if (all(meas, 'segno').length) m.signs.add('SEGNO');
    all(meas, 'sound').forEach((s) => {
      const has = (n) => attr(s, n) && attr(s, n) !== 'no';
      if (has('segno')) m.signs.add('SEGNO');
      if (has('coda')) m.signs.add('CODA');
      if (has('tocoda')) m.signs.add('TO CODA');
      if (has('fine')) m.signs.add('FINE');
      if (has('dacapo')) m.jump = m.jump || 'D.C.';
      if (has('dalsegno')) m.jump = m.jump || 'D.S.';
      const bpm = parseFloat(attr(s, 'tempo'));
      if (bpm >= 20 && bpm <= 400 && !m.bpm) m.bpm = Math.round(bpm * 10) / 10;
    });
    all(meas, 'words').forEach((w) => {
      const s = clean(text(w));
      const jump = s.match(/\b(D\.?\s?C\.?|D\.?\s?S\.?|da capo|dal segno)(?=\s|$)(?:\s*al\s+(fine|coda))?/i);
      if (jump) m.jump = (/s/i.test(jump[1].replace(/da capo/i, '')) ? 'D.S.' : 'D.C.') + (jump[2] ? ' AL ' + jump[2].toUpperCase() : '');
      else if (/^to coda\b/i.test(s)) m.signs.add('TO CODA');
      else if (/^fine\.?$/i.test(s)) m.signs.add('FINE');
      else if (/^coda$/i.test(s)) m.signs.add('CODA');
    });
    // The coda sign alone is drawn at both ends; the first is where to leave, the last is where to land.
    if (all(meas, 'coda').length) m.codaSign = true;
    all(meas, 'barline').forEach((b) => {
      const rep = all(b, 'repeat')[0];
      if (rep && attr(rep, 'direction') === 'forward') m.left = 'repeat-start';
      if (rep && attr(rep, 'direction') === 'backward') {
        m.right = 'repeat-end';
        m.plays = parseInt(attr(rep, 'times'), 10) || 0;
      }
      all(b, 'ending').forEach((e) => {
        if (attr(e, 'type') === 'start') m.endingStart = (attr(e, 'number').match(/\d+/g) || []).join(',');
        else m.endingStop = true;
      });
    });
    const time = all(meas, 'time')[0];
    if (time) {
      const n = text(all(time, 'beats')[0]);
      const d = text(all(time, 'beat-type')[0]);
      if (/^\d+$/.test(n) && /^\d+$/.test(d)) m.meter = n + '/' + d;
    }
  }

  /** null when the score has no form worth writing: then the plain import is right as it is. */
  function readForm(xml) {
    const parts = all(xml, 'part');
    const form = [];
    (parts.length ? parts : [xml]).forEach((part) => {
      all(part, 'measure').forEach((meas, i) => {
        if (!form[i]) form[i] = { section: '', left: '', right: '', plays: 0, ending: '', meter: '', bpm: 0, signs: new Set(), jump: '' };
        readMeasure(meas, form[i]);
      });
    });
    if (!form.length) return null;
    let ending = '';
    form.forEach((m) => {
      if (m.endingStart) ending = m.endingStart;
      m.ending = ending;
      if (m.endingStop) ending = '';
    });
    const signed = form.filter((m) => m.codaSign);
    if (signed.length > 1) {
      if (!form.some((m) => m.signs.has('TO CODA'))) signed[0].signs.add('TO CODA');
      if (!form.some((m) => m.signs.has('CODA'))) signed[signed.length - 1].signs.add('CODA');
    } else if (signed.length) signed[0].signs.add('CODA');
    form.forEach((m) => {
      // "D.S." in the sound, " al Coda" only in the signs around it
      if (/^D\.[CS]\.$/.test(m.jump)) {
        if (form.some((x) => x.signs.has('TO CODA'))) m.jump += ' AL CODA';
        else if (form.some((x) => x.signs.has('FINE'))) m.jump += ' AL FINE';
      }
      if (m.jump) m.signs.add(m.jump);
      if (m.signs.has('CODA') && !m.section) m.section = 'Coda';
      if (m.plays > 2) m.signs.add('PLAY ' + m.plays + 'X');
      m.signs = Array.from(m.signs);
    });
    const meters = form.filter((m) => m.meter).map((m) => m.meter);
    const tempos = form.filter((m) => m.bpm).map((m) => m.bpm);
    const worth = form.some((m) => m.section || m.left || m.right || m.ending || m.signs.length) ||
      new Set(meters).size > 1 || new Set(tempos).size > 1;
    return worth ? form : null;
  }

  /** A chart's ending holds one number. A repeat with an ending for several passes ("1, 2.") is written out as it
      is played; signs stay on the last pass, the one played after a D.S. or D.C. */
  function unrollEndings(bars, form) {
    let meter = '';
    let bpm = 0;
    const full = form.map((m) => Object.assign({}, m, { meter: (meter = m.meter || meter), bpm: (bpm = m.bpm || bpm) }));
    const numbers = (m) => (m.ending.match(/\d+/g) || []).map(Number);
    const out = { bars: [], form: [] };
    let i = 0;
    while (i < full.length) {
      // this repeat: up to the next one, or the end of its last ending
      let end = i;
      for (let closed = false; end + 1 < full.length; end++) {
        closed = closed || full[end].right === 'repeat-end';
        if (full[end + 1].left === 'repeat-start' || ((closed || numbers(full[end]).length) && !numbers(full[end + 1]).length)) break;
      }
      const group = full.slice(i, end + 1);
      const passes = Math.max(...group.map((m) => Math.max(m.plays, ...numbers(m))));
      const written = group.some((m) => numbers(m).length > 1);
      for (let pass = written ? 1 : passes; pass <= passes; pass++) {
        const seen = out.form.length;
        group.forEach((m, k) => {
          const nums = numbers(m);
          if (written && nums.length && !nums.includes(pass)) return;
          const again = written && pass > 1;
          const signs = !written ? m.signs : m.signs.filter((s) => !/^PLAY \d/.test(s) && (pass === passes || (nums.length && Math.max(...nums) === pass)));
          out.bars.push(bars[i + k]);
          out.form.push(Object.assign({}, m, { signs, section: again && !nums.length ? '' : m.section }, written ? { left: '', right: '', ending: '', plays: 0 } : null));
        });
        if (out.form.length === seen) break;
      }
      i = end + 1;
    }
    return out;
  }

  function writeChart(meta, givenBars, givenForm, barsPerRow) {
    let bars = givenBars;
    let form = givenForm;
    if (form.some((m) => /\d\D+\d/.test(m.ending || ''))) ({ bars, form } = unrollEndings(bars, form));
    const out = [];
    const put = (k, v) => v && out.push(k + ': ' + v);
    put('Title', meta.title);
    put('Composer', meta.composer);
    put('Style', meta.style);
    put('Key', meta.key);
    put('Tempo', meta.tempo);
    put('Time', meta.time);
    const tempos = form.map((m, i) => [i + 1, m.bpm]).filter((t) => t[1]);
    const map = tempos.filter((t, i) => !i || t[1] !== tempos[i - 1][1]);
    if (map.length > 1) put('Tempo Map', map.map((t) => t.join('=')).join(' '));
    let meter = meta.time || '4/4';
    let row = '';
    let inRow = 0;
    const flush = () => { if (row) out.push(row); row = ''; inRow = 0; };
    bars.forEach((chords, i) => {
      const m = form[i] || { signs: [] };
      if (m.section || !i) {
        flush();
        out.push('', '- ' + (m.section || 'Main'));
      }
      if (inRow >= barsPerRow || (m.left === 'repeat-start' && inRow)) flush();
      if (!row) row = m.left === 'repeat-start' ? '|:' : '|';
      if (m.meter && m.meter !== meter) {
        meter = m.meter;
        row += ' ' + meter.replace('/', ':');
      }
      const first = (m.ending || '').match(/\d+/);
      row += (first ? ' ' + first[0] + '.' : '') + ' ' + (chords || 'N.C.') + (m.signs.length ? ' "' + m.signs.join(' · ') + '"' : '') +
        (m.right === 'repeat-end' ? ' :|' : i === bars.length - 1 ? ' |]' : ' |');
      inRow++;
    });
    flush();
    return out.join('\n').trim();
  }

  root.MusicXmlForm = { readForm, writeChart };
})(typeof window !== 'undefined' ? window : globalThis);
