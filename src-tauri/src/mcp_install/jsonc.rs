//! Small text-level editor for JSON and JSONC files (comments, trailing
//! commas). It changes one member and leaves every other byte of the file as
//! it was, so the user's other entries, comments and formatting survive. The
//! result is always checked: parsed again, it must equal the original with just
//! that one change, or nothing is written ([`set`] and [`remove`] return an
//! error instead).

use serde_json::{Map, Value};

/// The JSON the text holds once comments and trailing commas are left out.
fn to_json(text: &str) -> Result<String, String> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let b = text.as_bytes();
    let mut i = 0;
    // Spans to blank out: comments, and commas that are followed only by `}` or `]`.
    let mut dropped: Vec<(usize, usize)> = Vec::new();
    let mut last_comma: Option<usize> = None;
    while i < b.len() {
        match b[i] {
            b'"' => {
                i = skip_string(b, i)?;
                last_comma = None;
            }
            b'/' if i + 1 < b.len() && (b[i + 1] == b'/' || b[i + 1] == b'*') => {
                let end = skip_comment(b, i)?;
                dropped.push((i, end));
                i = end;
            }
            b',' => {
                last_comma = Some(i);
                i += 1;
            }
            b'}' | b']' => {
                if let Some(c) = last_comma.take() {
                    dropped.push((c, c + 1));
                }
                i += 1;
            }
            c if c.is_ascii_whitespace() => i += 1,
            _ => {
                last_comma = None;
                i += 1;
            }
        }
    }
    dropped.sort();
    let mut out = String::with_capacity(text.len());
    let mut last = 0;
    for (s, e) in dropped {
        if s < last {
            continue;
        }
        out.push_str(&text[last..s]);
        // Keep line breaks so error positions stay meaningful.
        out.extend(text[s..e].chars().map(|c| if c == '\n' { '\n' } else { ' ' }));
        last = e;
    }
    out.push_str(&text[last..]);
    Ok(out)
}

/// The value the text holds. An empty file (or one with only comments) is `None`.
pub fn parse(text: &str) -> Result<Option<Value>, String> {
    let json = to_json(text)?;
    if json.trim().is_empty() {
        return Ok(None);
    }
    serde_json::from_str::<Value>(&json).map(Some).map_err(|e| format!("not valid JSON: {e}"))
}

/// The value at `path` (member names) in `text`, if there is one.
pub fn get(text: &str, path: &[&str]) -> Result<Option<Value>, String> {
    let Some(mut v) = parse(text)? else { return Ok(None) };
    for key in path {
        match v {
            Value::Object(mut m) => match m.remove(*key) {
                Some(next) => v = next,
                None => return Ok(None),
            },
            _ => return Ok(None),
        }
    }
    Ok(Some(v))
}

/// `text` with the member at `path` set to `value` (added, or replaced).
pub fn set(text: &str, path: &[&str], value: &Value) -> Result<String, String> {
    let before = parse(text)?;
    if let Some(v) = &before {
        if !v.is_object() {
            return Err("the file is not a JSON object".into());
        }
    }
    let expected = {
        let mut root = before.clone().unwrap_or_else(|| Value::Object(Map::new()));
        set_value(&mut root, path, value)?;
        root
    };
    let edited = match before {
        None => format!("{}\n", serde_json::to_string_pretty(&expected).map_err(|e| e.to_string())?),
        Some(_) => edit_set(text, root_open(text)?, path, value)?,
    };
    check(&edited, &expected)?;
    Ok(edited)
}

/// `text` without the member at `path` (unchanged when it is not there).
pub fn remove(text: &str, path: &[&str]) -> Result<String, String> {
    let Some(before) = parse(text)? else { return Ok(text.to_string()) };
    let mut expected = before;
    if !expected.is_object() {
        return Err("the file is not a JSON object".into());
    }
    if !remove_value(&mut expected, path) {
        return Ok(text.to_string());
    }
    let edited = edit_remove(text, root_open(text)?, path)?;
    check(&edited, &expected)?;
    Ok(edited)
}

fn check(edited: &str, expected: &Value) -> Result<(), String> {
    match parse(edited) {
        Ok(Some(v)) if &v == expected => Ok(()),
        _ => Err("the file could not be edited safely".into()),
    }
}

fn set_value(root: &mut Value, path: &[&str], value: &Value) -> Result<(), String> {
    let Some((first, rest)) = path.split_first() else {
        *root = value.clone();
        return Ok(());
    };
    let Value::Object(map) = root else { return Err(format!("`{first}` is inside something that is not an object")) };
    if rest.is_empty() {
        map.insert((*first).to_string(), value.clone());
        return Ok(());
    }
    let child = map.entry((*first).to_string()).or_insert_with(|| Value::Object(Map::new()));
    set_value(child, rest, value)
}

