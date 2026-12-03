import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { anchorOf, placeBox } from "../ui/portal";
import { Clock3 } from "lucide-react";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { CHIP_BASE, CHIP_OFF, CHIP_OPEN } from "./chipStyles";
import {
  DEFAULT_CONTEXT_SCOPE,
  MAX_MINUTES,
  MIN_MINUTES,
  MINUTE_PRESETS,
  SCOPE_KINDS,
  clampMinutes,
  scopeChipLabel,
} from "../lib/contextScope";
import type { ContextScopeKind, ContextScopeSetting } from "../lib/types";
import { cliAgentName, isCliAgent } from "../lib/cliAgents";
import { Trans } from "react-i18next";
import { useT } from "../i18n";
import { Tooltip } from "../ui/Tooltip";
import { ActionTip } from "./ActionTip";

// Catalog keys (overlay:contextScope.*), translated where they are drawn.
const OPTION_HINT_KEY: Record<ContextScopeKind, string> = {
  default: "contextScope.hint.default",
  since_last_any: "contextScope.hint.since_last_any",
  since_last_same: "contextScope.hint.since_last_same",
  minutes: "",
  all: "contextScope.hint.all",
};

const POPOVER_WIDTH = 232;

/** Next/previous minute preset from `minutes` (custom values snap to the nearest step). */
function stepMinutes(minutes: number, dir: 1 | -1): number {
  const presets = [...MINUTE_PRESETS];
  if (dir === 1) return presets.find((p) => p > minutes) ?? presets[presets.length - 1];
  return [...presets].reverse().find((p) => p < minutes) ?? presets[0];
}

/**
 * Chip at the end of the overlay action row: which part of the meeting the
 * next actions focus on. Opens a small popover with the scopes, minute
 * presets (+ custom) and "Keep for next actions".
 */
