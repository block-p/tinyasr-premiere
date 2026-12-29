# Technical roadmap and release checks

[Project plan](./PLAN.md)

Build the first working path around a short Persian and English edit. An editor selects two clips, transcribes them offline, fixes a word, previews its highlight and places captions and an overlay at the original sequence times.

## Proposed architecture

Keep Premiere operations in small adapters. Both panels send the same job requests to one local Rust process. The helper handles packs, recognition, subtitle data and graphics. Premiere owns the sequence, tracks and imported media.

### Repository layout

- `panels/cep` uses TypeScript and a small ExtendScript bridge for Premiere 25.0–25.5. `panels/uxp` uses the Premiere JavaScript API for 25.6 onward. Each adapter supplies selection, audio export, playhead, placement and capability checks.

- `packages/editor` shares TypeScript state, commands, undo history and validation. Use separate view components where the two hosts differ. `packages/protocol` holds versioned request and response schemas with sample jobs.

- `crates/helper` handles startup, job queues, cancellation and progress. `crates/speech` wraps a pinned TinyASR build, its language detector and the pack manager. `crates/document` owns timed text, revisions and style inheritance.

- `crates/render` handles shaping, layout, animation and frames. `crates/export` writes subtitle files and passes frames to an encoder. `fixtures`, `tests` and `packaging` hold licensed samples, reference outputs and platform installers.

### Local connection and data

Start one helper per signed-in OS user. Prove a launch path on each host before committing to transport. For a loopback connection, bind only to the local machine, authenticate each session, validate requests and restrict files to authorized job folders. Exchange a protocol version and capabilities before accepting work. Never put audio, text or credentials in launch URLs or routine logs.

A request carries a job ID, sequence ID, selected intervals, timebase, source audio reference, language choice and document revision. Return progress, warnings, timed words and output references. Reject stale results if the editor switches sequences or changes the selection. A canceled job must leave existing media intact.

Store a versioned project document beside the project when writable, with a user-chosen location otherwise. Keep word IDs, original text, corrections, start and end times, phrase membership, style overrides, preset versions and generated clip references. Save atomically. Keep temporary audio separate from final linked media. Remove temporary files after success, cancellation or recovery.

## Editor workflow

1. **Source.** Show the active sequence, source mode, duration and included tracks. For an external file, show placement time. Show language, pack size, installed state and download progress. Let editors cancel and retry.

2. **Transcript.** Show timecoded phrases with clickable words, a playhead and a compact timing strip. Support correction, split, merge, undo and redo. Preserve timing on spelling edits. Flag inserted words for timing review. Keep original speech order separate from visual text direction.

3. **Style.** Show a frame preview above preset thumbnails. Select the full transcript, a phrase or a word. Show inherited settings, local overrides and a reset action. Include safe-area guides and a sample loop. Stack controls in narrow panels.

4. **Apply.** Show the destination track, start time and outputs. Warn about occupied tracks. Keep caption and overlay visibility independent to avoid double text. Offer a new track or an explicit replacement of plugin-owned material. Never overwrite unrelated edits.

### Editing and synchronization

Keep one revisioned transcript. Changes in the panel update the preview immediately. Render only affected phrases in the background and swap in successful results. Retain the previous render until replacement succeeds. Group undoable host edits where supported.

Verify native read, write and change detection separately for each adapter. Enable two-way sync only where all three work. Detect conflicts by revision and ask which edit to keep. Otherwise use the agreed panel editor and label SRT exports as snapshots. If the host only allows SRT import, guide the editor through placing it. A rendered clip cannot expose its words for direct text editing.

### Timing and rendering

Export isolated speech audio to a temporary file using a compatible preset. Convert to 16 kHz mono PCM. Preserve sequence offsets, edits and speed changes by using timeline audio where possible. Use a temporary sequence for isolation if needed. Leave the original mute, solo and In/Out settings intact. For disjoint ranges, map each segment back separately.

