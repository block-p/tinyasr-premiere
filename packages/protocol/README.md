# Helper protocol v1

The helper and both panels use a private OS account folder. The standalone development server is a separate adapter. See [types](index.ts), [queue](queue.ts) and the [Rust dispatcher](../../crates/helper/src/main.rs).

1. Launch the helper. In `jobs`, write UTF-8 JSON to `<id>.json`, then create `<id>.ready`. IDs contain 8–64 ASCII alphanumeric characters. Use a fresh ID for every job. For host mixdowns use `<id>.wav`.
2. Send `{"version":1,"sequence":"project/sequence","op":"hello"}` and compare versions. The response includes language packs, fonts, presets, output directory and engine API version.
3. The helper consumes the ready marker, processes a single request, and optionally replaces `<id>.progress` with a label and fractional value. Create `<id>.cancel` to request cancellation. Checking is cooperative between network reads, recognition chunks and video frames.
4. Read and remove `<id>.result` once published. A result has either `{"ok":true,"data":{}}` or `{"ok":false,"error":"..."}`. Revalidate the sequence, selection and revision before applying it. No text or audio goes in launch arguments.
5. `load` reads the current project. `save` requires the previous saved revision as `expected` and a strictly newer document. `preset` stores a named style. `preview` returns a base64 RGBA PNG. `export` returns a new output path. See the [mixed-script document](../../fixtures/mixed.json).

All intervals are half-open integer milliseconds. Each audio source has a timeline position `at`, source `offset`, optional timeline `duration` and positive playback `speed` ratio. For detection send `auto`, then submit the confirmed language as a new request.

```json
{
  "version": 1,
  "sequence": "demo/sequence",
  "op": "transcribe",
  "language": "fa",
  "sources": [
    {"path": "/Users/editor/a.wav", "at": 10000, "duration": 2200},
    {"path": "/Users/editor/b.wav", "at": 40000, "offset": 1300, "duration": 3500}
  ]
}
```

The local OS account is the trust boundary. Only trusted host code should submit file paths. The standalone server limits transcription to its own uploaded file handles. Do not expose the queue or development server to other users.
