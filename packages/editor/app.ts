import {
  Editor,
  base,
  example,
  last,
  clock,
  resolve,
  uid,
  clone,
} from "./state";
import { invoke, standalone, job, upload } from "./bridge";
import type { Doc, Sequence, Style, Pack, Source, Request } from "../protocol";
const el = (id: string) => document.getElementById(id) as HTMLInputElement;
const select = (id: string) => document.getElementById(id) as HTMLSelectElement;
const all = (selector: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(selector));
const text = (id: string, value: string) => (el(id).textContent = value);
const hide = (id: string, hidden: boolean) => (el(id).hidden = hidden);
const options = (node: HTMLSelectElement, items: string[]) =>
  node.replaceChildren(...items.map((s) => new Option(s, s)));
const events = (id: string, fn: () => unknown) =>
  (el(id).onclick = () => run(fn));
const run = async (fn: () => unknown) => {
  try {
    await fn();
  } catch (e) {
    notice(e instanceof Error ? e.message : String(e));
  }
};
const paths: Record<string, string> = {
  refresh: "M20 11a8 8 0 1 0-2 6 M20 4v7h-7",
  plus: "M12 4v16M4 12h16",
  export: "M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6",
  monitor: "M3 4h18v13H3zM12 17v3m-4 0h8",
  image: "M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M16 8h1",
  safe: "M9 3H3v6m12-6h6v6m0 6v6h-6m-6 0H3v-6M8 8h8v8H8z",
  prev: "M6 5v14M18 5 8 12l10 7z",
  next: "M18 5v14M6 5l10 7-10 7z",
  play: "M6 4l14 8-14 8z",
  pause: "M8 5v14M16 5v14",
  loop: "M3 11V6h17l-4-4M21 13v5H4l4 4",
  text: "M3 6h18M3 12h18M3 18h10",
  undo: "M8 5 3 10l5 5M4 10h10q7 0 7 9",
  redo: "M16 5l5 5-5 5M20 10H10q-7 0-7 9",
  check: "M4 12l5 5L20 6",
  sliders: "M3 7h5m4 0h9M8 4v6h4V4zM3 17h10m4 0h4m-8-3v6h4v-6z",
  audio: "M3 10v4m5-9v14m4-17v20m4-15v10m5-7v4",
};
const icon = (name: string) =>
  '<svg viewBox="0 0 24 24" stroke="currentColor" fill="' +
  (name === "play" ? "currentColor" : "none") +
  '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  paths[name] +
  '"/></svg>';
all("[data-icon]").forEach((b) =>
  b.insertAdjacentHTML("afterbegin", icon(b.dataset.icon!)),
);
// Deterministic, layered landscape for previewing transparency without source video.
let seed = 131;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const ridges = [
  [270, 330, 250, 357, 310, 386, 360, 402, 421, 387, 350, 315, 273],
  [265, 242, 320, 360, 407, 376, 425, 441, 410, 463, 375, 351, 310],
  [353, 326, 392, 421, 392, 457, 492, 510, 468, 420, 430, 372, 396],
  [362, 407, 425, 472, 492, 508, 513, 552, 520, 493, 470, 462, 421],
  [430, 462, 487, 530, 544, 575, 604, 588, 560, 533, 502, 480, 487],
  [519, 550, 599, 590, 623, 650, 665, 630, 594, 568, 553, 513, 460],
];
el("ridges").innerHTML = ridges
  .map((points, i) => {
    let d = "M0 675";
    function draw(x: number, y: number, z: number, t: number) {
      if (z - x < 3) {
        d += "L" + z + " " + Math.round(t);
        return;
      }
      const mid = (x + z) / 2,
        h = (y + t) / 2 + (rnd() - 0.5) * (z - x) ** 0.78;
      draw(x, y, mid, h);
      draw(mid, h, z, t);
    }
    d += "L0 " + points[0];
    points
      .slice(1)
      .forEach((h, k) => draw(k * 100, points[k], 100 * (k + 1), h));
    return (
      '<path fill="' +
      ["#b7706d", "#955f6a", "#714e63", "url(#ridge)", "#242d43", "#151f30"][
        i
      ] +
      '" d="' +
      d +
      'L1200 675z"/>'
    );
  })
  .join("");
