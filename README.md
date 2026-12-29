# TinyASR for Premiere Pro

Local word-timed captions, a subtitle editor and transparent animated overlays. The source is available here. Installers are built locally and are excluded from the repository.

## Install a local preview

Close Premiere first. Both installers include the speech helper, the panel files, Vazirmatn and an offline build of FFmpeg. The first transcription downloads the selected speech pack.

- **Windows x64** — Run `TinyASR-Windows-x64-Setup.exe` under the account you use for Premiere.
- **macOS 13+ on Apple silicon or Intel** — Open `TinyASR-macOS-Universal.pkg`. Your version of Premiere may require a newer OS.
- **Premiere 25.0–25.5** — Restart Premiere and choose **Window → Extensions → TinyASR**.
- **Premiere 25.6+** — Open **TinyASR.ccx** from the Windows setup screen, the TinyASR Start menu folder or `/Applications/TinyASR Panel` on macOS. Approve installation in Creative Cloud Desktop. Restart Premiere and choose **Plugins → TinyASR**.

These preview installers lack trusted publisher signatures and Apple notarization. Device policy may block them. Native Premiere testing is pending. Use a copy of your project. See the [installation and removal guide](packaging/Install.txt) and [build instructions](packaging/README.md).

## Run the standalone editor from source

Use Node.js 24, current stable Rust, curl, and FFmpeg with `prores_ks` and `ffprobe` on PATH. The build downloads and verifies the shared speech models and fonts. On Windows, install the native Rust build prerequisites. No account or transcription service is needed.

```sh
npm ci
npm start
```

