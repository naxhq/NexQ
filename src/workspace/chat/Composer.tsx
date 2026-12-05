import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Info, Square } from "lucide-react";
import { Segmented, Select, Button, Tooltip, buttonClasses } from "../../ui";
import i18n, { formatNumber, useT } from "../../i18n";
import { KeyActionTip } from "../../launcher/KeyActionTip";
import { formatTokens } from "../../voiceprint";
import { noticeCode } from "../../lib/codedText";
import { cliEffortLabel, cliModelLabel, isCliAgent } from "../../lib/cliAgents";
import type { ChatCapabilities, ContextDepth, WorkspaceChat } from "../../lib/types";
import type { ChatSession } from "../../stores/workspaceChatStore";
import { cn } from "../../lib/utils";
import { COLUMN } from "./column";
import { depthOptions, depthText } from "./depths";
import { CapabilityNotes } from "./CapabilityNotes";
import { ReportNotices, withoutSessionNote } from "./ReportNotices";
import { IndexingNote } from "../IndexingNote";
import { ModelPicker, PickerCaret } from "./ModelPicker";
import { OptionsMenu } from "./OptionsMenu";
import { ScopeControl } from "./ScopeControl";
import { CAPABILITY_TEXT, toolsOffText, capabilityOf, providerLabel, toolsOffInChat, type ModelChoice, type Selection } from "./models";
import { TruncatedText } from "../../ui/TruncatedText";

export { depthOptions } from "./depths";

const MAX_PX = 200;
/** The chat header's height, counted when the answers' share is reserved. */
const HEADER_PX = 48;
const ONE_ROW_PX = 24;
const TWO_ROWS_PX = 48;

export interface ComposerProps {
  workspaceId: string;
  chat: WorkspaceChat | null;
  session: ChatSession;
  draft: string;
  onDraft: (text: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  /** This chat is writing an answer. */
  writing: boolean;
  stopping: boolean;
  /** Another chat is writing and a meeting is running: one at a time. */
  waitingForOther: boolean;
  meetingActive: boolean;
  /** The workspace has folders or servers the answer could read. */
  hasLibrary: boolean;
  selection: Selection;
  onPickModel: (choice: ModelChoice) => void;
  onEffort: (effort: string) => void;
  onDepth: (depth: ContextDepth) => void;
  ensureChat: () => Promise<string | null>;
  onOpenSettings: () => void;
  autoFocusKey: string;
  /** A chat with messages: one quiet row, so the answers keep the room. */
  compact: boolean;
  /** The pane is short: notes shrink to one line. */
  short?: boolean;
  /** What the backend says this chat can do (null until it answers, or on an older backend). */
  capabilities?: ChatCapabilities | null;
  /** false when the pane is narrower than 620 px. */
  showEstimate: boolean;
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="ui-meta flex items-start gap-1.5 text-muted-foreground">
      <Info className="mt-[0.2em] h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** The depth a pointer or focus event is on (a radio of the Depth group), by its label. */
function depthOf(target: EventTarget): ContextDepth | null {
  const radio = target instanceof Element ? target.closest('[role="radio"]') : null;
  const label = radio?.textContent?.trim();
  return depthOptions().find((d) => d.label === label)?.value ?? null;
}

export function selectionText(sel: Selection): string {
  const base = providerLabel(sel.provider);
  const model = isCliAgent(sel.provider) ? cliModelLabel(sel.provider, sel.model) : sel.model || i18n.t("chat:composer.defaultModel");
  return `${base} ${model}`;
}

/**
 * The question box and what shapes the answer. Enter sends, Shift+Enter adds a line. At the
 * start it shows everything; in a chat with messages it is one row (model as quiet text,
 * depth, effort and meetings behind one button) that grows only while focused or filled.
 */
export function Composer(p: ComposerProps) {
  const t = useT("chat");
  const box = useRef<HTMLTextAreaElement | null>(null);
  const uid = useId();
  // The depth under the pointer or focus: its words replace the chosen depth's in the same fixed slot.
  const [peek, setPeek] = useState<ContextDepth | null>(null);
  const { selection, session, compact } = p;
  const depth = p.chat?.depth ?? "balanced";
  const report = session.preview;
  const cap = capabilityOf(selection.provider);
  const offTools = toolsOffInChat(selection.provider);
  const smallWindow = !!report && report.window > 0 && report.window < 8000;
  const caps = p.capabilities ?? null;
  const canSend = !p.writing && !p.waitingForOther && p.draft.trim().length > 0;
  // One line while empty (even focused); two or more once there is text.
  const open = p.draft.length > 0;

  // The box's own width: a height is only measured when the text has a real width to wrap in,
  // and again whenever that width changes (a docked panel opening, a window resize).
  const [boxSize, setBoxSize] = useState("");
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const pane = el.closest("[data-workspace-chat]");
    const bottom = el.closest("[data-chat-bottom]");
    const read = () =>
      setBoxSize(
        `${Math.round(el.getBoundingClientRect().width)}x${Math.round(pane?.getBoundingClientRect().height ?? 0)}x${Math.round(bottom?.getBoundingClientRect().height ?? 0)}`,
      );
    const ro = new ResizeObserver(read);
    ro.observe(el);
    if (pane) ro.observe(pane);
    if (bottom) ro.observe(bottom);
    return () => ro.disconnect();
  }, [compact]);