let seq: Sequence = {
  id: "studio",
  name: "Studio sample",
  tracks: [],
  selection: "[]",
  range: [],
  duration: 0,
  playhead: 0,
  videos: 0,
  video: { width: 1920, height: 1080, num: 30, den: 1 },
};
let editor = new Editor(example(seq.id)),
  i = 0,
  j = 2,
  t = 1100,
  scope = 0,
  playing = false,
  loop = false,
  online = false,
  busy = "",
  saved = 0,
  saveError = false,
  saving = false,
  rendering = false,
  renderVersion = 0;
let linked:
  | { track: number; path: string; end: number; revision: number }
  | undefined;
let timer = 0;
function disconnectOverlay() {
  linked = undefined;
  clearTimeout(timer);
  el("sync").checked = false;
}
el("sync").onchange = () => {
  if (!el("sync").checked) disconnectOverlay();
};
function scheduleOverlay() {
  clearTimeout(timer);
  if (!linked || linked.revision === doc().revision) return;
  timer = window.setTimeout(async () => {
    const previous = linked;
    if (!previous) return;
    if (busy || saving) {
      scheduleOverlay();
      return;
    }
    if (duration() !== previous.end) {
      disconnectOverlay();
      notice("Overlay duration changed. Place a new render on an empty track.");
      return;
    }
    const revision = doc().revision;
    try {
      const out = await long(
        request("export", { doc: doc(), format: "mov", video: seq.video }),
      );
      if (linked !== previous || revision !== doc().revision) {
        scheduleOverlay();
        return;
      }
      await invoke("place", {
        ...out,
        track: previous.track,
        sequence: seq.id,
        format: "mov",
        previous: previous.path,
        end: previous.end,
      });
      linked = { ...previous, path: out.path, revision };
      text("saved", "Overlay updated · r" + revision);
      if (doc().revision !== revision) scheduleOverlay();
    } catch (e) {
      disconnectOverlay();
      notice("Automatic updates stopped. " + String(e));
    }
  }, 1400);
}
let packs: Pack[] = [],
  presets: Record<string, { style: Style }> = {},
  file: File | undefined,
  path = "",
  preset = "",
  format = "srt",
  offset = 0;
const video = document.getElementById("media") as HTMLVideoElement;
const doc = () => editor.doc,
  phrases = () => doc().phrases,
  p = () => phrases()[i],
  w = () => p()?.words[j],
  duration = () =>
    phrases().length ? last(phrases()[phrases().length - 1]).end : 1;
const request = (op: string, data = {}) =>
  ({ version: 1, sequence: seq.id, op, ...data }) as Request;
