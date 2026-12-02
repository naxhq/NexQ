import type { AIScenario, AppPolicy, MeetingDetectionConfig } from "./types";

/**
 * The call apps meeting detection knows, in the order Settings lists them
 * (mirrors `RULES` in src-tauri/src/meeting_detect/rules.rs). Meeting apps are
 * asked about by default; chat apps, where a call is a side feature, are left alone.
 */
export const MEETING_APPS: ReadonlyArray<{ id: string; label: string; kind: "meeting" | "chat" }> = [
  { id: "zoom", label: "Zoom", kind: "meeting" },
  { id: "teams", label: "Microsoft Teams", kind: "meeting" },
  { id: "google_meet", label: "Google Meet", kind: "meeting" },
  { id: "webex", label: "Webex", kind: "meeting" },
  { id: "goto", label: "GoTo", kind: "meeting" },
  { id: "ringcentral", label: "RingCentral", kind: "meeting" },
  { id: "whereby", label: "Whereby", kind: "meeting" },
  { id: "jitsi", label: "Jitsi", kind: "meeting" },
  { id: "gather", label: "Gather", kind: "chat" },
  { id: "element", label: "Element", kind: "chat" },
  { id: "slack", label: "Slack huddles", kind: "chat" },
  { id: "discord", label: "Discord", kind: "chat" },
  { id: "whatsapp", label: "WhatsApp", kind: "chat" },
];

export function defaultPolicy(kind: "meeting" | "chat"): AppPolicy {
  return kind === "meeting" ? "ask" : "off";
}

/** The apps of v3.1.0, which saved one boolean each. */
const LEGACY_FLAGS = ["zoom", "teams", "google_meet", "webex", "slack", "discord"] as const;

const isPolicy = (v: unknown): v is AppPolicy => v === "ask" || v === "auto" || v === "off";

export const DEFAULT_MEETING_DETECTION: MeetingDetectionConfig = {
  enabled: true,
  app_policies: Object.fromEntries(MEETING_APPS.map((a) => [a.id, defaultPolicy(a.kind)])),
  end_when_call_ends: true,
  auto_dismiss_secs: 60,
  default_scenario: "team_meeting" as AIScenario,
  check_interval_secs: 3,
};

/**
 * A saved detection setting with every field present. What an old version saved
 * keeps its meaning: a per-app `true` is "Ask", `false` is "Don't ask"; an app
 * that did not exist then follows its kind's default; anything missing or
 * unreadable falls back to the defaults.
 */
export function normalizeMeetingDetection(saved: unknown): MeetingDetectionConfig {
  const raw = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const explicit = (raw.app_policies && typeof raw.app_policies === "object" ? raw.app_policies : {}) as Record<string, unknown>;
  const app_policies: Record<string, AppPolicy> = {};
  for (const app of MEETING_APPS) {
    const chosen = explicit[app.id];
    const legacy = (LEGACY_FLAGS as readonly string[]).includes(app.id) ? raw[app.id] : undefined;
    app_policies[app.id] = isPolicy(chosen)
      ? chosen
      : typeof legacy === "boolean"
        ? legacy
          ? "ask"
          : "off"
        : defaultPolicy(app.kind);
  }
  const d = DEFAULT_MEETING_DETECTION;
  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : d.enabled,
    app_policies,
    end_when_call_ends: typeof raw.end_when_call_ends === "boolean" ? raw.end_when_call_ends : d.end_when_call_ends,
    auto_dismiss_secs: typeof raw.auto_dismiss_secs === "number" ? raw.auto_dismiss_secs : d.auto_dismiss_secs,
    default_scenario: typeof raw.default_scenario === "string" ? (raw.default_scenario as AIScenario) : d.default_scenario,
    check_interval_secs: typeof raw.check_interval_secs === "number" ? raw.check_interval_secs : d.check_interval_secs,
  };
}
