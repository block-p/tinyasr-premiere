import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { adapter } from "../packages/protocol/queue.ts";

test("host IPC rejects file traversal", async () => {
  const invoke = adapter(
    {},
    "",
    async () => {},
    async () => {},
  );
  for (const method of ["submit", "cancel", "poll", "audio"])
    await assert.rejects(invoke(method, { id: "../secret" }), /Invalid/);
});
test("CEP retains positions and refuses occupied tracks and stale selections", () => {
  const clip = (seconds) => ({
    isSelected: () => true,
    start: { seconds },
    end: { seconds: seconds + 2 },
    inPoint: { seconds: 1 },
    isSpeedReversed: () => false,
    getSpeed: () => 1,
    projectItem: { getMediaPath: () => "/tmp/speech.wav" },
  });
  const clips = Object.assign([clip(10), clip(40)], { numItems: 2 });
  const track = { isMuted: () => false, clips };
  const activeSequence = {
    sequenceID: "1",
    audioTracks: { numTracks: 1, 0: track },
    videoTracks: [{ clips: { numItems: 1 } }],
  };
  const project = {
    path: "edit",
    activeSequence,
    importFiles: () => true,
    rootItem: { findItemsMatchingMediaPath: () => [{}] },
  };
  const context = { app: { project }, JSON: undefined };
  runInNewContext(readFileSync("dist/cep/bridge.jsx", "utf8"), context);
  const call = (method, p) =>
    JSON.parse(context.tinyHostCall(JSON.stringify({ method, p })));
  assert.deepEqual(
    call("clips", {}).data.map((s) => s.at),
    [10000, 40000],
  );
  assert.match(call("place", { sequence: "other" }).error, /Sequence changed/);
  assert.match(
    call("place", { track: 0, format: "mov" }).error,
    /empty unlocked/,
  );
  track.isMuted = () => true;
  assert.deepEqual(call("clips", {}).data, []);
});
test("UXP bundled host reads sequence and filters track inputs", async () => {
  let listener, reply;
  const view = {
    style: {},
    postMessage: (v) => {
      reply = v;
    },
  };
  const item = {
    getIsSelected: async () => true,
    isDisabled: async () => false,
    getStartTime: async () => ({ seconds: 40 }),
    getEndTime: async () => ({ seconds: 42 }),
    getInPoint: async () => ({ seconds: 3 }),
    getSpeed: async () => 1,
    isSpeedReversed: async () => false,
    getProjectItem: async () => ({
      getId: () => 1,
      getMediaFilePath: async () => "/tmp/b.wav",
    }),
  };
  const seq = {
    guid: "b",
    getAudioTrackCount: () => 1,
    getAudioTrack: () => ({
      isMuted: () => false,
      getTrackItems: () => [item],
    }),
    getFrameSize: () => ({ width: 1920, height: 1080 }),
    getTimebase: () => "8475667200",
    getVideoTrackCount: () => 2,
    getEndTime: () => ({ seconds: 42 }),
    getPlayerPosition: () => ({ seconds: 0 }),
    getInPoint: () => ({ seconds: 10 }),
    getOutPoint: () => ({ seconds: 41 }),
  };
  const pp = {
    Project: {
      getActiveProject: () => ({ guid: "a", getActiveSequence: () => seq }),
    },
    Constants: { TrackItemType: { CLIP: 1 } },
    ClipProjectItem: { cast: (v) => v },
  };
  const context = {
    document: { createElement: () => view, body: { appendChild() {} } },
    window: {
      addEventListener: (_, fn) => {
        listener = fn;
      },
    },
    require: (key) => ({ premierepro: pp, os: { homedir: () => "/a" } })[key],
  };
  runInNewContext(readFileSync("dist/uxp/host.js", "utf8"), context);
  async function call(method, p) {
    await listener({ source: view, data: { key: "one", method, p } });
    return reply;
  }
  assert.equal((await call("sequence", {})).data.video.num, 30000);
  assert.equal(
    (await call("clips", { sequence: "a/b", track: null })).data[0].at,
    40000,
  );
  assert.equal(
    (await call("clips", { sequence: "a/b", track: 1 })).data.length,
    0,
  );
  assert.match(
    (await call("place", { sequence: "stale" })).error,
    /Sequence changed/,
  );
});
