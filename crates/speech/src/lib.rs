use crate::{
    Job,
    document::{Phrase, Word, segment},
    ffmpeg,
};
use anyhow::{Context, Result, anyhow, ensure};
use flate2::read::GzDecoder;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs,
    io::{Read, Write},
    path::PathBuf,
    process::Stdio,
};
const REV: &str = "ded454fb883c967cbb970a866170ada4b7f85fc9";
#[derive(Deserialize, Serialize)]
struct Pack {
    langs: Vec<String>,
    size: u64,
    sha256: String,
}
fn catalog() -> BTreeMap<String, Pack> {
    serde_json::from_str(include_str!("../../../assets/catalog.json")).unwrap()
}
fn path(job: &Job, id: &str) -> PathBuf {
    job.home.join("packs").join(format!("{id}.tzf.gz"))
}
fn verified(job: &Job, id: &str, p: &Pack) -> bool {
    fs::read(path(job, id))
        .is_ok_and(|b| b.len() as u64 == p.size && format!("{:x}", Sha256::digest(&b)) == p.sha256)
}
pub fn list(job: &Job) -> Value {
    Value::Array(catalog().into_iter().map(|(id,p)|json!({"id":id,"langs":p.langs,"size":p.size,"installed":path(job,&id).metadata().is_ok_and(|m|m.len()==p.size)})).collect())
}
fn install(job: &Job, lang: &str) -> Result<PathBuf> {
    let packs = catalog();
    let (id, p) = packs
        .iter()
        .find(|(_, p)| p.langs.iter().any(|s| s == lang))
        .context("Unsupported language")?;
    let dest = path(job, id);
    if verified(job, id, p) {
        return Ok(dest);
    }
    let mut tmp = tempfile::NamedTempFile::new_in(dest.parent().unwrap())?;
    job.progress(&format!("Downloading {id}"), 0.)?;
    let mut stream = ureq::Agent::config_builder()
        .timeout_global(Some(std::time::Duration::from_secs(300)))
        .build()
        .new_agent()
        .get(format!(
            "https://raw.githubusercontent.com/dkaraush/tinyasr/{REV}/models/{id}.tzf.gz"
        ))
        .call()
        .with_context(|| {
            format!("Missing pack {id}. Reconnect and retry or select an installed language.")
        })?
        .into_body()
        .into_reader();
    let mut hash = Sha256::new();
    let mut buf = [0; 65536];
    let mut count = 0;
    loop {
        let n = stream.read(&mut buf)?;
        if n == 0 {
            break;
        }
        count += n as u64;
        ensure!(count <= p.size, "Unexpected download size");
        hash.update(&buf[..n]);
        tmp.write_all(&buf[..n])?;
        job.progress(&format!("Downloading {id}"), count as f64 / p.size as f64)?;
    }
    ensure!(
        count == p.size && format!("{:x}", hash.finalize()) == p.sha256,
        "Invalid pack {id}. Retry download."
    );
    tmp.persist(&dest)?;
    Ok(dest)
}
fn unzip(bytes: &[u8]) -> Result<Vec<u8>> {
    let mut v = vec![];
    GzDecoder::new(bytes).read_to_end(&mut v)?;
    Ok(v)
}
#[derive(Deserialize, Debug)]
#[serde(deny_unknown_fields)]
pub struct Source {
    path: PathBuf,
    at: u64,
    #[serde(default)]
    offset: u64,
    #[serde(default)]
    duration: Option<u64>,
    #[serde(default = "normal")]
    speed: f64,
}
fn normal() -> f64 {
    1.
}
fn seconds(n: u64) -> String {
    format!("{}.{:03}", n / 1000, n % 1000)
}
fn decode(
    job: &Job,
    clips: &[Source],
    detect: bool,
    mut consume: impl FnMut(&[f32]) -> Result<()>,
) -> Result<()> {
    let mut cmd = ffmpeg();
    cmd.args(["-loglevel", "error", "-nostdin"]);
    let mut filter = String::new();
    let mut mix = String::new();
    for (i, c) in clips.iter().enumerate() {
        ensure!(
            c.path.is_absolute() && c.path.is_file() && (0.5..=100.).contains(&c.speed),
            "Use local media at 50–10000% speed or transcribe a sequence mixdown"
        );
        cmd.args(["-protocol_whitelist", "file", "-ss", &seconds(c.offset)]);
        if let Some(d) = c.duration {
            cmd.args(["-t", &seconds((d as f64 * c.speed).round() as u64)]);
        }
        cmd.arg("-i").arg(&c.path);
        filter += &format!(
            "[{i}:a:0]aresample=16000,atempo={},adelay={}:all=1[a{i}];",
            c.speed,
            c.at - clips[0].at
        );
        mix += &format!("[a{i}]");
    }
    filter += &format!("{mix}amix=inputs={}:normalize=0[out]", clips.len());
    cmd.args([
        "-filter_complex",
        &filter,
        "-map",
        "[out]",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-f",
        "f32le",
    ]);
    if detect {
        cmd.args(["-t", "60"]);
    }
    let mut child = cmd
        .arg("pipe:1")
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .context("Install FFmpeg or put it beside the helper")?;
    let mut output = child.stdout.take().unwrap();
    let result = (|| -> Result<()> {
        let mut buf = vec![0; 64000];
        let mut size = 0;
        loop {
            job.check()?;
            let n = output.read(&mut buf[size..])?;
            size += n;
            if size == buf.len() || n == 0 {
                if size > 0 {
                    consume(
                        &buf[..size]
                            .chunks_exact(4)
                            .map(|c| f32::from_le_bytes(c.try_into().unwrap()))
                            .collect::<Vec<_>>(),
                    )?;
                }
                size = 0;
            }
            if n == 0 {
                break;
            }
        }
        Ok(())
    })();
    drop(output);
    if result.is_err() {
        let _ = child.kill();
    }
    let status = child.wait()?;
    result?;
    ensure!(
        status.success(),
        "Could not decode audio. Check the source or export a WAV mixdown."
    );
    Ok(())
}
pub fn run(job: &Job, mut sources: Vec<Source>, lang: String) -> Result<Value> {
    ensure!(
        !sources.is_empty() && sources.len() <= 10000,
        "Select audio first"
    );
    sources.sort_by_key(|c| c.at);
    let mut groups: Vec<Vec<Source>> = vec![];
    let mut end = 0;
    for c in sources {
        ensure!(
            c.at <= 604800000
                && c.offset <= 604800000
                && c.duration.is_none_or(|n| n > 0 && n <= 604800000),
            "Invalid interval"
        );
        if c.at >= end {
            groups.push(vec![]);
        }
        end = end.max(c.at + c.duration.unwrap_or(604800000));
        let g = groups.last_mut().unwrap();
        ensure!(
            g.len() < 32,
            "Use mixdown for more than 32 overlapping clips"
        );
        g.push(c);
    }
    let vad = unzip(include_bytes!("../../../assets/silero_vad.onnx.gz"))?;
    if lang == "auto" {
        job.progress("Detecting speech", 0.)?;
        let mut lid = tinyasr::lid::Model::from_bytes(&unzip(include_bytes!(
            "../../../assets/tinylid.bin.gz"
        ))?)
        .map_err(anyhow::Error::msg)?;
        lid.set_vad(&vad).map_err(anyhow::Error::msg)?;
        let packs = catalog();
        let codes = packs
            .values()
            .flat_map(|p| p.langs.iter().map(String::as_str))
            .collect::<Vec<_>>();
        let mut sample = vec![];
        for g in &groups {
            decode(job, g, true, |x| {
                sample.extend_from_slice(x);
                Ok(())
            })?;
            if sample.len() >= 960000 {
                break;
            }
        }
        let (language, confidence) = lid
            .detect(&sample, &codes)
            .context("No speech detected in the sample. Select a language manually.")?;
        return Ok(json!({"guess":language,"confidence":confidence}));
    }
    let model = install(job, &lang)?;
    job.progress("Loading speech model", 0.)?;
    let asr = unzip(&fs::read(model)?)?;
    let mut models = tinyasr::Models::load(tinyasr::Files {
        asr: &asr,
        vad: &vad,
    })
    .map_err(anyhow::Error::msg)?;
    models.set_threads(3);
    let mut phrases: Vec<Phrase> = vec![];
    let mut id = 0;
    for (i, g) in groups.iter().enumerate() {
        let mut trans = tinyasr::Transcription::new(&models, &lang, 4).map_err(|e| anyhow!(e))?;
        let base = g[0].at;
        let mut words = vec![];
        let limit = g
            .iter()
            .map(|c| c.at + c.duration.unwrap_or(604800000))
            .max()
            .unwrap()
            .min(604800000);
        let mut add = |w: tinyasr::Word| {
            let start = (base + (w.start * 1000.).round() as u64)
                .max(words.last().map_or(0, |x: &Word| x.end));
            let end = (base + (w.end * 1000.).round() as u64)
                .max(start + 1)
                .min(limit);
            if start < end && !w.text.trim().is_empty() {
                id += 1;
                words.push(Word {
                    id: format!("w{id}"),
                    text: w.text.clone(),
                    original: w.text,
                    start,
                    end,
                    join: w.join,
                    ..Default::default()
                });
            }
        };
        decode(job, g, false, |x| {
            trans.push(x);
            for w in trans.by_ref().flatten() {
                add(w);
            }
            job.progress(
                &format!("Transcribing · {:.0} s", trans.duration()),
                (i as f64 + (trans.duration() as f64 * 1000. / (limit - base) as f64).min(1.))
                    / groups.len() as f64,
            )
        })?;
        trans.finish();
        for w in trans.flatten() {
            add(w)
        }
        segment(words, &mut phrases);
    }
    ensure!(
        !phrases.is_empty(),
        "No words recognized. Check the range and language."
    );
    Ok(json!({"phrases":phrases,"language":lang}))
}