Open [the local editor](http://127.0.0.1:4398). The first session starts with a short English and Persian sample. Click a word, edit its spelling or millisecond boundaries, and apply the correction with Enter. Choose **Audio** to transcribe your own file. Enter its placement in seconds, choose a language or confirm the detector's suggestion, and select **Transcribe**.

The standalone workspace is a single local project. Select a word and use **Style** to change the whole transcript, its phrase or the word. Choose **Style → Font** to select a subtitle font from the installed families or the bundled Vazirmatn. System uses Vazirmatn for Persian. This choice affects the overlay preview and the rendered movie. SRT carries text and timing only. A local override wins over the parent value. **Reset** clears that level. Use Space for playback, the repeat button to loop the selected phrase, and Ctrl/Cmd+Z or Ctrl/Cmd+Shift+Z for undo and redo. The landscape, safe-area guide and source media only appear in the preview. Browser playback depends on local codec support.

**Export** writes new SRT, WebVTT, ASS, text, JSON and ProRes 4444 files. SRT and WebVTT are caption snapshots. ASS approximates karaoke with centisecond timing and uses a 1920 × 1080 reference. The MOV contains only animated text and alpha and starts at sequence zero, including any leading silence. ProRes files can be large. Cancel from the progress strip to keep earlier results.

## Work in Premiere

For development, build the host files with `npm run build` and the helper with `cargo build --release --locked`. Follow the [platform staging instructions](packaging/README.md) to install the helper and load a panel.

| Target | Panel | Caption path | Host validation |
| --- | --- | --- | --- |
| Premiere 25.0–25.5 | CEP + ExtendScript | Try createCaptionTrack after import, otherwise place the imported SRT manually | Pending |
| Premiere 25.6 and later | UXP + local WebView | Import SRT, then drag to sequence start | Pending |

1. Open a saved sequence. Launch TinyASR and allow the helper to start if prompted. Use the refresh control to retry after a denial or load the active sequence after switching.
2. For a sequence mix or In/Out range, choose an audio-only WAV export preset saved as an .epr file from Premiere. The plugin asks Premiere to render the audio without changing track mute or range settings. For isolated clips and tracks it reads the first audio stream of each original file, skips muted tracks and disabled clips, and handles forward constant speeds from 50% to 10000%. These modes omit effects and custom channel routing. Use mixdown for nests, reversed clips, speed ramps, effects or multi-stream sources.
3. Edit in the panel. Click a word to seek Premiere. Timings are relative to the start of the sequence. Imported captions remain separate. Native two-way caption sync is disabled because all required edit and notification operations have not been verified.
4. To add a graphic, select **MOV** and an empty, unlocked video track. Create the track in Premiere first if needed. Hide the caption track to avoid doubled text. The optional automatic update control is experimental. Enable it before placement to update this session's dedicated track on same-duration edits. It renders the entire movie to a new file and checks the previous clip before using the host's overwrite operation. Leave the track untouched. Effects on a replaced clip can be lost. Duration changes or a rejected check stop updates. Keep linked renders in place.
5. Explicitly refresh after switching sequences. Saved documents are keyed by project and sequence in the helper directory. Moving a project, switching adapters or changing computers can require transferring a document manually. This build has no project-side file chooser, concurrent edit merge or incremental phrase rendering.

## Storage and privacy

The installed helper uses the current user's **TinyASR** home subfolder. The standalone server uses **.local** in this repository. Set `TINYASR_HOME` only for standalone or test isolation. The helper serializes jobs, locks its home per process and exits after an hour of inactivity. A panel can relaunch it via refresh.

- `packs` caches downloaded .tzf.gz files. The catalog lists 37 packs and 95 language and writing-system choices. It follows the engine demo's decoder choices. TinyLID, Silero VAD and the engine are built in. Pack size and SHA-256 are checked on load. A missing pack requires a connection to raw.githubusercontent.com. Detection and recognition run locally. No audio or transcript is sent to a transcription service.
- `projects` holds revisioned UTF-8 JSON. Named styles live in `presets.json`. Immutable exported snapshots live under `outputs`. Preserve that directory when moving a Premiere project. Local project files are ordinary unencrypted files.
- `jobs` contains private temporary requests, mixdowns and results. Completed jobs remove temporary inputs. Abandoned job files are swept after 24 hours while the helper is running. The panels communicate via these files. The standalone browser uses a session-scoped loopback server for local file uploads and downloads. See the [protocol](packages/protocol/README.md).

## Verification

```sh
npm test
npm run smoke
```

The suite includes TypeScript checking, editor history, simulated host calls, validation, motion and fractional timing tests. Smoke tests exercise persistence across restart, stale saves, FFprobe parsing, actual alpha pixels, cancellation and the browser workflow. Set `CHROME_PATH` to the Chrome executable if it is not /usr/bin/google-chrome. For optional ASR tests set `TEST_SPEECH` to an absolute folder containing your own en.wav and fa.wav with clear speech in the first 12 seconds, plus installed packs/en-ru-uk.tzf.gz and packs/fa.tzf.gz. Tests copy those packs into temporary storage. The fixtures do not redistribute recordings.

The Linux development run exercised recorded English, synthetic Persian and the mixed-script fixture. Recognition errors are possible, especially with synthetic audio. It did not measure accuracy or long-form resource use. See [host release checks](packaging/README.md) and [the original roadmap](ROADMAP.md). Contributions are welcome through the [contribution guide](CONTRIBUTING.md).

## License and credits

Original project code is GPL-3.0-or-later. See [LICENSE](LICENSE). The vendored [TinyASR Rust engine and models](https://github.com/dkaraush/tinyasr/tree/ded454fb883c967cbb970a866170ada4b7f85fc9) are pinned to ded454fb883c967cbb970a866170ada4b7f85fc9 under [Apache-2.0](vendor/tinyasr/LICENSE). The upstream [credits](vendor/tinyasr/README.md#license) identify YODAS v3, Silero VAD and kotib.ai. The CEP build includes JSON3 and its MIT notice. [Vazirmatn 33.003](https://github.com/rastikerdar/vazirmatn/tree/v33.003) is bundled under the [SIL Open Font License](assets/fonts/OFL.txt). The preview installers include a separate FFmpeg 8.1.4 executable, its LGPL license, matching source archive, build script and third-party notices. Adobe applications and packaging tools are acquired separately.
