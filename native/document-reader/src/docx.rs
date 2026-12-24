use super::{Job, Result};
use roxmltree::{Document, ParsingOptions};
use std::{
    collections::HashMap,
    io::{Cursor, Read},
};
type Archive<'a> = zip::ZipArchive<Cursor<&'a [u8]>>;

fn part(zip: &mut Archive<'_>, name: &str, limit: u64) -> Result<Vec<u8>> {
    let file = zip.by_name(name)?;
    let size = file.size();
    if size > limit {
        return Err("LIMIT".into());
    }
    let mut data = Vec::new();
    file.take(limit + 1).read_to_end(&mut data)?;
    if size != data.len() as u64 {
        return Err("INVALID".into());
    }
    Ok(data)
}
fn parse(data: &[u8]) -> Result<Document<'_>> {
    Ok(Document::parse_with_options(
        std::str::from_utf8(data)?,
        ParsingOptions {
            allow_dtd: false,
            nodes_limit: 200_000,
            ..Default::default()
        },
    )?)
}
fn media(target: &str) -> Option<String> {
    let suffix = target
        .strip_prefix("media/")
        .or_else(|| target.strip_prefix("/word/media/"))?;
    if suffix.is_empty() || suffix.contains(['\\', '/', ':', '%']) || suffix.starts_with('.') {
        return None;
    }
    Some(format!("word/media/{suffix}"))
}
pub fn read(job: &mut Job, bytes: &[u8]) -> Result<u32> {
    let mut zip = Archive::new(Cursor::new(bytes))?;
    if zip.len() > 2000 {
        return Err("LIMIT".into());
    }
    let mut expanded = 0u64;
    for i in 0..zip.len() {
        let f = zip.by_index(i)?;
        let name = f.name()?.to_ascii_lowercase();
        if f.enclosed_name().is_none()
            || f.name()?.contains(['\\', ':'])
            || f.name()?.split('/').any(|s| s == "..")
            || f.is_symlink()
            || f.encrypted()
            || name.ends_with("vbaproject.bin")
        {
            return Err("INVALID".into());
        }
        expanded = expanded.saturating_add(f.size());
        if expanded > 64 << 20 {
            return Err("LIMIT".into());
        }
        if [
            "word/header",
            "word/footer",
            "word/footnotes",
            "word/endnotes",
            "word/embeddings/",
        ]
        .iter()
        .any(|s| name.starts_with(s))
        {
            job.warnings.insert("unsupported");
        }
    }
    let types = part(&mut zip, "[Content_Types].xml", 1 << 20)?;
    let valid=parse(&types)?.descendants().any(|n|n.has_tag_name("Override") && n.attribute("PartName")==Some("/word/document.xml") && n.attribute("ContentType")==Some("application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"));
    if !valid {
        return Err("INVALID".into());
    }
    let mut images = HashMap::new();
    let rels = "word/_rels/document.xml.rels";
    if zip.index_for_name(rels).is_some() {
        let data = part(&mut zip, rels, 1 << 20)?;
        for node in parse(&data)?
            .descendants()
            .filter(|x| x.has_tag_name("Relationship"))
        {
            if !node
                .attribute("Type")
                .is_some_and(|t| t.ends_with("/image"))
            {
                continue;
            }
            if !matches!(node.attribute("TargetMode"), None | Some("Internal")) {
                job.warnings.insert("external");
                continue;
            }
            if let (Some(id), Some(name)) = (
                node.attribute("Id"),
                node.attribute("Target").and_then(media),
            ) {
                if images.insert(id.to_owned(), name).is_some() {
                    return Err("INVALID".into());
                }
            } else {
                job.warnings.insert("unsupported");
            }
        }
    }
    let data = part(&mut zip, "word/document.xml", 4 << 20)?;
    let doc = parse(&data)?;
    let root = doc.root_element();
    let ns = root.tag_name().namespace().ok_or("INVALID")?;
    if !root.has_tag_name("document")
        || !ns.ends_with("/wordprocessingml/2006/main") && !ns.ends_with("/wordprocessingml/main")
    {
        return Err("INVALID".into());
    }
    let body = root
        .children()
        .find(|n| n.has_tag_name((ns, "body")))
        .ok_or("INVALID")?;
    let mut idx = 0;
    let mut row = 0;
    let mut image_reads = 0u64;
    for block in body
        .descendants()
        .filter(|n| n.has_tag_name((ns, "p")) || n.has_tag_name((ns, "tr")))
    {
        if block
            .ancestors()
            .skip(1)
            .any(|p| p.has_tag_name((ns, "tr")) || p.has_tag_name((ns, "p")))
        {
            continue;
        }
        idx += 1;
        let is_row = block.has_tag_name("tr");
        if is_row {
            row += 1
        }
        if idx < job.start || idx >= job.start + job.count {
            continue;
        }
        let mut text = String::new();
        let mut pics = vec![];
        for n in block.descendants().filter(|n| n.is_element()) {
            match n.tag_name().name() {
                "t" if n.tag_name().namespace() == Some(ns) => {
                    text.push_str(n.text().unwrap_or_default())
                }
                "tab" => text.push('\t'),
                "br" | "cr" => text.push('\n'),
                "tc" if !text.is_empty() => text.push('\t'),
                "p" if is_row && !text.is_empty() && !text.ends_with('\t') => text.push('\n'),
                "object" | "pict" | "anchor" | "altChunk" | "txbxContent" => {
                    job.warnings.insert("unsupported");
                }
                "blip" => {
                    let image = n
                        .attributes()
                        .find(|a| a.name() == "embed")
                        .and_then(|attr| images.get(attr.value()));
                    if let Some(name) = image {
                        let raw = part(&mut zip, name, 16 << 20)?;
                        image_reads += raw.len() as u64;
                        if image_reads > 64 << 20 {
                            return Err("LIMIT".into());
                        }
                        match job.embedded(&raw) {
                            Ok(pic) => pics.push(pic),
                            Err(e) if e.to_string() == "UNSUPPORTED" => {
                                job.warnings.insert("unsupported");
                            }
                            Err(e) => return Err(e),
                        }
                    } else if n.attributes().any(|a| a.name() == "link") {
                        job.warnings.insert("external");
                    } else {
                        job.warnings.insert("unsupported");
                    }
                }
                _ => (),
            }
        }
        job.unit(idx, text.trim(), pics, is_row.then_some(row))?;
    }
    Ok(idx)
}
