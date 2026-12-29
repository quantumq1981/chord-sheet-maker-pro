// W3 part 3 (2026-12-12): "Edit a tab or score in Chord Sheet Maker" — the csm:edit:v1 sender
// (contract: chord-sheet-maker/docs/HANDOFF-CONTRACT.md, "Edit in Chord Sheet Maker").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const between = (a, b) => {
  const i = html.indexOf(a);
  return i < 0 ? '' : html.slice(i, html.indexOf(b, i + a.length));
};

test('the import menu and the Tools sheet offer it', () => {
  assert.match(
    html,
    /id="btnEditInLab" role="menuitem"[^>]*>Edit a tab or score in Chord Sheet Maker ↗</
  );
  assert.match(
    html,
    /data-tool="btnEditInLab"[^>]*><span class="shareRowName">Edit a tab in Chord Sheet Maker ↗</
  );
});

test('it opens the shared file picker with the edit intent', () => {
  const click = between("document.getElementById('btnEditInLab')", '});');
  assert.match(click, /decodeIntent = 'edit'/);
  assert.match(click, /fileInputDecode\.click\(\)/);
});

// The change handler itself, run with a file, a store and the family contract.
async function pick(intent, name, bytes) {
  const src = between("fileInputDecode.addEventListener('change', ", '\n});');
  const fn = src.slice("fileInputDecode.addEventListener('change', ".length) + '\n}';
  const out = { stored: {}, said: [], went: null };
  const ctx = vm.createContext({
    console: { error() {} },
    TextEncoder,
    TextDecoder,
    btoa,
    atob,
    fileInputDecode: { files: [{ name, arrayBuffer: async () => bytes.buffer }] },
    localStorage: { setItem: (k, v) => (out.stored[k] = v) },
    setStatus: (text) => out.said.push(text),
  });
  vm.runInContext(
    readFileSync(new URL('../vendor/family-contract.js', import.meta.url), 'utf8'),
    ctx
  );
  ctx.window = {
    FamilyContract: ctx.FamilyContract,
    location: { origin: 'https://x.test', assign: (u) => (out.went = u) },
  };
  await vm.runInContext(`let decodeIntent = ${JSON.stringify(intent)}; (${fn})()`, ctx);
  return { ...out, FC: ctx.FamilyContract };
}

test('Edit goes over csm:edit:v1 to Chord Sheet Maker, Decode and Link over ttp:decode:v1', async () => {
  const bytes = new Uint8Array(70000).map((_, i) => i % 251);
  const edit = await pick('edit', 'Peg.gp5', bytes);
  assert.deepEqual(Object.keys(edit.stored), ['csm:edit:v1']);
  assert.equal(edit.went, 'https://x.test/chord-sheet-maker/?import=edit');
  const e = edit.FC.readEditEnvelope(edit.stored['csm:edit:v1']);
  assert.equal(e.ok, true);
  assert.deepEqual(
    [e.value.source, e.value.title, e.value.filename, e.value.open],
    ['chord-sheet-maker-pro', 'Peg', 'Peg.gp5', 'write']
  );
  assert.deepEqual(Buffer.from(e.value.b64, 'base64'), Buffer.from(bytes));

  for (const [intent, sent] of [
    [null, undefined],
    ['link', 'link'],
  ]) {
    const d = await pick(intent, 'Peg.gp5', bytes);
    assert.deepEqual(Object.keys(d.stored), ['ttp:decode:v1']);
    assert.equal(d.went, 'https://x.test/Tab-Translator-Pro/?import=decode');
    assert.equal(d.FC.readDecodeEnvelope(d.stored['ttp:decode:v1']).value.intent, sent);
  }
});

test('a file too large to hand over is refused with a sentence, and nothing is sent', async () => {
  const big = await pick('edit', 'Huge.pdf', new Uint8Array(4_000_000));
  assert.deepEqual([big.stored, big.went], [{}, null]);
  assert.match(big.said.at(-1), /too large/);
});
