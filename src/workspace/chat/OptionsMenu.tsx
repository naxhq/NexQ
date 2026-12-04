import { useCallback, useRef, useState } from "react";
import { Portal, anchorOf, placeBox, useDismiss, useMeasured, type Anchor } from "../../ui/portal";
import { Segmented, Tooltip } from "../../ui";
import { useT } from "../../i18n";
import { cliEffortLabel, isCliAgent } from "../../lib/cliAgents";
import type { ContextDepth, DepthBudgets, WorkspaceChat } from "../../lib/types";
import { depthOptions, depthText } from "./depths";
import { PickerCaret } from "./ModelPicker";
import { ScopeBody, scopeSummary } from "./ScopeControl";
import type { Selection } from "./models";
import { KeyActionTip } from "../../launcher/KeyActionTip";
import { TruncatedText } from "../../ui/TruncatedText";

/**
 * Depth, effort and which meetings, behind one quiet button, for the compact composer.
 * The button says what is set ("Balanced, All meetings"); the popover explains each choice.
 */
export function OptionsMenu({
  workspaceId,
  chat,
  excluded,
  selection,
  disabled,
  onDepth,
  onEffort,
  ensureChat,
  budgets,
}: {
  workspaceId: string;
  chat: WorkspaceChat | null;
  excluded: string[];
  selection: Selection;
  disabled?: boolean;
  onDepth: (d: ContextDepth) => void;
  onEffort: (e: string) => void;
  ensureChat: () => Promise<string | null>;
  /** The budget of each depth for this chat's model (from the latest estimate). */
  budgets?: DepthBudgets | null;
}) {
  const t = useT("chat");
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const { setEl, size } = useMeasured<HTMLDivElement>(open ? excluded.length : null);
  const depth = chat?.depth ?? "balanced";
  const depths = depthOptions();
  const info = depths.find((d) => d.value === depth) ?? depths[1];
  const close = useCallback((restore: boolean) => {
    setOpen(false);
    if (restore) trigger.current?.focus();
  }, []);
  useDismiss(open, [box, trigger], () => close(false));
  const pos = anchor ? placeBox(anchor, size, { align: "end", gap: 6, prefer: "above" }) : null;
  const summary = t("options.summary", { depth: info.label, scope: scopeSummary(chat ? chat.include_meetings : true, excluded.length) });

  return (
    <>
      <Tooltip content={<KeyActionTip name={t("options.name")} effect={t("help.options")} />} disabled={open}>
        <button
          ref={trigger}
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={t("options.triggerLabel", { summary })}
          onClick={() => {
            if (open) return close(false);
            if (trigger.current) setAnchor(anchorOf(trigger.current));
            setOpen(true);
            void ensureChat();
          }}
          className="ui-meta inline-flex h-7 min-w-0 max-w-full items-center gap-1.5 whitespace-nowrap rounded-md px-2 font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground ui-focus ui-r-md disabled:opacity-50"
        >
          <TruncatedText text={summary} className="min-w-0" />
          <PickerCaret />
        </button>
      </Tooltip>
      {open && pos && (
        <Portal>
          <div
            ref={(el) => {
              box.current = el;
              setEl(el);
            }}
            role="dialog"
            aria-label={t("options.name")}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                close(true);
              }
            }}
            style={{ position: "fixed", left: pos.left, top: pos.top, zIndex: 60, width: "min(24rem, calc(100vw - 16px))" }}
            className="ui-pop-in flex max-h-[min(34rem,80vh)] flex-col overflow-y-auto rounded-xl border border-border bg-popover text-popover-foreground shadow-[0_12px_32px_-12px_rgba(0,0,0,0.55)]"
          >
            <div className="space-y-2 border-b border-border px-3.5 py-3">
              <p className="ui-section text-foreground">{t("options.howMuch")}</p>
              <Segmented label={t("composer.depth")} value={depth} onChange={onDepth} options={depths.map((d) => ({ value: d.value, label: d.label }))} />
              <p className="ui-meta text-muted-foreground" aria-live="polite">
                {depthText(depth, budgets)}
              </p>
              {selection.efforts.length > 0 && selection.effort && (
                <div className="space-y-1.5 pt-1">
                  <p className="ui-section text-foreground">{t("composer.effort")}</p>
                  <Segmented
                    label={t("composer.effort")}
                    value={selection.effort}
                    onChange={onEffort}
                    options={selection.efforts.map((e) => ({ value: e, label: isCliAgent(selection.provider) ? cliEffortLabel(e) : e }))}
                  />
                </div>
              )}
            </div>
            <ScopeBody workspaceId={workspaceId} chat={chat} excluded={excluded} ensureChat={ensureChat} autoFocus={false} />
          </div>
        </Portal>
      )}
    </>
  );
}
