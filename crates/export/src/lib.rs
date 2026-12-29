use crate::{
    Job,
    document::Document,
    ffmpeg,
    render::{PERSIAN_FONT, Renderer, VAZIR_BOLD, Video, arabic_script},
};
use anyhow::{Context, Result, bail, ensure};
use std::{fmt::Write, io::Write as _, process::Stdio};
pub fn time(ms: u64, fmt: &str) -> String {
    let (h, m, s) = (ms / 3600000, ms / 60000 % 60, ms / 1000 % 60);
    if fmt == "ass" {
        return format!("{h}:{m:02}:{s:02}.{:02}", ms % 1000 / 10);
    }
    format!(
        "{h:02}:{m:02}:{s:02}{}{:03}",
        if fmt == "srt" { ',' } else { '.' },
        ms % 1000
    )
}
fn bgr(c: &str) -> String {
    format!("{}{}{}", &c[5..7], &c[3..5], &c[1..3])
}
// ASS attachments use 6-bit groups offset by 33, wrapped at 80 columns.
fn attach_typeface(out: &mut String) {
    out.push_str("\n[Fonts]\nfontname: vazirmatn_B0.ttf\n");
    for line in VAZIR_BOLD.chunks(60) {
        for group in line.chunks(3) {
            let mut block = [0u8; 4];
            block[1..1 + group.len()].copy_from_slice(group);
            let bits = u32::from_be_bytes(block);
            for i in 0..=group.len() {
                out.push((33 + ((bits >> (18 - 6 * i)) & 63) as u8) as char);
            }
        }
        out.push('\n');
    }
}
pub fn text(d: &Document, fmt: &str) -> Result<String> {
    let mut out=match fmt{
 "json"=>return Ok(serde_json::to_string_pretty(d)?),
 "txt"|"srt"=>String::new(),"vtt"=>"WEBVTT\n\n".to_owned(),
 "ass"=>"[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,76,&H005C87FF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,1,3,5,80,80,60,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
".to_string(),
 _=>bail!("Unknown format")};
    let mut embed = false;
    for (i, p) in d.phrases.iter().enumerate() {
        let start = time(p.start(), fmt);
        let end = time(p.end(), fmt);
        if fmt == "txt" {
            writeln!(out, "{}", p.text())?;
        } else if fmt == "ass" {
            let parent = p.style.over(&d.style);
            let mixed = p.words.iter().any(|w| w.text.chars().any(arabic_script));
            write!(
                out,
                r"Dialogue: 0,{start},{end},Default,,0,0,0,,{{\pos({:.0},{:.0})}}",
                parent.x.unwrap_or(50.) * 19.2,
                parent.y.unwrap_or(76.) * 10.8
            )?;
            let mut cursor = p.start() / 10;
            for (j, w) in p.words.iter().enumerate() {
                let s = w.style.over(&parent);
                let font = match s.font.as_deref() {
                    None | Some("System") if mixed => PERSIAN_FONT,
                    None | Some("System") => "Arial",
                    Some(f) => f,
                };
                embed |= font == PERSIAN_FONT;
                if w.start / 10 > cursor {
                    write!(out, r"{{\k{}}}", w.start / 10 - cursor)?;
                }
                write!(
                    out,
                    r"{{\fn{}\fs{}\1c&H{}&\2c&H{}&\bord{}\shad{}\kf{}}}{}",
                    font,
                    s.size.unwrap_or(76.),
                    bgr(s.accent.as_deref().unwrap_or("#ff875c")),
                    bgr(s.color.as_deref().unwrap_or("#ffffff")),
                    s.stroke.unwrap_or(0.),
                    s.shadow.unwrap_or(3.),
                    w.end / 10 - w.start / 10,
                    w.spaced(j)
                        .replace('{', "｛")
                        .replace('}', "｝")
                        .replace('\\', "＼")
                )?;
                cursor = w.end / 10;
            }
            out.push('\n')
        } else {
            if fmt == "srt" {
                writeln!(out, "{}", i + 1)?;
            }
            let mut line = p.text();
            if fmt == "vtt" {
                line = line
                    .replace('&', "&amp;")
                    .replace('<', "&lt;")
                    .replace('>', "&gt;");
            }
            writeln!(out, "{start} --> {end}\n{line}\n")?;
        }
    }
    if embed {
        attach_typeface(&mut out);
    }
    Ok(out)
}
pub fn movie(
    job: &Job,
    d: &Document,
    v: Video,
    r: &mut Renderer,
    file: &std::path::Path,
) -> Result<()> {
    v.validate()?;
    let end = d.phrases.last().context("Empty document")?.end();
    let frames = (end * v.num as u64).div_ceil(1000 * v.den as u64);
    let mut child = ffmpeg()
        .args([
            "-loglevel",
            "error",
            "-nostdin",
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgba",
            "-s",
            &format!("{}x{}", v.width, v.height),
            "-framerate",
            &format!("{}/{}", v.num, v.den),
            "-i",
            "pipe:0",
            "-an",
            "-c:v",
            "prores_ks",
            "-profile:v",
            "4",
            "-alpha_bits",
            "16",
            "-pix_fmt",
            "yuva444p10le",
            "-threads",
            "4",
            "-f",
            "mov",
        ])
        .arg(file)
        .stdin(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .context("FFmpeg unavailable")?;
    let mut pipe = child.stdin.take().unwrap();
    let res = (|| -> Result<()> {
        for n in 0..frames {
            job.progress("Rendering ProRes 4444", n as f64 / frames as f64)?;
            pipe.write_all(&r.frame(d, v.millis(n), v))?;
        }
        Ok(())
    })();
    drop(pipe);
    if res.is_err() {
        let _ = child.kill();
    }
    let status = child.wait()?;
    res?;
    ensure!(
        status.success(),
        "Encoding failed. Verify FFmpeg and disk space."
    );
    job.check()
}
