//! Join links in an event: which one is the call, and which app it is for.

use std::sync::OnceLock;

use regex::Regex;
use url::Url;

/// A link to join the call, and the call app it opens (ids as `CallApp::id`).
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct JoinLink {
    pub url: String,
    pub app: Option<String>,
}

/// The name of a call app id.
pub fn app_name(app: &str) -> Option<&'static str> {
    Some(match app {
        "zoom" => "Zoom",
        "teams" => "Microsoft Teams",
        "google_meet" => "Google Meet",
        "webex" => "Webex",
        "gotomeeting" => "GoTo",
        "whereby" => "Whereby",
        "jitsi" => "Jitsi",
        _ => return None,
    })
}

fn url_pattern() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"https?://[^\s<>"'\\^`{|}\[\]]+"#).expect("url pattern"))
}

/// The call app a link opens, from its host and path. `None` for any other link.
pub fn app_for_url(url: &str) -> Option<&'static str> {
    let parsed = Url::parse(url).ok()?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return None;
    }
    let host = parsed.host_str()?.to_ascii_lowercase();
    let path = parsed.path().to_ascii_lowercase();
    let on = |domain: &str| host == domain || host.ends_with(&format!(".{domain}"));
    if (on("zoom.us") || on("zoom.com") || on("zoomgov.com")) && ["/j/", "/my/", "/w/", "/s/", "/wc/"].iter().any(|p| path.starts_with(p)) {
        return Some("zoom");
    }
    if host == "meet.google.com" && path.len() > 1 && path != "/landing" {
        return Some("google_meet");
    }
    if host == "teams.microsoft.com" && (path.starts_with("/l/meetup-join") || path.starts_with("/meet/")) || host == "teams.live.com" && path.starts_with("/meet") {
        return Some("teams");
    }
    if on("webex.com") && ["/meet/", "/join/", "/wbxmjs/", "/webappng/", "/m/"].iter().any(|p| path.contains(p)) {
        return Some("webex");
    }
    if (on("gotomeeting.com") || on("goto.com")) && path.len() > 1 {
        return Some("gotomeeting");
    }
    if on("whereby.com") && path.len() > 1 {
        return Some("whereby");
    }
    if host == "meet.jit.si" && path.len() > 1 {
        return Some("jitsi");
    }
    None
}

/// Removes Outlook's link protection wrapper (`...safelinks.protection.outlook.com/?url=<real link>`).
fn unwrap_safelink(url: &str) -> String {
    if let Ok(parsed) = Url::parse(url) {
        if parsed.host_str().is_some_and(|h| h.to_ascii_lowercase().ends_with("safelinks.protection.outlook.com")) {
            if let Some((_, real)) = parsed.query_pairs().find(|(k, _)| k == "url") {
                return real.into_owned();
            }
        }
    }
    url.to_string()
}

fn clean(url: &str) -> String {
    unwrap_safelink(url.trim_end_matches(['.', ',', ';', ':', ')', '>', '!', '?']))
}

fn is_plain_https(url: &str) -> bool {
    Url::parse(url).is_ok_and(|u| u.scheme() == "https" && u.host_str().is_some() && u.username().is_empty() && u.password().is_none())
}

