import { describe, expect, it } from "vitest";
import { DEFAULT_MEETING_DETECTION, MEETING_APPS, normalizeMeetingDetection } from "./meetingApps";

/** What v3.1.0 saved under `meetingDetection`: a boolean per app, none of the newer keys. */
const V3_1_0 = {
  enabled: true,
  zoom: true,
  teams: false,
  google_meet: true,
  webex: true,
  slack: true,
  discord: false,
  auto_dismiss_secs: 30,
  default_scenario: "interview",
  check_interval_secs: 5,
};

describe("the app list", () => {
  it("is the one the backend's rules table has, in the same order", () => {
    // Mirrors the list asserted in meeting_detect/rules.rs.
    expect(MEETING_APPS.map((a) => a.id)).toEqual([
      "zoom", "teams", "google_meet", "webex", "goto", "ringcentral", "whereby", "jitsi",
      "gather", "element", "slack", "discord", "whatsapp",
    ]);
  });

  it("asks for meeting apps and leaves chat apps alone by default", () => {
    const p = DEFAULT_MEETING_DETECTION.app_policies;
    for (const id of ["zoom", "teams", "google_meet", "webex", "goto", "ringcentral", "whereby", "jitsi"]) expect(p[id]).toBe("ask");
    for (const id of ["slack", "discord", "whatsapp", "element", "gather"]) expect(p[id]).toBe("off");
    expect(DEFAULT_MEETING_DETECTION.end_when_call_ends).toBe(true);
  });
});

describe("normalizeMeetingDetection", () => {
  it("reads a v3.1.0 setting: true is Ask, false is Don't ask, and the rest is kept", () => {
    const c = normalizeMeetingDetection(V3_1_0);
    expect(c.app_policies).toMatchObject({ zoom: "ask", teams: "off", google_meet: "ask", webex: "ask", slack: "ask", discord: "off" });
    // Apps that did not exist yet follow their kind.
    expect(c.app_policies).toMatchObject({ goto: "ask", jitsi: "ask", whatsapp: "off", element: "off", gather: "off" });
    expect(c.end_when_call_ends).toBe(true);
    expect(c).toMatchObject({ enabled: true, auto_dismiss_secs: 30, default_scenario: "interview", check_interval_secs: 5 });
  });

  it("writes only the new shape back", () => {
    const c = normalizeMeetingDetection(V3_1_0) as unknown as Record<string, unknown>;
    for (const old of ["zoom", "teams", "google_meet", "webex", "slack", "discord"]) expect(c).not.toHaveProperty(old);
    expect(Object.keys(c.app_policies as object).sort()).toEqual(MEETING_APPS.map((a) => a.id).sort());
  });

  it("keeps a v3.1.0 detection that was off", () => {
    expect(normalizeMeetingDetection({ ...V3_1_0, enabled: false }).enabled).toBe(false);
  });

  it("is the defaults for nothing saved or something unreadable", () => {
    expect(normalizeMeetingDetection(undefined)).toEqual(DEFAULT_MEETING_DETECTION);
    expect(normalizeMeetingDetection(null)).toEqual(DEFAULT_MEETING_DETECTION);
    expect(normalizeMeetingDetection("zoom")).toEqual(DEFAULT_MEETING_DETECTION);
    expect(normalizeMeetingDetection({})).toEqual(DEFAULT_MEETING_DETECTION);
  });

  it("keeps the new shape, which beats an old boolean, and drops values it cannot read", () => {
    const c = normalizeMeetingDetection({
      zoom: false,
      app_policies: { zoom: "auto", teams: "sometimes", slack: 3, webex: "off" },
      end_when_call_ends: false,
    });
    expect(c.app_policies).toMatchObject({ zoom: "auto", teams: "ask", slack: "off", webex: "off" });
    expect(c.end_when_call_ends).toBe(false);
  });

  it("round-trips: saving and reading again changes nothing", () => {
    const once = normalizeMeetingDetection(V3_1_0);
    expect(normalizeMeetingDetection(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });
});
