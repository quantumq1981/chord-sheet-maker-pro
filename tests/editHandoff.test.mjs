// W3 part 3 (2026-12-12): "Edit a tab or score in Chord Sheet Maker" — the csm:edit:v1 sender
// (contract: chord-sheet-maker/docs/HANDOFF-CONTRACT.md, "Edit in Chord Sheet Maker").
import { test } from 'node:test';
import assert from 'node:assert/strict';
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

test('the file goes over csm:edit:v1 to ?import=edit, never over ttp:decode:v1', () => {
  const send = between("fileInputDecode.addEventListener('change'", '\n});');
  const edit = send.slice(send.indexOf('if (toLab)'), send.indexOf("if (decodeIntent === 'link')"));
  assert.match(edit, /v: 1, source: 'chord-sheet-maker-pro'/);
  assert.match(edit, /filename: file\.name, b64, open: 'write'/);
  assert.match(edit, /localStorage\.setItem\('csm:edit:v1'/);
  assert.match(edit, /'\/chord-sheet-maker\/\?import=edit'/);
  assert.match(
    edit,
    /import=edit'\);\s*return;\s*}/,
    'returns before the decode envelope is written'
  );
  assert.ok(
    send.indexOf('if (toLab)') < send.indexOf("'ttp:decode:v1'"),
    'checked before the decode write'
  );
  assert.match(send, /b64\.length > 4500000/, 'the same ~3 MB guard');
  assert.match(send, /Couldn't send to \$\{appName\}/, 'errors name the right app');
});
