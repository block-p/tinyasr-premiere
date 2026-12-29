import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { adapter } from "../packages/protocol/queue.ts";
import { uid } from "../packages/editor/state.ts";
const root = await fs.mkdtemp(path.join(os.tmpdir(), "tinyasr-"));
const doc = JSON.parse(await fs.readFile("fixtures/mixed.json", "utf8"));
const video = { width: 640, height: 360, num: 30000, den: 1001 };
let child;
async function launch() {
  child = spawn(path.resolve("target/release/tinyasr-premiere"), [], {
    env: { ...process.env, TINYASR_HOME: root },
  });
  child.stderr.pipe(process.stderr);
}
const bridge = adapter(fs, root, launch, async () => {});
async function stop() {
  if (child?.exitCode === null && !child.killed) {
    const closing = once(child, "exit");
    child.kill();
    await closing;
  }
}
async function job(op, params = {}, cancel = false) {
  const id = uid();
  await bridge("submit", {
    id,
    request: { version: 1, sequence: doc.sequence, op, ...params },
  });
  let canceled = false;
  for (let n = 0; n < 6000; n++) {
    const state = await bridge("poll", { id });
    if (cancel && state.progress && !canceled) {
      await bridge("cancel", { id });
      canceled = true;
    }
    if (state.result) {
      if (!state.result.ok) throw Error(state.result.error);
      return state.result.data;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw Error("Timeout");
}
const probe = (f) =>
  JSON.parse(
    execFileSync("ffprobe", [
      "-loglevel",
      "error",
      "-of",
      "json",
      "-show_streams",
      f,
    ]),
  ).streams[0];
try {
  await bridge("launch");
  assert.equal((await job("hello")).version, 1);
  await job("save", { doc, expected: 0 });
  await assert.rejects(job("save", { doc, expected: 0 }), /conflict/);
  await stop();
  await bridge("launch");
  assert.equal((await job("load")).doc.phrases[0].words[5].text, "می‌سازیم.");
  for (const format of ["txt", "json", "srt", "ass", "vtt", "mov"]) {
    const f = (await job("export", { doc, format, video })).path;
    const bytes = await fs.readFile(f);
    if (format === "mov") {
      const s = probe(f);
      assert.equal(s.codec_name, "prores");
      assert.match(s.pix_fmt, /^yuva/);
      assert.equal(s.nb_frames, "36");
      const alpha = (t) =>
        execFileSync("ffmpeg", [
          "-v",
          "error",
          "-ss",
          String(t),
          "-i",
          f,
          "-frames:v",
          "1",
          "-vf",
          "alphaextract,format=gray",
          "-f",
          "rawvideo",
          "pipe:1",
        ]);
      assert.ok(alpha(0).every((v) => v < 4));
      const mask = alpha(0.5);
      assert.ok(mask.some((v) => v > 220));
      assert.equal(mask[0], 0);
      await assert.rejects(
        job(
          "export",
          { doc, format, video: { ...video, width: 1920, height: 1080 } },
          true,
        ),
        /Canceled/,
      );
      assert.ok(bytes.equals(await fs.readFile(f)));
    } else {
      assert.match(bytes.toString(), /می‌سازیم/);
      if (["srt", "vtt", "ass"].includes(format))
        assert.equal(probe(f).codec_type, "subtitle");
      if (format === "json")
        assert.equal(JSON.parse(bytes).phrases[0].words[2].start, 420);
    }
    console.log(format, "OK");
  }
  if (process.env.TEST_SPEECH) {
    for (const [language, file] of [
      ["en", "en-ru-uk"],
      ["fa", "fa"],
    ]) {
      const src = path.resolve(process.env.TEST_SPEECH);
      await fs.copyFile(
        path.join(src, "packs", file + ".tzf.gz"),
        path.join(root, "packs", file + ".tzf.gz"),
      );
      const sources = [10000, 40000].map((at) => ({
        at,
        path: path.join(src, language + ".wav"),
        duration: 12000,
      }));
      const { phrases } = await job("transcribe", { language, sources });
      const words = phrases.flatMap((p) => p.words);
      assert.ok(words.length > 1);
      const first = words[0],
        second = words.find((w) => w.start >= 40000);
      assert.equal(second.start - first.start, 30000);
      assert.equal(second.text, first.text);
      console.log(language, words.length, "words, offset OK");
    }
  }
} finally {
  await stop();
  await fs.rm(root, { force: true, recursive: true });
}
