use super::{Job, MAX_IMAGE, Result};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use windows::{
    Data::Pdf::*, Graphics::Imaging::*, Media::Ocr::OcrEngine, Storage::Streams::*, core::Interface,
};
use windows_future::IAsyncOperation;

pub fn engine(lang: &str) -> Result<Option<OcrEngine>> {
    match lang {
        "off" => return Ok(None),
        "zh-Hant" | "zh-Hans" | "en" => (),
        _ => return Err("LANGUAGE".into()),
    }
    for found in OcrEngine::AvailableRecognizerLanguages()? {
        let tag = found.LanguageTag()?.to_string();
        if tag == lang || tag.starts_with(&format!("{lang}-")) {
            return Ok(Some(OcrEngine::TryCreateFromLanguage(&found)?));
        }
    }
    Err("LANGUAGE".into())
}
fn input(bytes: &[u8]) -> Result<InMemoryRandomAccessStream> {
    let stream = InMemoryRandomAccessStream::new()?;
    let writer = DataWriter::CreateDataWriter(&stream.GetOutputStreamAt(0)?)?;
    writer.WriteBytes(bytes)?;
    if writer
        .StoreAsync()?
        .cast::<IAsyncOperation<u32>>()?
        .join()? as usize
        != bytes.len()
    {
        return Err("INVALID".into());
    }
    writer.DetachStream()?;
    stream.Seek(0)?;
    Ok(stream)
}
fn png(dst: &InMemoryRandomAccessStream) -> Result<Vec<u8>> {
    let len = dst.Size()?;
    if len > MAX_IMAGE as u64 {
        return Err("LIMIT".into());
    }
    let reader = DataReader::CreateDataReader(&dst.GetInputStreamAt(0)?)?;
    if reader
        .LoadAsync(len as u32)?
        .cast::<IAsyncOperation<u32>>()?
        .join()? as u64
        != len
    {
        return Err("INVALID".into());
    }
    let mut bytes = vec![0; len as usize];
    reader.ReadBytes(&mut bytes)?;
    Ok(bytes)
}
// Windows can place a space between every Han character. Preserve line breaks,
// word boundaries in other scripts and separators next to numbers.
fn ocr_line(line: &str) -> String {
    let han = |c: char| matches!(c, '\u{3400}'..='\u{4dbf}' | '\u{4e00}'..='\u{9fff}' | '\u{20000}'..='\u{2fa1f}');
    let mut chars = line.chars().peekable();
    let mut prev_han = false;
    let mut out = String::with_capacity(line.len());
    while let Some(c) = chars.next() {
        if !(prev_han && c == ' ' && chars.peek().is_some_and(|&next| han(next))) {
            out.push(c);
        }
        prev_han = han(c);
    }
    out
}

