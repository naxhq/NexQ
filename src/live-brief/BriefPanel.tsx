import { useEffect, useState } from "react";
import { MoreHorizontal, Play, RefreshCw } from "lucide-react";
import { Dialog, Menu, Tooltip, type MenuItemSpec, Button } from "../ui";
import { useT } from "../i18n";
import { codedField } from "../lib/codedText";
import { useMeetingStore } from "../stores/meetingStore";
import { useConfigStore } from "../stores/configStore";
import { sheetTimeMs, useLiveBriefStore } from "../stores/liveBriefStore";
import { formatTokens } from "../live-notes/NotesSettingsForm";
import { Age } from "./Age";
import { MovedOnlineLine } from "../live-notes/MovedOnline";
import { can, inFlight, modelLine } from "../live-notes/runState";
import { describeModel } from "../models/ModelField";
import { useAutomaticModel } from "../models/useAutomaticModel";
import { Countdown, RunStatusHeader } from "../live-notes/RunStatusHeader";
import { runWords, type RunStatusName } from "../live-notes/runState";
import { BriefSettingsForm } from "./BriefSettingsForm";
import { CutText, FactList } from "./BriefFacts";
import "../live-notes/liveNotes.css";
import "./liveBrief.css";

/** A sheet older than this is no longer handed to live answers (spec 6b). */
export const ANSWER_FRESH_MS = 4 * 60_000;

/** How long "finding" shows after a topic change before the panel says nothing has come yet and offers Refresh. */
export const FINDING_LIMIT_MS = 60_000;

export function briefStatusWords(status: string | undefined, enabled: boolean): string {
  return runWords("brief", status as RunStatusName | undefined, enabled).word;
}