fn remove_value(root: &mut Value, path: &[&str]) -> bool {
    let Some((first, rest)) = path.split_first() else { return false };
    let Value::Object(map) = root else { return false };
    if rest.is_empty() {
        return map.remove(*first).is_some();
    }
    map.get_mut(*first).map(|c| remove_value(c, rest)).unwrap_or(false)
}

// ---- scanning ------------------------------------------------------------

fn skip_string(b: &[u8], start: usize) -> Result<usize, String> {
    let mut i = start + 1;
    while i < b.len() {
        match b[i] {
            b'\\' => i += 2,
            b'"' => return Ok(i + 1),
            _ => i += 1,
        }
    }
    Err("a string is not closed".into())
}

fn skip_comment(b: &[u8], start: usize) -> Result<usize, String> {
    if b[start + 1] == b'/' {
        let mut i = start + 2;
        while i < b.len() && b[i] != b'\n' {
            i += 1;
        }
        Ok(i)
    } else {
        let mut i = start + 2;
        while i + 1 < b.len() {
            if b[i] == b'*' && b[i + 1] == b'/' {
                return Ok(i + 2);
            }
            i += 1;
        }
        Err("a comment is not closed".into())
    }
}

/// The index after whitespace and comments.
fn skip_ws(b: &[u8], mut i: usize) -> Result<usize, String> {
    while i < b.len() {
        if b[i].is_ascii_whitespace() {
            i += 1;
        } else if b[i] == b'/' && i + 1 < b.len() && (b[i + 1] == b'/' || b[i + 1] == b'*') {
            i = skip_comment(b, i)?;
        } else {
            break;
        }
    }
    Ok(i)
}

fn skip_value(b: &[u8], start: usize) -> Result<usize, String> {
    match b.get(start) {
        Some(b'"') => skip_string(b, start),
        Some(b'{') | Some(b'[') => {
            let mut depth = 0usize;
            let mut i = start;
            while i < b.len() {
                match b[i] {
                    b'"' => {
                        i = skip_string(b, i)?;
                        continue;
                    }
                    b'/' if i + 1 < b.len() && (b[i + 1] == b'/' || b[i + 1] == b'*') => {
                        i = skip_comment(b, i)?;
                        continue;
                    }
                    b'{' | b'[' => depth += 1,
                    b'}' | b']' => {
                        depth = depth.saturating_sub(1);
                        if depth == 0 {
                            return Ok(i + 1);
                        }
                    }
                    _ => {}
                }
                i += 1;
            }
            Err("a value is not closed".into())
        }
        Some(_) => {
            let mut i = start;
            while i < b.len() && !matches!(b[i], b',' | b'}' | b']' | b'/') && !b[i].is_ascii_whitespace() {
                i += 1;
            }
            if i == start {
                Err("a value is missing".into())
            } else {
                Ok(i)
            }
        }
        None => Err("the file ends early".into()),
    }
}

struct Member {
    key: String,
    key_start: usize,
    value_start: usize,
    value_end: usize,
    comma: Option<usize>,
}

struct Obj {
    open: usize,
    close: usize,
    members: Vec<Member>,
}

fn scan_object(text: &str, open: usize) -> Result<Obj, String> {
    let b = text.as_bytes();
    let mut i = open + 1;
    let mut members = Vec::new();
    loop {
        i = skip_ws(b, i)?;
        match b.get(i) {
            Some(b'}') => return Ok(Obj { open, close: i, members }),
            Some(b'"') => {}
            _ => return Err("an object member is not valid".into()),
        }
        let key_start = i;
        i = skip_string(b, i)?;
        let key: String = serde_json::from_str(&text[key_start..i]).map_err(|e| e.to_string())?;
        i = skip_ws(b, i)?;
        if b.get(i) != Some(&b':') {
            return Err("a `:` is missing".into());
        }
        i = skip_ws(b, i + 1)?;
        let value_start = i;
        let value_end = skip_value(b, i)?;
        i = skip_ws(b, value_end)?;
        let comma = if b.get(i) == Some(&b',') {
            let c = i;
            i += 1;
            Some(c)
        } else {
            None
        };
        members.push(Member { key, key_start, value_start, value_end, comma });
    }
}

fn root_open(text: &str) -> Result<usize, String> {
    let b = text.as_bytes();
    let start = if text.starts_with('\u{feff}') { 3 } else { 0 };
    let i = skip_ws(b, start)?;
    if b.get(i) == Some(&b'{') {
        Ok(i)
    } else {
        Err("the file is not a JSON object".into())
    }
}

