use crate::document::{Document, Style};
use anyhow::{Result, ensure};
use cosmic_text::*;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
pub struct Video {
    pub width: u32,
    pub height: u32,
    pub num: u32,
    pub den: u32,
}
impl Video {
    pub fn validate(&self) -> Result<()> {
        ensure!(
            (64..=4096).contains(&self.width)
                && (64..=4096).contains(&self.height)
                && self.width % 2 == 0
                && self.height % 2 == 0
                && self.width * self.height <= 9000000,
            "Use even dimensions up to UHD"
        );
        ensure!(
            self.num > 0
                && self.num <= 1000000
                && self.den > 0
                && (1.0..=120.0).contains(&(self.num as f64 / self.den as f64)),
            "Invalid frame rate"
        );
        Ok(())
    }
    pub fn millis(self, frame: u64) -> u64 {
        frame * 1000 * self.den as u64 / self.num as u64
    }
}
pub const PERSIAN_FONT: &str = "Vazirmatn";
pub const VAZIR_BOLD: &[u8] = include_bytes!("../../../assets/fonts/Vazirmatn-Bold.ttf");
pub fn arabic_script(c: char) -> bool {
    matches!(c, '\u{0600}'..='\u{06ff}' | '\u{0750}'..='\u{077f}' | '\u{08a0}'..='\u{08ff}' | '\u{fb50}'..='\u{fdff}' | '\u{fe70}'..='\u{feff}')
}
pub struct Renderer {
    fonts: FontSystem,
    cache: SwashCache,
}
fn rgb(hex: &str) -> [u8; 3] {
    let b = u32::from_str_radix(&hex[1..], 16).unwrap().to_be_bytes();
    [b[1], b[2], b[3]]
}
struct Frame {
    w: i32,
    h: i32,
    data: Vec<u8>,
}
impl Frame {
    fn blend(&mut self, x: i32, y: i32, color: [u8; 3], a: f32) {
        if x < 0 || x >= self.w || y < 0 || y >= self.h || a <= 0. {
            return;
        }
        let i = ((y * self.w + x) * 4) as usize;
        let pixel = &mut self.data[i..i + 4];
        let under = (1. - a) * pixel[3] as f32 / 255.;
        let alpha = a + under;
        for k in 0..3 {
            pixel[k] = ((pixel[k] as f32 * under + color[k] as f32 * a) / alpha).round() as u8;
        }
        pixel[3] = (alpha * 255.).round() as u8;
    }
}
fn attrs(s: &Style, id: usize) -> Attrs<'_> {
    let size = s.size.unwrap_or(76.);
    Attrs::new()
        .weight(Weight::BOLD)
        .metadata(id)
        .family(match s.font.as_deref() {
            None | Some("System") => Family::SansSerif,
            Some(name) => Family::Name(name),
        })
        .metrics(Metrics::new(size, size * 1.35))
}
impl Renderer {
    pub fn new() -> Self {
        Self::with_fonts(FontSystem::new())
    }
    fn with_fonts(mut fonts: FontSystem) -> Self {
        fonts.db_mut().load_font_data(VAZIR_BOLD.to_vec());
        Self {
            fonts,
            cache: SwashCache::new(),
        }
    }
    // Use one face for a joining run. A fallback per glyph may split a Persian word.
    fn choose_face(&mut self, style: &mut Style, text: &str, mixed: bool) {
        if !mixed {
            return;
        }
        let name = style.font.as_deref().unwrap_or("System");
        if name == "System" {
            style.font = Some(PERSIAN_FONT.into());
            return;
        }
        if name == PERSIAN_FONT {
            return;
        }
        let letters: String = text.chars().filter(|c| arabic_script(*c)).collect();
        if letters.is_empty() {
            return;
        }
        let face = self.fonts.db().query(&fontdb::Query {
            families: &[Family::Name(name)],
            weight: Weight::BOLD,
            ..Default::default()
        });
        let supported = face.and_then(|id| {
            self.fonts
                .get_font_supported_codepoints_in_word(id, Weight::BOLD, &letters)
        });
        if supported != Some(letters.chars().count()) {
            style.font = Some(PERSIAN_FONT.into());
        }
    }
    pub fn families(&self) -> Vec<String> {
        let mut f: Vec<_> = self
            .fonts
            .db()
            .faces()
            .filter_map(|face| face.families.first().map(|n| n.0.clone()))
            .collect();
        f.sort();
        f.dedup();
        f
    }
    pub fn frame(&mut self, doc: &Document, t: u64, video: Video) -> Vec<u8> {
        let mut frame = Frame {
            w: video.width as i32,
            h: video.height as i32,
            data: vec![0; (video.width * video.height * 4) as usize],
        };
        let idx = doc.phrases.partition_point(|p| p.end() <= t);
        let Some(p) = doc.phrases.get(idx).filter(|p| p.start() <= t) else {
            return frame.data;
        };
        let parent = p.style.over(&doc.style);
        let mut styles: Vec<_> = p.words.iter().map(|w| w.style.over(&parent)).collect();
        let mut words: Vec<_> = p
            .words
            .iter()
            .enumerate()
            .map(|(i, w)| w.spaced(i))
            .collect();
        let mixed = words.iter().any(|s| s.chars().any(arabic_script));
        for (style, text) in styles.iter_mut().zip(&words) {
            self.choose_face(style, text, mixed);
        }
        if mixed && doc.language.split('-').next() == Some("fa") {
            // Resolve neutral punctuation and leading Latin brands in an RTL paragraph.
            // The mark is for shaping only. It never enters the transcript.
            words[0].insert(0, '\u{200f}');
        }
        let scale = frame.w.min(frame.h) as f32 / 1080.;
        let width = frame.w as f32 / scale * 0.88;
        let mut buf = Buffer::new(&mut self.fonts, Metrics::new(16., 24.));
        buf.set_size(Some(width), None);
        buf.set_rich_text(
            words
                .iter()
                .enumerate()
                .map(|(i, s)| (s.as_str(), attrs(&styles[i], i))),
            &Attrs::new(),
            Shaping::Advanced,
            Some(Align::Center),
        );
        buf.shape_until_scroll(&mut self.fonts, false);
        let height = buf.layout_runs().map(|r| r.line_height).sum::<f32>();
        // Composite outlines and shadows behind the entire line, including cursive joins.
        let mut ink = Vec::new();
        for run in buf.layout_runs() {
            for g in run.glyphs {
                let i = g.metadata;
                let s = &styles[i];
                let w = &p.words[i];
                let active = t >= w.start && t < w.end;
                let raw = (t.saturating_sub(w.start) as f32 / s.duration.unwrap_or(180.)).min(1.);
                let u = match s.easing.as_deref() {
                    Some("Linear") => raw,
                    Some("Smooth") => raw * raw * (3. - 2. * raw),
                    _ => 1. - (1. - raw).powi(3),
                };
                let motion = s.motion.as_deref().unwrap_or("Karaoke");
                let mut alpha = 1.;
                let mut dy = 0.;
                let mut zoom = 1.;
                let mut highlight = active;
                match motion {
                    "Karaoke" => highlight = t >= w.start,
                    "Focus" => {
                        if !active {
                            alpha = 0.32
                        }
                    }
                    "Fade" => alpha = u,
                    "Typewriter" => {
                        if t < w.start {
                            continue;
                        }
                    }
                    "Slide" => {
                        dy = (1. - u) * 45.;
                        alpha = u;
                    }
                    "Pop" if active => zoom = 1. + 0.18 * (1. - u),
                    "Minimal" => highlight = false,
                    "Reels" => {
                        if !active {
                            continue;
                        }
                        zoom = 1.1 + 0.15 * (1. - u);
                    }
                    _ => {}
                }
                let accent = rgb(s.accent.as_deref().unwrap_or("#ff875c"));
                let color = if highlight {
                    accent
                } else {
                    rgb(s.color.as_deref().unwrap_or("#ffffff"))
                };
                let mut x = s.x.unwrap_or(50.) * frame.w as f32 / 100. - width * scale / 2.;
                let mut y = s.y.unwrap_or(76.) * frame.h as f32 / 100.
                    + (run.line_y - height / 2. + dy) * scale;
                if zoom != 1. {
                    let (l, r) = run
                        .glyphs
                        .iter()
                        .filter(|a| a.metadata == i)
                        .fold((width, 0f32), |(l, r), a| (l.min(a.x), r.max(a.x + a.w)));
                    let center = (l + r) / 2.;
                    x += scale
                        * (if motion == "Reels" {
                            width / 2.
                        } else {
                            center
                        } - zoom * center);
                    y += scale * g.font_size * (zoom - 1.) * 0.36;
                }
                let glyph = g.physical((x, y), scale * zoom);
                let shadow = (s.shadow.unwrap_or(3.) * scale).round() as i32;
                let stroke = (s.stroke.unwrap_or(0.) * scale).round() as i32;
                let glow = active && motion == "Glow";
                let gradient = s.gradient.as_deref().map(rgb).filter(|_| !highlight);
                let mut pixels = vec![];
                self.cache.with_pixels(
                    &mut self.fonts,
                    glyph.cache_key,
                    Color::rgb(255, 255, 255),
                    |dx, dy, c| {
                        let a = c.a() as f32 / 255. * alpha;
                        if a > 0. {
                            pixels.push((glyph.x + dx, glyph.y + dy, a));
                        }
                    },
                );
                for &(x, y, a) in &pixels {
                    if shadow > 0 {
                        frame.blend(x + shadow / 2, y + shadow, [0; 3], a * 0.68);
                    }
                    if glow || stroke > 0 {
                        for n in 0..16 {
                            let (sn, cs) = (n as f32 * std::f32::consts::PI / 8.).sin_cos();
                            let radius = if glow { 9. * scale } else { stroke as f32 };
                            frame.blend(
                                x + (radius * cs).round() as i32,
                                y + (radius * sn).round() as i32,
                                if glow { accent } else { [0; 3] },
                                if glow { a * 0.1 } else { a },
                            );
                        }
                    }
                }
                for (px, py, a) in pixels {
                    let c = gradient.map_or(color, |b| {
                        let f = (1. + (py as f32 - y) / (g.font_size * scale * 0.8)).clamp(0., 1.);
                        std::array::from_fn(|k| {
                            (color[k] as f32 * (1. - f) + b[k] as f32 * f) as u8
                        })
                    });
                    ink.push((px, py, c, a));
                }
            }
        }
        for (x, y, color, alpha) in ink {
            frame.blend(x, y, color, alpha);
        }
        frame.data
    }
    pub fn png(&mut self, doc: &Document, t: u64, v: Video) -> Result<Vec<u8>> {
        let mut bytes = vec![];
        let mut encoder = png::Encoder::new(&mut bytes, v.width, v.height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.set_compression(png::Compression::Fast);
        encoder
            .write_header()?
            .write_image_data(&self.frame(doc, t, v))?;
        Ok(bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn persian_without_installed_fonts() {
        let fonts = FontSystem::new_with_locale_and_db("en-US".into(), fontdb::Database::new());
        let mut renderer = Renderer::with_fonts(fonts);
        let mut doc: Document =
            serde_json::from_str(include_str!("../../../fixtures/mixed.json")).unwrap();
        let video = Video {
            width: 1280,
            height: 720,
            num: 30,
            den: 1,
        };
        let frame = renderer.frame(&doc, 480, video);
        assert!(frame.chunks_exact(4).filter(|p| p[3] > 220).count() > 500);
        let mut style = Style {
            font: Some("Absent font".into()),
            ..Style::default()
        };
        renderer.choose_face(&mut style, "می‌سازیم", true);
        assert_eq!(style.font.as_deref(), Some(PERSIAN_FONT));
        let active_center = |image: &[u8]| {
            let points: Vec<_> = image
                .chunks_exact(4)
                .enumerate()
                .filter(|(_, p)| p[0] > 240 && p[2] < 100 && p[3] > 180)
                .map(|(i, _)| i % 1280)
                .collect();
            points.iter().sum::<usize>() / points.len()
        };
        // Spoken order is RTL, except within the Latin brand name.
        let centers: Vec<_> = [120, 280, 480, 650, 810, 950]
            .iter()
            .map(|&t| active_center(&renderer.frame(&doc, t, video)))
            .collect();
        assert!(
            centers[0] > centers[1]
                && centers[1] > centers[3]
                && centers[3] > centers[2]
                && centers[2] > centers[4]
                && centers[4] > centers[5],
            "{centers:?}"
        );
        doc.phrases[0].words[5].text = "میسازیم.".into();
        assert!(frame != renderer.frame(&doc, 480, video));
    }
}
