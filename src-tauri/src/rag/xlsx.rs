use crate::user_error::UserError;
use quick_xml::{events::Event, Reader, XmlVersion};
use std::collections::HashMap;
use std::io::{Read, Seek};

const MAX_UNPACKED: u64 = 16 * 1024 * 1024;
const MAX_OUTPUT: usize = 4 * 1024 * 1024;

pub(super) fn extract(reader: impl Read + Seek) -> Result<String, UserError> {
    let mut archive = zip::ZipArchive::new(reader)
        .map_err(|e| UserError::because("library.excelUnreadable", e))?;
    if archive.len() > super::file_processor::MAX_DOCX_ENTRIES {
        return Err(UserError::new("library.excelTooLarge"));
    }

    let mut remaining = MAX_UNPACKED;
    let workbook = read_part(&mut archive, "xl/workbook.xml", &mut remaining)?;
    let relationships = read_part(&mut archive, "xl/_rels/workbook.xml.rels", &mut remaining)?;
    let mut shared_strings = Vec::new();
    if archive.index_for_name("xl/sharedStrings.xml").is_some() {
        let xml = read_part(&mut archive, "xl/sharedStrings.xml", &mut remaining)?;
        collect_text(&xml, "si", |value| {
            shared_strings.push(value);
            Ok(())
        })?;
    }

    let mut targets = HashMap::new();
    elements(&relationships, "Relationship", |id, target, kind| {
        if kind.ends_with("/worksheet") {
            let path = match target.strip_prefix('/') {
                Some(absolute) => absolute.to_owned(),
                None => format!("xl/{target}"),
            };
            if !path.contains(['\\', ':']) && !path.split('/').any(|part| part == "..") {
                targets.insert(id, path);
            }
        }
    })?;

    let mut sheets = Vec::new();
    elements(&workbook, "sheet", |name, id, state| {
        if !matches!(state.as_str(), "hidden" | "veryHidden") {
            sheets.push((name, id));
        }
    })?;
    let mut output = String::new();
    for (name, id) in sheets {
        let Some(path) = targets.remove(&id) else {
            continue;
        };
        let start = output.len();
        let separator = if start == 0 { "" } else { "\n\n" };
        let heading = format!("{separator}## Sheet: {name}");
        if start + heading.len() >= MAX_OUTPUT {
            break;
        }
        let xml = read_part(&mut archive, &path, &mut remaining)?;
        output.push_str(&heading);
        let heading_end = output.len();
        let truncated = append_rows(&xml, &shared_strings, &mut output)?;
        if output.len() == heading_end {
            output.truncate(start);
        }
        if truncated {
            break;
        }
    }
    if output.is_empty() {
        return Err(UserError::new("library.excelEmpty"));
    }
    Ok(output)
}

fn read_part<R: Read + Seek>(
    archive: &mut zip::ZipArchive<R>,
    name: &str,
    remaining: &mut u64,
) -> Result<String, UserError> {
    let part = archive
        .by_name(name)
        .map_err(|e| UserError::because("library.excelUnreadable", e))?;
    if part.size() > *remaining {
        return Err(UserError::new("library.excelTooLarge"));
    }
    let mut raw = Vec::new();
    part.take(*remaining + 1)
        .read_to_end(&mut raw)
        .map_err(|e| UserError::because("library.excelUnreadable", e))?;
    *remaining = remaining
        .checked_sub(raw.len() as u64)
        .ok_or_else(|| UserError::new("library.excelTooLarge"))?;
    String::from_utf8(raw).map_err(|e| UserError::because("library.excelUnreadable", e))
}

fn elements(
    xml: &str,
    name: &str,
    mut add: impl FnMut(String, String, String),
) -> Result<(), UserError> {
    let mut reader = Reader::from_str(xml);
    loop {
        match reader.read_event().map_err(xml_error)? {
            Event::Start(event) | Event::Empty(event)
                if event.local_name().into_inner() == name =>
            {
                let mut first = String::new();
                let mut second = String::new();
                let mut third = String::new();
                for attr in event.attributes() {
                    let attr = attr.map_err(xml_error)?;
                    let field = match attr.key.local_name().into_inner() {
                        "Id" | "name" => &mut first,
                        "Target" | "id" => &mut second,
                        "Type" | "state" => &mut third,
                        _ => continue,
                    };
                    *field = attr
                        .normalized_value(XmlVersion::Implicit1_0)
                        .map_err(xml_error)?
                        .into_owned();
                }
                add(first, second, third);
            }
            Event::Eof => return Ok(()),
            _ => {}
        }
    }
}

