import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Editor,
  example,
  resolve,
  validate,
} from "../packages/editor/state.ts";
import { rate } from "../packages/protocol/index.ts";
test("a spelling correction keeps stable times and original text through undo and redo", () => {
  const e = new Editor(example("demo")),
    original = e.doc.phrases[0].words[0];
  e.change((d) => (d.phrases[0].words[0].text = "Each"));
  assert.deepEqual(e.doc.phrases[0].words[0], { ...original, text: "Each" });
  e.history();
  assert.deepEqual(e.doc.phrases[0].words[0], original);
  e.history(true);
  assert.equal(e.doc.revision, 3);
  assert.throws(() => e.change((d) => (d.phrases[0].words[1].start = 0)));
  assert.equal(e.doc.revision, 3);
});
test("split and merge retain IDs and inserted words are flagged", () => {
  const e = new Editor(example("demo")),
    before = e.doc.phrases[2].words;
  e.split(2, 2);
  e.merge(2);
  assert.deepEqual(e.doc.phrases[2].words, before);
  e.insert(2, 1);
  assert.equal(e.doc.phrases[2].words[2].review, true);
  validate(e.doc);
});
test("local changes survive an inherited font change", () => {
  const s = resolve(
    { font: "Arial" },
    { motion: "Pop", font: null },
    { color: "#00ff00", motion: null },
  );
  assert.equal(s.font, "Arial");
  assert.equal(s.motion, "Pop");
  assert.equal(s.color, "#00ff00");
});
test("preserves exact fractional sequence rates", () => {
  assert.deepEqual(rate("8475667200"), { num: 30000, den: 1001 });
  assert.deepEqual(rate("10594584000"), { num: 24000, den: 1001 });
});
