use super::*;
const DOCX: &[u8] = include_bytes!("../../../test/fixtures/documents/mixed.docx");
const PDF: &[u8] = include_bytes!("../../../test/fixtures/documents/mixed.pdf");
const SCAN: &[u8] = include_bytes!("../../../test/fixtures/documents/scans.pdf");
const MULTI: &[u8] = include_bytes!("../../../test/fixtures/documents/languages.pdf");
#[test]
fn order_and_external() {
    let result = Job::new(1, 3, "off").unwrap().read("docx", DOCX).unwrap();
    assert_eq!(result["next"], 4);
    assert_eq!(result["units"][0]["text"], "甲-17");
    assert!(
        result["units"][1]["images"][0]["data"]
            .as_str()
            .unwrap()
            .starts_with("iVBOR")
    );
    assert_eq!(result["units"][2]["row"], 1);
    assert_eq!(result["units"][2]["text"], "乙-23");
    assert_eq!(result["warnings"], json!(["external"]));
    assert!(!result.to_string().contains("example.invalid"));
}
#[test]
fn selected_pages() {
    let result = Job::new(1, 20, "off").unwrap().read("pdf", PDF).unwrap();
    assert_eq!(result["units"][0]["text"], "海港-19");
    assert_eq!(result["total"], 2);
    assert_eq!(result["units"][1]["text"], "");
    assert_eq!(result["units"][1]["images"][0]["ocr"], "");
    let second = Job::new(2, 1, "off").unwrap().read("pdf", PDF).unwrap();
    assert_eq!(second["units"], json!([result["units"][1]]));
    assert!(second["next"].is_null());
}
#[test]
fn rejects_bad_input() {
    for (format, bytes) in [
        ("pdf", DOCX),
        ("docx", PDF),
        ("docx", &DOCX[..100]),
        ("pdf", b"%PDF-bad"),
    ] {
        assert!(Job::new(1, 1, "off").unwrap().read(format, bytes).is_err());
    }
    assert!(Job::new(1, 21, "off").is_err());
    assert!(Job::new(0, 1, "off").is_err());
    assert!(Job::new(1, 1, "other").is_err());
    assert!(Job::new(5, 1, "off").unwrap().read("docx", DOCX).is_err());
    assert!(
        Job::new(1, 1, "off")
            .unwrap()
            .read("docx", &vec![0; (MAX_INPUT + 1) as usize])
            .is_err()
    );
}
#[test]
#[ignore = "Requires the three local Windows OCR languages"]
fn installed_languages() {
    for (src, page, lang, expected) in [
        (SCAN, 1, "zh-Hant", "藍橋 731"),
        (SCAN, 2, "en", "Dock 42"),
        (MULTI, 2, "zh-Hans", "蓝桥 731"),
        (MULTI, 3, "en", ""),
        (MULTI, 1, "zh-Hant", ""),
    ] {
        let result = Job::new(page, 1, lang).unwrap().read("pdf", src).unwrap();
        let text = result["units"][0]["images"][0]["ocr"].as_str().unwrap();
        assert_eq!(text, expected);
    }
}
