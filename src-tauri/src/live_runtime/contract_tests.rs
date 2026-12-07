//! Contract fixtures for live notes, the brief and memory suggestions: what the
//! webview receives (events) and sends (command arguments), written once as JSON in
//! `src/contracts/fixtures/<name>.json` and checked from both sides (see `crate::contract`).
//! `NEXQ_REWRITE_CONTRACTS=1 cargo test --lib` rewrites the event fixtures from the code.

use super::notes::{doc_to_contract, NoteEdit};
use super::settings::{merge, BriefSettings, MemorySettings, NotetakerSettings};
use super::brief::{history_to_contract, sheet_to_contract, sheet_with_history};
use super::state::{Ended, ModelLabel, MovedOnline, NotCovered, RunSnapshot};
use crate::assert_contract;
use crate::contract::read;
use serde_json::{json, Value};

fn model() -> Option<ModelLabel> {
    Some(ModelLabel { provider: "openai".into(), model: "gpt-5-nano".into(), label: "OpenAI \u{b7} gpt-5-nano (cheapest)".into() })
}

#[test]
fn event_notetaker_state() {
    let s = RunSnapshot {
        meeting_id: "m1".into(),
        status: "on",
        reason: None,
        reason_code: None,
        reason_params: Default::default(),
        error_kind: None,
        can: vec!["update", "pause"],
        tokens_used: 4_200,
        total_tokens: 21_000,
        cap: 120_000,
        next_in_ms: Some(30_000),
        model: model(),
        not_covered: None,
        ended: None,
        moved_online: Some(MovedOnline { from: "ollama".into(), to: "openai".into() }),
    };
    assert_contract!("notetaker_state", s);
}

/// The finished notes carry the stretch they never covered as data (not only in the reason text).
#[test]
fn event_notetaker_state_finished_with_a_range_not_covered() {
    let s = RunSnapshot {
        meeting_id: "m1".into(),
        status: "finished",
        reason: Some("Not covered: 02:00 to 40:00.".into()),
        reason_code: Some("live.notCovered".into()),
        reason_params: serde_json::json!({"from": "02:00", "to": "40:00"}).as_object().cloned().unwrap(),
        error_kind: None,
        can: vec!["update"],
        tokens_used: 4_200,
        total_tokens: 21_000,
        cap: 120_000,
        next_in_ms: None,
        model: model(),
        not_covered: Some(NotCovered { from_ms: 120_000, to_ms: 2_400_000 }),
        ended: Some(Ended::new("out_of_time".into(), None)),
        moved_online: None,
    };
    assert_contract!("notetaker_state_finished", s);
}

#[test]
fn event_brief_state() {
    let s = RunSnapshot {
        meeting_id: "m1".into(),
        status: "paused",
        reason: Some("Usage limit reached, resets at 5pm".into()),
        reason_code: None,
        reason_params: Default::default(),
        error_kind: Some("plan_limit".into()),
        can: vec!["try_again"],
        tokens_used: 9_000,
        total_tokens: 40_000,
        cap: 120_000,
        next_in_ms: None,
        model: None,
        not_covered: None,
        ended: None,
        moved_online: None,
    };
    assert_contract!("brief_state", s);
}

#[test]
fn every_state_the_ui_can_get_is_in_the_contract_vocabulary() {
    let statuses = ["off", "waiting", "on", "running", "paused", "capped", "error", "finished"];
    let can = ["update", "pause", "resume", "keep_going", "try_again", "start"];
    for name in ["notetaker_state", "notetaker_state_finished", "brief_state"] {
        let v = read(name);
        assert!(statuses.contains(&v["status"].as_str().unwrap()), "{name}");
        for c in v["can"].as_array().unwrap() {
            assert!(can.contains(&c.as_str().unwrap()), "{name}: {c}");
        }
        for key in ["meeting_id", "status", "reason", "error_kind", "can", "tokens_used", "total_tokens", "cap", "next_in_ms", "model", "not_covered", "ended", "moved_online"] {
            assert!(v.get(key).is_some(), "{name} has `{key}`");
        }
    }
}

#[test]
fn event_settings_changed() {
    assert_contract!("notetaker_settings_changed", NotetakerSettings::default());
    assert_contract!("brief_settings_changed", BriefSettings::default());
    assert_contract!("memory_settings_changed", MemorySettings::default());
}