/// The whitespace at the start of the line that holds `pos`.
fn line_indent(text: &str, pos: usize) -> String {
    let line_start = text[..pos].rfind('\n').map(|n| n + 1).unwrap_or(0);
    text[line_start..pos].chars().take_while(|c| *c == ' ' || *c == '\t').collect()
}

/// True when only whitespace sits between the start of the line and `pos`.
fn starts_line(text: &str, pos: usize) -> bool {
    let line_start = text[..pos].rfind('\n').map(|n| n + 1).unwrap_or(0);
    text[line_start..pos].chars().all(|c| c == ' ' || c == '\t')
}

fn render(value: &Value, indent: &str) -> String {
    let pretty = serde_json::to_string_pretty(value).unwrap_or_else(|_| "null".into());
    pretty.replace('\n', &format!("\n{indent}"))
}

fn nest(path: &[&str], value: &Value) -> Value {
    match path.split_first() {
        None => value.clone(),
        Some((first, rest)) => {
            let mut m = Map::new();
            m.insert((*first).to_string(), nest(rest, value));
            Value::Object(m)
        }
    }
}

fn edit_set(text: &str, open: usize, path: &[&str], value: &Value) -> Result<String, String> {
    let obj = scan_object(text, open)?;
    let (first, rest) = path.split_first().ok_or("no path")?;
    let found = obj.members.iter().find(|m| m.key == *first);
    let obj_indent = line_indent(text, obj.open);
    match found {
        Some(m) if rest.is_empty() => {
            let member_indent = line_indent(text, m.key_start);
            let rendered = render(value, &member_indent);
            Ok(format!("{}{}{}", &text[..m.value_start], rendered, &text[m.value_end..]))
        }
        Some(m) => {
            if text.as_bytes()[m.value_start] != b'{' {
                return Err(format!("`{first}` is not an object"));
            }
            edit_set(text, m.value_start, rest, value)
        }
        None => {
            let member_indent = match obj.members.last() {
                Some(last) if starts_line(text, last.key_start) => line_indent(text, last.key_start),
                _ => format!("{obj_indent}  "),
            };
            let new_value = nest(rest, value);
            let key = serde_json::to_string(first).map_err(|e| e.to_string())?;
            let member = format!("{key}: {}", render(&new_value, &member_indent));
            match obj.members.last() {
                Some(last) => Ok(format!(
                    "{},\n{member_indent}{member}{}",
                    &text[..last.value_end],
                    &text[last.value_end..]
                )),
                None => {
                    let interior = &text[obj.open + 1..obj.close];
                    let insert = format!("\n{member_indent}{member}\n{obj_indent}");
                    if interior.trim().is_empty() {
                        Ok(format!("{}{}{}", &text[..obj.open + 1], insert, &text[obj.close..]))
                    } else {
                        Ok(format!("{}{}{}", &text[..obj.close], insert, &text[obj.close..]))
                    }
                }
            }
        }
    }
}