fn collect_text(
    xml: &str,
    item: &str,
    mut add: impl FnMut(String) -> Result<(), UserError>,
) -> Result<(), UserError> {
    let mut reader = Reader::from_str(xml);
    let mut content = String::new();
    let mut in_item = false;
    let mut in_text = false;
    let mut in_phonetic = false;
    loop {
        match reader.read_event().map_err(xml_error)? {
            Event::Start(event) if event.local_name().into_inner() == item => in_item = true,
            Event::Empty(event) if event.local_name().into_inner() == item => add(String::new())?,
            Event::Start(event) if event.local_name().into_inner() == "rPh" => in_phonetic = true,
            Event::End(event) if event.local_name().into_inner() == "rPh" => in_phonetic = false,
            Event::Start(event)
                if in_item && !in_phonetic && event.local_name().into_inner() == "t" =>
            {
                in_text = true
            }
            Event::End(event) if event.local_name().into_inner() == "t" => in_text = false,
            Event::End(event) if event.local_name().into_inner() == item => {
                add(std::mem::take(&mut content))?;
                in_item = false;
            }
            Event::Text(text) if in_text => content.push_str(&text),
            Event::CData(text) if in_text => content.push_str(&text),
            Event::GeneralRef(reference) if in_text => append_reference(&reference, &mut content)?,
            Event::Eof => return Ok(()),
            _ => {}
        }
    }
}

fn append_reference(
    reference: &quick_xml::events::BytesRef<'_>,
    content: &mut String,
) -> Result<(), UserError> {
    if let Some(ch) = reference.resolve_char_ref().map_err(xml_error)? {
        content.push(ch);
    } else {
        content.push_str(
            quick_xml::escape::resolve_xml_entity(reference).ok_or_else(|| {
                UserError::because("library.excelUnreadable", "invalid workbook data")
            })?,
        );
    }
    Ok(())
}

/// Returns true when another cell would exceed the UTF-8 output budget.
fn append_rows(xml: &str, strings: &[String], output: &mut String) -> Result<bool, UserError> {
    let mut reader = Reader::from_str(xml);
    let mut cell = String::new();
    let mut kind = String::new();
    let mut in_cell = false;
    let mut in_value = false;
    let mut in_phonetic = false;
    let mut new_row = true;
    loop {
        match reader.read_event().map_err(xml_error)? {
            Event::Start(event) if event.local_name().into_inner() == "c" => {
                kind = event
                    .try_get_attribute("t")
                    .map_err(xml_error)?
                    .map_or_else(String::new, |attr| attr.value.into_owned());
                cell.clear();
                in_cell = true;
            }
            Event::Start(event) if event.local_name().into_inner() == "rPh" => in_phonetic = true,
            Event::End(event) if event.local_name().into_inner() == "rPh" => in_phonetic = false,
            Event::Start(event)
                if in_cell
                    && !in_phonetic
                    && matches!(event.local_name().into_inner(), "v" | "t") =>
            {
                in_value = true;
            }
            Event::End(event) if matches!(event.local_name().into_inner(), "v" | "t") => {
                in_value = false
            }
            Event::Text(text) if in_value => cell.push_str(&text),
            Event::CData(text) if in_value => cell.push_str(&text),
            Event::GeneralRef(reference) if in_value => append_reference(&reference, &mut cell)?,
            Event::End(event) if event.local_name().into_inner() == "c" => {
                in_cell = false;
                let value = match (kind.as_str(), cell.trim()) {
                    (_, "") => continue,
                    ("s", index) => index
                        .parse::<usize>()
                        .ok()
                        .and_then(|i| strings.get(i))
                        .map(String::as_str)
                        .ok_or_else(|| {
                            UserError::because("library.excelUnreadable", "invalid workbook data")
                        })?,
                    ("b", "1") => "TRUE",
                    ("b", "0") => "FALSE",
                    (_, value) => value,
                };
                if !value.is_empty() {
                    let separator = if new_row { "\n" } else { " | " };
                    let available = MAX_OUTPUT.saturating_sub(output.len() + separator.len());
                    let end = value.floor_char_boundary(available.min(value.len()));
                    if end == 0 {
                        return Ok(true);
                    }
                    output.push_str(separator);
                    output.push_str(&value[..end]);
                    if end < value.len() {
                        return Ok(true);
                    }
                    new_row = false;
                }
            }
            Event::End(event) if event.local_name().into_inner() == "row" => new_row = true,
            Event::Eof => return Ok(false),
            _ => {}
        }
    }
}

