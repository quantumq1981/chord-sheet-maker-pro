/* =========================================================
   toast.js — toasts with Undo (window.Toast). UI redesign Phase 6.
   The family rule (docs/FAMILY-DESIGN.md §1): messages are toasts, anything
   destructive gets Undo, and there is no alert / confirm / prompt.

   Same contract as Tab Translator Pro's showToast:
     Toast.show({ text, tone, action: { label, fn }, onCommit, ms }) → id
   A toast ENDS in exactly one of two ways:
     - its action is tapped (e.g. Undo)  → action.fn() runs, onCommit does NOT;
     - it times out or is closed (✕)     → onCommit() runs.
   So a delete is "hide now, really delete in onCommit", and Undo un-hides. If the
   page closes before a toast ends, onCommit never runs — the safe direction.
   At most 3 are shown; a 4th ends the oldest (it commits).

   The queue (createToastQueue) is pure: timers and rendering are injected, so it
   is unit-tested in tests/toast.test.mjs. The DOM host below it is browser glue.
========================================================= */
(function (root) {
  'use strict';

  var MAX_LIVE = 3;

  function createToastQueue(opts) {
    var o = opts || {};
    var setTimer = o.setTimer || function () { return 0; };
    var clearTimer = o.clearTimer || function () {};
    var render = o.render || function () {};
    var onError = o.onError || function () {};
    var live = []; // toasts in order shown
    var timers = {};
    var seq = 0;

    function find(id) {
      for (var i = 0; i < live.length; i++) if (live[i].id === id) return i;
      return -1;
    }

    /** End a toast: how = 'action' | 'timeout' | 'close'. Returns true if it was live. */
    function end(id, how) {
      var i = find(id);
      if (i < 0) return false;
      var t = live[i];
      live.splice(i, 1);
      if (timers[id] != null) clearTimer(timers[id]);
      delete timers[id];
      render(live.slice());
      try {
        if (how === 'action') {
          if (t.action && typeof t.action.fn === 'function') t.action.fn();
        } else if (typeof t.onCommit === 'function') {
          t.onCommit();
        }
      } catch (e) {
        onError(e);
      }
      return true;
    }

    function show(spec) {
      var s = spec || {};
      var hasAction = !!(s.action && s.action.label);
      var t = {
        id: ++seq,
        text: String(s.text == null ? '' : s.text),
        tone: s.tone === 'error' || s.tone === 'ok' || s.tone === 'warn' ? s.tone : 'info',
        action: hasAction ? { label: String(s.action.label), fn: s.action.fn } : null,
        onCommit: typeof s.onCommit === 'function' ? s.onCommit : null,
        ms: typeof s.ms === 'number' ? s.ms : hasAction ? 8000 : 5000,
      };
      while (live.length >= MAX_LIVE) end(live[0].id, 'close');
      live.push(t);
      if (t.ms > 0) {
        timers[t.id] = setTimer(function () {
          end(t.id, 'timeout');
        }, t.ms);
      }
      render(live.slice());
      return t.id;
    }

    /** Commit every live toast (e.g. the page is being left). */
    function flush() {
      while (live.length) end(live[0].id, 'close');
    }

    return {
      show: show,
      end: end,
      flush: flush,
      live: function () {
        return live.slice();
      },
    };
  }

  // ── Browser host ─────────────────────────────────────────────────────────
  // One fixed region (#toastHost) above the bottom bar / mini player. Text is
  // set with textContent (never innerHTML), so a song title can't inject markup.
  var api = { createToastQueue: createToastQueue, MAX_LIVE: MAX_LIVE };

  if (root && root.document) {
    var doc = root.document;
    var host = null;
    function ensureHost() {
      if (host && host.isConnected) return host;
      host = doc.getElementById('toastHost');
      if (!host) {
        host = doc.createElement('div');
        host.id = 'toastHost';
        host.className = 'toastHost';
        doc.body.appendChild(host);
      }
      return host;
    }
    var queue = createToastQueue({
      setTimer: function (fn, ms) {
        return root.setTimeout(fn, ms);
      },
      clearTimer: function (h) {
        root.clearTimeout(h);
      },
      onError: function (e) {
        if (root.console) root.console.error(e);
      },
      render: function (list) {
        var h = ensureHost();
        // Keep the elements of toasts that are still live (focus and screen
        // readers stay put); add new ones, drop ended ones.
        var keep = {};
        list.forEach(function (t) {
          keep[t.id] = true;
        });
        Array.prototype.slice.call(h.children).forEach(function (el) {
          if (!keep[el.dataset.toastId]) el.remove();
        });
        list.forEach(function (t) {
          if (h.querySelector('[data-toast-id="' + t.id + '"]')) return;
          var el = doc.createElement('div');
          el.className = 'toast toast--' + t.tone;
          el.dataset.toastId = String(t.id);
          el.setAttribute('role', t.tone === 'error' ? 'alert' : 'status');
          var msg = doc.createElement('span');
          msg.className = 'toastText';
          msg.textContent = t.text;
          el.appendChild(msg);
          if (t.action) {
            var act = doc.createElement('button');
            act.type = 'button';
            act.className = 'toastAction';
            act.textContent = t.action.label;
            act.addEventListener('click', function () {
              queue.end(t.id, 'action');
            });
            el.appendChild(act);
          }
          var close = doc.createElement('button');
          close.type = 'button';
          close.className = 'toastClose';
          close.setAttribute('aria-label', 'Dismiss');
          close.innerHTML =
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
          close.addEventListener('click', function () {
            queue.end(t.id, 'close');
          });
          el.appendChild(close);
          h.appendChild(el);
        });
      },
    });
    api.show = queue.show;
    api.end = queue.end;
    api.flush = queue.flush;
    api.live = queue.live;
    root.showToast = queue.show;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.Toast = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
