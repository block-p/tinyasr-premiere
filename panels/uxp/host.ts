import type { premierepro, TickTime } from "@adobe/premierepro";
import { rate, type Invoke } from "../../packages/protocol";
import { adapter } from "../../packages/protocol/queue";
declare const require: any;
const pp: premierepro = require("premierepro"),
  os = require("os"),
  fs = require("fs"),
  uxp = require("uxp");
const root = os.homedir() + "/TinyASR";
const time = (t: TickTime) => Math.round(t.seconds * 1000);
const at = (t: number) => pp.TickTime.createWithSeconds(t / 1000);
async function launch() {
  const mac = os.platform() === "darwin";
  const err = await uxp.shell.openPath(
    mac
      ? "/Applications/TinyASR.app"
      : (root + "/bin/tinyasr-premiere.exe").replace(/\//g, "\\"),
    "Start the TinyASR transcription and subtitle rendering engine on this computer.",
  );
  if (err) throw Error(err);
}
const host: Invoke = async (method, p) => {
  if (method === "pick") {
    const entry = await uxp.storage.localFileSystem.getFileForOpening(
      p.preset ? { types: ["epr"] } : {},
    );
    return entry?.nativePath;
  }
  const project = await pp.Project.getActiveProject(),
    seq = await project?.getActiveSequence();
  if (!seq) throw Error("Open a Premiere sequence first");
  const id = project.guid.toString() + "/" + seq.guid.toString();
  if (p.sequence && id !== p.sequence)
    throw Error("Sequence changed. Refresh the panel.");
  const clip = pp.Constants.TrackItemType.CLIP;
  if (method === "seek") return seq.setPlayerPosition(at(p.time));
  if (method === "audio") {
    if (
      !(await pp.EncoderManager.getManager().exportSequence(
        seq,
        pp.Constants.ExportType.IMMEDIATELY,
        p.path,
        p.preset,
        !p.range,
      ))
    )
      throw Error("Mixdown failed. Choose a WAV preset.");
    return p.path;
  }
  if (method === "place") {
    const bin = await project.getRootItem();
    if (
      !(await project.importFiles(
        [p.path],
        true,
        pp.ProjectItem.cast(bin),
        false,
      ))
    )
      throw Error("Import failed");
    if (p.format === "srt")
      return "Imported SRT. Drag it from the Project panel to sequence start.";
    let item;
    for (const child of await bin.getItems()) {
      if (child.name !== p.name) continue;
      if (
        (await pp.ClipProjectItem.cast(child).getMediaFilePath()) === p.path
      ) {
        item = child;
        break;
      }
    }
    if (!item) throw Error("Imported movie not found in the project root");
    const video = await seq.getVideoTrack(p.track);
    if (!video)
      throw Error(
        "Choose an empty video track. Add one in Premiere if needed.",
      );
    const items = video.getTrackItems(clip, false);
    if (p.previous) {
      const old = items[0];
      if (
        items.length !== 1 ||
        (await pp.ClipProjectItem.cast(
          await old.getProjectItem(),
        ).getMediaFilePath()) !== p.previous ||
        time(await old.getStartTime()) !== 0 ||
        time(await old.getInPoint()) !== 0 ||
        Math.abs(time(await old.getEndTime()) - p.end) >
          Number(await seq.getTimebase()) / 254016000 ||
        (await old.getSpeed()) !== 1 ||
        (await old.isDisabled())
      )
        throw Error("Overlay was moved, trimmed, or replaced.");
    } else if (items.length)
      throw Error(
        "Choose an empty video track. Add one in Premiere if needed.",
      );
    const editor = pp.SequenceEditor.getEditor(seq);
    const action = editor.createOverwriteItemAction(item, at(0), p.track, 0);
    let success = false;
    project.lockedAccess(() => {
      const current = video.getTrackItems(clip, false);
      if (
        current.length !== items.length ||
        (p.previous && current[0] !== items[0])
      )
        return;
      success = project.executeTransaction(
        (tx) => tx.addAction(action),
        "Place TinyASR overlay",
      );
    });
    if (!success) throw Error("Could not place overlay. Check the track lock.");
    return "Overlay placed on V" + (p.track + 1);
  }
  const tracks = [],
    sources = [],
    selected = [];
  for (let i = 0; i < (await seq.getAudioTrackCount()); i++) {
    const track = await seq.getAudioTrack(i),
      muted = await track.isMuted();
    tracks.push("A" + (i + 1) + " · " + track.name + (muted ? " (muted)" : ""));
    if (muted) continue;
    for (const c of track.getTrackItems(clip, false)) {
      const sel = await c.getIsSelected();
      if (!sel && p.track !== i) continue;
      if (await c.isDisabled()) continue;
      const s = time(await c.getStartTime()),
        end = time(await c.getEndTime()),
        offset = time(await c.getInPoint()),
        item = await c.getProjectItem();
      if (sel) selected.push([i, s, end, offset, item.getId()]);
      if (method !== "clips" || (p.track != null && p.track !== i)) continue;
      if (await c.isSpeedReversed())
        throw Error("Use sequence mixdown for reversed clips");
      const path = await pp.ClipProjectItem.cast(item).getMediaFilePath();
      if (!path) throw Error("Use sequence mixdown for nested clips");
      sources.push({
        at: s,
        duration: end - s,
        path,
        offset,
        speed: await c.getSpeed(),
      });
    }
  }
  if (method === "clips") return sources;
  const size = await seq.getFrameSize();
  return {
    id,
    name: seq.name,
    video: {
      width: size.width,
      height: size.height,
      ...rate(await seq.getTimebase()),
    },
    tracks,
    videos: await seq.getVideoTrackCount(),
    duration: time(await seq.getEndTime()),
    playhead: time(await seq.getPlayerPosition()),
    selection: JSON.stringify(selected),
    range: [time(await seq.getInPoint()), time(await seq.getOutPoint())],
  };
};
const invoke = adapter(fs, root, launch, host);
const view: any = document.createElement("webview");
view.style.flexGrow = "1";
view.style.width = "100%";
view.style.height = "100%";
window.addEventListener("message", async (e) => {
  if (e.source !== view || !e.data?.key) return;
  const { key, method, p } = e.data;
  try {
    view.postMessage({ key, data: await invoke(method, p) });
  } catch (err) {
    view.postMessage({ key, error: String(err) });
  }
});
view.src = "plugin:/editor.html";
document.body.appendChild(view);