fn xml_error(error: impl std::fmt::Display) -> UserError {
    UserError::because("library.excelUnreadable", error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Cursor, Write};

    fn zip_parts<'a>(parts: impl IntoIterator<Item = (&'a str, &'a [u8])>) -> Vec<u8> {
        let mut archive = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (path, data) in parts {
            archive
                .start_file(
                    path,
                    zip::write::SimpleFileOptions::default()
                        .compression_method(zip::CompressionMethod::Deflated),
                )
                .unwrap();
            archive.write_all(data).unwrap();
        }
        archive.finish().unwrap().into_inner()
    }

    fn workbook(sheet: &[u8]) -> Vec<u8> {
        let parts = [
            ("xl/workbook.xml", br#"<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Empty" r:id="r1"/><sheet name="A &amp; B" r:id="r2"/></sheets></workbook>"#.as_slice()),
            ("xl/_rels/workbook.xml.rels", br#"<Relationships><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml"/></Relationships>"#.as_slice()),
            ("xl/worksheets/sheet1.xml", b"<worksheet><sheetData/></worksheet>".as_slice()),
            ("xl/worksheets/sheet2.xml", sheet),
            ("xl/sharedStrings.xml", "<sst><si/><si><r><t>Привет</t></r><r><t> &amp; мир</t></r></si></sst>".as_bytes()),
        ];
        zip_parts(parts)
    }

    #[test]
    fn extracts_rows_through_the_library_dispatch() {
        let xml = br#"<worksheet><sheetData>
            <row><c t="s"><v>1</v></c><c t="inlineStr"><is><t>A&#43;B</t></is></c></row>
            <row><c><f>6*7</f><v>42</v></c><c t="b"><v>1</v></c></row>
        </sheetData></worksheet>"#;
        let bytes = workbook(xml);
        let path = std::env::temp_dir().join(format!("nexq-{}.xlsx", uuid::Uuid::new_v4()));
        std::fs::write(&path, &bytes).unwrap();
        let result = crate::context::extract_text("xlsx", path.to_str().unwrap());
        std::fs::remove_file(path).unwrap();
        let expected = "## Sheet: A & B\nПривет & мир | A+B\n42 | TRUE";
        assert_eq!(result.unwrap(), expected);
        assert_eq!(
            super::super::file_processor::extract_xlsx_text_bytes(&bytes).unwrap(),
            expected
        );
    }

    #[test]
    fn rejects_invalid_empty_and_oversized_books() {
        assert_eq!(
            extract(Cursor::new(b"garbage")).unwrap_err().code,
            "library.excelUnreadable"
        );
        let empty = workbook(b"<worksheet><sheetData/></worksheet>");
        assert_eq!(
            extract(Cursor::new(empty)).unwrap_err().code,
            "library.excelEmpty"
        );
        let oversized = workbook(&vec![b'a'; MAX_UNPACKED as usize + 1]);
        assert_eq!(
            extract(Cursor::new(oversized)).unwrap_err().code,
            "library.excelTooLarge"
        );
    }

    #[test]
    fn truncates_a_large_cell_at_a_utf8_boundary() {
        let value = "é".repeat(MAX_OUTPUT / 2 + 8);
        let sheet =
            format!("<worksheet><row><c><v>{value}</v></c><c><v>stop</v></c></row></worksheet>");
        let output = extract(Cursor::new(workbook(sheet.as_bytes()))).unwrap();
        let heading = "## Sheet: A & B\n";
        assert!(output.starts_with(heading));
        assert!(output[heading.len()..].chars().all(|ch| ch == 'é'));
        assert!(output.len() <= MAX_OUTPUT && MAX_OUTPUT - output.len() <= 1);
    }

    #[test]
    fn omits_hidden_sheets_and_both_phonetic_forms() {
        let data = zip_parts([
            (
                "xl/workbook.xml",
                br#"<workbook xmlns:r="urn:relationships"><sheets>
              <sheet name="Visible" r:id="a"/>
              <sheet name="Hidden" r:id="b" state="hidden"/>
              <sheet name="Very hidden" r:id="c" state="veryHidden"/>
            </sheets></workbook>"#
                    .as_slice(),
            ),
            (
                "xl/_rels/workbook.xml.rels",
                br#"<Relationships>
              <Relationship Id="a" Type="urn:/worksheet" Target="a.xml"/>
              <Relationship Id="b" Type="urn:/worksheet" Target="b.xml"/>
              <Relationship Id="c" Type="urn:/worksheet" Target="c.xml"/>
            </Relationships>"#
                    .as_slice(),
            ),
            (
                "xl/a.xml",
                br#"<worksheet><row><c t="s"><v>0</v></c><c t="inlineStr"><is>
              <r><t>inline</t></r><rPh><t>skip inline</t></rPh>
              <r><t> suffix</t></r></is></c></row></worksheet>"#
                    .as_slice(),
            ),
            (
                "xl/sharedStrings.xml",
                br#"<sst><si><t>shared</t><rPh><t>skip shared</t></rPh></si></sst>"#.as_slice(),
            ),
        ]);
        assert_eq!(
            extract(Cursor::new(data)).unwrap(),
            "## Sheet: Visible\nshared | inline suffix"
        );
    }

    #[test]
    fn rejects_too_many_zip_entries_before_opening_the_workbook() {
        let files: Vec<_> = (0..=super::super::file_processor::MAX_DOCX_ENTRIES)
            .map(|index| format!("part{index}"))
            .collect();
        let data = zip_parts(files.iter().map(|name| (name.as_str(), b"".as_slice())));
        assert_eq!(
            extract(Cursor::new(data)).unwrap_err().code,
            "library.excelTooLarge"
        );
    }

    #[test]
    fn all_visible_parts_share_the_same_unpacked_byte_budget() {
        let padding = " ".repeat(MAX_UNPACKED as usize / 4);
        let sheet = format!("<worksheet>{padding}<row><c><v>1</v></c></row></worksheet>");
        let data = zip_parts([
            (
                "xl/workbook.xml",
                br#"<workbook xmlns:r="urn:relationships"><sheets>
              <sheet name="A" r:id="a"/><sheet name="B" r:id="b"/>
              <sheet name="C" r:id="c"/><sheet name="D" r:id="d"/>
            </sheets></workbook>"#
                    .as_slice(),
            ),
            (
                "xl/_rels/workbook.xml.rels",
                br#"<Relationships>
              <Relationship Id="a" Type="urn:/worksheet" Target="a.xml"/>
              <Relationship Id="b" Type="urn:/worksheet" Target="b.xml"/>
              <Relationship Id="c" Type="urn:/worksheet" Target="c.xml"/>
              <Relationship Id="d" Type="urn:/worksheet" Target="d.xml"/>
            </Relationships>"#
                    .as_slice(),
            ),
            ("xl/a.xml", sheet.as_bytes()),
            ("xl/b.xml", sheet.as_bytes()),
            ("xl/c.xml", sheet.as_bytes()),
            ("xl/d.xml", sheet.as_bytes()),
        ]);
        assert_eq!(
            extract(Cursor::new(data)).unwrap_err().code,
            "library.excelTooLarge"
        );
    }

    #[test]
    fn ignores_unsafe_relationship_targets_and_imports_the_safe_sheet() {
        let data = zip_parts([
            (
                "xl/workbook.xml",
                br#"<workbook xmlns:r="urn:relationships"><sheets>
              <sheet name="Dot dot" r:id="a"/><sheet name="Scheme" r:id="b"/>
              <sheet name="Backslash" r:id="c"/><sheet name="Safe" r:id="d"/>
            </sheets></workbook>"#
                    .as_slice(),
            ),
            (
                "xl/_rels/workbook.xml.rels",
                br#"<Relationships>
              <Relationship Id="a" Type="urn:/worksheet" Target="../a.xml"/>
              <Relationship Id="b" Type="urn:/worksheet" Target="file:b.xml"/>
              <Relationship Id="c" Type="urn:/worksheet" Target="sheets\c.xml"/>
              <Relationship Id="d" Type="urn:/worksheet" Target="d.xml"/>
            </Relationships>"#
                    .as_slice(),
            ),
            (
                "xl/d.xml",
                b"<worksheet><row><c><v>1</v></c></row></worksheet>".as_slice(),
            ),
        ]);
        assert_eq!(extract(Cursor::new(data)).unwrap(), "## Sheet: Safe\n1");
    }
}
