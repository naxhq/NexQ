use crate::user_error::UserError;
use quick_xml::{events::Event, Reader, XmlVersion};
use std::borrow::Cow;
use std::collections::HashMap;
use std::io::{Read, Seek};

const MAX_UNPACKED: u64 = 16 * 1024 * 1024;
const MAX_OUTPUT: usize = 4 * 1024 * 1024;
/// Largest run of blank columns written out; a wider gap becomes one marker.
const MAX_GAP: usize = 50;
/// Last serial Excel can show (9999-12-31).
const MAX_SERIAL: f64 = 2_958_465.0;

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

    let mut styles = Styles {
        date1904: uses_1904_dates(&workbook)?,
        formats: Vec::new(),
    };
    if archive.index_for_name("xl/styles.xml").is_some() {
        let xml = read_part(&mut archive, "xl/styles.xml", &mut remaining)?;
        // Broken styles only cost the date formatting, not the whole book.
        styles.formats = date_formats(&xml).unwrap_or_default();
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
        let truncated = append_rows(&xml, &shared_strings, &styles, &mut output)?;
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

/// Date and time layout of a cell style.
#[derive(Clone, Copy, Debug, PartialEq)]
struct DateFormat {
    date: bool,
    time: bool,
    seconds: bool,
    /// `[h]`, `[mm]` or `[ss]`: hours may pass 24.
    elapsed: bool,
}

struct Styles {
    date1904: bool,
    /// One entry per `cellXfs` xf, `Some` when the style shows dates or times.
    formats: Vec<Option<DateFormat>>,
}

fn uses_1904_dates(workbook: &str) -> Result<bool, UserError> {
    let mut reader = Reader::from_str(workbook);
    loop {
        match reader.read_event().map_err(xml_error)? {
            Event::Start(event) | Event::Empty(event)
                if event.local_name().into_inner() == "workbookPr" =>
            {
                return Ok(attribute(&event, "date1904")?
                    .is_some_and(|value| matches!(value.trim(), "1" | "true")));
            }
            Event::Eof => return Ok(false),
            _ => {}
        }
    }
}

fn attribute(
    event: &quick_xml::events::BytesStart<'_>,
    name: &str,
) -> Result<Option<String>, UserError> {
    for attr in event.attributes() {
        let attr = attr.map_err(xml_error)?;
        if attr.key.local_name().into_inner() == name {
            let value = attr
                .normalized_value(XmlVersion::Implicit1_0)
                .map_err(xml_error)?;
            return Ok(Some(value.into_owned()));
        }
    }
    Ok(None)
}

/// Maps every `cellXfs` style index to its date or time layout, if it has one.
fn date_formats(xml: &str) -> Result<Vec<Option<DateFormat>>, UserError> {
    let mut reader = Reader::from_str(xml);
    let mut custom: HashMap<u32, String> = HashMap::new();
    let mut ids = Vec::new();
    let mut in_xfs = false;
    loop {
        match reader.read_event().map_err(xml_error)? {
            Event::Start(event) | Event::Empty(event)
                if event.local_name().into_inner() == "numFmt" =>
            {
                let id = attribute(&event, "numFmtId")?.and_then(|id| id.trim().parse().ok());
                if let (Some(id), Some(code)) = (id, attribute(&event, "formatCode")?) {
                    custom.insert(id, code);
                }
            }
            Event::Start(event) if event.local_name().into_inner() == "cellXfs" => in_xfs = true,
            Event::End(event) if event.local_name().into_inner() == "cellXfs" => in_xfs = false,
            Event::Start(event) | Event::Empty(event)
                if in_xfs && event.local_name().into_inner() == "xf" =>
            {
                let id = attribute(&event, "numFmtId")?.and_then(|id| id.trim().parse().ok());
                ids.push(id.unwrap_or(0u32));
            }
            Event::Eof => break,
            _ => {}
        }
    }
    Ok(ids
        .into_iter()
        .map(|id| match custom.get(&id) {
            Some(code) => classify_code(code),
            None => builtin_format(id),
        })
        .collect())
}

fn builtin_format(id: u32) -> Option<DateFormat> {
    let (date, time, seconds, elapsed) = match id {
        14..=17 | 27..=31 | 36 | 50..=54 | 57 | 58 => (true, false, false, false),
        18 | 20 | 32 | 34 | 55 => (false, true, false, false),
        19 | 21 | 33 | 35 | 56 => (false, true, true, false),
        22 => (true, true, false, false),
        45 | 47 => (false, true, true, false),
        46 => (false, true, true, true),
        _ => return None,
    };
    Some(DateFormat {
        date,
        time,
        seconds,
        elapsed,
    })
}

/// Decides whether a number format code shows a date or a time. Quoted text,
/// `[colour]` / `[$-409]` brackets and backslash-escaped characters are ignored.
fn classify_code(code: &str) -> Option<DateFormat> {
    let (mut date_token, mut month, mut time_token) = (false, false, false);
    let (mut seconds, mut elapsed) = (false, false);
    let mut chars = code.chars().peekable();
    while let Some(ch) = chars.next() {
        match ch {
            ';' => break,
            '"' => {
                for next in chars.by_ref() {
                    if next == '"' {
                        break;
                    }
                }
            }
            '\\' | '_' | '*' => {
                chars.next();
            }
            '[' => {
                let mut inside = String::new();
                for next in chars.by_ref() {
                    if next == ']' {
                        break;
                    }
                    inside.push(next);
                }
                let inside = inside.to_ascii_lowercase();
                let mut letters = inside.chars();
                if let Some(first) = letters.next().filter(|c| matches!(c, 'h' | 'm' | 's')) {
                    if letters.all(|c| c == first) {
                        time_token = true;
                        elapsed = true;
                        seconds |= first == 's';
                    }
                }
            }
            'a' | 'A' => {
                // AM/PM and A/P are markers, not tokens.
                let rest: String = chars
                    .clone()
                    .take(4)
                    .collect::<String>()
                    .to_ascii_lowercase();
                if rest.starts_with("m/pm") {
                    chars.nth(3);
                } else if rest.starts_with("/p") {
                    chars.nth(1);
                }
            }
            'y' | 'Y' | 'd' | 'D' => date_token = true,
            'h' | 'H' => time_token = true,
            's' | 'S' => {
                time_token = true;
                seconds = true;
            }
            'm' | 'M' => month = true,
            _ => {}
        }
    }
    // A lone `m` is ambiguous; it counts as a month.
    let date = date_token || (month && !time_token);
    let time = time_token;
    (date || time).then_some(DateFormat {
        date,
        time,
        seconds,
        elapsed,
    })
}

/// Days since 1970-01-01 to (year, month, day), Howard Hinnant's algorithm.
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let month = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let year = yoe + era * 400 + i64::from(month <= 2);
    (year, month, day)
}