export function ContextScopePicker() {
  const t = useT("overlay");
  const scope = useConfigStore((s) => s.contextScope ?? DEFAULT_CONTEXT_SCOPE);
  const sticky = useConfigStore((s) => s.contextScopeSticky ?? true);
  const setScope = useConfigStore((s) => s.setContextScope);
  const setSticky = useConfigStore((s) => s.setContextScopeSticky);
  const agentName = useConfigStore((s) => (isCliAgent(s.llmProvider) ? cliAgentName(s.llmProvider) : null));
  // A CLI agent ignores per-action windows: its session holds the whole meeting.
  const defaultHint = agentName ? t("contextScope.hint.defaultAgent", { agent: agentName }) : t(OPTION_HINT_KEY.default);
  const openActionSettings = () => {
    setOpen(false);
    useMeetingStore.getState().openSettings("ai_actions");
  };

  const [open, setOpen] = useState(false);
  const [focusIdx, setFocusIdx] = useState(0);
  const [customText, setCustomText] = useState("");
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight?: number }>({ top: 0, left: 0 });
  const chipRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const isCustomMinutes = !(MINUTE_PRESETS as readonly number[]).includes(scope.minutes);

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) chipRef.current?.focus();
  }, []);

  const openPicker = useCallback(() => {
    setFocusIdx(Math.max(0, SCOPE_KINDS.indexOf(scope.kind)));
    setCustomText(isCustomMinutes ? String(scope.minutes) : "");
    setOpen(true);
  }, [scope, isCustomMinutes]);

  // Anchor to the chip with the shared placement (flip, shift, max-height), inside the window.
  useLayoutEffect(() => {
    if (!open || !chipRef.current) return;
    const p = placeBox(anchorOf(chipRef.current), { width: POPOVER_WIDTH, height: popRef.current?.offsetHeight ?? 0 }, { align: "end" });
    setPos({ top: p.top, left: p.left, maxHeight: p.maxHeight });
  }, [open]);

  // Focus the selected option on open (and follow arrow-key focus).
  useEffect(() => {
    if (open) optionRefs.current[focusIdx]?.focus();
  }, [open, focusIdx]);

  // Click outside closes (without stealing focus back).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popRef.current?.contains(target) || chipRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, close]);

  const choose = useCallback(
    (next: ContextScopeSetting, keepOpen = false) => {
      setScope(next);
      if (!keepOpen) close();
    },
    [setScope, close],
  );

  const commitCustom = useCallback(() => {
    const n = Number(customText);
    if (!customText.trim() || !Number.isFinite(n)) return;
    choose({ kind: "minutes", minutes: clampMinutes(n) });
  }, [customText, choose]);

  // Keys inside the popover never reach the window-level action shortcuts.
  const onPopoverKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };

  const onOptionKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const kind = SCOPE_KINDS[idx];
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setFocusIdx((idx + 1) % SCOPE_KINDS.length);
        break;
      case "ArrowUp":
        e.preventDefault();
        setFocusIdx((idx - 1 + SCOPE_KINDS.length) % SCOPE_KINDS.length);
        break;
      case "Home":
        e.preventDefault();
        setFocusIdx(0);
        break;
      case "End":
        e.preventDefault();
        setFocusIdx(SCOPE_KINDS.length - 1);
        break;
      case "ArrowRight":
      case "ArrowLeft":
        if (kind === "minutes") {
          e.preventDefault();
          choose({ kind: "minutes", minutes: stepMinutes(scope.minutes, e.key === "ArrowRight" ? 1 : -1) }, true);
        }
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        choose({ kind, minutes: scope.minutes });
        break;
    }
  };

  const active = scope.kind !== "default";
  const chipLabel = scopeChipLabel(scope);
  const oneOff = active && !sticky;

  return (
    <>
      <Tooltip content={<ActionTip name={t("contextScope.dialog")} help={t("contextScope.help.chip")} />}>
      <button
        ref={chipRef}
        type="button"
        onClick={() => (open ? close() : openPicker())}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
            e.preventDefault();
            e.stopPropagation();
            if (!open) openPicker();
          }
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={oneOff ? t("contextScope.chipLabelOnce", { label: chipLabel }) : t("contextScope.chipLabel", { label: chipLabel })}
        data-chip=""
        className={`ml-auto shrink-0 ${CHIP_BASE} ${
          active
            ? "bg-primary/10 text-primary/90 ring-1 ring-inset ring-primary/20 hover:bg-primary/15"
            : open
              ? CHIP_OPEN
              : CHIP_OFF
        }`}
      >
        <Clock3 className="h-3 w-3" aria-hidden="true" />
        <span className="max-w-[7.5rem] truncate">{chipLabel}</span>
        {oneOff && <span className="text-primary/50" aria-hidden="true">{t("contextScope.once")}</span>}
      </button>
      </Tooltip>

      {open &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label={t("contextScope.dialog")}
            onKeyDown={onPopoverKeyDown}
            style={{ top: pos.top, left: pos.left, width: POPOVER_WIDTH, maxHeight: pos.maxHeight, overflowY: "auto" }}
            className="scope-pop-enter fixed z-50 rounded-xl border border-border/30 bg-popover p-1.5 shadow-2xl"
          >
            <p className="px-2 pb-1 pt-0.5 text-[0.6rem] font-medium uppercase tracking-widest text-muted-foreground/45">
              {t("contextScope.heading")}
            </p>
            <div role="radiogroup" aria-label={t("contextScope.dialog")} className="flex flex-col">
              {SCOPE_KINDS.map((kind, idx) => {
                const checked = scope.kind === kind;
                return (
                  <div key={kind}>
                    <button
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      tabIndex={idx === focusIdx ? 0 : -1}
                      onClick={() => choose({ kind, minutes: scope.minutes })}
                      onKeyDown={(e) => onOptionKeyDown(e, idx)}
                      onFocus={() => setFocusIdx(idx)}
                      className={`group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors duration-150 ${
                        checked ? "bg-primary/10" : "hover:bg-accent/40"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-3 w-3 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
                          checked ? "border-primary/70" : "border-muted-foreground/30"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full bg-primary transition-transform duration-200 ${
                            checked ? "scale-100" : "scale-0"
                          }`}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-xs ${checked ? "text-foreground" : "text-foreground/80"}`}>
                          {kind === "minutes" ? t("contextScope.option.minutes", { minutes: clampMinutes(scope.minutes) }) : t(`contextScope.option.${kind}`)}
                        </span>
                        {(kind === "default" ? defaultHint : OPTION_HINT_KEY[kind]) && (
                          <span className="block truncate text-meta text-muted-foreground/50">
                            {kind === "default" ? defaultHint : t(OPTION_HINT_KEY[kind])}
                          </span>
                        )}
                      </span>
                    </button>

                    {kind === "minutes" && (
                      <div className="flex items-center gap-1 pb-1 pl-7 pr-2" role="group" aria-label={t("contextScope.minutesGroup")}>
                        {MINUTE_PRESETS.map((m) => {
                          const on = scope.kind === "minutes" && scope.minutes === m;
                          return (
                            <button
                              key={m}
                              type="button"
                              tabIndex={-1}
                              onClick={() => choose({ kind: "minutes", minutes: m })}
                              aria-label={t("contextScope.lastMinutes", { minutes: m })}
                              aria-pressed={on}
                              className={`h-5 min-w-[1.5rem] rounded-md px-1 text-meta tabular-nums transition-colors duration-150 ${
                                on
                                  ? "bg-primary/15 text-primary"
                                  : "text-muted-foreground/60 hover:bg-accent/50 hover:text-foreground"
                              }`}
                            >
                              {m}
                            </button>
                          );
                        })}
                        <input
                          type="number"
                          inputMode="numeric"
                          min={MIN_MINUTES}
                          max={MAX_MINUTES}
                          value={customText}
                          placeholder="…"
                          onChange={(e) => setCustomText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commitCustom();
                            }
                          }}
                          aria-label={t("contextScope.customMinutes", { min: MIN_MINUTES, max: MAX_MINUTES })}
                          className={`h-5 w-9 rounded-md border bg-transparent px-1 text-center text-meta tabular-nums text-foreground/80 outline-none transition-colors duration-150 placeholder:text-muted-foreground/40 ui-focus [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none ${
                            scope.kind === "minutes" && isCustomMinutes ? "border-primary" : "border-input"
                          }`}
                        />
                        <span className="text-meta text-muted-foreground/40">{t("contextScope.min")}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <p className="px-2 pb-1 pt-1.5 text-meta leading-snug text-muted-foreground/55">
              {agentName ? (
                t("contextScope.agentNote", { agent: agentName })
              ) : (
                <Trans
                  i18nKey="contextScope.settingsNote"
                  ns="overlay"
                  components={{
                    s: (
                      <button
                        type="button"
                        onClick={openActionSettings}
                        className="cursor-pointer text-primary/80 underline-offset-2 hover:text-primary hover:underline"
                      />
                    ),
                  }}
                />
              )}
            </p>

            <div className="mt-1 flex items-center justify-between gap-2 border-t border-border/15 px-2 pb-0.5 pt-2">
              <span className="text-xs text-foreground/75">{t("contextScope.keep")}</span>
              <button
                type="button"
                role="switch"
                aria-checked={sticky}
                aria-label={t("contextScope.keep")}
                onClick={() => setSticky(!sticky)}
                className={`relative h-4 w-7 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ${
                  sticky ? "bg-primary/80" : "bg-muted"
                }`}
              >
                <span
                  className={`absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                    sticky ? "translate-x-3" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