#[test]
fn event_notetaker_doc() {
    let mut d = crate::live_notes::doc::NoteDoc::new();
    let t = d.user_add(crate::live_notes::doc::BlockKind::Topic, None, "Plan", 5_000).unwrap();
    d.user_add(crate::live_notes::doc::BlockKind::Bullet, Some(&t), "Do it", 6_000).unwrap();
    let payload = json!({"meeting_id": "m1", "version": 2, "doc": doc_to_contract(&d)});
    // block ids come from the document: the fixture keeps the shape, not the ids
    let mut fixed = payload.clone();
    if let Some(blocks) = fixed["doc"]["blocks"].as_array_mut() {
        for (i, b) in blocks.iter_mut().enumerate() {
            b["id"] = json!(format!("b{i}"));
            if b["parent"].is_string() {
                b["parent"] = json!("b0");
            }
        }
    }
    assert_contract!("notetaker_doc", fixed);
}

/// Command arguments, exactly as `invoke(name, args)` passes them.
#[test]
fn command_inputs_fit_their_types() {
    let p = read("set_notetaker_settings");
    let merged: NotetakerSettings = merge(&NotetakerSettings::default(), &p["patch"]).expect("the notes patch is accepted");
    assert_eq!(merged.cap, 90_000);
    assert_eq!(merged.update_mode, "manual");
    let p = read("set_brief_settings");
    let merged: BriefSettings = merge(&BriefSettings::default(), &p["patch"]).expect("the brief patch is accepted");
    assert_eq!(merged.cap, 60_000);
    let p = read("set_memory_settings");
    let merged: MemorySettings = merge(&MemorySettings::default(), &p["patch"]).expect("the memory patch is accepted");
    assert_eq!(merged.provider.as_deref(), Some("openai"));

    // One fixture per op, each the exact arguments of one call: { meetingId, edit }.
    for (name, op) in [("save_meeting_notes_edit", "update"), ("save_meeting_notes_edit_add", "add"), ("save_meeting_notes_edit_delete", "delete")] {
        let e = read(name);
        assert!(e["meetingId"].is_string(), "{name}");
        assert_eq!(e["edit"]["op"], op, "{name}");
        let _: NoteEdit = serde_json::from_value(e["edit"].clone()).unwrap_or_else(|err| panic!("{name}: edit does not fit: {err}"));
    }
    for name in ["get_notetaker_state", "get_brief_state", "notetaker_pause", "notetaker_resume", "brief_pause", "brief_resume", "notetaker_dismiss_moved", "brief_dismiss_moved"] {
        assert_eq!(read(name)["meetingId"], "m1", "{name}");
    }
    assert_eq!(read("get_automatic_model")["provider"], Value::Null);
}

/// What the webview sends to create a memory item by hand carries no `unsupported`.
#[test]
fn a_hand_written_memory_item_fits_without_unsupported() {
    let c: crate::workspace::types::MemoryCreate = serde_json::from_value(read("create_memory_by_hand")["input"].clone()).unwrap();
    assert!(!c.unsupported);
    assert_eq!(c.status.as_deref(), Some("saved"));
}

/// A window that opens mid-meeting is told when the sheet was really made, and gets the earlier topics while the
/// sheet is hidden by a topic change.
#[test]
fn get_meeting_brief_stamps_the_real_time_and_keeps_the_history_without_a_sheet() {
    use super::brief::view_to_contract;
    use crate::live_brief::sheet::{PastTopic, Sheet, SheetView};
    let sheet = |now: &str, id: u64| Sheet { now: now.into(), takeaway: String::new(), facts: vec![], earlier: vec![], topic_id: id };
    let past = PastTopic { sheet: sheet("Travel", 1), at_ms: 1_000 };
    let view = |sheet: Option<Sheet>, age_ms: Option<u64>, hidden: bool, history: Vec<PastTopic>| SheetView { sheet, age_ms, hidden, stale: false, rev: 1, history };

    // made 90 s ago: stamped with that time, not with the time of the question
    let v = view_to_contract(&view(Some(sheet("Pricing", 2)), Some(90_000), false, vec![past.clone()]), 5_000_000);
    assert_eq!(v["generated_at"], 4_910_000);
    assert_eq!(v["history"][0]["now"], "Travel");
    // hidden by a topic change: no sheet, but the earlier topics and the reason there is no sheet
    let v = view_to_contract(&view(None, Some(10_000), true, vec![past]), 5_000_000);
    assert_eq!((v["now"].is_null(), v["hidden"].as_bool(), v["history"][0]["now"].as_str()), (true, Some(true), Some("Travel")));
    // nothing at all
    assert!(view_to_contract(&view(None, None, false, vec![]), 5_000_000).is_null());
}