/// Renders a serial as `YYYY-MM-DD`, `YYYY-MM-DD HH:MM[:SS]` or `HH:MM[:SS]`.
/// Returns `None` for values that should stay as the raw number.
fn render_serial(text: &str, format: DateFormat, date1904: bool) -> Option<String> {
    let value: f64 = text.parse().ok()?;
    if !value.is_finite() || !(0.0..=MAX_SERIAL).contains(&value) {
        return None;
    }
    let whole = value.floor();
    let mut day = whole as i64;
    let mut seconds = ((value - whole) * 86_400.0).round() as i64;
    if seconds >= 86_400 {
        day += 1;
        seconds -= 86_400;
    }
    let clock = |total: i64, wrap: bool| {
        let hours = if wrap {
            (total / 3600) % 24
        } else {
            total / 3600
        };
        let mut text = format!("{hours:02}:{:02}", (total / 60) % 60);
        if format.seconds || (!format.time && total % 60 != 0) {
            text.push_str(&format!(":{:02}", total % 60));
        }
        text
    };
    if !format.date {
        let total = (value * 86_400.0).round() as i64;
        return Some(clock(total, !format.elapsed));
    }
    if !date1904 && day == 0 {
        // Excel's "day zero" has no calendar date; keep a bare 0 as it is.
        return (seconds != 0).then(|| clock(seconds, true));
    }
    let (year, month, date) = if date1904 {
        civil_from_days(day - 24_107)
    } else if day == 60 {
        (1900, 2, 29) // Excel's phantom leap day
    } else if day < 60 {
        civil_from_days(day - 25_568)
    } else {
        civil_from_days(day - 25_569)
    };
    let mut text = format!("{year:04}-{month:02}-{date:02}");
    if format.time || seconds != 0 {
        text.push(' ');
        text.push_str(&clock(seconds, true));
    }
    Some(text)
}

