#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]
#[path = "../../document/src/lib.rs"]
mod document;
#[path = "../../export/src/lib.rs"]
mod export;
#[path = "../../render/src/lib.rs"]
mod render;
#[path = "../../speech/src/lib.rs"]
mod speech;
use anyhow::{Context, Result, ensure};
use base64::Engine;
use document::{Document, Style};
use render::{Renderer, Video};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    cell::Cell,
    fs,
    io::Write,
    path::{Path, PathBuf},
    process::Command,
    time::{Duration, Instant},
};

fn ffmpeg() -> Command {
    let bin = std::env::current_exe()
        .unwrap()
        .with_file_name(if cfg!(windows) {
            "ffmpeg.exe"
        } else {
            "ffmpeg"
        });
    let mut cmd = if bin.exists() {
        Command::new(bin)
    } else {
        Command::new("ffmpeg")
    };
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.stdin(std::process::Stdio::null());
    cmd
}
fn atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let mut file = tempfile::NamedTempFile::new_in(path.parent().unwrap())?;
    file.write_all(bytes)?;
    file.persist(path)?;
    Ok(())
}
struct Job {
    home: PathBuf,
    id: String,
    last: Cell<Option<Instant>>,
}
impl Job {
    fn file(&self, ext: &str) -> PathBuf {
        self.home.join("jobs").join(format!("{}.{ext}", self.id))
    }
    fn check(&self) -> Result<()> {
        ensure!(!self.file("cancel").exists(), "Canceled");
        Ok(())
    }
    fn progress(&self, label: &str, value: f64) -> Result<()> {
        self.check()?;
        if self.last.get().is_none_or(|t| t.elapsed().as_millis() > 90) {
            atomic(
                &self.file("progress"),
                &serde_json::to_vec(&json!({"label":label,"value":value}))?,
            )?;
            self.last.set(Some(Instant::now()));
        }
        Ok(())
    }
}
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
enum Action {
    Hello,
    Load,
    Save {
        doc: Document,
        expected: u64,
    },
    Preset {
        name: String,
        style: Style,
    },
    Transcribe {
        sources: Vec<speech::Source>,
        language: String,
    },
    Preview {
        doc: Document,
        time: u64,
        video: Video,
    },
    Export {
        doc: Document,
        format: String,
        video: Video,
    },
}
#[derive(Deserialize)]
struct Request {
    version: u32,
    sequence: String,
    #[serde(flatten)]
    action: Action,
}
fn perform(job: &Job, renderer: &mut Renderer) -> Result<Value> {
    job.check()?;
    let path = job.file("json");
    ensure!(path.metadata()?.len() < 64 * 1024 * 1024, "Job too large");
    let Request {
        version,
        sequence,
        action,
    } = serde_json::from_slice(&fs::read(path)?)?;
    ensure!(version == 1 && !sequence.is_empty(), "Unsupported protocol");
    let project = job
        .home
        .join("projects")
        .join(format!("{:x}.json", Sha256::digest(sequence.as_bytes())));
    let presets = job.home.join("presets.json");
    let read_presets = || -> Result<Value> {
        if presets.exists() {
            Ok(serde_json::from_slice(&fs::read(&presets)?)?)
        } else {
            Ok(json!({}))
        }
    };
    let read_doc = || -> Result<Option<Document>> {
        if project.exists() {
            Ok(Some(serde_json::from_slice(&fs::read(&project)?)?))
        } else {
            Ok(None)
        }
    };
    let validate = |d: &Document| -> Result<()> {
        ensure!(d.sequence == sequence, "Sequence changed");
        d.validate()
    };
    match action {
        Action::Hello => Ok(
            json!({"version":1,"packs":speech::list(job),"fonts":renderer.families(),"presets":read_presets()?,"outputs":job.home.join("outputs"),"engine":tinyasr::version()}),
        ),
        Action::Load => Ok(json!({"doc":read_doc()?})),
        Action::Save { doc, expected } => {
            validate(&doc)?;
            ensure!(
                read_doc()?.map_or(0, |d| d.revision) == expected && doc.revision > expected,
                "Revision conflict. Reload the saved project before editing."
            );
            atomic(&project, &serde_json::to_vec(&doc)?)?;
            Ok(json!({"revision":doc.revision}))
        }
        Action::Preset { name, style } => {
            style.validate()?;
            ensure!(
                !name.trim().is_empty() && name.len() <= 100,
                "Invalid preset name"
            );
            let mut all = read_presets()?;
            all[name] = json!({"version":1,"style":style});
            atomic(&presets, &serde_json::to_vec(&all)?)?;
            Ok(all)
        }
        Action::Transcribe { sources, language } => speech::run(job, sources, language),
        Action::Preview { doc, time, video } => {
            validate(&doc)?;
            video.validate()?;
            let bytes = renderer.png(&doc, time, video)?;
            Ok(json!({"png":base64::engine::general_purpose::STANDARD.encode(bytes)}))
        }
        Action::Export { doc, format, video } => {
            validate(&doc)?;
            ensure!(!doc.phrases.is_empty(), "No captions yet");
            let dir = job.home.join("outputs");
            let mut temp = tempfile::NamedTempFile::new_in(&dir)?;
            if format == "mov" {
                export::movie(job, &doc, video, renderer, temp.path())?
            } else {
                temp.write_all(export::text(&doc, &format)?.as_bytes())?;
            }
            job.check()?;
            let name = format!("TinyASR-r{}-{}.{}", doc.revision, job.id, format);
            let path = dir.join(&name);
            temp.persist_noclobber(&path)?;
            Ok(json!({"name":name,"path":path,"revision":doc.revision}))
        }
    }
}
fn main() -> Result<()> {
    let home = std::env::var_os("TINYASR_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| dirs::home_dir().unwrap().join("TinyASR"));
    fs::create_dir_all(&home)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&home, fs::Permissions::from_mode(0o700))?;
    }
    let lock = fs::File::options()
        .create(true)
        .write(true)
        .truncate(false)
        .open(home.join("helper.lock"))?;
    if lock.try_lock().is_err() {
        return Ok(());
    }
    for folder in ["jobs", "packs", "projects", "outputs"] {
        fs::create_dir_all(home.join(folder))?;
    }
    let jobs = home.join("jobs");
    let mut renderer = Renderer::new();
    let mut active = Instant::now();
    while active.elapsed() < Duration::from_secs(3600) {
        let mut pending = vec![];
        for entry in fs::read_dir(&jobs)?.flatten() {
            let file = entry.path();
            let Some(s) = file.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            let Some((id, ext)) = s.split_once('.') else {
                continue;
            };
            if !(8..=64).contains(&id.len()) || !id.bytes().all(|b| b.is_ascii_alphanumeric()) {
                continue;
            }
            // The panel can remove a result between read_dir and metadata.
            let Ok(modified) = entry.metadata().and_then(|m| m.modified()) else {
                continue;
            };
            let age = modified.elapsed().unwrap_or_default();
            if age > Duration::from_secs(86400) {
                let _ = fs::remove_file(&file);
            } else if ext == "ready" {
                pending.push((age, id.to_string()));
            }
        }
        let Some((_, id)) = pending.into_iter().max() else {
            std::thread::sleep(Duration::from_millis(16));
            continue;
        };
        let job = Job {
            home: home.clone(),
            id,
            last: Cell::new(None),
        };
        if fs::remove_file(job.file("ready")).is_err() {
            continue;
        }
        let response = match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            perform(&job, &mut renderer)
        })) {
            Ok(Ok(data)) => json!({"ok":true,"data":data}),
            Ok(Err(e)) => json!({"ok":false,"error":format!("{e:#}")}),
            Err(_) => json!({"ok":false,"error":"Helper failed to process this job."}),
        };
        for ext in ["json", "progress", "cancel", "wav"] {
            let _ = fs::remove_file(job.file(ext));
        }
        atomic(&job.file("result"), &serde_json::to_vec(&response)?).context("Write response")?;
        active = Instant::now();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use document::*;
    fn fixture() -> Document {
        serde_json::from_str(include_str!("../../../fixtures/mixed.json")).unwrap()
    }
    #[test]
    fn unicode_and_cue_boundaries() {
        let d = fixture();
        d.validate().unwrap();
        let text = "امروز با Premiere Pro ویدیو می‌سازیم.";
        assert_eq!(export::text(&d, "txt").unwrap(), format!("{text}\n"));
        assert_eq!(
            export::text(&d, "srt").unwrap(),
            format!("1\n00:00:00,100 --> 00:00:01,200\n{text}\n\n")
        );
        assert!(
            export::text(&d, "vtt")
                .unwrap()
                .starts_with("WEBVTT\n\n00:00:00.100")
        );
        assert!(
            export::text(&d, "ass")
                .unwrap()
                .contains(r"\kf30} می‌سازیم.")
        );
        assert_eq!(export::time(3600001, "srt"), "01:00:00,001");
        assert_eq!(
            serde_json::from_str::<Document>(&export::text(&d, "json").unwrap())
                .unwrap()
                .phrases[0]
                .text(),
            text
        );
    }
    #[test]
    fn disjoint_clips_and_style_resolution() {
        let mut words = fixture().phrases.remove(0).words;
        for (idx, w) in words.iter_mut().enumerate() {
            let offset = if idx < 2 { 9900 } else { 39580 };
            w.start += offset;
            w.end += offset;
        }
        let mut phrases = vec![];
        segment(words, &mut phrases);
        assert_eq!(
            phrases.iter().map(Phrase::start).collect::<Vec<_>>(),
            [10000, 40000]
        );
        let s = Style {
            motion: Some("Pop".into()),
            ..Style::default()
        }
        .over(&fixture().style);
        assert_eq!(s.size, Some(74.));
        assert_eq!(s.motion.unwrap(), "Pop");
    }
    #[test]
    fn fractional_frame_clock() {
        let v = Video {
            width: 640,
            height: 360,
            num: 30000,
            den: 1001,
        };
        v.validate().unwrap();
        assert_eq!(v.millis(108000), 3603600);
    }
    #[test]
    fn transparency_and_motion() {
        let mut d = fixture();
        let mut r = Renderer::new();
        let v = Video {
            width: 640,
            height: 360,
            num: 30,
            den: 1,
        };
        for t in [0, 99, 1200] {
            assert!(r.frame(&d, t, v).iter().all(|x| *x == 0))
        }
        for motion in [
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
        ] {
            d.style.motion = Some(motion.into());
            let frame = r.frame(&d, 500, v);
            assert!(frame.chunks_exact(4).any(|p| p[3] > 100), "{motion}");
            assert_eq!(frame[3], 0);
            if motion != "Minimal" {
                assert!(frame != r.frame(&d, 850, v), "{motion}");
            }
        }
    }
    #[test]
    fn reject_invalid_edits() {
        let mut d = fixture();
        d.phrases[0].words[1].start = 10;
        assert!(d.validate().is_err());
        let mut d = fixture();
        d.style.color = Some("#ffffff00".into());
        assert!(d.validate().is_err());
    }
}
