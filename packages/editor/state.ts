import type { Doc, Style, Word, Phrase } from "../protocol/index.ts";
export const base: Style = {
  font: "System",
  size: 86,
  color: "#ffffff",
  accent: "#ff9066",
  stroke: 0,
  shadow: 4,
  x: 50,
  y: 73,
  motion: "Highlight",
  duration: 220,
  easing: "Ease out",
};
export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2);
export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
export const resolve = (...styles: Style[]) =>
  Object.assign(
    {},
    base,
    ...styles.map((s) =>
      Object.fromEntries(Object.entries(s).filter(([, v]) => v != null)),
    ),
  ) as Style;
export function example(sequence: string): Doc {
  let n = 0;
  const phrases = [
    "Every story has a rhythm.",
    "Start with a single word.",
    "امروز با Premiere Pro ویدیو می‌سازیم.",
    "Make each moment count.",
  ].map((line, i) => {
    const words = line
      .split(" ")
      .map((text) => ({
        id: "w" + n,
        text,
        original: text,
        start: n * 480,
        end: ++n * 480,
        style: {},
      }));
    return { id: "p" + i, style: {}, words };
  });
  return {
    version: 1,
    revision: 0,
    sequence,
    language: "en",
    style: { ...base },
    phrases,
    media: [],
  };
}
export function validate(d: Doc) {
  let end = 0;
  const ids = new Set();
  for (const p of d.phrases) {
    if (!p.words.length || p.words.length > 256 || ids.has(p.id))
      throw Error("Invalid phrase");
    ids.add(p.id);
    for (const w of p.words) {
      if (!w.text.trim() || ids.has(w.id)) throw Error("Enter a word");
      ids.add(w.id);
      if (
        !Number.isSafeInteger(w.start) ||
        !Number.isSafeInteger(w.end) ||
        w.start < end ||
        w.end <= w.start ||
        w.end > 604800000
      )
        throw Error("Word times must increase without overlap");
      end = w.end;
    }
  }
}
export class Editor {
  past: Doc[] = [];
  future: Doc[] = [];
  doc: Doc;
  constructor(doc: Doc) {
    validate(doc);
    this.doc = doc;
  }
  change(update: (d: Doc) => void) {
    const d = clone(this.doc);
    update(d);
    validate(d);
    this.past.push(this.doc);
    if (this.past.length > 50) this.past.shift();
    this.future = [];
    d.revision = this.doc.revision + 1;
    this.doc = d;
  }
  history(redo = false) {
    const d = (redo ? this.future : this.past).pop();
    if (!d) return;
    (redo ? this.past : this.future).push(this.doc);
    this.doc = { ...d, revision: this.doc.revision + 1 };
  }
  split(i: number, j: number) {
    this.change((d) => {
      if (!j) throw Error("Select the first word of the new phrase");
      const p = d.phrases[i];
      d.phrases.splice(i + 1, 0, {
        id: uid(),
        style: clone(p.style),
        words: p.words.splice(j),
      });
    });
  }
  merge(i: number) {
    this.change((d) => {
      const [next] = d.phrases.splice(i + 1, 1);
      if (!next) throw Error("No following phrase");
      d.phrases[i].words.push(...next.words);
    });
  }
  insert(i: number, j: number) {
    this.change((d) => {
      const words = d.phrases[i].words;
      const w = words[j],
        end = w.end;
      w.end = Math.floor((end + w.start) / 2);
      words.splice(j + 1, 0, {
        id: uid(),
        text: "…",
        original: "",
        start: w.end,
        end,
        style: {},
        review: true,
      });
    });
  }
}
export const clock = (ms: number) =>
  [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":") +
  "." +
  String(ms % 1000).padStart(3, "0");
export const last = (p: Phrase): Word => p.words[p.words.length - 1];