/// Rounds float noise (0.30000000000000004) to 15 significant digits.
fn tidy_number(text: &str) -> Cow<'_, str> {
    if !text.contains('.') || text.contains(['e', 'E']) {
        return Cow::Borrowed(text);
    }
    let digits = text
        .chars()
        .filter(char::is_ascii_digit)
        .skip_while(|&c| c == '0')
        .count();
    let Ok(value) = text.parse::<f64>() else {
        return Cow::Borrowed(text);
    };
    if digits <= 15 || !value.is_finite() || !(1e-6..1e15).contains(&value.abs()) {
        return Cow::Borrowed(text);
    }
    let exponent: i32 = format!("{value:.14e}")
        .rsplit('e')
        .next()
        .and_then(|e| e.parse().ok())
        .unwrap_or(0);
    let decimals = (14 - exponent).max(0) as usize;
    let mut tidy = format!("{value:.decimals$}");
    if tidy.contains('.') {
        tidy.truncate(tidy.trim_end_matches('0').trim_end_matches('.').len());
    }
    Cow::Owned(tidy)
}

/// Zero-based column from a cell reference such as `C5`.
fn column_of(reference: &str) -> Option<usize> {
    let letters: Vec<u8> = reference
        .bytes()
        .take_while(u8::is_ascii_alphabetic)
        .collect();
    if letters.is_empty() || letters.len() > 3 {
        return None;
    }
    let column = letters.iter().fold(0usize, |sum, b| {
        sum * 26 + usize::from(b.to_ascii_uppercase() - b'A' + 1)
    });
    (column <= 16_384).then(|| column - 1)
}

struct Cell<'a> {
    column: usize,
    value: &'a str,
    first_in_row: bool,
}