/// The link to join an event's call.
///
/// A link to a known call app wins wherever it is (a conferencing property of
/// the event, its location, its web page, its description). A plain link counts
/// only when the organizer put it where a call goes: the location or the web
/// page, never somewhere in the description, which is full of unrelated links.
pub fn find_join_link(explicit: &[String], location: Option<&str>, url: Option<&str>, description: Option<&str>) -> Option<JoinLink> {
    let mut texts: Vec<&str> = Vec::new();
    texts.extend(explicit.iter().map(String::as_str));
    texts.extend(location);
    texts.extend(url);
    texts.extend(description);

    let mut candidates: Vec<String> = Vec::new();
    for text in &texts {
        for m in url_pattern().find_iter(text) {
            candidates.push(clean(m.as_str()));
        }
    }
    for url in candidates.iter().filter(|u| is_plain_https(u)) {
        if let Some(app) = app_for_url(url) {
            return Some(JoinLink { url: url.clone(), app: Some(app.to_string()) });
        }
    }
    // an explicit conferencing property is a call link whatever it points at
    for text in explicit {
        if let Some(m) = url_pattern().find(text) {
            let url = clean(m.as_str());
            if is_plain_https(&url) {
                return Some(JoinLink { app: app_for_url(&url).map(str::to_string), url });
            }
        }
    }
    for text in location.into_iter().chain(url) {
        if let Some(m) = url_pattern().find(text) {
            let url = clean(m.as_str());
            if is_plain_https(&url) {
                return Some(JoinLink { url, app: None });
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn link(location: Option<&str>, url: Option<&str>, description: Option<&str>) -> Option<JoinLink> {
        find_join_link(&[], location, url, description)
    }

    #[test]
    fn known_apps_are_recognised_by_host_and_path() {
        let cases = [
            ("https://us02web.zoom.us/j/81234567890?pwd=abc", "zoom"),
            ("https://acme.zoom.us/my/jane", "zoom"),
            ("https://meet.google.com/abc-defg-hij", "google_meet"),
            ("https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc%40thread.v2/0?context=%7b%7d", "teams"),
            ("https://teams.live.com/meet/9876543210", "teams"),
            ("https://acme.webex.com/meet/jane", "webex"),
            ("https://meet.goto.com/123456789", "gotomeeting"),
            ("https://whereby.com/jane", "whereby"),
            ("https://meet.jit.si/StandupRoom", "jitsi"),
        ];
        for (url, app) in cases {
            assert_eq!(app_for_url(url), Some(app), "{url}");
        }
    }

    #[test]
    fn look_alike_hosts_and_non_call_pages_are_not_calls() {
        assert_eq!(app_for_url("https://zoom.us.evil.example/j/123"), None);
        assert_eq!(app_for_url("https://evilzoom.us/j/123"), None);
        assert_eq!(app_for_url("https://zoom.us/pricing"), None);
        assert_eq!(app_for_url("https://meet.google.com/landing"), None);
        assert_eq!(app_for_url("https://teams.microsoft.com/"), None);
        assert_eq!(app_for_url("ftp://zoom.us/j/1"), None);
        assert_eq!(app_for_url("not a url"), None);
    }

    #[test]
    fn a_known_link_in_the_description_is_found_with_text_around_it() {
        let description = "Agenda below.\n\nJoin Zoom Meeting\nhttps://acme.zoom.us/j/81234567890?pwd=XyZ.\n\nMeeting ID: 812 3456 7890";
        let found = link(None, None, Some(description)).unwrap();
        assert_eq!(found.url, "https://acme.zoom.us/j/81234567890?pwd=XyZ");
        assert_eq!(found.app.as_deref(), Some("zoom"));
    }

    #[test]
    fn a_known_link_beats_a_plain_one_and_the_location_beats_the_description() {
        let found = link(Some("https://rooms.example.com/standup"), None, Some("or https://meet.google.com/abc-defg-hij")).unwrap();
        assert_eq!(found.app.as_deref(), Some("google_meet"));
        let found = link(Some("https://rooms.example.com/standup"), None, Some("notes at https://docs.example.com/x")).unwrap();
        assert_eq!(found.url, "https://rooms.example.com/standup");
        assert_eq!(found.app, None);
    }

    #[test]
    fn a_plain_link_in_the_description_alone_is_not_a_call() {
        assert_eq!(link(None, None, Some("slides: https://docs.example.com/deck")), None);
        assert_eq!(link(Some("Room 4B"), None, None), None);
    }

    #[test]
    fn outlook_link_protection_is_removed() {
        let wrapped = "https://nam06.safelinks.protection.outlook.com/?url=https%3A%2F%2Fteams.microsoft.com%2Fl%2Fmeetup-join%2F19%253ameeting_x%2F0&data=05%7C01";
        let found = link(None, None, Some(&format!("Join: <{wrapped}>"))).unwrap();
        assert_eq!(found.app.as_deref(), Some("teams"));
        assert!(found.url.starts_with("https://teams.microsoft.com/l/meetup-join/"), "{}", found.url);
    }

    #[test]
    fn a_conferencing_property_is_a_call_link_even_for_an_unknown_host() {
        let found = find_join_link(&["https://conf.example.com/room/42".to_string()], None, None, None).unwrap();
        assert_eq!(found.url, "https://conf.example.com/room/42");
        assert_eq!(found.app, None);
    }

    #[test]
    fn only_plain_https_links_are_offered() {
        assert_eq!(link(Some("http://rooms.example.com/a"), None, None), None);
        assert_eq!(link(Some("https://user:pw@rooms.example.com/a"), None, None), None);
        assert_eq!(link(Some("javascript:alert(1)"), None, None), None);
    }
}