function notice(msg: string) {
  text("message", msg);
  hide("notice", !msg);
  hide("progress", !busy);
  text("dismiss", busy ? "Cancel" : "Dismiss");
}
events("dismiss", () => (busy ? invoke("cancel", { id: busy }) : notice("")));
async function long(req: Request, id = uid()) {
  if (busy) throw Error("Finish the current job first");
  busy = id;
  el("progress").value = "0";
  notice("Preparing…");
  try {
    return await job(req, id, (label, v) => {
      text("message", label);
      el("progress").value = String(v);
    });
  } finally {
    busy = "";
    notice("");
    void save();
    preview();
  }
}
function tab(name: string) {
  all("[data-tab]").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === name);
    hide(b.dataset.tab!, b.dataset.tab !== name);
  });
  if (innerWidth <= 860 && name !== "style")
    el(name).scrollIntoView({ block: "nearest" });
}
all("[data-tab]").forEach((b) => (b.onclick = () => tab(b.dataset.tab!)));
events("share", () => tab("export"));
events("import", () => tab("source"));
async function save() {
  if (saving || busy || !online || saveError || doc().revision === saved)
    return;
  saving = true;
  text("saved", "Saving…");
  try {
    while (saved !== doc().revision && !busy) {
      const res = await job(request("save", { doc: doc(), expected: saved }));
      saved = res.revision;
    }
    text("saved", "Saved locally · r" + saved);
    scheduleOverlay();
  } catch (e) {
    saveError = true;
    notice(String(e));
    text("saved", "Unsaved changes");
  } finally {
    saving = false;
  }
}
function update() {
  i = Math.max(0, Math.min(i, phrases().length - 1));
  j = Math.max(0, Math.min(j, (p()?.words.length || 1) - 1));
  t = Math.min(t, duration() - 1);
  el("undo").disabled = !editor.past.length;
  el("redo").disabled = !editor.future.length;
  text("count", String(phrases().length) + " phrases");
  const lines = el("lines");
  lines.replaceChildren();
  phrases().forEach((phrase, n) => {
    const line = document.createElement("div");
    line.className = "line" + (i === n ? " focus" : "");
    const stamp = document.createElement("button");
    stamp.className = "mono";
    stamp.textContent = clock(phrase.words[0].start);
    stamp.onclick = () => choose(n, 0);
    const words = document.createElement("div");
    words.dir = "auto";
    phrase.words.forEach((word, k) => {
      const b = document.createElement("span");
      b.tabIndex = 0;
      b.setAttribute("role", "button");
      b.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          choose(n, k);
        }
      };
      b.textContent = word.text;
      b.dataset.word = word.id;
      b.className =
        "token " +
        (i === n && k === j ? "sel " : "") +
        (word.review ? "review" : "");
      b.onclick = () => choose(n, k);
      if (k && !word.join) words.append(" ");
      words.append(b);
    });
    line.append(stamp, words);
    lines.append(line);
  });
  if (!p())
    lines.textContent =
      "Choose Audio to transcribe your sequence or a local file.";
  hide("correction", !w());
  el("seek").max = String(duration() - 1);
  text("length", clock(duration()));
  const strip = el("timing");
  strip.replaceChildren();
  if (w()) {
    const start = p().words[0].start,
      span = last(p()).end - start;
    p().words.forEach((word, k) => {
      const b = document.createElement("button");
      b.style.left = ((word.start - start) * 100) / span + "%";
      b.style.width = ((word.end - word.start) * 100) / span + "%";
      b.textContent = word.text;
      b.dataset.word = word.id;
      b.onclick = () => choose(i, k);
      strip.append(b);
    });
    const cursor = document.createElement("div");
    cursor.id = "cursor";
    strip.append(cursor);
    el("word").value = w().text;
    el("start").value = String(w().start);
    el("end").value = String(w().end);
    text(
      "original",
      w().review
        ? "Inserted word · check timing"
        : w().text !== w().original
          ? "Original · " + w().original
          : "",
    );
    el("split").disabled = !j;
    el("merge").disabled = i === phrases().length - 1;
  } else scope = 0;
  styleUI();
  position();
  void save();
}
function selectionTime() {
  if (!w()) return 0;
  const style = resolve(doc().style, p().style, w().style);
  // The first frame of a slide or fade has zero opacity.
  return (
    w().start +
    (["Slide", "Fade"].includes(style.motion!)
      ? Math.min(Math.floor((w().end - w().start) / 2), style.duration!)
      : 0)
  );
}
function choose(n: number, k: number) {
  pause();
  i = n;
  j = k;
  t = selectionTime();
  update();
  seekMedia();
  if (!standalone)
    void run(() => invoke("seek", { sequence: seq.id, time: t }));
}
function apply() {
  const value = el("word").value.trim(),
    start = el("start").valueAsNumber,
    end = el("end").valueAsNumber;
  editor.change((d) =>
    Object.assign(d.phrases[i].words[j], {
      text: value,
      start,
      end,
      review: false,
    }),
  );
  t = selectionTime();
  update();
}
events("correct", apply);
el("correction").onkeydown = (e) => {
  if (e.key === "Enter") void run(apply);
};
events("delete", () => {
  editor.change((d) => {
    const words = d.phrases[i].words;
    words.splice(j, 1);
    if (!words.length) d.phrases.splice(i, 1);
  });
  update();
});
events("insert", () => {
  editor.insert(i, j);
  j++;
  t = selectionTime();
  update();
  el("word").select();
});
events("merge", () => {
  editor.merge(i);
  update();
});
events("split", () => {
  editor.split(i, j);
  i++;
  j = 0;
  update();
});
for (const id of ["redo", "undo"])
  events(id, () => {
    editor.history(id === "redo");
    update();
  });