  // Grows to its text, then scrolls. In the compact row it stays one line until focused or filled.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const floor = compact ? (open ? TWO_ROWS_PX : ONE_ROW_PX) : TWO_ROWS_PX;
    // No width yet (hidden, or still laying out): keep to the floor and measure when it has one.
    if (typeof ResizeObserver !== "undefined" && el.getBoundingClientRect().width < 40) {
      el.style.height = `${floor}px`;
      el.style.overflowY = "hidden";
      return;
    }
    // A long draft never takes the room of the answers: they keep at least 35% of the pane (110 px where it fits),
    // so the box may only use what is left once the header, the Context row and the controls are counted.
    const paneH = el.closest("[data-workspace-chat]")?.getBoundingClientRect().height || window.innerHeight;
    el.style.height = `${floor}px`;
    const bottomH = el.closest("[data-chat-bottom]")?.getBoundingClientRect().height ?? floor + 110;
    const others = bottomH - floor;
    const answers = Math.min(Math.max(110, paneH * 0.35), paneH * 0.5);
    const max = Math.max(floor, Math.min(MAX_PX, Math.round(paneH - HEADER_PX - answers - others)));
    el.style.height = "auto";
    const h = Math.min(Math.max(el.scrollHeight, floor), max);
    el.style.height = `${h}px`;
    el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
  }, [p.draft, compact, open, boxSize]);

  // The composer is the focus: on a new chat, and when a chat opens.
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
  }, [p.autoFocusKey]);

  const send = () => {
    if (canSend) p.onSend(p.draft);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const estimateText = report
    ? t("composer.estimate", { used: formatTokens(report.used), budget: formatTokens(report.budget) })
    : session.previewing
      ? t("composer.estimating")
      : session.previewFailed
        ? t("composer.noEstimate")
        : "";

  // Narrow pane (under 620 px): the estimate steps aside.
  const estimate = p.showEstimate ? estimateText : "";

  const action = p.writing ? (
    <Tooltip content={<KeyActionTip name={t("composer.stop")} effect={t("help.stop")} />}>
      <Button onClick={p.onStop} disabled={p.stopping} className="shrink-0 gap-1.5">
        <Square className="h-3 w-3 fill-current" aria-hidden="true" />
        {p.stopping ? t("composer.stopping") : t("composer.stop")}
      </Button>
    </Tooltip>
  ) : (
    <Tooltip content={<KeyActionTip name={t("composer.ask")} shortcut="Enter" effect={t("help.ask")} />}>
      <Button variant="primary" onClick={send} disabled={!canSend} className="shrink-0">
        {t("composer.ask")}
      </Button>
    </Tooltip>
  );

  const textarea = (
    <>
      <label htmlFor={`${uid}-q`} className="sr-only">
        {t("composer.label")}
      </label>
      <textarea
        id={`${uid}-q`}
        ref={box}
        data-chat-composer
        rows={1}
        value={p.draft}
        onChange={(e) => {
          p.onDraft(e.target.value);
          if (!p.chat) void p.ensureChat();
        }}
        onKeyDown={onKeyDown}
        placeholder={compact ? t("composer.placeholderFollowUp") : t("composer.placeholder")}
        aria-describedby={`${uid}-hint`}
        className={cn(
          "ui-body block w-full min-w-0 resize-none bg-transparent text-foreground outline-none focus-visible:outline-none placeholder:text-muted-foreground/70",
          compact ? "px-2 pb-0.5 pt-1.5" : "px-3.5 pb-1 pt-3",
        )}
      />
      <p id={`${uid}-hint`} className="sr-only">
        {t("composer.hint")}
      </p>
    </>
  );

  const modelPicker = (
    <ModelPicker
      value={{ provider: selection.provider, model: selection.model }}
      label={t("composer.model")}
      onPick={p.onPickModel}
      onOpenSettings={p.onOpenSettings}
      disabled={p.writing}
      buttonClassName={cn(buttonClasses("ghost", "sm"), "ui-meta min-w-0 max-w-full px-2", !compact && "text-foreground/90")}
    >
      <TruncatedText text={selectionText(selection)} className="min-w-0" />
      {!compact && <TruncatedText text={CAPABILITY_TEXT[cap]} className="hidden min-w-0 font-normal text-muted-foreground sm:inline" />}
      <PickerCaret />
    </ModelPicker>
  );

  const notices = (
    <div className={cn("space-y-1", compact ? "pb-1.5" : "pb-2", p.short && "max-h-[1.35rem] overflow-hidden [&_p]:truncate")} data-composer-notes>
      {p.meetingActive && <Notice>{t("composer.meetingRunning")}</Notice>}
      {p.waitingForOther && !p.writing && <Notice>{t("composer.waitingForOther")}</Notice>}
      {caps && <CapabilityNotes caps={caps} />}
      {!caps && offTools && p.hasLibrary && (
        <Notice>
          {t("composer.noAskBeforeTool", { provider: providerLabel(selection.provider), tools: toolsOffText() })}
        </Notice>
      )}
      {!caps && cap === "passages" && p.hasLibrary && (
        <Notice>{t("composer.passagesOnly", { provider: providerLabel(selection.provider) })}</Notice>
      )}
      {!caps && cap === "ask" && p.hasLibrary && (
        <Notice>{t("composer.askMore", { provider: providerLabel(selection.provider) })}</Notice>
      )}
      <ReportNotices notices={withoutSessionNote(report?.notices)} className="space-y-0.5" />
      {!(report?.notices ?? []).some((n) => noticeCode(n) === "chat.noteStillIndexing" || (typeof n === "string" && /^still indexing/i.test(n))) && <IndexingNote workspaceId={p.workspaceId} />}
      {smallWindow && report && <Notice>{t("composer.smallWindow", { window: formatNumber(report.window) })}</Notice>}
    </div>
  );

  if (compact) {
    // The question has its own full-width line; the controls wrap under it and Ask never leaves the row.
    return (
      <div className={cn(COLUMN, "min-w-0")} data-composer="compact">
        {notices}
        <div className="min-w-0 overflow-hidden rounded-xl border border-input bg-popover focus-within:border-ring">
          {textarea}
          <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 px-2 pb-1.5 pt-1" data-composer-controls>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1 gap-y-1">
              <div className="flex min-w-0 max-w-full">{modelPicker}</div>
              <div className="flex min-w-0 max-w-full">
                <OptionsMenu
                  workspaceId={p.workspaceId}
                  chat={p.chat}
                  excluded={session.excluded}
                  selection={selection}
                  disabled={p.writing}
                  onDepth={p.onDepth}
                  onEffort={p.onEffort}
                  ensureChat={p.ensureChat}
                  budgets={report?.depth_budgets}
                />
              </div>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <TruncatedText text={estimate} className="ui-meta min-w-0 text-right tabular-nums text-muted-foreground" aria-live="polite" />
              {action}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn(COLUMN, "min-w-0")} data-composer="full">
      {notices}
      <div className="min-w-0 overflow-hidden rounded-xl border border-input bg-popover shadow-[0_1px_0_rgba(0,0,0,0.12)] focus-within:border-ring">
        {textarea}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 px-2 pb-2 pt-1">
          {modelPicker}
          {selection.efforts.length > 0 && selection.effort && (
            <span className="inline-flex items-center gap-1">
              <span className="ui-meta text-muted-foreground" aria-hidden="true">
                {t("composer.effortColon")}
              </span>
              <Select
                label={t("composer.effort")}
                value={selection.effort}
                onChange={p.onEffort}
                disabled={p.writing}
                options={selection.efforts.map((e) => ({ value: e, label: isCliAgent(selection.provider) ? cliEffortLabel(e) : e }))}
                className="ui-meta !h-7 !w-auto"
              />
            </span>
          )}
          <ScopeControl workspaceId={p.workspaceId} chat={p.chat} excluded={session.excluded} ensureChat={p.ensureChat} disabled={p.writing} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border/60 px-2 py-2">
          <div
            onFocus={(e) => setPeek(depthOf(e.target))}
            onBlur={() => setPeek(null)}
            onMouseOver={(e) => setPeek(depthOf(e.target))}
            onMouseLeave={() => setPeek(null)}
            className="shrink-0"
          >
            <Segmented label={t("composer.depth")} value={depth} onChange={p.onDepth} options={depthOptions().map((d) => ({ value: d.value, label: d.label, disabled: p.writing }))} />
          </div>
          <span className="ui-meta ml-auto min-w-[9rem] text-right tabular-nums text-muted-foreground" aria-live="polite">
            {estimate}
          </span>
          {action}
        </div>
        {/* Always there, always the same height: hovering or choosing only changes its words, never the layout. */}
        <TruncatedText as="p" text={t("composer.depthHint", { depth: depthOptions().find((d) => d.value === (peek ?? depth))?.label, text: depthText(peek ?? depth, report?.depth_budgets) })} lines={2} className="ui-meta h-[2.625rem] overflow-hidden border-t border-border/60 px-3 py-1 text-muted-foreground" data-depth-hint aria-live="polite" />
      </div>
    </div>
  );
}