#[test]
fn getter_documents_and_the_brief_sheet_event() {
    use crate::live_brief::sheet::{Fact, Sheet};
    use crate::live_brief::sheet::PastTopic;
    let fact = |text: &str, id: &str, title: &str| Fact { text: text.into(), source: "P1".into(), source_id: id.into(), source_title: title.into(), source_ms: None, source_sub_ref: None };
    let sheet = Sheet {
        now: "Acme pricing".into(),
        takeaway: "Acme pays 12 dollars a seat".into(),
        facts: vec![fact("Acme pays 12 dollars per seat", "document:d1#3", "Pricing.pdf")],
        earlier: vec!["Intro done".into()],
        topic_id: 2,
    };
    let past = PastTopic {
        sheet: Sheet {
            now: "Travel".into(),
            takeaway: "Flights are booked for March".into(),
            facts: vec![fact("Flights are booked for March", "transcript:m-old#4", "Planning call")],
            earlier: vec![],
            topic_id: 1,
        },
        at_ms: 1_699_999_000_000,
    };
    let one = sheet_to_contract(&sheet, 1_700_000_000_000);
    let history = history_to_contract(std::slice::from_ref(&past));
    assert_contract!("brief_sheet", json!({"meeting_id": "m1", "hidden": false, "sheet": one, "history": history}));
    // `get_meeting_brief` returns the sheet itself, with the topics that are over under `history`
    assert_contract!("get_meeting_brief", sheet_with_history(&sheet, &[past], 1_700_000_000_000));
    let mut d = crate::live_notes::doc::NoteDoc::new();
    d.user_add(crate::live_notes::doc::BlockKind::Topic, None, "Plan", 5_000).unwrap();
    let mut v = doc_to_contract(&d);
    v["blocks"][0]["id"] = json!("b0");
    assert_contract!("get_meeting_notes", v);
}

/// What the panel needs to open a source: the kind, the source's id with any `:` or `#` of a folder path
/// kept whole, the file inside a folder, and no source at all when the id does not name one.
#[test]
fn brief_sources_say_where_to_open() {
    use crate::live_brief::sheet::{Fact, Sheet};
    let fact = |id: &str, sub: Option<&str>, ms: Option<u64>| Fact {
        text: "Acme pays 12 dollars per seat".into(),
        source: "P1".into(),
        source_id: id.into(),
        source_title: "Source".into(),
        source_ms: ms,
        source_sub_ref: sub.map(|s| s.to_string()),
    };
    let sheet = Sheet {
        now: "n".into(),
        facts: vec![
            fact("folder:C:/Users/a/Notes#12", Some("clients/acme.md"), None),
            fact("transcript:m-old#4", None, Some(5_000)),
            fact("talking_point:tp1#2", None, None),
            fact("", None, None),
            fact("memory:x#1", None, None),
            fact("document:#1", None, None),
        ],
        ..Default::default()
    };
    let v = sheet_to_contract(&sheet, 1);
    let src = |i: usize| v["facts"][i]["sources"].clone();
    assert_eq!(src(0), json!([{"kind": "folder", "ref_id": "C:/Users/a/Notes", "sub_ref": "clients/acme.md", "title": "Source", "start_ms": null}]));
    assert_eq!(src(1), json!([{"kind": "transcript", "ref_id": "m-old", "sub_ref": null, "title": "Source", "start_ms": 5000}]));
    assert_eq!(src(2)[0]["kind"], "talking_point");
    assert_eq!(v["facts"][0]["passage_id"], 12);
    for i in 3..6 {
        assert_eq!(src(i), json!([]), "fact {i} has no openable source");
    }
}

/// The kinds a person can see when the notes did not cover everything, each with its own true detail.
#[test]
fn event_notetaker_state_finished_kinds() {
    for (name, kind, detail) in [
        ("notetaker_state_finished_stopped", "stopped", None),
        ("notetaker_state_finished_interrupted", "interrupted", None),
        ("notetaker_state_finished_other_meeting", "other_meeting", Some("Update notes again when it ends.")),
    ] {
        let s = RunSnapshot {
            meeting_id: "m1".into(),
            status: "finished",
            reason: Some("Not covered: 02:00 to 40:00".into()),
            reason_code: None,
            reason_params: Default::default(),
            error_kind: None,
            can: vec!["update"],
            tokens_used: 4_200,
            total_tokens: 21_000,
            cap: 120_000,
            next_in_ms: None,
            model: None,
            not_covered: Some(NotCovered { from_ms: 120_000, to_ms: 2_400_000 }),
            ended: Some(Ended::new(kind.into(), detail.map(String::from))),
            moved_online: None,
        };
        assert_contract!(name, s);
    }
}

#[test]
fn event_notetaker_state_finished_nothing_to_note() {
    let s = RunSnapshot {
        meeting_id: "m1".into(),
        status: "finished",
        reason: None,
        reason_code: None,
        reason_params: Default::default(),
        error_kind: None,
        can: vec![],
        tokens_used: 900,
        total_tokens: 4_000,
        cap: 120_000,
        next_in_ms: None,
        model: None,
        not_covered: None,
        ended: Some(Ended::new("nothing_to_note".into(), None)),
        moved_online: None,
    };
    assert_contract!("notetaker_state_finished_nothing_to_note", s);
}