function preview() {
  renderVersion++;
  if (!online || busy || rendering) return;
  void run(async () => {
    rendering = true;
    try {
      let done = 0;
      while (done !== renderVersion && !busy) {
        done = renderVersion;
        const phrase = phrases().find(
          (ph) => ph.words[0].start <= t && last(ph).end > t,
        );
        if (!phrase) {
          hide("overlay", true);
          break;
        }
        const ratio = Math.min(
          1,
          1100 / Math.max(seq.video.width, seq.video.height),
        );
        const size = (n: number) => Math.round((n * ratio) / 2) * 2;
        const result = await job(
          request("preview", {
            time: t,
            doc: { ...doc(), phrases: [phrase] },
            video: {
              ...seq.video,
              width: size(seq.video.width),
              height: size(seq.video.height),
            },
          }),
        );
        if (done === renderVersion || playing) {
          el("overlay").setAttribute(
            "src",
            "data:image/png;base64," + result.png,
          );
          hide("overlay", false);
        }
      }
    } finally {
      rendering = false;
    }
  });
}
function position() {
  el("seek").value = String(t);
  text("now", clock(t));
  const current = phrases()
    .find((ph) => t >= ph.words[0].start && t < last(ph).end)
    ?.words.find((x) => t >= x.start && t < x.end);
  all("[data-word]").forEach((b) =>
    b.classList.toggle("playing", b.dataset.word === current?.id),
  );
  if (p())
    el("cursor").style.left =
      ((t - p().words[0].start) * 100) / (last(p()).end - p().words[0].start) +
      "%";
  preview();
}
function pause() {
  playing = false;
  video.pause();
  el("play").innerHTML = icon("play");
}
function seekMedia() {
  if (video.src) video.currentTime = Math.max(0, t - offset) / 1000;
}
let animation = 0;
function play() {
  if (playing) {
    pause();
    return;
  }
  if (!p()) return;
  if (t >= duration() - 1) t = 0;
  if (loop && (t < p().words[0].start || t >= last(p()).end))
    t = p().words[0].start;
  playing = true;
  el("play").innerHTML = icon("pause");
  seekMedia();
  if (video.src && t >= offset) void video.play().catch(() => {});
  let start = performance.now() - t;
  function tick() {
    if (!playing) return;
    t = Math.round(performance.now() - start);
    if (
      video.src &&
      t >= offset &&
      video.paused &&
      t - offset < video.duration * 1000
    )
      void video.play().catch(() => {});
    if (loop && p() && t >= last(p()).end) {
      t = p().words[0].start;
      start = performance.now() - t;
      seekMedia();
    }
    if (t >= duration()) {
      t = duration() - 1;
      pause();
    }
    position();
    if (playing) animation = requestAnimationFrame(tick);
  }
  cancelAnimationFrame(animation);
  tick();
}
events("play", play);
events("next", () => {
  if (p()) choose(Math.min(i + 1, phrases().length - 1), 0);
});
events("prev", () => {
  if (p()) choose(Math.max(i - 1, 0), 0);
});
events("loop", () => {
  loop = !loop;
  el("loop").classList.toggle("active", loop);
});
el("seek").oninput = () => {
  pause();
  t = Number(el("seek").value);
  seekMedia();
  position();
};
events("guides", () => {
  el("safe").hidden = !el("safe").hidden;
  el("guides").classList.toggle("active", !el("safe").hidden);
});
events("sceneToggle", () => {
  const transparent = !el("landscape").hidden || !video.hidden;
  hide("landscape", transparent || !!video.videoWidth);
  video.hidden = transparent || !video.videoWidth;
  el("sceneToggle").classList.toggle("active", transparent);
});
document.onkeydown = (e) => {
  if ((e.target as HTMLElement).matches("input,select,button")) return;
  if (e.code === "Space") {
    e.preventDefault();
    play();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    el(e.shiftKey ? "redo" : "undo").click();
  }
};
const motions = [
  "Karaoke",
  "Pop",
  "Highlight",
  "Typewriter",
  "Focus",
  "Fade",
  "Slide",
  "Reels",
  "Minimal",
  "Glow",
];
const layer = (d: Doc) =>
  scope === 0 ? d : scope === 1 ? d.phrases[i] : d.phrases[i].words[j];
const effective = () =>
  resolve(doc().style, scope ? p().style : {}, scope === 2 ? w().style : {});
