/*
 * vtDrawing.test.mjs — renderer.js hands VexFlow 3 its modifiers the way version 3 takes them.
 * The {vt} parser was never on the live site, so nobody saw that the drawing code was written
 * for version 4: every chord name, accidental, lyric and articulation threw.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

/** The parts of VexFlow 3.0.9 that makeStaveNoteFromEvent uses (names and values from its source). */
function vexflow3() {
  class Modifier {
    static Position = { LEFT: 1, RIGHT: 2, ABOVE: 3, BELOW: 4 };
    setNote(note) {
      this.note = note;
    }
    setIndex(i) {
      this.index = i;
    }
  }
  const kind = (name) =>
    class extends Modifier {
      kind = name;
      constructor(value) {
        super();
        this.value = value;
      }
      setPosition(p) {
        this.position = p;
        return this;
      }
      setVerticalJustification(v) {
        this.vertical = v;
        return this;
      }
      setFont() {
        return this;
      }
    };
  const Annotation = kind('text');
  Annotation.VerticalJustify = { TOP: 1, CENTER: 2, BOTTOM: 3, CENTER_STEM: 4 };
  class StaveNote {
    modifiers = [];
    constructor(o) {
      Object.assign(this, o);
    }
    addModifier(index, modifier) {
      modifier.setNote(this); // throws when the two are swapped, as the real one does
      modifier.setIndex(index);
      this.modifiers.push(modifier);
      return this;
    }
    addDotToAll() {
      this.dotted = true;
    }
  }
  return {
    Modifier,
    Annotation,
    StaveNote,
    GraceNote: class {
      constructor(o) {
        Object.assign(this, o);
      }
    },
    Accidental: kind('accidental'),
    Articulation: kind('articulation'),
    GraceNoteGroup: kind('grace'),
  };
}

const ctx = vm.createContext({ console });
ctx.window = ctx;
vm.runInContext(read('vexflowNotation.js'), ctx);
const src = read('renderer.js');
const from = src.indexOf('function makeStaveNoteFromEvent(');
vm.runInContext(src.slice(from, src.indexOf('\nfunction ', from + 10)), ctx);

const VF = vexflow3();
const note = (vt) => {
  const { clef, measures } = ctx.VTNotationUtils.parseVexFlowBlock(vt);
  return ctx.makeStaveNoteFromEvent(VF, clef, measures[0].events[0]);
};
const mods = (n) => n.modifiers.map((m) => [m.kind, m.index, m.value, m.vertical ?? m.position]);

test('accidentals land on their own note of the chord', () => {
  assert.deepEqual(mods(note('<C#4 E4 Bb4>/q')), [
    ['accidental', 0, '#', undefined],
    ['accidental', 2, 'b', undefined],
  ]);
});

test('chord names and directions go above, lyrics and dynamics below', () => {
  assert.deepEqual(mods(note('C4/q[chord="Cm7",dyn="mf",text="rit.",lyric="Hey"]')), [
    ['text', 0, 'Cm7', 1],
    ['text', 0, 'mf', 3],
    ['text', 0, 'rit.', 1],
    ['text', 0, 'Hey', 3],
  ]);
});

test('articulations and grace notes are attached; dots are kept', () => {
  const n = note('C4/q.[staccato,accent,grace="D4/16 E4/16"]');
  assert.equal(n.dotted, true);
  assert.deepEqual(
    mods(n).map((m) => m[0]),
    ['articulation', 'articulation', 'grace']
  );
  assert.equal(n.modifiers[0].value, 'a.');
  assert.equal(n.modifiers[0].position, 3);
  assert.equal(n.modifiers[2].value.length, 2);
});
