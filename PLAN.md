# TinyASR animated subtitles for Premiere Pro

[Technical roadmap](./ROADMAP.md)

Create subtitles from video audio inside Premiere Pro. Let editors emphasize each word as it is spoken.

## In scope

- **Windows and macOS.** Ship the first release on both platforms. Verify installation, transcription, subtitle edits, animation playback and export on each.

- **Premiere Pro 25.0 and newer.** Cover every 2025 release on Windows and macOS. Editors on 25.0–25.5 must be able to generate captions and animated overlays without upgrading.

- **Proposed compatibility approach.** Share transcription, timing and styling logic across a CEP panel for 25.0–25.5 and a UXP panel from [25.6 onward](https://blog.developer.adobe.com/en/publish/2025/12/uxp-arrives-in-premiere-a-new-era-for-plugin-development). Verify the same short sequence on both platforms at 25.0, 25.5, 25.6 and the latest supported release. Compare word timing, text edits and exported frames. Confirm installation and distribution for each panel against [Adobe’s migration timeline](https://blog.developer.adobe.com/en/publish/2026/09/investing-in-the-future-of-creative-cloud-extensibility-uxp-comes-to-our-flagship-applications).

- **Audio sources.** Let editors transcribe the entire sequence, selected clips, the sequence In/Out range, individual audio tracks or imported files.

- **Proposed timing rule.** Keep timeline captions and overlays at their original [sequence positions](https://developer.adobe.com/premiere/uxp/ppro-reference/classes/audiocliptrackitem). If two clips start at 10 and 40 seconds, speech at the start of the second clip should appear at 40 seconds. For a separate file, offer a placement time before adding captions.

- Generate timed text with [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) and provide a caption track editors can change in Premiere.

- **Local transcription.** Run language detection and speech recognition on the editor’s computer. Keep audio and transcripts on the device. Require no API key or transcription subscription.

- **Bundled Rust helper.** Install the local engine with the plugin on Windows and macOS. Start it when needed from Premiere. Editors should not have to launch or manage a separate app. Both panels use the same helper for transcription and animated rendering.

- **On-demand downloads.** Download a language pack when first needed and reuse it across projects. Once installed, it must work after restarting Premiere with the network disconnected.

- **Proposed offline behavior.** Bundle the detector and shared speech files. If a pack is missing offline, identify the missing pack, retain the selected range and offer an installed language or a retry after reconnecting. Never silently substitute a language.

- **Language coverage.** Offer every language supported by the bundled TinyASR release. Include manual selection and automatic detection where [TinyLID](https://huggingface.co/TelegramMessenger/TinyASR) supports it. Let editors override a guess.

- **Persian and English first.** Prioritize both languages and mixed text in the editor, preview and export. For example, in «امروز با Premiere Pro ویدیو می‌سازیم.» keep Persian letters joined, preserve the half-space in می‌سازیم, keep Premiere Pro in English reading order and highlight words in spoken order.

- **Animated overlays.** Use the transcript’s word timings to animate a separate graphics layer. Ship Karaoke, Pop, Highlight, Typewriter, Focus, Fade, Slide, Reels, Minimal and Glow.

- **Full animation studio.** Let editors choose custom fonts, size, colors, gradients, shadows, strokes and position. Give them control over animation timing and easing, which sets how motion speeds up and slows down.

- **Global, phrase and word styling.** Each setting follows the most specific choice. A word inherits its phrase’s settings, and a phrase inherits the global style. For example, if a phrase uses Pop and one word is green, changing the global font updates the whole phrase while preserving Pop and the green word.

- **Reusable presets.** Let editors save their own combinations of styling and motion and apply them to other subtitles.

- **Automatic two-way sync.** Check whether the target Premiere version lets the plugin detect, read and write native caption changes. Where supported, corrections in either editor should update the shared transcript and both outputs. [Adobe’s developer discussion](https://forums.creativeclouddeveloper.com/t/how-do-i-read-and-update-caption-content-in-premiere-pro/9148) describes limits on caption text access.

- **Built-in subtitle editor.** If native sync is unavailable, let editors correct subtitles in the plugin panel inside Premiere. Keep the panel and animated overlay in sync automatically. Export the current captions as an editable SRT file. Each export is a snapshot. Later changes to imported captions stay in Premiere.

## Export formats

- **SRT and WebVTT.** Export caption text with start and end times for each cue.

- **ASS.** Export styled captions and karaoke timing where supported. Identify effects that will look different in the target player.

- **TXT and JSON.** Provide a plain transcript and a structured file with word timestamps.

- **Transparent animated video and Premiere timeline overlays.** Preserve the finished animation over the underlying footage. Check that timing, transparency and Persian text match the preview on Windows and macOS.

## First technical checks

- **Helper startup.** Verify a cold start from both panels on each platform. [Adobe’s UXP shell documentation](https://developer.adobe.com/premiere/uxp/uxp-api/reference-js/modules/uxp/shell/shell) describes a consent dialog. Record when it appears. If the editor declines, keep their selection and offer a retry.

- **Offline round trip.** After downloading a pack, disconnect the network, restart Premiere and transcribe a short clip. Change one word and verify that the overlay updates without a second transcription. Cancel a render and confirm the previous overlay remains usable.

## Implementation roadmap

[Technical roadmap and release checks](./ROADMAP.md) covers the proposed repository, panel and helper interfaces, editor workflow, timing, rendering, test matrix and installers.

First prove both panels can launch the helper, export audio and place captions and transparent footage. Next deliver offline transcription, then cover all inputs and languages. Complete editing and sync before expanding from one working highlight effect to all ten presets. Verify all seven outputs and package both platforms.

## Free and open-source distribution

Publish the plugin source on GitHub, welcome community contributions and provide free Windows and macOS installers. Each release should link the matching source and build instructions. The roadmap proposes GPL-3.0-or-later, subject to dependency review.
