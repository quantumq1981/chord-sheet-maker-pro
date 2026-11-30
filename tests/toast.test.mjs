/*
 * toast.test.mjs — the toast queue (toast.js): the family contract shared with
 * Tab Translator Pro. A toast ends once: its action runs fn and NOT onCommit;
 * a timeout or ✕ runs onCommit. At most 3 live; a 4th commits the oldest.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ctx = vm.createContext({ console });
vm.runInContext(readFileSync(new URL('../toast.js', import.meta.url), 'utf8'), ctx);
const { createToastQueue, MAX_LIVE } = ctx.Toast;

function harness() {
  const timers = new Map();
  let n = 0;
  const renders = [];
  const errors = [];
  const q = createToastQueue({
    setTimer: (fn, ms) => {
      const h = ++n;
      timers.set(h, { fn, ms });
      return h;
    },
    clearTimer: (h) => timers.delete(h),
    render: (list) => renders.push(Array.from(list, (t) => t.id)),
    onError: (e) => errors.push(e),
  });
  const fire = (id) => {
    // run the timer that belongs to toast `id` (the n-th timer set)
    const t = timers.get(id);
    timers.delete(id);
    t.fn();
  };
  return { q, timers, renders, errors, fire };
}

test('Undo runs the action, never onCommit', () => {
  const { q } = harness();
  const log = [];
  const id = q.show({
    text: 'Deleted',
    action: { label: 'Undo', fn: () => log.push('undo') },
    onCommit: () => log.push('commit'),
  });
  assert.equal(q.end(id, 'action'), true);
  assert.deepEqual(log, ['undo']);
  assert.equal(q.end(id, 'close'), false, 'a toast ends only once');
  assert.deepEqual(log, ['undo']);
});

test('a timeout or ✕ commits', () => {
  const { q, fire } = harness();
  const log = [];
  const a = q.show({
    text: 'a',
    action: { label: 'Undo', fn: () => log.push('undo a') },
    onCommit: () => log.push('commit a'),
  });
  const b = q.show({ text: 'b', onCommit: () => log.push('commit b') });
  fire(a); // timer handle 1 belongs to toast a
  q.end(b, 'close');
  assert.deepEqual(log, ['commit a', 'commit b']);
  assert.equal(q.live().length, 0);
});

test('a toast with an action lives longer than a plain message; ms 0 never times out', () => {
  const { q, timers } = harness();
  q.show({ text: 'plain' });
  q.show({ text: 'undoable', action: { label: 'Undo', fn() {} } });
  q.show({ text: 'sticky', ms: 0 });
  const ms = [...timers.values()].map((t) => t.ms);
  assert.deepEqual(ms, [5000, 8000]);
});

test('at most 3 live: a 4th commits the oldest', () => {
  const { q } = harness();
  const log = [];
  const ids = [1, 2, 3, 4].map((i) => q.show({ text: 't' + i, onCommit: () => log.push(i) }));
  assert.equal(MAX_LIVE, 3);
  assert.deepEqual(
    Array.from(q.live(), (t) => t.id),
    ids.slice(1)
  );
  assert.deepEqual(log, [1]);
});

test('ending clears its timer, renders, and a throwing callback cannot break the queue', () => {
  const { q, timers, renders, errors } = harness();
  const id = q.show({
    text: 'x',
    onCommit: () => {
      throw new Error('boom');
    },
  });
  assert.equal(timers.size, 1);
  q.end(id, 'close');
  assert.equal(timers.size, 0);
  assert.equal(errors.length, 1);
  assert.deepEqual(renders.at(-1), []);
  const id2 = q.show({ text: 'still works' });
  assert.equal(q.live()[0].id, id2);
});

test('flush commits everything; tone is normalised; text is a string', () => {
  const { q } = harness();
  const log = [];
  q.show({ text: 1, tone: 'bogus', onCommit: () => log.push('a') });
  q.show({ text: null, tone: 'error', onCommit: () => log.push('b') });
  const [t1, t2] = q.live();
  assert.equal(t1.text, '1');
  assert.equal(t1.tone, 'info');
  assert.equal(t2.text, '');
  assert.equal(t2.tone, 'error');
  q.flush();
  assert.deepEqual(log, ['a', 'b']);
});
