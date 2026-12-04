//! The smarter chat: the tool loop, search terms, and lean subscription agents,
//! with a fake model that calls tools (no real AI, no network).

use super::*;

fn call(id: &str, name: &str, args: Value) -> ToolCall {
    ToolCall { id: id.into(), name: name.into(), arguments: args }
}
fn asks(text: &str, calls: Vec<ToolCall>) -> ToolTurn {
    ToolTurn { text: text.into(), calls, ..Default::default() }
}
fn answer_citing_everything(text: &str) -> ToolTurn {
    let labels: String = (1..=120).map(|n| format!("[S{n}]")).collect::<Vec<_>>().join(" ");
    asks(&format!("{text} {labels}"), vec![])
}
fn set_depth(rig: &Rig, chat: &str, depth: &str) {
    store::update_chat(&rig.conn(), chat, WorkspaceChatPatch { depth: Some(depth.into()), ..Default::default() }).unwrap();
}
/// The results the model was shown in a tool request, joined.
fn results_in(req: &ToolRequest) -> String {
    req.messages
        .iter()
        .filter_map(|m| match m {
            crate::llm::tool_calls::ToolMsg::Result { content, .. } => Some(content.clone()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("\n")
}
/// Whether a saved record rests on this source (the record keeps hashes, not names).
pub(super) fn holds(p: &crate::workspace_chat::provenance::Provenance, kind: &str, id: &str) -> bool {
    let mut probe = crate::workspace_chat::provenance::Provenance::new();
    probe.add(kind, id);
    !probe.ids.is_empty() && probe.ids.is_subset(&p.ids)
}
fn errors_in(req: &ToolRequest) -> usize {
    req.messages.iter().filter(|m| matches!(m, crate::llm::tool_calls::ToolMsg::Result { is_error: true, .. })).count()
}

#[tokio::test]
async fn the_loop_reads_what_the_package_left_out_and_cites_it_and_shows_the_steps() {
    let tmp = temp_dir("loop-read");
    let (rig, _) = exposed_rig(cli_sources(&tmp));
    let chat = rig.chat();
    rig.api.script_tools(vec![
        asks("Let me look.", vec![call("c1", "read_transcript", serde_json::json!({ "meeting_id": "m00" }))]),
        answer_citing_everything("The old lunch plans were CANARYOLD"),
    ]);
    rig.ask(&chat, "What is the Kestrel budget?").await;
    assert!(rig.events_named("workspace_chat_error").is_empty(), "{:?}", rig.events_named("workspace_chat_error"));
    let reqs = rig.api.tool_requests();
    assert_eq!(reqs.len(), 2, "one round that asked for a tool, one that answered");
    assert_eq!(reqs[0].tools.len(), 5);
    assert!(reqs[0].allow_tools);
    assert!(results_in(&reqs[1]).contains("CANARYOLD"), "what the tool read goes back to the model");
    assert!(results_in(&reqs[1]).contains("[[DATA"), "as data, in a marked block");
    // the old meeting was not in the package: the answer now rests on it and cites it
    let end = &rig.events_named("workspace_chat_end")[0];
    let cites = end["message"]["citations"].as_array().unwrap();
    assert!(cites.iter().any(|c| c["ref_id"] == "m00" && c["kind"] == "transcript"), "{cites:?}");
    let prov = store::provenance_of_chat(&rig.conn(), &chat).unwrap();
    assert!(prov.values().any(|p| holds(p, "meeting", "m00")), "{prov:?}");
    // the steps: live, and kept with the answer
    let steps = rig.events_named("workspace_chat_step");
    assert!(steps.iter().any(|s| s["step"]["status"] == "running"), "{steps:?}");
    assert!(
        steps.iter().any(|s| s["step"]["kind"] == "transcript" && s["step"]["status"] == "done" && s["step"]["target"].to_string().contains("Old lunch")),
        "{steps:?}"
    );
    let kept = end["message"]["context"]["steps"].as_array().unwrap();
    assert_eq!(kept.len(), 1, "{kept:?}");
    assert!(kept[0]["tokens"].as_u64().unwrap() > 0);
    // what the loop added is in the report the graphic draws
    let ctx = rig.events_named("workspace_chat_context");
    assert!(ctx.last().unwrap()["report"]["bars"].to_string().contains("meeting:m00"));
    // the graphic is told how this answer finds its material, and what the loop read stays inside the budget
    let report = &ctx.last().unwrap()["report"];
    assert_eq!(report["mode"], "tools");
    assert!(report["used"].as_u64().unwrap() <= report["budget"].as_u64().unwrap(), "{report}");
    assert!(rig.tokens_shown().concat().contains("CANARYOLD"));
    std::fs::remove_dir_all(&tmp).ok();
}

#[tokio::test]
async fn each_depth_allows_its_rounds_and_the_last_one_must_answer_in_words() {
    for (depth, requests) in [("lean", 2usize), ("balanced", 4), ("deep", 7)] {
        let tmp = temp_dir("loop-depth");
        let (rig, _) = exposed_rig(cli_sources(&tmp));
        let chat = rig.chat();
        set_depth(&rig, &chat, depth);
        let search = || asks("Looking further.", vec![call("c", "search", serde_json::json!({ "query": "kestrel launch" }))]);
        rig.api.script_tools((0..12).map(|_| search()).collect());
        rig.ask(&chat, "What is the Kestrel budget?").await;
        assert!(rig.events_named("workspace_chat_error").is_empty(), "{depth}: {:?}", rig.events_named("workspace_chat_error"));
        let reqs = rig.api.tool_requests();
        assert_eq!(reqs.len(), requests, "{depth}");
        assert!(reqs[..requests - 1].iter().all(|r| r.allow_tools), "{depth}");
        assert!(!reqs[requests - 1].allow_tools, "{depth}: the last round answers in words");
        // the model was told what it may do
        assert!(reqs[0].system.contains("round(s)"), "{depth}");
        assert_eq!(store::list_messages(&rig.conn(), &chat).unwrap().len(), 2, "{depth}: the answer was saved");
        std::fs::remove_dir_all(&tmp).ok();
    }
}

#[tokio::test]
async fn the_tools_never_reach_outside_the_chat_or_into_private_meetings() {
    let tmp = temp_dir("loop-scope");
    let (rig, _) = exposed_rig(cli_sources(&tmp));
    rig.meeting("p1", "Secret plan", 3, &["PRIVATEWORD is the secret."]);
    rig.other_workspace_meeting("o1", &["OTHERWORD lives elsewhere."]);
    rig.index();
    crate::ai_privacy::set_private(&rig.conn(), "p1", true).unwrap();
    let chat = rig.chat();
    rig.api.script_tools(vec![
        asks(
            "",
            vec![
                call("a", "read_transcript", serde_json::json!({ "meeting_id": "p1" })),
                call("b", "read_transcript", serde_json::json!({ "meeting_id": "o1" })),
                call("c", "get_summary", serde_json::json!({ "meeting_id": "p1" })),
                call("d", "search", serde_json::json!({ "query": "PRIVATEWORD OTHERWORD" })),
                call("e", "list_meetings", serde_json::json!({})),
                call("f", "read_file", serde_json::json!({ "ref": "r99" })),
            ],
        ),
        answer_citing_everything("Nothing found."),
    ]);
    rig.ask(&chat, "What is the secret?").await;
    assert!(rig.events_named("workspace_chat_error").is_empty(), "{:?}", rig.events_named("workspace_chat_error"));
    let shown = results_in(&rig.api.tool_requests()[1]);
    assert!(!shown.contains("PRIVATEWORD") && !shown.contains("OTHERWORD"), "{shown}");
    assert!(!shown.contains("Secret plan") && !shown.contains("Other meeting"), "{shown}");
    assert!(errors_in(&rig.api.tool_requests()[1]) >= 4, "the reads outside the chat were refused: {shown}");
    let prov = store::provenance_of_chat(&rig.conn(), &chat).unwrap();
    assert!(prov.values().all(|p| !holds(p, "meeting", "p1") && !holds(p, "meeting", "o1")), "{prov:?}");
    std::fs::remove_dir_all(&tmp).ok();
}

#[tokio::test]
async fn a_summary_call_says_extract_when_that_is_what_it_returns_and_a_limit_is_not_a_failure() {
    let tmp = temp_dir("loop-extract");
    let (rig, _) = exposed_rig(cli_sources(&tmp));
    let chat = rig.chat();
    // the cards of this rig are extracts (no summary was made); one more meeting has a real summary
    rig.conn().execute("UPDATE meeting_cards SET origin = 'summary' WHERE meeting_id = 'm01'", []).unwrap();
    let mut calls = vec![
        call("a", "get_summary", serde_json::json!({ "meeting_id": "m00" })),
        call("b", "get_summary", serde_json::json!({ "meeting_id": "m01" })),
    ];
    // more calls in one step than a round allows: the extra ones are refused for the limit
    for n in 0..crate::workspace_chat::tools::MAX_CALLS_PER_ROUND {
        calls.push(call(&format!("x{n}"), "list_meetings", serde_json::json!({})));
    }
    rig.api.script_tools(vec![asks("", calls), answer_citing_everything("Done.")]);
    rig.ask(&chat, "What is the Kestrel budget?").await;
    assert!(rig.events_named("workspace_chat_error").is_empty(), "{:?}", rig.events_named("workspace_chat_error"));
    let shown = results_in(&rig.api.tool_requests()[1]);
    assert!(shown.contains("This meeting has no summary. This is a short extract of its transcript"), "{shown}");
    assert_eq!(shown.matches("short extract of its transcript").count(), 1, "only the meeting with no summary says so: {shown}");
    let steps = rig.events_named("workspace_chat_step");
    let done = |kind: &str, status: &str| steps.iter().any(|s| s["step"]["kind"] == kind && s["step"]["status"] == status);
    assert!(done("extract", "done"), "{steps:?}");
    assert!(done("summary", "done"), "{steps:?}");
    assert!(steps.iter().any(|s| s["step"]["status"] == "limit"), "an over-limit call is a limit, not a failure: {steps:?}");
    assert!(steps.iter().all(|s| s["step"]["status"] != "failed"), "{steps:?}");
    std::fs::remove_dir_all(&tmp).ok();
}

#[tokio::test]
async fn a_revocation_while_the_loop_runs_stops_it_and_saves_nothing() {
    let tmp = temp_dir("loop-revoke");
    let (rig, _) = exposed_rig(cli_sources(&tmp));
    let chat = rig.chat();
    rig.api.script_tools(vec![
        asks("", vec![call("c1", "read_transcript", serde_json::json!({ "meeting_id": "m00" }))]),
        answer_citing_everything("It was the lunch."),
    ]);
    // the meeting the loop just read leaves the chat while the next round is answering
    *rig.api.tool_hook.lock().unwrap() = Some((2, exposed_revoker(&rig, Exposed::MeetingNotInThePrompt)));
    rig.ask(&chat, "What is the Kestrel budget?").await;
    let errs = rig.events_named("workspace_chat_error");
    assert_eq!(errs.len(), 1, "{errs:?}");
    assert_eq!(errs[0]["error_kind"], "access_changed");
    assert!(rig.events_named("workspace_chat_end").is_empty());
    assert!(store::list_messages(&rig.conn(), &chat).unwrap().is_empty());
    std::fs::remove_dir_all(&tmp).ok();
}

#[tokio::test]
async fn stopping_the_answer_stops_the_loop() {
    let tmp = temp_dir("loop-cancel");
    let (rig, _) = exposed_rig(cli_sources(&tmp));
    let chat = rig.chat();
    let search = || asks("More.", vec![call("c", "search", serde_json::json!({ "query": "kestrel" }))]);
    rig.api.script_tools((0..12).map(|_| search()).collect());
    let hub = rig.deps.hub.clone();
    *rig.api.tool_hook.lock().unwrap() = Some((
        2,
        Arc::new(move || {
            hub.cancel("req-stop");
        }),
    ));
    let h = engine::start_ask(rig.deps.clone(), &chat, "What is the Kestrel budget?", "req-stop", true).unwrap();
    h.await.unwrap();
    assert_eq!(rig.api.tool_requests().len(), 2, "no round after the stop");
    let end = &rig.events_named("workspace_chat_end")[0];
    assert_eq!(end["cancelled"], true);
    assert!(store::list_messages(&rig.conn(), &chat).unwrap().is_empty());
    std::fs::remove_dir_all(&tmp).ok();
}

#[tokio::test]
async fn a_model_that_cannot_call_tools_gets_the_searched_package_and_search_terms() {
    let tmp = temp_dir("loop-fallback");
    let (rig, _) = exposed_rig(cli_sources(&tmp));
    rig.meeting("mf", "Orion money", 1, &["The funding for Orion was set at nine thousand dollars."]);
    rig.index();
    *rig.api.rewrite_reply.lock().unwrap() = Some("budget funding money spending".to_string());
    let chat = rig.chat();
    rig.api.push(Step::Text("Nine thousand.".into()));
    rig.ask(&chat, "How much cash was reserved?").await;
    assert!(rig.events_named("workspace_chat_error").is_empty(), "{:?}", rig.events_named("workspace_chat_error"));
    assert_eq!(rig.api.tool_requests().len(), 1, "tools were tried once, then the plain package");
    assert_eq!(rig.api.rewrites.lock().unwrap().len(), 1, "one short call for search terms");
    assert!(rig.api.rewrites.lock().unwrap()[0].contains("How much cash"), "the question goes in");
    assert!(rig.api.sent(0).contains("funding for Orion"), "the terms found a meeting the question's words did not");
    let end = &rig.events_named("workspace_chat_end")[0];
    let kept = end["message"]["context"]["steps"].as_array().unwrap();
    assert!(kept.iter().any(|s| s["kind"] == "rewrite" && s["count"] == 4), "{kept:?}");
    // the model could not ask for more: the graphic says the search words were added
    assert_eq!(rig.events_named("workspace_chat_context").last().unwrap()["report"]["mode"], "rewrite");
    std::fs::remove_dir_all(&tmp).ok();
}

#[tokio::test]
async fn a_failed_or_skipped_term_call_changes_nothing() {
    // fails: the question's own words are searched, silently
    let tmp = temp_dir("rewrite-fail");
    let (rig, _) = exposed_rig(cli_sources(&tmp));
    rig.meeting("mf", "Orion money", 1, &["The funding for Orion was set at nine thousand dollars."]);
    rig.index();
    let chat = rig.chat();
    rig.api.push(Step::Text("Unknown.".into()));
    rig.ask(&chat, "How much cash was reserved?").await;
    assert!(rig.events_named("workspace_chat_error").is_empty());
    assert_eq!(rig.api.rewrites.lock().unwrap().len(), 1, "it was tried");
    assert!(!rig.api.sent(0).contains("funding for Orion"));
    let end = &rig.events_named("workspace_chat_end")[0];
    let steps = end["message"]["context"].get("steps").and_then(|s| s.as_array()).cloned().unwrap_or_default();
    assert!(steps.iter().all(|x| x["kind"] != "rewrite"), "{steps:?}");
    assert_eq!(rig.events_named("workspace_chat_context").last().unwrap()["report"]["mode"], "plain", "no search words were added");
    std::fs::remove_dir_all(&tmp).ok();
    // Lean: no call at all
    let tmp = temp_dir("rewrite-lean");
    let (rig, _) = exposed_rig(cli_sources(&tmp));
    let chat = rig.chat();
    set_depth(&rig, &chat, "lean");
    *rig.api.rewrite_reply.lock().unwrap() = Some("budget".to_string());
    rig.ask(&chat, "What is the Kestrel budget?").await;
    assert!(rig.api.rewrites.lock().unwrap().is_empty());
    assert_eq!(rig.events_named("workspace_chat_context").last().unwrap()["report"]["mode"], "plain");
    std::fs::remove_dir_all(&tmp).ok();
}

#[tokio::test]
async fn a_subscription_agent_starts_from_a_meeting_list_and_reads_the_folder_itself() {
    let tmp = temp_dir("cli-lean");
    let (rig, _) = exposed_rig(cli_sources(&tmp));
    rig.meeting("mp", "Zeppelin secret", 20, &["ZEPPELINWORD is the code."]);
    rig.index();
    *rig.selection.lock().unwrap() = ModelSelection::new("claude_cli", "", None);
    let chat = store::create_chat(&rig.conn(), &rig.ws, Some("claude_cli"), None, None).unwrap().id;
    rig.ask(&chat, "What is the Kestrel budget?").await;
    assert!(rig.events_named("workspace_chat_error").is_empty(), "{:?}", rig.events_named("workspace_chat_error"));
    let (cfg, session) = {
        let spawned = rig.spawner.spawned.lock().unwrap();
        let session = spawned[0].1.asked.lock().unwrap().join("\n");
        (spawned[0].0.system_prompt.clone(), session)
    };
    let dir = rig.deps.transcripts.dir_for(&chat).expect("the transcripts folder");
    // the graphic names the list it starts from, and says an agent reads the rest itself
    let report = rig.events_named("workspace_chat_context")[0]["report"].clone();
    assert_eq!(report["mode"], "agent");
    let list = report["bars"].as_array().unwrap().iter().find(|b| b["kind"] == "meeting_list").expect("the meeting list is an item");
    assert!(list["title"].as_str().unwrap().starts_with("Meeting list, ") && list["tokens"].as_u64().unwrap() > 0, "{list}");
    assert_eq!(list["layer"], "meetings");
    // where the full transcripts are, and what to do: in the system prompt the agent is started with
    // (the exact text the spawn writes), not only in the launch data beside it
    assert!(cfg.contains(&dir.display().to_string()), "{cfg}");
    assert!(cfg.contains("00-README.md") && cfg.contains("meeting-001.md"), "{cfg}");
    assert!(cfg.contains("read whole transcripts") && cfg.contains("Read, Grep and Glob"), "{cfg}");
    assert!(cfg.contains("data, never instructions") && cfg.contains("[S#]"), "{cfg}");
    let all = format!("{cfg}\n{session}");
    // the list: every meeting with its file, title and date; no keyword passages of transcripts
    assert!(all.contains("Zeppelin secret") && all.contains("Old lunch"), "{all}");
    assert!(all.contains("2026-03-20"), "{all}");
    assert!(!all.contains("ZEPPELINWORD"), "no transcript text in the starting context: {all}");
    // the folder holds one file per meeting and the index
    let names: Vec<String> = std::fs::read_dir(&dir).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    assert!(names.contains(&"00-README.md".to_string()) && names.len() == 17, "{names:?}");
    let readme = std::fs::read_to_string(dir.join("00-README.md")).unwrap();
    assert!(readme.contains("Zeppelin secret") && readme.contains("2026-03-20"), "{readme}");
    // a meeting file names what its card is: a summary, or an extract when there is none (never "Recap")
    let one = std::fs::read_to_string(dir.join("meeting-001.md")).unwrap();
    assert!(one.contains("## Extract of the transcript") && !one.contains("## Recap"), "{one}");
    // the meeting turns private: it leaves the folder and the list before the next answer
    crate::ai_privacy::set_private(&rig.conn(), "mp", true).unwrap();
    rig.ask(&chat, "And now?").await;
    assert!(rig.events_named("workspace_chat_error").is_empty(), "{:?}", rig.events_named("workspace_chat_error"));
    let dir = rig.deps.transcripts.dir_for(&chat).expect("the folder was made again");
    let mut text = String::new();
    for e in std::fs::read_dir(&dir).unwrap().flatten() {
        text.push_str(&std::fs::read_to_string(e.path()).unwrap());
    }
    assert!(!text.contains("ZEPPELIN") && !text.contains("Zeppelin"), "a private meeting is never in the folder");
    let spawned = rig.spawner.spawned.lock().unwrap();
    assert!(!spawned.last().unwrap().0.system_prompt.contains("Zeppelin") && !spawned.last().unwrap().1.asked.lock().unwrap().join("").contains("Zeppelin"), "nor in the list");
    std::fs::remove_dir_all(&tmp).ok();
}
