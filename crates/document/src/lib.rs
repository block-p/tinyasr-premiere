use anyhow::{Result, ensure};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default, deny_unknown_fields)]
pub struct Style {
    pub font: Option<String>,
    pub size: Option<f32>,
    pub color: Option<String>,
    pub accent: Option<String>,
    pub gradient: Option<String>,
    pub stroke: Option<f32>,
    pub shadow: Option<f32>,
    pub x: Option<f32>,
    pub y: Option<f32>,
    pub motion: Option<String>,
    pub duration: Option<f32>,
    pub easing: Option<String>,
}
impl Style {
    pub fn over(&self, parent: &Self) -> Self {
        macro_rules! combine { ($($field:ident),*)=>{Self{$($field:self.$field.clone().or_else(||parent.$field.clone())),*}} }
        combine!(
            font, size, color, accent, gradient, stroke, shadow, x, y, motion, duration, easing
        )
    }
    pub fn validate(&self) -> Result<()> {
        for c in [&self.color, &self.accent, &self.gradient]
            .into_iter()
            .flatten()
        {
            ensure!(
                c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|x| x.is_ascii_hexdigit()),
                "Expected a hex color"
            );
        }
        for (val, lo, hi) in [
            (self.size, 12., 240.),
            (self.x, 0., 100.),
            (self.y, 0., 100.),
            (self.shadow, 0., 20.),
            (self.stroke, 0., 10.),
            (self.duration, 1., 3000.),
        ] {
            ensure!(
                val.is_none_or(|n| (lo..=hi).contains(&n)),
                "Style value outside limits"
            );
        }
        if let Some(f) = &self.font {
            ensure!(
                f.len() <= 150 && !f.contains([',', '{', '}', '\\', '\r', '\n']),
                "Invalid font name"
            );
        }
        if let Some(m) = &self.motion {
            ensure!(
                matches!(
                    m.as_str(),
                    "Karaoke"
                        | "Pop"
                        | "Highlight"
                        | "Typewriter"
                        | "Focus"
                        | "Fade"
                        | "Slide"
                        | "Reels"
                        | "Minimal"
                        | "Glow"
                ),
                "Unknown motion"
            );
        }
        if let Some(e) = &self.easing {
            ensure!(
                matches!(e.as_str(), "Linear" | "Ease out" | "Smooth"),
                "Unknown easing"
            );
        }
        Ok(())
    }
}
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Word {
    pub id: String,
    pub text: String,
    pub original: String,
    pub start: u64,
    pub end: u64,
    #[serde(default)]
    pub join: bool,
    #[serde(default)]
    pub review: bool,
    #[serde(default)]
    pub style: Style,
}
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Phrase {
    pub id: String,
    pub words: Vec<Word>,
    #[serde(default)]
    pub style: Style,
}
impl Phrase {
    pub fn start(&self) -> u64 {
        self.words[0].start
    }
    pub fn end(&self) -> u64 {
        self.words.last().unwrap().end
    }
    pub fn text(&self) -> String {
        self.words
            .iter()
            .enumerate()
            .map(|(i, w)| w.spaced(i))
            .collect()
    }
}
impl Word {
    pub fn spaced(&self, i: usize) -> String {
        if i == 0 || self.join {
            self.text.clone()
        } else {
            format!(" {}", self.text)
        }
    }
}
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Document {
    pub version: u32,
    pub sequence: String,
    pub revision: u64,
    pub language: String,
    pub style: Style,
    pub phrases: Vec<Phrase>,
    #[serde(default)]
    pub media: Vec<String>,
}
impl Document {
    pub fn validate(&self) -> Result<()> {
        ensure!(
            self.version == 1 && !self.sequence.is_empty() && self.phrases.len() <= 50000,
            "Invalid document"
        );
        self.style.validate()?;
        let mut last = 0;
        let mut ids = HashSet::new();
        for p in &self.phrases {
            ensure!(
                ids.insert(&p.id) && !p.words.is_empty() && p.words.len() <= 256,
                "Invalid phrase"
            );
            p.style.validate()?;
            for w in &p.words {
                ensure!(
                    ids.insert(&w.id)
                        && !w.text.trim().is_empty()
                        && w.text.len() <= 512
                        && !w.text.chars().any(char::is_control),
                    "Invalid word"
                );
                ensure!(
                    last <= w.start && w.start < w.end && w.end <= 604800000,
                    "Check word timing near {}",
                    w.start
                );
                w.style.validate()?;
                last = w.end;
            }
        }
        Ok(())
    }
}
pub fn segment(words: Vec<Word>, out: &mut Vec<Phrase>) {
    let mut current = Phrase::default();
    for w in words {
        if current.words.last().is_some_and(|last| {
            w.start > last.end + 600
                || last.text.ends_with(['.', '?', '!', '؟', '。', '！', '？'])
                || current.words.len() >= 8
                || current.text().chars().count() + w.text.chars().count() > 42
        }) {
            out.push(std::mem::take(&mut current))
        }
        if current.words.is_empty() {
            current.id = format!("p{}", w.id)
        }
        current.words.push(w);
    }
    if !current.words.is_empty() {
        out.push(current)
    }
}