/// Calls `visit` for every non-empty cell. Returns true when `visit` asked to stop.
fn scan_cells(
    xml: &str,
    strings: &[String],
    styles: &Styles,
    visit: &mut dyn FnMut(Cell<'_>) -> Result<bool, UserError>,
) -> Result<bool, UserError> {
    let mut reader = Reader::from_str(xml);
    let mut cell = String::new();
    let mut kind = String::new();
    let mut style = None;
    let mut column = 0usize;
    let mut next_column = 0usize;
    let mut in_cell = false;
    let mut in_value = false;
    let mut in_phonetic = false;
    let mut new_row = true;
    loop {
        match reader.read_event().map_err(xml_error)? {
            Event::Empty(event) if event.local_name().into_inner() == "c" => {
                column = cell_column(&event, next_column)?;
                next_column = column + 1;
            }
            Event::Start(event) if event.local_name().into_inner() == "c" => {
                column = cell_column(&event, next_column)?;
                next_column = column + 1;
                kind = attribute(&event, "t")?.unwrap_or_default();
                style = attribute(&event, "s")?.and_then(|s| s.trim().parse::<usize>().ok());
                cell.clear();
                in_cell = true;
            }
            Event::Start(event) if event.local_name().into_inner() == "row" => {
                next_column = 0;
                new_row = true;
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
                let raw = cell.trim();
                if raw.is_empty() {
                    continue;
                }
                let value: Cow<str> = match kind.as_str() {
                    "s" => Cow::Borrowed(
                        raw.parse::<usize>()
                            .ok()
                            .and_then(|i| strings.get(i))
                            .map(String::as_str)
                            .ok_or_else(|| {
                                UserError::because(
                                    "library.excelUnreadable",
                                    "invalid workbook data",
                                )
                            })?,
                    ),
                    "b" => Cow::Borrowed(match raw {
                        "1" => "TRUE",
                        "0" => "FALSE",
                        other => other,
                    }),
                    "" | "n" => {
                        let format = style.and_then(|i| styles.formats.get(i)).copied().flatten();
                        match format.and_then(|f| render_serial(raw, f, styles.date1904)) {
                            Some(date) => Cow::Owned(date),
                            None => tidy_number(raw),
                        }
                    }
                    _ => Cow::Borrowed(raw),
                };
                if value.is_empty() {
                    continue;
                }
                let found = Cell {
                    column,
                    value: &value,
                    first_in_row: new_row,
                };
                if visit(found)? {
                    return Ok(true);
                }
                new_row = false;
            }
            Event::End(event) if event.local_name().into_inner() == "row" => new_row = true,
            Event::Eof => return Ok(false),
            _ => {}
        }
    }
}

fn cell_column(
    event: &quick_xml::events::BytesStart<'_>,
    next_column: usize,
) -> Result<usize, UserError> {
    Ok(attribute(event, "r")?
        .and_then(|r| column_of(&r))
        .unwrap_or(next_column))
}

/// Returns true when another cell would exceed the UTF-8 output budget.
fn append_rows(
    xml: &str,
    strings: &[String],
    styles: &Styles,
    output: &mut String,
) -> Result<bool, UserError> {
    // Rows start at the sheet's leftmost used column, so a table that begins
    // at column C is not padded with two empty slots on every line.
    let mut origin = usize::MAX;
    scan_cells(xml, strings, styles, &mut |cell| {
        origin = origin.min(cell.column);
        Ok(false)
    })?;
    let mut previous = 0usize;
    scan_cells(xml, strings, styles, &mut |cell| {
        let column = cell.column.saturating_sub(origin);
        let mut prefix = String::new();
        if cell.first_in_row {
            prefix.push('\n');
            match column {
                0 => {}
                1..=MAX_GAP => {
                    prefix.push_str(&" |".repeat(column));
                    prefix.push(' ');
                }
                _ => prefix.push_str("… | "),
            }
        } else {
            let empty = column.saturating_sub(previous + 1);
            if empty > MAX_GAP {
                prefix.push_str(" | …");
            } else {
                prefix.push_str(&" |".repeat(empty));
            }
            prefix.push_str(" | ");
        }
        let available = MAX_OUTPUT.saturating_sub(output.len() + prefix.len());
        let end = cell
            .value
            .floor_char_boundary(available.min(cell.value.len()));
        if end == 0 {
            return Ok(true);
        }
        output.push_str(&prefix);
        output.push_str(&cell.value[..end]);
        previous = column;
        Ok(end < cell.value.len())
    })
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

    /// One visible sheet "S". `numfmts` are custom (id, code); `xfs` lists numFmtId per style.
    fn book(
        sheet: &str,
        numfmts: &[(u32, &str)],
        xfs: Option<&[u32]>,
        workbook_pr: &str,
    ) -> Vec<u8> {
        let workbook = format!(
            r#"<workbook xmlns:r="urn:relationships">{workbook_pr}<sheets><sheet name="S" r:id="a"/></sheets></workbook>"#
        );
        let sheet = format!("<worksheet><sheetData>{sheet}</sheetData></worksheet>");
        let mut parts: Vec<(&str, Vec<u8>)> = vec![
            ("xl/workbook.xml", workbook.into_bytes()),
            (
                "xl/_rels/workbook.xml.rels",
                br#"<Relationships><Relationship Id="a" Type="urn:/worksheet" Target="worksheets/s.xml"/></Relationships>"#.to_vec(),
            ),
            ("xl/worksheets/s.xml", sheet.into_bytes()),
        ];
        if let Some(xfs) = xfs {
            let formats: String = numfmts
                .iter()
                .map(|(id, code)| {
                    format!(
                        r#"<numFmt numFmtId="{id}" formatCode="{}"/>"#,
                        code.replace('"', "&quot;")
                    )
                })
                .collect();
            let xfs: String = xfs
                .iter()
                .map(|id| format!(r#"<xf numFmtId="{id}"/>"#))
                .collect();
            let styles = format!(
                r#"<styleSheet><numFmts count="1">{formats}</numFmts><cellStyleXfs><xf numFmtId="14"/><xf numFmtId="14"/></cellStyleXfs><cellXfs>{xfs}</cellXfs></styleSheet>"#
            );
            parts.push(("xl/styles.xml", styles.into_bytes()));
        }
        zip_parts(parts.iter().map(|(n, d)| (*n, d.as_slice())))
    }

    fn text(sheet: &str, numfmts: &[(u32, &str)], xfs: Option<&[u32]>, pr: &str) -> String {
        extract(Cursor::new(book(sheet, numfmts, xfs, pr))).unwrap()
    }

    fn cell(style: usize, value: &str) -> String {
        format!(r#"<c s="{style}"><v>{value}</v></c>"#)
    }

    #[test]
    fn builtin_date_id_prints_an_iso_date() {
        let row = format!("<row>{}</row>", cell(0, "46043"));
        assert_eq!(text(&row, &[], Some(&[14]), ""), "## Sheet: S\n2026-01-21");
    }

    #[test]
    fn custom_date_time_and_time_only_formats() {
        let row = format!(
            "<row>{}{}{}{}{}{}</row>",
            cell(0, "46043.5"),
            cell(0, "46043"),
            cell(1, "0.5"),
            cell(2, "0.75"),
            cell(3, "1.5"),
            cell(4, "46043.76041666667"),
        );
        let numfmts = [
            (164, "dd/mm/yyyy hh:mm"),
            (165, "h:mm:ss"),
            (166, "h:mm"),
            (167, "[h]:mm"),
            (168, "yyyy-mm-dd;@"),
        ];
        let out = text(&row, &numfmts, Some(&[164, 165, 166, 167, 168]), "");
        assert_eq!(
            out,
            "## Sheet: S\n2026-01-21 12:00 | 2026-01-21 00:00 | 12:00:00 | 18:00 | 36:00 | 2026-01-21 18:15"
        );
    }

    #[test]
    fn number_formats_with_brackets_and_quotes_stay_numeric() {
        let row = format!(
            "<row>{}{}{}{}{}</row>",
            cell(0, "46043"),
            cell(1, "46043"),
            cell(2, "46043"),
            cell(3, "46043"),
            cell(4, "46043"),
        );
        let numfmts = [
            (164, "[Red]0.00"),
            (165, r#""Day" 0"#),
            (166, "#,##0"),
            (167, r"0\d"),
            (168, "[$-409]0.0%"),
        ];
        assert_eq!(
            text(&row, &numfmts, Some(&[164, 165, 166, 167, 168]), ""),
            "## Sheet: S\n46043 | 46043 | 46043 | 46043 | 46043"
        );
    }

    #[test]
    fn classifies_format_codes() {
        let date = |d, t, s| {
            Some(DateFormat {
                date: d,
                time: t,
                seconds: s,
                elapsed: false,
            })
        };
        assert_eq!(classify_code("General"), None);
        assert_eq!(classify_code(r#"0.00" days""#), None);
        assert_eq!(classify_code("m/d/yy"), date(true, false, false));
        assert_eq!(
            classify_code(r#"[$-409]d\-mmm\-yy"#),
            date(true, false, false)
        );
        assert_eq!(
            classify_code("[$-F800]dddd, mmmm dd, yyyy"),
            date(true, false, false)
        );
        assert_eq!(classify_code("m"), date(true, false, false));
        assert_eq!(classify_code("h:mm AM/PM"), date(false, true, false));
        assert_eq!(classify_code("mm:ss"), date(false, true, true));
        assert_eq!(classify_code("yyyy-mm-dd hh:mm:ss"), date(true, true, true));
        assert_eq!(
            classify_code("[mm]:ss"),
            Some(DateFormat {
                date: false,
                time: true,
                seconds: true,
                elapsed: true
            })
        );
        assert_eq!(classify_code(r#"0.00;"d""#), None);
    }

    #[test]
    fn serial_edges_around_the_1900_leap_year_bug() {
        let fmt = DateFormat {
            date: true,
            time: false,
            seconds: false,
            elapsed: false,
        };
        let render = |v: &str| render_serial(v, fmt, false);
        assert_eq!(render("1").unwrap(), "1900-01-01");
        assert_eq!(render("59").unwrap(), "1900-02-28");
        assert_eq!(render("60").unwrap(), "1900-02-29");
        assert_eq!(render("61").unwrap(), "1900-03-01");
        assert_eq!(render("25569").unwrap(), "1970-01-01");
        assert_eq!(render("2958465").unwrap(), "9999-12-31");
        assert_eq!(render("0"), None);
        assert_eq!(render("-5"), None);
        assert_eq!(render("2958466"), None);
        assert_eq!(render("abc"), None);
        assert_eq!(render_serial("0", fmt, true).unwrap(), "1904-01-01");
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        assert_eq!(civil_from_days(-719_468), (0, 3, 1));
    }

    #[test]
    fn serial_60_and_61_through_the_sheet() {
        let row = format!("<row>{}{}</row>", cell(0, "60"), cell(0, "61"));
        assert_eq!(
            text(&row, &[], Some(&[14]), ""),
            "## Sheet: S\n1900-02-29 | 1900-03-01"
        );
    }

    #[test]
    fn date1904_workbooks_use_the_1904_epoch() {
        let row = format!("<row>{}</row>", cell(0, "44581"));
        for flag in ["1", "true"] {
            let pr = format!(r#"<workbookPr date1904="{flag}"/>"#);
            assert_eq!(text(&row, &[], Some(&[14]), &pr), "## Sheet: S\n2026-01-21");
        }
        let off = r#"<workbookPr date1904="0"/>"#;
        assert_eq!(text(&row, &[], Some(&[14]), off), "## Sheet: S\n2022-01-20");
    }

    #[test]
    fn blank_cells_keep_their_column() {
        let gap = r#"<row r="1"><c r="A1" t="inlineStr"><is><t>Alice</t></is></c><c r="C1"><v>5000</v></c></row>"#;
        assert_eq!(text(gap, &[], None, ""), "## Sheet: S\nAlice | | 5000");
        let empty_cell = r#"<row><c r="A1"><v>1</v></c><c r="B1" s="0"/><c r="C1"><v>3</v></c><c r="E1"><v>5</v></c></row>"#;
        assert_eq!(
            text(empty_cell, &[], None, ""),
            "## Sheet: S\n1 | | 3 | | 5"
        );
    }

    #[test]
    fn rows_start_at_the_leftmost_used_column() {
        let table = r#"<row r="2"><c r="C2"><v>a</v></c><c r="D2"><v>b</v></c></row><row r="9"><c r="D9"><v>c</v></c></row>"#;
        assert_eq!(text(table, &[], None, ""), "## Sheet: S\na | b\n | c");
        let mixed = r#"<row><c r="A1"><v>h</v></c></row><row><c r="C2"><v>x</v></c></row>"#;
        assert_eq!(text(mixed, &[], None, ""), "## Sheet: S\nh\n | | x");
    }

    #[test]
    fn cells_without_a_reference_follow_the_previous_one() {
        let row = r#"<row><c><v>1</v></c><c><v>2</v></c><c/><c><v>4</v></c><c r="F1"><v>6</v></c><c><v>7</v></c></row>"#;
        assert_eq!(
            text(row, &[], None, ""),
            "## Sheet: S\n1 | 2 | | 4 | | 6 | 7"
        );
    }

    #[test]
    fn a_huge_gap_becomes_one_marker() {
        let row = r#"<row><c r="A1"><v>a</v></c><c r="ZZ1"><v>b</v></c></row><row><c r="AZ2"><v>c</v></c></row>"#;
        assert_eq!(text(row, &[], None, ""), "## Sheet: S\na | … | b\n… | c");
        // Exactly 50 empty slots are still written out.
        let edge = r#"<row><c r="A1"><v>a</v></c><c r="AZ1"><v>b</v></c></row>"#;
        let out = text(edge, &[], None, "");
        assert_eq!(out, format!("## Sheet: S\na{} | b", " |".repeat(50)));
    }

    #[test]
    fn float_noise_is_rounded_to_15_digits() {
        let values = [
            ("0.30000000000000004", "0.3"),
            ("1234.5600000000001", "1234.56"),
            ("-0.30000000000000004", "-0.3"),
            ("123456789.12345679", "123456789.123457"),
            ("0.1", "0.1"),
            ("3.14159", "3.14159"),
            ("42", "42"),
            ("12345678901234567", "12345678901234567"),
            ("1.5E+20", "1.5E+20"),
            ("0.00000012345678901234567", "0.00000012345678901234567"),
            ("2.00000000000000004", "2"),
        ];
        let row: String = values
            .iter()
            .map(|(raw, _)| format!("<c><v>{raw}</v></c>"))
            .collect();
        let expected: Vec<&str> = values.iter().map(|(_, out)| *out).collect();
        assert_eq!(
            text(&format!("<row>{row}</row>"), &[], None, ""),
            format!("## Sheet: S\n{}", expected.join(" | "))
        );
    }

    #[test]
    fn iso_date_cells_and_text_pass_through() {
        let row = r#"<row><c t="d" s="0"><v>2026-01-21T10:00:00</v></c><c t="str" s="0"><v>0.30000000000000004</v></c></row>"#;
        assert_eq!(
            text(row, &[], Some(&[14]), ""),
            "## Sheet: S\n2026-01-21T10:00:00 | 0.30000000000000004"
        );
    }

    #[test]
    fn missing_or_out_of_range_styles_leave_the_number() {
        let row = format!("<row>{}{}</row>", cell(0, "46043"), cell(7, "46043"));
        assert_eq!(text(&row, &[], None, ""), "## Sheet: S\n46043 | 46043");
        assert_eq!(
            text(&row, &[], Some(&[14]), ""),
            "## Sheet: S\n2026-01-21 | 46043"
        );
        let huge = format!("<row>{}{}</row>", cell(0, "-3"), cell(0, "9999999"));
        assert_eq!(
            text(&huge, &[], Some(&[14]), ""),
            "## Sheet: S\n-3 | 9999999"
        );
    }

    #[test]
    fn broken_styles_only_lose_the_date_formatting() {
        let mut parts = vec![
            ("xl/workbook.xml", br#"<workbook xmlns:r="urn:relationships"><sheets><sheet name="S" r:id="a"/></sheets></workbook>"#.to_vec()),
            ("xl/_rels/workbook.xml.rels", br#"<Relationships><Relationship Id="a" Type="urn:/worksheet" Target="s.xml"/></Relationships>"#.to_vec()),
            ("xl/s.xml", br#"<worksheet><row><c s="0"><v>46043</v></c></row></worksheet>"#.to_vec()),
            ("xl/styles.xml", b"<styleSheet><cellXfs><xf></cellXfs".to_vec()),
        ];
        let data = zip_parts(parts.iter_mut().map(|(n, d)| (*n, d.as_slice())));
        assert_eq!(extract(Cursor::new(data)).unwrap(), "## Sheet: S\n46043");
    }

    /// Run with `NEXQ_XLSX_SAMPLE=<file.xlsx> cargo test --lib prints_a_sample_workbook -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn prints_a_sample_workbook() {
        let Ok(path) = std::env::var("NEXQ_XLSX_SAMPLE") else {
            return;
        };
        let file = std::fs::File::open(path).unwrap();
        println!("-----\n{}\n-----", extract(file).unwrap());
    }
}