Keep integer timing internally and convert to timeline frames only at placement. Split phrases at pauses and reading boundaries. Shape whole lines with a bidirectional layout engine such as Skia Paragraph with HarfBuzz and ICU. Map word ranges to visual clusters so Persian letters stay joined. Resolve each property from word to phrase to global style.

Use the same layout and animation calculations for preview and final frames. Start with CPU rendering. Evaluate a transparent PNG sequence as a reference and an alpha-capable video format such as ProRes 4444 for delivery. Verify encoding rights, playback and alpha handling before selecting an encoder. Test short replaceable segments for timeline updates and a continuous render for export.

## Milestones and exit checks

### 1. Prove Premiere integration

Start on Windows and macOS with 25.0 and 25.6. Launch the helper from installed panels, export a marked range, import a sample SRT and place transparent media. Check caption access, relinking, undo and startup consent. Record the capability matrix. Resolve any host that cannot complete the fallback workflow before expanding the UI.

### 2. Deliver the first offline transcription

Pin the engine and model catalog. Download one pack with progress, verify integrity and persist it per user. Restart offline, transcribe a known clip and export SRT and timed JSON. Interrupt a download, retry and cancel a transcription. Check that no audio leaves the machine.

### 3. Cover all sources and languages

Add all five input modes, automatic detection, manual override and all supported packs. Check disjoint clips, overlaps, silence, muted tracks, speed changes, nested sequences and nonzero start timecodes. Use a known timing fixture to check placement within one frame, independently of recognition accuracy.

### 4. Complete editing and sync

Build the dockable transcript editor and project persistence. Correct, split, merge and retime a mixed Persian and English phrase. Undo, reopen and verify word IDs and timing. Exercise both sync paths, external edits and interrupted jobs. Corrections must not rerun recognition.

### 5. Complete animation and style tools

Prove Karaoke on one mixed-script line through preview, timeline and final render. Then add the other nine presets, controls and saved styles. Compare reference frames at word boundaries, including punctuation, half-spaces, numbers and line wraps. Change the global font and confirm phrase motion and word colors survive.

### 6. Complete all seven outputs

Round-trip SRT, VTT, ASS, TXT and JSON through independent readers. Check Unicode, cue ordering, timestamps and documented style losses. Reimport alpha video on dark and light footage. Check horizontal, vertical and square sequences. Confirm export and timeline overlays match the preview without double captions.

### 7. Package and release

Build a signed Windows installer and a signed, notarized macOS package. Bundle the Rust helper and guide users through the supported panel installation path for the detected host. Evaluate signed CEP ZXP and [UXP CCX distribution](https://developer.adobe.com/premiere/uxp/plugins/distribution/install/). Verify clean install without developer mode, upgrade, rollback and uninstall. Preserve projects, linked renders and user presets.

Run an install and transcription smoke check on each available 25.x release on both platforms. Run the full suite at 25.0, 25.5, 25.6 and each supported later major version. Record actual host, OS and CPU coverage. Keep gaps explicit. Include Windows x64, Apple silicon and Intel Macs where supported.

Use short and hour-long samples at fractional and integer frame rates. Measure real-time factor, peak memory, disk use, preview latency, export time and drift. Report Persian and English word accuracy and highlight timing separately. Set release thresholds from the first representative hardware runs. Block release on lost edits, damaged sequences, silent uploads or unexplained timing drift.

### Free and open-source release

Publish the source on GitHub and distribute free Windows and macOS installers through GitHub Releases. Include a contribution guide, issue templates and instructions for reporting bugs without sharing private recordings.

Propose GPL-3.0-or-later for the project, matching [TinyASR’s repository](https://github.com/dkaraush/tinyasr) and [model card](https://huggingface.co/TelegramMessenger/TinyASR). Verify the pinned licenses, additional permissions, Adobe SDK terms, fonts and codecs before publishing. Document separately acquired build tools and keep signing credentials private.

For each release, link the exact source tag, build instructions, licenses, dependency notices, checksums and supported Premiere versions. Verify a clean build from the public source and test both downloadable installers offline with a previously saved pack.
