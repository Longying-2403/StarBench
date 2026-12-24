//! One process per request. No paths or credentials in the protocol.
mod docx;
mod imaging;
use serde_json::{Value, json};
use std::{
    collections::BTreeSet,
    io::{Read, Write},
};
use windows::Media::Ocr::OcrEngine;

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const MAX_INPUT: u64 = 20 << 20;
const MAX_IMAGE: usize = 4 << 20;

struct Job {
    start: u32,
    count: u32,
    engine: Option<OcrEngine>,
    warnings: BTreeSet<&'static str>,
    images: usize,
    bytes: usize,
    units: Vec<Value>,
}
impl Job {
    fn new(start: u32, count: u32, lang: &str) -> Result<Self> {
        if !(1..=1_000_000).contains(&start) || !(1..=20).contains(&count) {
            return Err("RANGE".into());
        }
        Ok(Self {
            start,
            count,
            engine: imaging::engine(lang)?,
            warnings: BTreeSet::new(),
            images: 0,
            bytes: 0,
            units: vec![],
        })
    }
    fn unit(&mut self, index: u32, text: &str, images: Vec<Value>, row: Option<u32>) -> Result<()> {
        self.bytes += text.len();
        if self.bytes > 16 << 20 || text.len() > 800_000 {
            return Err("LIMIT".into());
        }
        self.units
            .push(json!({"index":index,"text":text,"images":images,"row":row}));
        Ok(())
    }
    fn read(mut self, kind: &str, bytes: &[u8]) -> Result<Value> {
        if bytes.len() > MAX_INPUT as usize {
            return Err("LIMIT".into());
        }
        let total = match kind {
            "docx" if bytes.starts_with(b"PK\x03\x04") => docx::read(&mut self, bytes)?,
            "pdf" if bytes.starts_with(b"%PDF-") => imaging::pdf(&mut self, bytes)?,
            _ => return Err("INVALID".into()),
        };
        if total < self.start || total > 1_000_000 {
            return Err("RANGE".into());
        }
        let next = self.start + self.units.len() as u32;
        Ok(
            json!({"v":1,"total":total,"units":self.units,"warnings":self.warnings,"next":(next<=total).then_some(next)}),
        )
    }
}
fn run() -> Result<()> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    let [kind, start, count, lang] = args.as_slice() else {
        return Err("INVALID".into());
    };
    let mut bytes = vec![];
    std::io::stdin()
        .take(MAX_INPUT + 1)
        .read_to_end(&mut bytes)?;
    let result = Job::new(start.parse()?, count.parse()?, lang)?.read(kind, &bytes)?;
    let output = serde_json::to_vec(&result)?;
    if output.len() > 24 << 20 {
        return Err("LIMIT".into());
    }
    std::io::stdout().lock().write_all(&output)?;
    Ok(())
}
fn main() {
    std::panic::set_hook(Box::new(|_| {}));
    if let Err(err) = run() {
        let code = err.to_string();
        eprintln!(
            "{}",
            match code.as_str() {
                "LIMIT" | "LANGUAGE" | "RANGE" | "ENCRYPTED" | "TIMEOUT" => code.as_str(),
                _ => "INVALID",
            }
        );
        std::process::exit(1)
    }
}

#[cfg(test)]
mod tests;
