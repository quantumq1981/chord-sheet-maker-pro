/**
 * recognitionBridge.js — the seam between the vendored recognition engine and
 * this app's CSMPN pipeline (browser global + `window.RecognitionBridge`).
 *
 * `recognitionEngine.mjs` is a native ES module (vendored verbatim from
 * Tab-Translator-Pro; see recognitionEngine.provenance.json). `index.html` and
 * every root module here are classic scripts, so they cannot `import` it. This
 * file is the one place that crosses that line, via a LAZY dynamic import:
 *
 *   - Lazy because the engine is ~170 KB of binary-format parsers. Loading it on
 *     boot would cost that parse on every visit, on iOS Safari, for a user who
 *     may never open a Guitar Pro file. It loads on the first import instead.
 *   - Dynamic `import()` works inside a classic script and resolves against the
 *     document base URL, which is where CI copies the engine — so the same
 *     specifier is correct in dev, in `dist/`, and under the GitHub Pages
 *     sub-path.
 *
 * Everything except `loadEngine`/`importBinary` is pure and unit-tested; the two
 * runtime functions are the only browser-dependent parts.
 */
(function () {
  var ENGINE_URL = './recognitionEngine.mjs';

  // Memoised so a second import doesn't refetch or re-evaluate the module.
  var _enginePromise = null;

  function loadEngine() {
    if (!_enginePromise) {
      // Written as a literal, not as ENGINE_URL: scripts/verify-deploy-assets.mjs
      // follows dynamic imports to prove the engine actually ships, and it can
      // only read a string. A test pins the two spellings together.
      _enginePromise = import('./recognitionEngine.mjs').catch(function (err) {
        _enginePromise = null; // a failed load must not poison later attempts
        throw err;
      });
    }
    return _enginePromise;
  }

  // ── Pure helpers ──────────────────────────────────────────────────────────

  /**
   * A readable chart title from a filename: drop the extension, turn separators
   * into spaces, collapse whitespace. Guitar Pro's own metadata does not survive
   * into the engine's score shape, so the filename is what we have.
   */
  function chartTitleFromFilename(name) {
    if (!name) return '';
    return String(name)
      .replace(/\.[A-Za-z0-9]{1,6}$/, '')
      .replace(/[_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * How much harmony a part actually carries.
   *
   * A multi-track Guitar Pro file has one score per instrument, and only some of
   * them state the changes. Two signals, both read off the parsed events:
   *   - events sounding 3+ notes at once (a part that COMPS, not a melody line)
   *   - how many distinct chord symbols it names (harmonic variety, not one vamp)
   *
   * Weighted 2:1 toward comping, because a busy single-note lead line can name
   * many symbols without ever stating a chord. Bass, lead and percussion tracks
   * score ~0 on the first term, which is what keeps them from winning.
   */
  function partHarmonyScore(score) {
    if (!score || !score.bars || !score.bars.length) return 0;
    var chordy = 0;
    var symbols = Object.create(null);
    var distinct = 0;
    for (var i = 0; i < score.bars.length; i++) {
      var events = score.bars[i].events || [];
      for (var j = 0; j < events.length; j++) {
        var ev = events[j];
        if (ev.midis && ev.midis.length >= 3) chordy++;
        var sym = ev.symbol;
        if (sym && sym !== '—' && sym !== 'N.C.' && !symbols[sym]) {
          symbols[sym] = true;
          distinct++;
        }
      }
    }
    return chordy * 2 + distinct;
  }

  /**
   * Index of the part that best states the changes. Ties keep the earlier part,
   * which puts the file's own track order in charge when the scores agree.
   * Returns 0 for an empty list so callers always have a valid index.
   */
  function pickChordPart(scores) {
    var best = 0;
    var bestScore = -1;
    for (var i = 0; i < (scores || []).length; i++) {
      var s = partHarmonyScore(scores[i]);
      if (s > bestScore) {
        bestScore = s;
        best = i;
      }
    }
    return best;
  }

  /** Counts for the status line and the Import Details panel. */
  function importSummary(score) {
    var bars = (score && score.bars) || [];
    var sections = 0;
    var chords = 0;
    for (var i = 0; i < bars.length; i++) {
      if (bars[i].section) sections++;
      chords += (bars[i].events || []).length;
    }
    return {
      bars: bars.length,
      sections: sections || 1,
      chords: chords,
      parts: ((score && score.parts) || []).length || 1,
      tuning: (score && score.tuning) || '',
      capo: (score && score.capo) || 0,
    };
  }

  /**
   * Duration-weighted pitch classes sounding in one bar across EVERY parsed
   * part, plus the lowest sounding note's pitch class.
   *
   * The chosen part states the changes most of the time, but it goes melodic or
   * drops out over intros, solos and turnarounds — and the harmony is still
   * there, in the other instruments.
   */
  function harvestBarPitches(scores, index) {
    var weights = Object.create(null);
    var lowest = Infinity;
    var pc = function (m) {
      return ((m % 12) + 12) % 12;
    };
    for (var s = 0; s < (scores || []).length; s++) {
      var bars = scores[s] && scores[s].bars;
      var bar = bars && bars[index];
      if (!bar) continue;
      var events = bar.events || [];
      for (var e = 0; e < events.length; e++) {
        var ev = events[e];
        var midis = ev.midis || [];
        var w = Math.max(ev.qdur != null ? ev.qdur : ev.durBeats || 1, 0.25);
        for (var m = 0; m < midis.length; m++) {
          weights[pc(midis[m])] = (weights[pc(midis[m])] || 0) + w;
          if (midis[m] < lowest) lowest = midis[m];
        }
      }
    }
    return { weights: weights, bassPc: lowest === Infinity ? null : pc(lowest) };
  }

  /**
   * Recover the harmony of bars the chosen part leaves empty.
   *
   * Without this a chart imported from a multi-track file comes back nearly half
   * N.C. — measured at 45% of bars on Peg and 49% on Kid Charlemagne — because
   * the guitar rests while the band plays. This is the same recovery this app's
   * own Guitar Pro importer does (Sprint 19), reading the engine's parsed notes
   * instead of AlphaTab's, and through the same ChordTheory oracle.
   *
   * Only genuinely empty bars are touched, so a part that states its own chords
   * is never second-guessed. ChordTheory requires two structural pitch classes
   * before it will name anything, so a lone passing note or real silence stays
   * an honest N.C.
   *
   * Returns a new score; the engine's own object is not mutated.
   */
  function recoverEmptyBars(score, scores, opts) {
    var theory = (typeof window !== 'undefined' && window.ChordTheory) || null;
    if (!theory || !theory.recognizeChordFromPcs || !score || !score.bars) return score;
    opts = opts || {};

    var beatsPerBar = (score.timeSig && score.timeSig[0]) || 4;
    var recovered = 0;
    var bars = score.bars.map(function (bar, index) {
      if ((bar.events || []).length) return bar;
      var harvest = harvestBarPitches(scores, index);
      var symbol = theory.recognizeChordFromPcs(harvest.weights, harvest.bassPc, {
        key: opts.key || null,
      });
      if (!symbol) return bar;
      recovered++;
      // A synthetic whole-bar event. No frets: this harmony was assembled from
      // several instruments, so there is no one fingering to claim.
      var event = {
        symbol: symbol,
        beat: 0,
        durBeats: beatsPerBar,
        qbeat: 0,
        qdur: beatsPerBar,
        midis: [],
        recovered: true,
      };
      var next = {};
      for (var k in bar) if (Object.prototype.hasOwnProperty.call(bar, k)) next[k] = bar[k];
      next.events = [event];
      return next;
    });

    if (!recovered) return score;
    var out = {};
    for (var k2 in score) if (Object.prototype.hasOwnProperty.call(score, k2)) out[k2] = score[k2];
    out.bars = bars;
    out.recoveredBars = recovered;
    return out;
  }

  /**
   * A tab PDF carries no chord symbols — the harmony is in the fret numbers. So
   * this reads the digits' geometry (which string, which column, which measure)
   * and names the chord each column sounds.
   *
   * `tokens` are `{ page, x, y, val }` with y measured DOWNWARD from the top of
   * the page — the caller does the pdfjs extraction, since that is the only
   * browser-dependent part.
   *
   * Returns null rather than a near-empty chart when too little survives: a
   * scanned (image-only) PDF produces no digits at all, and half a bar is worse
   * than an honest failure that lets the caller try another importer.
   */
  async function importTabPdf(tokens, opts) {
    opts = opts || {};
    if (!tokens || tokens.length < 12) return null;
    var engine = await loadEngine();

    var chart = engine.buildChart(tokens);
    if (!chart || !chart.systemsFound || !chart.columnsFound) return null;

    var score = engine.buildScore(chart, opts.useSharp !== false);
    if (!score || !score.bars || score.bars.length < 2) return null;

    var key = engine.analyzeKey(score);
    var csmpn = engine.scoreToCSMPN(score, {
      title: opts.title || 'Imported tab',
      key: key,
      tempo: opts.tempo || 0,
      useSharp: opts.useSharp !== false,
      // The frets belong to a specific transcription, not to a chord shape the
      // player should be shown, and there is no reliable onset timing here.
      tab: false,
      hybrid: false,
    });

    return {
      csmpn: csmpn,
      score: score,
      summary: importSummary(score),
      systems: chart.systemsFound,
      columns: chart.columnsFound,
      key: engine.keyName(key, opts.useSharp !== false) || '',
    };
  }

  /**
   * An ENGRAVED score PDF (Ultimate Guitar "Pro", MuseScore, Finale): staves or TAB with the
   * chord symbols printed above them. The engine reads the page the way a player does — staff and
   * bar lines from the drawing, chords from the text, each chord in the bar under it — so the title,
   * the tuning letters, dead notes and fingerings are never taken for chords.
   *
   * `pages` are pdf.js objects, one per page: { textContent, viewport, operatorList, fontNames }.
   *
   * Returns null when the PDF isn't one (no staves, or none with a chord above it), so the caller
   * can go on to the readers for plain-text chord sheets.
   */
  async function importScorePdf(pages, OPS, opts) {
    opts = opts || {};
    var engine = await loadEngine();
    var read = engine.pdfChordPages(
      (pages || []).map(function (p) {
        return engine.pdfPageVectors(p.textContent, p.viewport, p.operatorList, OPS, { fontNames: p.fontNames || {} });
      })
    );
    if (!read.ok) return null;

    var title = read.title || opts.title || 'Imported chart';
    // The chords stay as printed: chordPageScore marks them `written`, so nothing renames them.
    var score = engine.chordPageScore(read.pages, { title: title, tempo: read.tempo });
    var key = engine.analyzeKey(score);
    var csmpn = engine.scoreToCSMPN(score, {
      title: title,
      composer: read.artist,
      key: key,
      tempo: read.tempo || 0,
      // Only what the page says: a score with no tuning line gets no Tuning header.
      tuning: /^E\s*A\s*D\s*G\s*B\s*E$/i.test(read.tuning || '') ? 'Standard' : read.tuning || '',
      // No frets and no exact beats in a chord symbol.
      tab: false,
      hybrid: false,
    });

    // Words that look like a chord but can't be read: never dropped in silence.
    var unread = [];
    read.pages.forEach(function (p) {
      p.reads.forEach(function (r, i) {
        var word = p.layout.tokens[i].text;
        if (!r && unread.indexOf(word) < 0) unread.push(word);
      });
    });
    var silent = score.bars.filter(function (b) {
      return !b.events.length || b.events[0].held;
    }).length;

    return {
      csmpn: csmpn,
      score: score,
      chords: read.chords,
      unread: unread,
      silentBars: silent,
      numbering: read.numbering,
      key: engine.keyName(key, true) || '',
      summary: importSummary(score),
    };
  }

  // ── Runtime ───────────────────────────────────────────────────────────────

  /**
   * Read a Guitar Pro (3–8 / GPX), Power Tab or MusicXML file into CSMPN.
   *
   * Steps, in order, and why each is here:
   *  1. Parse part 0 to learn the part list (the engine routes by magic bytes,
   *     so the extension is only ever a hint).
   *  2. Re-parse every part and pick the one that carries the harmony. Track 0
   *     is usually a vocal or lead line — defaulting to it would hand back a
   *     melody transcribed as chords.
   *  3. Simplify when the chosen part is melodic (an arpeggiated or single-note
   *     part), so it reads as one chord per bar instead of one chord per note.
   *  4. Emit CSMPN through the engine's own exporter, which already speaks this
   *     app's native bar syntax plus {tab} voicings and {hybrid} rhythm.
   *
   * `opts.partIndex` skips step 2 — that is the path the part picker uses.
   */
  async function importBinary(bytes, opts) {
    opts = opts || {};
    var engine = await loadEngine();
    var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var name = opts.filename || '';
    var useSharp = opts.useSharp !== false;

    var first = await engine.parseGuitarProOrXML(u8, name, useSharp, 0);
    var parts = first.parts || [];

    // Every part is parsed, not just the chosen one: the chooser needs them all
    // to compare, and the harmony recovery below needs them all to read from.
    var scores = [first];
    for (var i = 1; i < parts.length; i++) {
      scores.push(await engine.parseGuitarProOrXML(u8, name, useSharp, i));
    }
    // HARMONY: every pitched part read together (voices and drums left out). Offered for
    // MusicXML and MIDI with several parts, and the default for a multi-instrument
    // transcription — a zipped score (Muscriptor's sheets zip) or a MIDI file — where no part
    // states the changes on its own (no chord symbols, piano alone ≠ piano + bass).
    var HP = engine.HARMONY_PART;
    var harmony = HP != null && parts.length > 1 && (first.source === 'musicxml' || first.source === 'midi');
    var multiInstrument = first.source === 'midi' || (u8[0] === 0x50 && u8[1] === 0x4b && first.source === 'musicxml');
    var index = opts.partIndex != null ? opts.partIndex : harmony && multiInstrument ? HP : pickChordPart(scores);
    var score = harmony && index === HP ? await engine.parseGuitarProOrXML(u8, name, useSharp, HP) : scores[index] || first;
    if (!(harmony && index === HP) && !scores[index]) index = 0;

    // An arpeggiated or single-note part would otherwise export one chord per
    // note; collapsing it to one chord per bar is what makes it a chart. The
    // Harmony reading is per-onset too, so it is condensed the same way.
    var melodic = engine.isMelodicScore(score);
    var charted = melodic || score.merged ? engine.simplifyScore(score, useSharp) : score;
    // Pro chord names for the merged reading (no 6/9 or sus2 soup, no minor-triad slashes).
    if (score.merged && engine.respellScore) charted = engine.respellScore(charted, 'chart', { useSharp: useSharp });

    var key = engine.analyzeKey(charted);
    // Bars the chosen part rests through get their harmony from the other parts
    // (the Harmony reading already reads them all).
    if (!score.merged) charted = recoverEmptyBars(charted, scores, { key: engine.keyName(key, useSharp) });
    // Chord roots and slash basses spelled for the key (Dbmaj7 in F minor) — the family's
    // choice since 2026-10-25; only on the default ♯♭ spelling.
    var spellKey = useSharp && !!key && typeof engine.spellScoreForKey === 'function';
    if (spellKey) charted = engine.spellScoreForKey(charted, key);
    var csmpn = engine.scoreToCSMPN(charted, {
      title: opts.title || chartTitleFromFilename(name) || 'Imported chart',
      key: key,
      tempo: score.tempo,
      useSharp: useSharp,
      spellKey: spellKey,
      tab: opts.tab !== false,
      hybrid: opts.hybrid !== false,
    });

    return {
      csmpn: csmpn,
      score: charted,
      rawScore: score,
      parts: parts,
      partIndex: index,
      melodic: melodic,
      recoveredBars: charted.recoveredBars || 0,
      harmony: harmony,
      harmonyPart: HP,
      merged: !!score.merged,
      mergedParts: score.mergedParts || [],
      // A zipped score's MusicXML, for the Tab View (AlphaTab reads MusicXML, not the zip).
      notationBytes:
        u8[0] === 0x50 && u8[1] === 0x4b && first.source === 'musicxml' && typeof first._xml === 'string' && typeof TextEncoder !== 'undefined'
          ? new TextEncoder().encode(first._xml)
          : null,
      key: (spellKey ? engine.keyNameForKey(key) : engine.keyName(key, useSharp)) || '',
      summary: importSummary(charted),
      format: score.source || '',
    };
  }

  window.RecognitionBridge = {
    ENGINE_URL: ENGINE_URL,
    loadEngine: loadEngine,
    chartTitleFromFilename: chartTitleFromFilename,
    partHarmonyScore: partHarmonyScore,
    harvestBarPitches: harvestBarPitches,
    recoverEmptyBars: recoverEmptyBars,
    importTabPdf: importTabPdf,
    importScorePdf: importScorePdf,
    pickChordPart: pickChordPart,
    importSummary: importSummary,
    importBinary: importBinary,
  };
})();