fn edit_remove(text: &str, open: usize, path: &[&str]) -> Result<String, String> {
    let obj = scan_object(text, open)?;
    let (first, rest) = path.split_first().ok_or("no path")?;
    let idx = obj.members.iter().position(|m| m.key == *first).ok_or("member not found")?;
    let m = &obj.members[idx];
    if !rest.is_empty() {
        if text.as_bytes()[m.value_start] != b'{' {
            return Err(format!("`{first}` is not an object"));
        }
        return edit_remove(text, m.value_start, rest);
    }
    let (mut start, mut end) = (m.key_start, m.value_end);
    if let Some(c) = m.comma {
        end = c + 1;
    } else if idx > 0 {
        // The last member: the comma before it goes with it.
        if let Some(prev_comma) = obj.members[idx - 1].comma {
            start = prev_comma;
        }
    }
    // A member on lines of its own takes its whole lines with it.
    if start == m.key_start && starts_line(text, start) {
        let rest_of_line = text[end..].split('\n').next().unwrap_or("");
        if rest_of_line.trim().is_empty() {
            start = text[..start].rfind('\n').map(|n| n + 1).unwrap_or(0);
            end = (end + rest_of_line.len() + 1).min(text.len());
        }
    }
    Ok(format!("{}{}", &text[..start], &text[end..]))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn plain_json_gets_a_member_and_keeps_the_rest() {
        let text = "{\n  \"a\": 1,\n  \"mcpServers\": {\n    \"other\": { \"command\": \"x\" }\n  }\n}\n";
        let out = set(text, &["mcpServers", "nexq"], &json!({ "command": "C:\\n.exe", "args": ["--mcp"] })).unwrap();
        assert!(out.contains("\"other\": { \"command\": \"x\" }"), "{out}");
        assert!(out.starts_with("{\n  \"a\": 1,"), "{out}");
        let v = parse(&out).unwrap().unwrap();
        assert_eq!(v["mcpServers"]["nexq"]["args"], json!(["--mcp"]));
        assert_eq!(v["mcpServers"]["other"]["command"], "x");
        assert_eq!(v["a"], 1);
    }

    #[test]
    fn jsonc_comments_and_trailing_commas_survive() {
        let text = "// my config\n{\n  /* keep */\n  \"theme\": \"dark\", // inline\n  \"mcp\": {\n    \"old\": { \"type\": \"local\", \"command\": [\"a\"], },\n  },\n}\n";
        let out = set(text, &["mcp", "nexq"], &json!({ "type": "local", "command": ["x", "--mcp"] })).unwrap();
        assert!(out.starts_with("// my config\n{\n  /* keep */\n  \"theme\": \"dark\", // inline"), "{out}");
        assert!(out.contains("\"old\": { \"type\": \"local\", \"command\": [\"a\"], }"), "{out}");
        let v = parse(&out).unwrap().unwrap();
        assert_eq!(v["mcp"]["nexq"]["command"], json!(["x", "--mcp"]));
        // And back out again: the comments are still there.
        let back = remove(&out, &["mcp", "nexq"]).unwrap();
        assert!(back.contains("// my config") && back.contains("/* keep */") && back.contains("// inline"), "{back}");
        let v = parse(&back).unwrap().unwrap();
        assert!(v["mcp"].get("nexq").is_none() && v["mcp"].get("old").is_some());
    }

    #[test]
    fn setting_twice_replaces_in_place() {
        let text = "{\"mcpServers\": {\"nexq\": {\"command\": \"old\"}, \"b\": 1}}";
        let out = set(text, &["mcpServers", "nexq"], &json!({ "command": "new" })).unwrap();
        let v = parse(&out).unwrap().unwrap();
        assert_eq!(v["mcpServers"]["nexq"]["command"], "new");
        assert_eq!(v["mcpServers"]["b"], 1);
        assert_eq!(set(&out, &["mcpServers", "nexq"], &json!({ "command": "new" })).unwrap(), out);
    }

    #[test]
    fn missing_or_empty_files_are_created() {
        for text in ["", "  \n", "// only a comment\n"] {
            let out = set(text, &["mcpServers", "nexq"], &json!({ "command": "x" })).unwrap();
            assert_eq!(parse(&out).unwrap().unwrap(), json!({ "mcpServers": { "nexq": { "command": "x" } } }));
        }
        let empty_obj = set("{}", &["a", "b"], &json!(1)).unwrap();
        assert_eq!(parse(&empty_obj).unwrap().unwrap(), json!({ "a": { "b": 1 } }));
    }

    #[test]
    fn remove_takes_the_member_and_its_comma_only() {
        let text = "{\n  \"mcpServers\": {\n    \"a\": 1,\n    \"nexq\": { \"command\": \"x\" },\n    \"z\": 2\n  }\n}\n";
        let out = remove(text, &["mcpServers", "nexq"]).unwrap();
        assert_eq!(parse(&out).unwrap().unwrap(), json!({ "mcpServers": { "a": 1, "z": 2 } }));
        let last = remove("{\n  \"a\": 1,\n  \"nexq\": 2\n}", &["nexq"]).unwrap();
        assert_eq!(parse(&last).unwrap().unwrap(), json!({ "a": 1 }));
        let only = remove("{\"nexq\": 2}", &["nexq"]).unwrap();
        assert_eq!(parse(&only).unwrap().unwrap(), json!({}));
        // Not there: unchanged.
        assert_eq!(remove(text, &["mcpServers", "nope"]).unwrap(), text);
        assert_eq!(remove("", &["a"]).unwrap(), "");
    }

    #[test]
    fn what_is_not_json_is_refused() {
        for text in ["{ \"a\": ", "not json", "{ \"a\" 1 }", "[1, 2]", "{ /* open "] {
            assert!(set(text, &["a"], &json!(1)).is_err(), "{text}");
        }
        assert!(set("{ \"a\": 5 }", &["a", "b"], &json!(1)).is_err());
    }

    #[test]
    fn a_bom_and_urls_inside_strings_are_fine() {
        let text = "\u{feff}{\n  \"u\": \"http://x/y\", // c\n  \"k\": {}\n}";
        let out = set(text, &["k", "nexq"], &json!(true)).unwrap();
        assert!(out.starts_with('\u{feff}'));
        let v = parse(&out).unwrap().unwrap();
        assert_eq!(v["u"], "http://x/y");
        assert_eq!(v["k"]["nexq"], true);
    }
}
