/* =========================================================
   roadMapPlayers.js — one set of controls over a recording, a MIDI file and a YouTube or Vimeo video
   (window.RoadMapPlayers). midiClock is pure (tests/mediaSync.test.mjs); the players are browser glue.

   Every player answers the same calls, so the Road Map never asks what it is playing:
     duration · play() · pause() · isPlaying() · currentTime() · seek(sec) · setLoop(a, b) · onEnded(fn) · close()
   A MIDI player also has tracks[] and setTrack(i, { mute, solo }).
   Recordings play through AudioCapture.createFilePlayer, which loops on the sample.

   The videos are driven by messages to their frame (the same ones their own scripts send), so no script from
   another site runs in this page. Their loop jumps back when the end is passed: a fraction of a second late.
========================================================= */
(function (root) {
  'use strict';

  /** parseMidi's result in seconds: every tempo and meter change followed. */
  function midiClock(parsed) {
    const ppq = parsed.ppq;
    const tempos = (parsed.tempos || []).slice().sort((a, b) => a.tick - b.tick);
    const meters = (parsed.meters || []).slice().sort((a, b) => a.tick - b.tick);
    const marks = [{ tick: 0, sec: 0, spt: 60 / 120 / ppq }];
    tempos.forEach((t) => {
      const last = marks[marks.length - 1];
      const m = { tick: t.tick, sec: last.sec + (t.tick - last.tick) * last.spt, spt: 60 / t.bpm / ppq };
      if (t.tick === last.tick) marks[marks.length - 1] = m;
      else marks.push(m);
    });
    const secAt = (tick) => {
      let i = marks.length - 1;
      while (i > 0 && marks[i].tick > tick) i--;
      return marks[i].sec + (tick - marks[i].tick) * marks[i].spt;
    };
    const end = parsed.notes.reduce((m, n) => Math.max(m, n.start + n.dur), 0);
    const downbeats = [];
    let tick = 0;
    let k = -1;
    let len = ppq * 4;
    while (tick < end && downbeats.length < 5000) {
      while (k + 1 < meters.length && meters[k + 1].tick <= tick) {
        k++;
        len = Math.max(1, (ppq * 4 * meters[k].num) / meters[k].den);
      }
      downbeats.push(secAt(tick));
      tick += len;
    }
    const tracks = [];
    parsed.notes.forEach((n) => {
      // one part per track and channel: a single-track file still has its instruments apart
      const id = n.track + ':' + n.channel;
      let t = tracks.find((x) => x.id === id);
      if (!t) {
        const info = parsed.tracks[n.track] || { name: '', programs: {} };
        const program = info.programs[n.channel];
        t = { id, name: '', given: info.name, bass: (program >= 32 && program < 40) || /bass/i.test(info.name), notes: [] };
        tracks.push(t);
      }
      t.notes.push({ midi: n.midi, at: secAt(n.start), dur: secAt(n.start + n.dur) - secAt(n.start) });
    });
    tracks.forEach((t, i) => {
      const twins = tracks.filter((x) => x.given === t.given);
      t.name = (t.given || 'Part ' + (i + 1)) + (t.given && twins.length > 1 ? ' ' + (twins.indexOf(t) + 1) : '');
      t.notes.sort((a, b) => a.at - b.at);
    });
    return { duration: secAt(end), downbeats, tracks };
  }

  const LOOK = 0.7; // seconds scheduled ahead
  const TICK = 120;

  function midiPlayer(clock) {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) throw new Error('This browser has no Web Audio support.');
    const ctx = new AC();
    const out = ctx.createDynamicsCompressor();
    out.connect(ctx.destination);
    const state = clock.tracks.map((t) => {
      const g = ctx.createGain();
      g.connect(out);
      return { name: t.name, mute: false, solo: false, gain: g };
    });
    const live = new Set();
    let playing = false;
    let pos = 0; // where the song stood at `since`
    let since = 0;
    let loop = null;
    let nextAt = 0; // the clock time and song time scheduled up to
    let nextPos = 0;
    let timer = null;
    let ended = null;
    let session = null;

    function levels() {
      const solo = state.some((t) => t.solo);
      state.forEach((t) => t.gain.gain.setTargetAtTime(t.mute || (solo && !t.solo) ? 0 : 1, ctx.currentTime, 0.01));
    }

    function strike(track, i, note, at) {
      const osc = ctx.createOscillator();
      const cut = ctx.createBiquadFilter();
      const amp = ctx.createGain();
      const len = Math.max(0.08, Math.min(8, note.dur));
      osc.type = 'sawtooth';
      osc.frequency.value = 440 * Math.pow(2, (note.midi - 69) / 12);
      cut.type = 'lowpass';
      cut.frequency.setValueAtTime(track.bass ? 1400 : 3200, at);
      cut.frequency.exponentialRampToValueAtTime(track.bass ? 380 : 900, at + 0.25);
      amp.gain.setValueAtTime(0, at);
      amp.gain.linearRampToValueAtTime(track.bass ? 0.3 : 0.14, at + 0.008);
      amp.gain.setTargetAtTime(track.bass ? 0.2 : 0.08, at + 0.01, 0.2);
      amp.gain.setTargetAtTime(0, at + len, 0.03);
      osc.connect(cut).connect(amp).connect(state[i].gain);
      osc.start(at);
      osc.stop(at + len + 0.25);
      live.add(osc);
      osc.onended = () => { live.delete(osc); amp.disconnect(); };
    }

    function pump() {
      const until = ctx.currentTime + LOOK;
      while (playing && nextAt < until) {
        const stop = loop ? loop.b : clock.duration;
        const span = Math.min(until - nextAt, stop - nextPos);
        if (span > 0) clock.tracks.forEach((t, i) => {
          let lo = 0;
          let hi = t.notes.length;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (t.notes[mid].at < nextPos) lo = mid + 1; else hi = mid; }
          for (; lo < t.notes.length && t.notes[lo].at < nextPos + span; lo++) {
            const at = nextAt + t.notes[lo].at - nextPos;
            if (at > ctx.currentTime - 0.05) strike(t, i, t.notes[lo], Math.max(at, ctx.currentTime));
          }
        });
        nextAt += Math.max(0, span);
        nextPos += Math.max(0, span);
        if (nextPos < stop - 1e-6) continue;
        if (!loop) break;
        nextPos = loop.a;
      }
      if (!loop && playing && api.currentTime() >= clock.duration) {
        halt();
        pos = 0;
        if (ended) ended();
      }
    }

    function hold(on) {
      try {
        const as = root.navigator.audioSession;
        if (!as) return;
        if (on && as.type !== 'playback') { session = as.type; as.type = 'playback'; }
        else if (!on && session != null) { as.type = session; session = null; }
      } catch (_) { /* best effort */ }
    }

    function halt() {
      playing = false;
      clearInterval(timer);
      live.forEach((o) => { try { o.stop(); } catch (_) { /* already stopped */ } });
      live.clear();
      hold(false);
    }

    const api = {
      duration: clock.duration,
      tracks: state,
      setTrack(i, change) { Object.assign(state[i], change); levels(); },
      isPlaying: () => playing,
      currentTime() {
        if (!playing) return pos;
        const t = pos + ctx.currentTime - since;
        return loop && t >= loop.b ? loop.a + ((t - loop.a) % (loop.b - loop.a)) : Math.min(clock.duration, t);
      },
      async play() {
        if (playing) return;
        if (ctx.state !== 'running') await ctx.resume(); // inside the tap: iOS starts every context asleep
        if (playing) return;
        if (pos >= clock.duration) pos = 0;
        if (loop && (pos < loop.a || pos >= loop.b)) pos = loop.a;
        hold(true);
        since = nextAt = ctx.currentTime + 0.05;
        nextPos = pos;
        playing = true;
        pump();
        timer = setInterval(pump, TICK);
      },
      pause() {
        if (!playing) return;
        pos = Math.max(0, api.currentTime());
        halt();
      },
      async seek(sec) {
        const on = playing;
        api.pause();
        pos = Math.max(0, Math.min(clock.duration, sec || 0));
        if (on) await api.play();
      },
      async setLoop(a, b) {
        const on = playing;
        api.pause();
        loop = a != null && b - a >= 0.05 ? { a, b: Math.min(b, clock.duration) } : null;
        if (on) await api.play();
      },
      onEnded(fn) { ended = fn; },
      close() { halt(); ctx.close(); },
    };
    return api;
  }

  /** frame = the <iframe> already in the page, its src from MediaSync.videoSrc. */
  function videoPlayer(frame, video) {
    const yt = video.provider === 'youtube';
    const home = yt ? 'https://www.youtube-nocookie.com' : 'https://player.vimeo.com';
    let ready = false;
    let waiting = []; // what was asked before the frame answered
    let playing = false;
    let at = 0;
    let when = 0;
    let duration = 0;
    let loop = null;
    let ended = null;
    let failed = null;
    const post = (m) => frame.contentWindow && frame.contentWindow.postMessage(JSON.stringify(m), home);
    const say = (m) => (ready ? post(m) : waiting.push(m));
    const call = (name, value) => say(yt ? { event: 'command', func: name, args: value === undefined ? [] : [].concat(value) }
      : value === undefined ? { method: name } : { method: name, value });
    const tell = (time) => { at = time; when = Date.now(); };
    const setPlaying = (on) => { if (on !== playing) { at = api.currentTime(); when = Date.now(); playing = on; } };

    function onReady() {
      if (ready) return;
      ready = true;
      if (!yt) ['timeupdate', 'play', 'pause', 'finish'].forEach((value) => post({ method: 'addEventListener', value }));
      waiting.forEach(post);
      waiting = [];
    }

    function onMessage(e) {
      if (e.source !== frame.contentWindow || e.origin !== home) return;
      let d = e.data;
      try { if (typeof d === 'string') d = JSON.parse(d); } catch (_) { return; }
      if (!d || typeof d !== 'object') return;
      if (yt) {
        const info = d.info && typeof d.info === 'object' ? d.info : {};
        if (d.event === 'onReady' || d.event === 'initialDelivery' || d.event === 'infoDelivery') onReady();
        if (d.event === 'onError' && failed) failed();
        if (typeof info.duration === 'number') duration = info.duration;
        if (typeof info.playerState === 'number') {
          setPlaying(info.playerState === 1);
          if (info.playerState === 0 && ended) ended();
        }
        if (typeof info.currentTime === 'number') tell(info.currentTime);
      } else {
        const v = d.data || {};
        if (d.event === 'ready') onReady();
        if (d.event === 'error' && !v.method && failed) failed(); // with a method it is one refused command, not the video
        if (typeof v.duration === 'number') duration = v.duration;
        if (typeof v.seconds === 'number') tell(v.seconds);
        if (d.event === 'play') setPlaying(true);
        if (d.event === 'pause') setPlaying(false);
        if (d.event === 'finish') { setPlaying(false); if (ended) ended(); }
      }
      if (loop && playing && at >= loop.b) api.seek(loop.a);
    }

    // YouTube's frame reports only to a page that has said it is listening, and it may not be up yet
    const knock = setInterval(() => { if (ready) clearInterval(knock); else if (yt) post({ event: 'listening', id: 'roadmap', channel: 'widget' }); }, 400);
    const watch = setInterval(() => { if (loop && playing && api.currentTime() >= loop.b) api.seek(loop.a); }, 100);
    root.addEventListener('message', onMessage);

    const api = {
      get duration() { return duration; },
      isPlaying: () => playing,
      currentTime: () => (playing ? at + (Date.now() - when) / 1000 : at),
      async play() { call(yt ? 'playVideo' : 'play'); },
      pause() { call(yt ? 'pauseVideo' : 'pause'); },
      async seek(sec) { tell(sec); if (yt) call('seekTo', [sec, true]); else call('setCurrentTime', sec); },
      async setLoop(a, b) { loop = a != null && b > a ? { a, b } : null; if (loop && (api.currentTime() < a || api.currentTime() >= b)) await api.seek(a); },
      onEnded(fn) { ended = fn; },
      onError(fn) { failed = fn; },
      close() { clearInterval(knock); clearInterval(watch); root.removeEventListener('message', onMessage); },
    };
    return api;
  }

  root.RoadMapPlayers = { midiClock, midiPlayer, videoPlayer };
})(typeof window !== 'undefined' ? window : globalThis);