function styleUI() {
  const s = effective(),
    own = layer(doc()).style;
  all("#scope button").forEach((b, k) => {
    b.classList.toggle("active", k === scope);
    (b as HTMLButtonElement).disabled = !p() && k > 0;
  });
  all("#motions button").forEach((b) =>
    b.classList.toggle("active", b.title === s.motion),
  );
  const n = Object.values(own).filter((v) => v != null).length;
  text("scopeInfo", scope ? (n ? n + " overrides" : "Inherited") : s.motion!);
  all("[data-prop]").forEach((b) => {
    const key = b.dataset.prop as keyof Style;
    (b as HTMLInputElement).value = String(s[key] ?? s.color);
    b.title = scope && own[key] == null ? "Inherited" : "Set here";
  });
}
function setStyle(key: string, value: any) {
  editor.change((d) => {
    Object.assign(layer(d).style, { [key]: value });
  });
  styleUI();
  preview();
  void save();
}
motions.forEach((name, n) => {
  const b = document.createElement("button");
  b.title = name;
  b.innerHTML =
    "<b>" +
    (n === 0 ? "<em>A</em>a" : n === 4 ? "A<em>a</em>" : "<span>Aa</span>") +
    "</b>" +
    name;
  b.onclick = () => setStyle("motion", name);
  el("motions").append(b);
});
all("#scope button").forEach(
  (b, k) =>
    (b.onclick = () => {
      scope = k;
      styleUI();
    }),
);
all("[data-prop]").forEach((node) => {
  const b = node as HTMLInputElement;
  b.onchange = () => {
    if (!b.reportValidity() || !b.value) {
      styleUI();
      return;
    }
    setStyle(b.dataset.prop!, b.type === "number" ? b.valueAsNumber : b.value);
  };
});
events("solid", () => setStyle("gradient", effective().color));
events("reset", () => {
  editor.change((d) => (layer(d).style = scope ? {} : { ...base }));
  update();
});
events("savePreset", async () => {
  const name = el("presetName").value.trim();
  presets = await job(request("preset", { name, style: effective() }));
  options(select("presets"), Object.keys(presets));
  el("presets").value = name;
});
events("applyPreset", () => {
  const preset = presets[el("presets").value];
  if (preset) {
    editor.change((d) => (layer(d).style = clone(preset.style)));
    update();
  }
});
const mode = () => el("mode").value;
function sourceUI() {
  const m = mode(),
    mix = ["all", "range"].includes(m);
  hide("trackLabel", m !== "track");
  hide("placementLabel", m !== "file");
  hide("pick", m !== "file" && !mix);
  text("pick", m === "file" ? "Choose file" : "Choose WAV preset");
  text(
    "filename",
    (m === "file" ? file?.name || path : mix ? preset : "")
      .split(/[\\/]/)
      .pop() || "",
  );
  text(
    "summary",
    mix
      ? (m === "range"
          ? seq.range.map(clock).join(" – ")
          : clock(seq.duration) + " · " + seq.tracks.join(", ")) +
          " · Use an audio-only WAV .epr preset."
      : m === "file"
        ? "Select an audio or video file from this device."
        : "Uses original media without timeline effects. Muted tracks and disabled clips are skipped.",
  );
}
function langUI() {
  const lang = el("language").value;
  const pack = packs.find((v) => v.langs.includes(lang));
  text(
    "pack",
    pack
      ? pack.id +
          " · " +
          (pack.size / 1048576).toFixed(1) +
          " MiB · " +
          (pack.installed ? "Installed" : "Download on first use")
      : "TinyLID · confirm the detected language before transcription.",
  );
  text("transcribe", pack ? "Transcribe" : "Detect language");
}
function languages(current: string) {
  const language = select("language");
  const names = new Intl.DisplayNames(["en"], { type: "language" });
  const codes = packs.flatMap((p) => p.langs).sort();
  language.replaceChildren(new Option("Auto-detect", "auto"));
  for (const c of [
    "en",
    "fa",
    ...codes.filter((c) => !["en", "fa"].includes(c)),
  ]) {
    const name = names.of(c.split(/[-_]/)[0]) || c;
    const pack = packs.find((v) => v.langs.includes(c));
    language.add(
      new Option(name + " · " + c + (pack?.installed ? "  ✓" : ""), c),
    );
  }
  language.value = current;
  langUI();
}
el("language").onchange = langUI;
el("mode").onchange = sourceUI;
events("pick", async () => {
  if (standalone) el("file").click();
  else {
    const isPreset = mode() !== "file",
      selection = await invoke("pick", { preset: isPreset });
    if (selection) {
      if (isPreset) preset = selection;
      else path = selection;
      sourceUI();
    }
  }
});
el("file").onchange = () => {
  file = el("file").files?.[0];
  sourceUI();
};
function checkSequence(current: Sequence) {
  if (current.id !== seq.id)
    throw Error("Sequence changed. Refresh before continuing.");
}
async function transcribe() {
  if (busy || !online) throw Error("Connect to the helper first");
  pause();
  const m = mode(),
    language = el("language").value,
    at = Math.round(el("placement").valueAsNumber * 1000);
  const initial: Sequence = standalone ? seq : await invoke("sequence");
  checkSequence(initial);
  const revision = doc().revision,
    id = uid(),
    track = m === "track" ? select("track").selectedIndex : null;
  const snapshot = [m, track, at, file, path, language, preset];
  const selected = file;
  let sources: Source[] = [],
    temp = "";
  try {
    if (m === "file") {
      if (!Number.isSafeInteger(at) || at < 0)
        throw Error("Enter a placement time");
      if (standalone) {
        if (!selected) throw Error("Choose a local file first");
        temp = await upload(selected);
      } else if (!path) throw Error("Choose a local file first");
      sources = [{ at, path: temp || path }];
    } else if (m === "selection" || m === "track") {
      sources = await invoke("clips", { sequence: seq.id, track });
      if (!sources.length)
        throw Error("Select an audible clip or track first.");
    } else {
      if (!preset.toLowerCase().endsWith(".epr"))
        throw Error("Choose a WAV .epr export preset");
      const range = m === "range";
      if (
        range &&
        (initial.range[0] < 0 || initial.range[1] <= initial.range[0])
      )
        throw Error("Set sequence In and Out points");
      const audio = await invoke("audio", {
        sequence: seq.id,
        id,
        preset,
        range,
      });
      sources = [
        {
          at: range ? initial.range[0] : 0,
          path: audio,
          duration: range
            ? initial.range[1] - initial.range[0]
            : initial.duration,
        },
      ];
    }
    const result = await long(request("transcribe", { sources, language }), id);
    const current = standalone ? seq : await invoke("sequence");
    checkSequence(current);
    if (
      revision !== doc().revision ||
      snapshot.some(
        (v, k) =>
          v !==
          [
            mode(),
            m === "track" ? select("track").selectedIndex : null,
            Math.round(el("placement").valueAsNumber * 1000),
            file,
            path,
            el("language").value,
            preset,
          ][k],
      ) ||
      (m === "selection" && current.selection !== initial.selection) ||
      (m === "range" && String(current.range) !== String(initial.range))
    )
      throw Error("Selection or transcript changed. Run transcription again.");
    if (result.guess) {
      if (!packs.some((x) => x.langs.includes(result.guess)))
        throw Error("Choose a supported language manually");
      languages(result.guess);
      notice(
        "Detected " +
          result.guess +
          " · " +
          Math.round(result.confidence * 100) +
          "%. Check the language and select Transcribe.",
      );
      return;
    }
    packs.find((x) => x.langs.includes(language))!.installed = true;
    langUI();
    disconnectOverlay();
    editor.change((d) => {
      d.phrases = result.phrases;
      d.language = result.language;
      d.media = [];
    });
    if (standalone && selected) {
      if (video.src) URL.revokeObjectURL(video.src);
      offset = at;
      video.src = URL.createObjectURL(selected);
      video.onloadedmetadata = () => {
        hide("landscape", !!video.videoWidth);
        video.hidden = !video.videoWidth;
        seekMedia();
      };
    }
    i = j = 0;
    t = selectionTime();
    scope = 0;
    text("scene", selected?.name || seq.name);
    update();
    tab("style");
    notice(
      "Transcribed " +
        phrases().length +
        " phrases. Select a word to edit its text or timing.",
    );
  } finally {
    if (temp) await invoke("discard", { id: temp });
  }
}
events("transcribe", transcribe);
function exportUI() {
  all("#formats button").forEach((b) =>
    b.classList.toggle("active", b.dataset.fmt === format),
  );
  text("write", "Export " + format.toUpperCase());
  hide("place", standalone || !["mov", "srt"].includes(format));
  hide("dest", standalone || format !== "mov");
  hide("syncLabel", standalone || format !== "mov");
  hide("dimensions", !standalone);
  text(
    "place",
    format === "mov" ? "Render and place overlay" : "Import caption snapshot",
  );
  text(
    "loss",
    format === "ass"
      ? "Karaoke uses centiseconds. Motion, gradients, positioning and fonts may differ in other players."
      : format === "mov"
        ? "Transparent ProRes 4444 from sequence zero. Preview background and audio are excluded. Hide native captions to avoid double text."
        : format === "json"
          ? "Includes word times, corrections, styles and project revision."
          : "Text snapshot. Later changes in Premiere stay in Premiere.",
  );
}
for (const [id, label] of [
  ["srt", "SubRip captions"],
  ["vtt", "WebVTT captions"],
  ["ass", "Karaoke subtitles"],
  ["txt", "Plain transcript"],
  ["json", "Timed words"],
  ["mov", "ProRes 4444 · alpha"],
]) {
  const b = document.createElement("button");
  b.dataset.fmt = id;
  b.innerHTML = id.toUpperCase() + "<small>" + label + "</small>";
  b.onclick = () => {
    format = id;
    exportUI();
  };
  el("formats").append(b);
}
async function write(place = false) {
  pause();
  const revision = doc().revision,
    fmt = format,
    track = select("videoTrack").selectedIndex;
  if (place) checkSequence(await invoke("sequence"));
  const result = await long(
    request("export", { doc: doc(), format: fmt, video: seq.video }),
  );
  if (standalone) {
    const a = document.createElement("a");
    a.href = result.url;
    a.download = result.name;
    a.textContent = "Download " + result.name;
    el("output").replaceChildren(a);
    a.click();
  } else text("output", result.path);
  if (place) {
    if (doc().revision !== revision)
      throw Error("Changed during render. Exported snapshot was not placed.");
    const message = await invoke("place", {
      ...result,
      format: fmt,
      sequence: seq.id,
      track,
    });
    editor.change((d) => d.media.push(result.path));
    if (fmt === "mov") {
      linked = el("sync").checked
        ? {
            track,
            path: result.path,
            end: duration(),
            revision: doc().revision,
          }
        : undefined;
    }
    update();
    notice(message);
  }
}
events("write", () => write());
events("place", () => write(true));
function frameSize() {
  const { width, height, num, den } = seq.video;
  el("frame").style.aspectRatio = width + "/" + height;
  el("frame").style.maxWidth = (width / height) * 49 + "vh";
  text(
    "format",
    width + " × " + height + "  ·  " + Number((num / den).toFixed(3)) + " fps",
  );
  preview();
}
el("size").onchange = () => {
  const [width, height] = el("size").value.split(" × ").map(Number);
  Object.assign(seq.video, { width, height });
  frameSize();
};
async function connect() {
  if (busy || saving) throw Error("Wait for the current job to finish");
  pause();
  disconnectOverlay();
  online = false;
  notice("");
  text("status", "Starting local engine");
  try {
    const next: Sequence = standalone ? seq : await invoke("sequence");
    await invoke("launch");
    const info = await job({ version: 1, sequence: next.id, op: "hello" });
    if (info.version !== 1) throw Error("Incompatible helper");
    const { doc: d } = await job({ version: 1, sequence: next.id, op: "load" });
    seq = next;
    packs = info.packs;
    presets = info.presets;
    const initial = example(seq.id);
    if (!standalone) initial.phrases = [];
    editor = new Editor(d || initial);
    i = 0;
    j = standalone && !d ? 2 : 0;
    t = selectionTime();
    scope = 0;
    saved = doc().revision;
    saveError = false;
    options(select("presets"), Object.keys(presets));
    const families = Array.from(
      new Set<string>(["System", "Vazirmatn", ...info.fonts]),
    );
    const subtitle =
      document.querySelector<HTMLSelectElement>("[data-prop=font]")!;
    options(subtitle, families);
    options(select("track"), seq.tracks);
    options(
      select("videoTrack"),
      Array.from({ length: seq.videos }, (_, k) => "V" + (k + 1)),
    );
    select("videoTrack").selectedIndex = seq.videos - 1;
    if (standalone) {
      el("mode").value = "file";
      el("mode").disabled = true;
    }
    text("scene", standalone && d ? "Local project" : seq.name);
    text(
      "saved",
      saved
        ? "Saved locally · r" + saved
        : standalone
          ? "Sample transcript"
          : "",
    );
    text("folder", "Output folder · " + info.outputs);
    text("status", "Local engine · TinyASR " + info.engine);
    online = true;
    languages("auto");
    sourceUI();
    exportUI();
    frameSize();
    update();
    if (!p()) tab("source");
  } catch (e) {
    text("status", "Disconnected · use refresh to retry");
    throw e;
  }
}
events("refresh", connect);
void run(connect);