fn recognize(engine: &OcrEngine, bmp: &SoftwareBitmap) -> Result<String> {
    // The parent also imposes a separate wall-clock limit on the whole job.
    let (tx, rx) = std::sync::mpsc::channel::<()>();
    std::thread::spawn(move || {
        if matches!(
            rx.recv_timeout(std::time::Duration::from_secs(15)),
            Err(std::sync::mpsc::RecvTimeoutError::Timeout)
        ) {
            eprintln!("TIMEOUT");
            std::process::exit(1);
        }
    });
    let result = engine.RecognizeAsync(bmp)?.join()?;
    let mut lines = Vec::new();
    for line in result.Lines()? {
        lines.push(ocr_line(&line.Text()?.to_string()));
    }
    drop(tx);
    Ok(lines.join("\n"))
}
impl Job {
    pub fn picture(
        &mut self,
        stream: &InMemoryRandomAccessStream,
        page: bool,
        ocr: bool,
    ) -> Result<Value> {
        if self.images >= 20 {
            return Err("LIMIT".into());
        }
        stream.Seek(0)?;
        let decoder = BitmapDecoder::CreateAsync(stream)?.join()?;
        let w = decoder.PixelWidth()?;
        let h = decoder.PixelHeight()?;
        if w == 0 || h == 0 || u64::from(w) * u64::from(h) > 16_000_000 {
            return Err("LIMIT".into());
        }
        let transform = BitmapTransform::new()?;
        if w.max(h) > 2000 {
            transform.SetScaledWidth((w * 2000 / w.max(h)).max(1))?;
            transform.SetScaledHeight((h * 2000 / h.max(w)).max(1))?;
        }
        let bmp = decoder
            .GetSoftwareBitmapTransformedAsync(
                BitmapPixelFormat::Bgra8,
                BitmapAlphaMode::Premultiplied,
                &transform,
                ExifOrientationMode::RespectExifOrientation,
                ColorManagementMode::DoNotColorManage,
            )?
            .join()?;
        // Re-encode embedded pictures so metadata and other frames never accompany them.
        let bytes = if page {
            png(stream)?
        } else {
            let dst = InMemoryRandomAccessStream::new()?;
            let encoder =
                BitmapEncoder::CreateAsync(BitmapEncoder::PngEncoderId()?, &dst)?.join()?;
            encoder.SetSoftwareBitmap(&bmp)?;
            encoder.FlushAsync()?.join()?;
            png(&dst)?
        };
        let mut text = String::new();
        if ocr && let Some(engine) = &self.engine {
            text = recognize(engine, &bmp)?;
            if text.trim().is_empty() {
                self.warnings.insert("blank");
            }
        }
        self.bytes += bytes.len().div_ceil(3) * 4 + text.len();
        if self.bytes > 16 << 20 {
            return Err("LIMIT".into());
        }
        self.images += 1;
        Ok(json!({"data":STANDARD.encode(bytes),"ocr":text.trim()}))
    }
    pub fn embedded(&mut self, bytes: &[u8]) -> Result<Value> {
        if !(bytes.starts_with(b"\x89PNG\r\n\x1a\n") || bytes.starts_with(b"\xff\xd8\xff")) {
            return Err("UNSUPPORTED".into());
        }
        self.picture(&input(bytes)?, false, true)
    }
}
pub fn pdf(job: &mut Job, raw: &[u8]) -> Result<u32> {
    let doc = pdf_extract::Document::load_mem(raw)?;
    if doc.is_encrypted() || doc.trailer.has(b"Encrypt") {
        return Err("ENCRYPTED".into());
    }
    let stream = input(raw)?;
    let pdf = PdfDocument::LoadFromStreamAsync(&stream)?.join()?;
    let total = pdf.PageCount()?;
    if total > 1_000_000 || total as usize != doc.get_pages().len() {
        return Err("INVALID".into());
    }
    for i in job.start..=(job.start + job.count - 1).min(total) {
        let mut text = String::new();
        if pdf_extract::output_doc_page(&doc, &mut pdf_extract::PlainTextOutput::new(&mut text), i)
            .is_err()
        {
            text.clear();
            job.warnings.insert("layer");
        }
        let pg = pdf.GetPage(i - 1)?;
        let size = pg.Size()?;
        if !size.Width.is_finite()
            || !size.Height.is_finite()
            || size.Width <= 0.
            || size.Height <= 0.
        {
            return Err("INVALID".into());
        }
        let dst = InMemoryRandomAccessStream::new()?;
        let opts = PdfPageRenderOptions::new()?;
        let scale = 1600. / size.Width.max(size.Height);
        opts.SetDestinationWidth(((size.Width * scale).round() as u32).max(1))?;
        opts.SetDestinationHeight(((size.Height * scale).round() as u32).max(1))?;
        pg.RenderWithOptionsToStreamAsync(&dst, &opts)?.join()?;
        pg.Close()?;
        let text = text.trim();
        let image = job.picture(&dst, true, text.is_empty())?;
        job.unit(i, text, vec![image], None)?;
    }
    Ok(total)
}