/** The brief panel of the meeting window. Takes no props. */
export function BriefPanel() {
  const t = useT("liveBrief");
  const meetingId = useMeetingStore((s) => s.activeMeeting?.id ?? "");
  const workspaceId = useMeetingStore((s) => s.activeMeeting?.workspace_id ?? undefined);
  const store = useLiveBriefStore;
  const sheet = store((s) => s.sheet);
  const hidden = store((s) => s.hidden);
  const hiddenSince = store((s) => s.hiddenSince);
  const run = store((s) => s.run);
  const settings = store((s) => s.settings);
  const error = store((s) => s.error);
  const notice = store((s) => s.notice);
  const workspaceEnabled = store((st) => st.workspaceEnabled);
  const deadline = store((st) => st.deadline);
  const automatic = useAutomaticModel(store((st) => st.settings?.provider ?? null)).model;
  const stealthMode = useConfigStore((st) => st.stealthMode);
  const inMeeting = useMeetingStore((st) => !!st.activeMeeting);
  // Under stealth during a meeting the main window is never shown from here.
  const stealth = stealthMode && inMeeting;
  const [dialog, setDialog] = useState(false);

  // The old sheet is hidden and no new one has come: after a minute it says so, with Refresh, rather than
  // saying "finding" for as long as nobody speaks.
  const finding = (workspaceEnabled ?? false) && !sheet && hidden;
  const [foundNothingYet, setFoundNothingYet] = useState(false);
  useEffect(() => {
    setFoundNothingYet(false);
    if (!finding) return;
    const left = Math.max(0, FINDING_LIMIT_MS - (hiddenSince ? Date.now() - hiddenSince : 0));
    const timer = setTimeout(() => setFoundNothingYet(true), left);
    return () => clearTimeout(timer);
  }, [finding, hiddenSince]);

  useEffect(() => {
    if (!meetingId) return;
    let off: (() => void) | null = null;
    let gone = false;
    void store
      .getState()
      .attach(meetingId, workspaceId ?? null)
      .then((u) => {
        if (gone) u();
        else off = u;
      });
    return () => {
      gone = true;
      off?.();
    };
  }, [meetingId, workspaceId, store]);

  useEffect(() => {
    let off: (() => void) | null = null;
    let gone = false;
    void store
      .getState()
      .watchSettings()
      .then((u) => (gone ? u() : (off = u)))
      .catch(() => {});
    return () => {
      gone = true;
      off?.();
    };
  }, [store]);

  if (!meetingId) {
    return <div className="rs-root"><p className="rs-empty text-muted-foreground">{t("emptyBeforeMeeting")}</p></div>;
  }

  const enabled = workspaceEnabled ?? false;
  const busy = inFlight(run);
  const paused = run?.status === "paused" || can(run, "resume");
  const capped = run?.status === "capped" || (can(run, "keep_going") && run?.status !== "off");
  const failed = !capped && (run?.status === "error" || (run?.status === "paused" && !!run.reason));
  const waiting = run?.status === "waiting" || run?.status === "on";
  const at = sheet ? sheetTimeMs(sheet) : 0;
  const stale = sheet ? Date.now() - at > ANSWER_FRESH_MS : false;

  const menu: MenuItemSpec[] = [
    ...(enabled && can(run, "pause") ? [{ id: "pause", label: t("menu.pause"), onSelect: () => void store.getState().pause() }] : []),
    { id: "settings", label: t("menu.settings"), onSelect: () => setDialog(true) },
    { id: "off", label: t("menu.off"), danger: true, separatorBefore: true, disabled: !enabled, onSelect: () => void store.getState().turnOff() },
  ];

  return (
    <div className="rs-root" data-testid="brief-panel">
      <RunStatusHeader title={t("title")} word={briefStatusWords(run?.status, enabled)} note={deadline && waiting && !paused ? <Countdown deadline={deadline} /> : undefined}>
        {enabled && (can(run, "update") || busy) && (
          <Tooltip content={t("help.refresh")}>
            <button type="button" className="rs-tool rs-tool-solid" disabled={busy} onClick={() => void store.getState().refresh()}>
              <RefreshCw className="h-3 w-3" aria-hidden />
              {t("actions.refresh")}
            </button>
          </Tooltip>
        )}
        {enabled && can(run, "resume") && (
          <Tooltip content={t("help.resume")}>
            <button type="button" className="rs-tool rs-tool-solid" aria-label={t("actions.resumeLabel")} onClick={() => void store.getState().resume()}>
              <Play className="h-3 w-3" aria-hidden />
              {t("actions.resume")}
            </button>
          </Tooltip>
        )}
        {enabled && can(run, "start") && (
          <Tooltip content={t("help.startAgain")}>
            <button type="button" className="rs-tool rs-tool-solid" onClick={() => void store.getState().start()}>
              <Play className="h-3 w-3" aria-hidden />
              <span aria-hidden>{t("actions.startAgain")}</span>
              <span className="rs-sr">{t("actions.startAgainSr")}</span>
            </button>
          </Tooltip>
        )}
        <Menu
          items={menu}
          label={t("menu.label")}
          align="end"
          renderTrigger={(props) => (
            <Tooltip content={t("help.briefOptions")}>
              <button {...props} type="button" className="rs-tool h-[1.625rem] w-[1.625rem] justify-center px-0" aria-label={t("menu.label")}>
                <MoreHorizontal className="h-3.5 w-3.5" aria-hidden />
              </button>
            </Tooltip>
          )}
        />
      </RunStatusHeader>

      <MovedOnlineLine moved={run?.moved_online} what="The brief" onDismiss={() => void store.getState().dismissMoved(meetingId)} />

      {capped && (
        <div className="rs-notice" role="group" aria-labelledby="lb-cap-title">
          <div id="lb-cap-title" className="rs-notice-title">{t("capped.title")}</div>
          <p>{t("capped.body", { used: formatTokens(run?.tokens_used ?? 0), more: formatTokens(run?.cap || settings?.cap || 0) })}</p>
          <div className="rs-notice-actions">
            {can(run, "keep_going") && (
              <Tooltip content={t("help.keepGoing")}>
                <Button variant="primary" size="sm" onClick={() => void store.getState().keepGoing()}>{t("actions.keepGoing")}</Button>
              </Tooltip>
            )}
            <Tooltip content={t("help.stop")}>
              <Button size="sm" onClick={() => void store.getState().pause()}>{t("actions.stop")}</Button>
            </Tooltip>
          </div>
        </div>
      )}
      {failed && !capped && (
        <div className="rs-notice" role="alert">
          <div className="rs-notice-title">{run?.status === "error" ? t("failed.stopped") : t("failed.paused")}</div>
          <p>{codedField(run, "reason") || t("failed.noAnswer")}</p>
          <div className="rs-notice-actions">
            <Tooltip content={t("help.changeModel")}>
              <button type="button" className="rs-tool rs-tool-solid" onClick={() => setDialog(true)}>{t("actions.changeModel")}</button>
            </Tooltip>
            {can(run, "try_again") && (
              <Tooltip content={t("help.tryAgain")}>
                <button type="button" className="rs-tool" onClick={() => void store.getState().tryAgain()}>{t("actions.tryAgain")}</button>
              </Tooltip>
            )}
          </div>
        </div>
      )}
      {notice && (
        <div className="rs-notice" role="status">
          <div className="rs-notice-title">{t("notice.title")}</div>
          <p>{notice}</p>
          <div className="rs-notice-actions">
            <Tooltip content={t("help.dismiss")}>
              <button type="button" className="rs-tool" onClick={() => store.getState().clearError()}>{t("actions.dismiss")}</button>
            </Tooltip>
          </div>
        </div>
      )}
      {error && (
        <div className="rs-notice" role="alert">
          <div className="rs-notice-title">{t("error.title")}</div>
          <p>{error}</p>
          <div className="rs-notice-actions">
            <Tooltip content={t("help.dismiss")}>
              <button type="button" className="rs-tool" onClick={() => store.getState().clearError()}>{t("actions.dismiss")}</button>
            </Tooltip>
          </div>
        </div>
      )}

      <div className="rs-scroll" role="region" aria-label={t("title")}>
        {!enabled ? (
          <div className="rs-empty">
            <h3>{t("title")}</h3>
            <p>{t("intro.body")}</p>
            <p data-testid="brief-model-line">{modelLine({ provider: settings?.provider ?? null, label: describeModel({ provider: settings?.provider ?? null, model: settings?.model ?? null, effort: null }) }, automatic)}</p>
            <Tooltip content={t("help.turnOn")}>
              <Button variant="primary" onClick={() => void store.getState().turnOn()} className="mt-3">
                {t("actions.turnOn")}
              </Button>
            </Tooltip>
          </div>
        ) : !sheet && hidden && foundNothingYet && !busy ? (
          <div className="rs-empty" role="status" data-testid="brief-finding-late">
            <h3>{t("sheet.findingLate")}</h3>
            <p>{t("sheet.findingLateBody")}</p>
            {codedField(run, "reason") && <p>{codedField(run, "reason")}</p>}
            {can(run, "update") && (
              <Tooltip content={t("help.refresh")}>
                <Button variant="primary" size="sm" className="mt-3" onClick={() => void store.getState().refresh()}>
                  {t("actions.refresh")}
                </Button>
              </Tooltip>
            )}
          </div>
        ) : !sheet ? (
          <div className="rs-empty" role="status">
            <h3>{hidden ? t("sheet.finding") : t("sheet.listening")}</h3>
            <p>{hidden ? t("sheet.hidden") : t("sheet.first")}</p>
          </div>
        ) : (
          <div className="lb-sheet">
            <section className="lb-now" aria-labelledby="lb-now-title">
              <div className="lb-now-head">
                <span className="lb-eyebrow">{t("sheet.now")}</span>
                <Tooltip content={t("help.age")}>
                  <span className="lb-age-wrap" tabIndex={0}>
                    <Age at={at} />
                  </span>
                </Tooltip>
              </div>
              {sheet.now && <h3 id="lb-now-title" className="lb-now-text"><CutText text={sheet.now} /></h3>}
            </section>
            {stale && (
              <div className="lb-stale" role="status">
                <span>{t("sheet.stale")}</span>
                {enabled && (can(run, "update") || busy) && (
                  <Tooltip content={t("help.refresh")}>
                    <Button variant="primary" size="sm" disabled={busy} onClick={() => void store.getState().refresh()}>
                      {t("actions.refresh")}
                    </Button>
                  </Tooltip>
                )}
              </div>
            )}
            <div className="lb-section">
              <h4>{t("sheet.factsHeading")}</h4>
              <span className="lb-count" aria-hidden>{sheet.facts.length}</span>
            </div>
            {sheet.facts.length === 0 ? (
              <p className="lb-nofacts">{t("sheet.noFacts")}</p>
            ) : (
              <FactList facts={sheet.facts} stealth={stealth} />
            )}
            {sheet.earlier.length > 0 && (
              <details className="lb-earlier">
                <Tooltip content={t("help.earlier")}>
                  <summary>{t("sheet.earlier", { n: sheet.earlier.length })}</summary>
                </Tooltip>
                <ul>
                  {sheet.earlier.map((e, i) => (
                    <li key={i}><CutText text={e} /></li>
                  ))}
                </ul>
              </details>
            )}
            {!stale && sheet.facts.length > 0 && <p className="lb-uses">{t("sheet.fresh")}</p>}
          </div>
        )}
      </div>

      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title={t("dialog.title")}
        footer={
          <Tooltip content={t("help.done")}>
            <Button variant="primary" onClick={() => setDialog(false)}>{t("actions.done")}</Button>
          </Tooltip>
        }
      >
        {settings && <BriefSettingsForm settings={settings} onChange={(p) => void store.getState().patchSettings(p)} />}
      </Dialog>
    </div>
  );
}
