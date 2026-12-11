import { useCallback, useEffect, useMemo, useState } from "react";
import { RotateCcw, Search, X } from "lucide-react";
import { useConfigStore } from "../stores/configStore";
import { showToast } from "../stores/toastStore";
import { providerReadsImages } from "../lib/imageAttachments";
import { useT } from "../i18n";
import { screenCaptureSupported } from "../lib/shortcutLabel";
import { useKeyboardLayout } from "../lib/keyboardLayout";
import { useStealthSupported } from "../lib/stealthSupport";
import { osAcceptsKey } from "../lib/globalKeys";
import { portalIdFor, triggerOf, usePortalShortcuts, type PortalActionId } from "../lib/portalShortcuts";
import { useVoiceStore } from "../stores/voiceStore";
import {
  SHORTCUT_DEFS,
  SHORTCUT_GROUPS,
  bindingFor,
  defaultKeyFor,
  isGlobalAction,
  matchesQuery,
  recordKey,
  shortcutAvailable,
  shortcutConflict,
  shortcutDef,
  shortcutLabelOf,
  type ShortcutBindings,
  type ShortcutDef,
  type ShortcutId,
} from "../lib/shortcuts";
import { Button, EmptyState, Tooltip } from "../ui";
import { SettingsSection } from "./SettingsSection";
import { ShortcutRow } from "./ShortcutRow";

const MODIFIER_CODES = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/;

/**
 * Settings > Hotkeys: every shortcut of NexQ in one list, grouped by what it does. Click a key to record a
 * new one (Esc cancels, Tab leaves, modifiers wait); one conflict check covers system-wide, in-app and
 * overlay keys. Search finds an action by name or by its key.
 */
export function HotkeySettings() {
  const t = useT("settings");
  const tApp = useT("app");
  const hotkeys = useConfigStore((s) => s.hotkeys);
  const appShortcuts = useConfigStore((s) => s.appShortcuts);
  const stealth = useConfigStore((s) => s.stealthShortcut);
  const assist = useConfigStore((s) => s.assistShortcut);
  const capture = useConfigStore((s) => s.captureShortcut);
  const globalShortcutsOff = useConfigStore((s) => s.globalShortcutsOff);
  const canReadImages = useConfigStore((s) => providerReadsImages(s.llmProvider));
  const setShortcut = useConfigStore((s) => s.setShortcut);
  const resetShortcuts = useConfigStore((s) => s.resetShortcuts);
  const setGlobalShortcutOn = useConfigStore((s) => s.setGlobalShortcutOn);
  // No capture shortcut where capturing isn't supported: its row and its key don't exist.
  const captureSupported = screenCaptureSupported();
  // Hiding from screen share works on Windows and macOS only: elsewhere its shortcut isn't taken.
  const stealthKeySupported = useStealthSupported();

  // Wayland: the desktop holds Start/end and Switch view, and its own settings decide their keys.
  const portal = usePortalShortcuts();
  // The voice keys only while their feature is on (Settings > Voice): off, the desktop holds nothing, and the key
  // shown here is the one the desktop is offered when it is turned on.
  const dictationOn = useVoiceStore((s) => s.settings.dictation);
  const voiceAskOn = useVoiceStore((s) => s.settings.ask);
  const featureOn = (id: ShortcutId) => (id === "dictate" ? dictationOn : id === "voiceAsk" ? voiceAskOn : true);
  const heldByDesktop = (id: ShortcutId) =>
    portal.state === "active" && !!portalIdFor(id) && isGlobalAction(id) && !globalShortcutsOff.includes(id) && featureOn(id);

  const [editingId, setEditingId] = useState<ShortcutId | null>(null);
  const [query, setQuery] = useState("");

  const bindings: ShortcutBindings = useMemo(
    () => ({ hotkeys, app: appShortcuts, stealth, assist, capture }),
    [hotkeys, appShortcuts, stealth, assist, capture],
  );
  const name = useCallback((id: ShortcutId) => tApp(`hotkeys.names.${id}`), [tApp]);
  // An action without a key (it lost a clash) reads "Not set".
  const layout = useKeyboardLayout(); // the keys read as the keyboard prints them
  const keyText = useCallback(
    (id: ShortcutId, key: string) => (key ? shortcutLabelOf(shortcutDef(id).kind, key) : t("hotkeys.notSet")),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new layout gives new labels
    [t, layout],
  );

  // When a key is clicked for rebinding, listen for the next key combo.
  useEffect(() => {
    if (!editingId) return;
    const id = editingId;
    const def = shortcutDef(id);
    let finished = false;

    const handler = (e: KeyboardEvent) => {
      // Tab can't be a shortcut and must keep moving focus: stop recording, leave the key alone.
      if (e.code === "Tab") {
        setEditingId(null);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return; // a held key (e.g. the Enter that opened this) is not a choice
      if (e.code === "Escape") {
        setEditingId(null);
        return;
      }
      if (MODIFIER_CODES.test(e.code)) return; // keep waiting for the real key
      if (finished) return;

      const recorded = recordKey(def.kind, e);
      if ("error" in recorded) {
        showToast(t(`hotkeys.${recorded.error}`), "error");
        return;
      }
      const combo = recorded.key;
      if (combo === bindingFor(id, bindings)) {
        setEditingId(null); // the same key again: nothing to change
        return;
      }
      const taken = shortcutConflict(combo, id, bindings, undefined, captureSupported, stealthKeySupported);
      if (taken) {
        // Keep listening: the current binding stays as it is.
        showToast(t("hotkeys.alreadyUsed", { keys: keyText(id, combo), action: taken }), "error");
        return;
      }
      finished = true;
      void (async () => {
        // A system-wide key is also asked of the OS: another app may already hold it.
        if (def.kind === "global" && !(await osAcceptsKey(combo))) {
          finished = false;
          showToast(t("hotkeys.osRefused", { keys: keyText(id, combo) }), "error");
          return;
        }
        setShortcut(id, combo);
        setEditingId(null);
        showToast(t("hotkeys.nowIs", { action: name(id), keys: keyText(id, combo) }), "success");
      })();
    };

    window.addEventListener("keydown", handler, { capture: true });
    return () => window.removeEventListener("keydown", handler, { capture: true });
  }, [editingId, bindings, setShortcut, t, name, keyText, captureSupported, stealthKeySupported]);

  const defs = useMemo(() => SHORTCUT_DEFS.filter((d) => shortcutAvailable(d.id, captureSupported, stealthKeySupported)),
    [captureSupported, stealthKeySupported],);
  const anyChanged = defs.some((d) => d.kind !== "fixed" && bindingFor(d.id, bindings) !== defaultKeyFor(d.id));

  const visible = useMemo(() => {
    const matches = (d: ShortcutDef) =>
      matchesQuery(query, [
        name(d.id),
        keyText(d.id, bindingFor(d.id, bindings)),
        bindingFor(d.id, bindings),
        t(`hotkeys.scope.${d.scope}`),
        t(`hotkeys.groups.${d.group}.title`),
      ]);
    return defs.filter(matches);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defs, query, bindings, t]);

  const handleResetAll = useCallback(() => {
    setEditingId(null);
    resetShortcuts();
    showToast(t("hotkeys.resetDone"), "info");
  }, [resetShortcuts, t]);

  const helpFor = (d: ShortcutDef) => {
    if (d.kind === "fixed") return null;
    const key = bindingFor(d.id, bindings);
    const usual = keyText(d.id, defaultKeyFor(d.id));
    return t(`hotkeys.actions.${d.id}.help`, { keys: key ? keyText(d.id, key) : usual, default: usual });
  };

  return (
    <div className="hotkeys-page space-y-4">
      {/* Announces the recording state to screen readers (the region exists before its text changes). */}
      <p role="status" aria-live="polite" className="sr-only">
        {editingId ? t("hotkeys.pressFor", { action: name(editingId) }) : ""}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Tooltip content={t("hotkeys.search.help")}>
        <div className="relative w-full max-w-[26rem] min-w-[14rem] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="text"
            role="searchbox"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setEditingId(null)}
            placeholder={t("hotkeys.search.placeholder")}
            aria-label={t("hotkeys.search.aria")}
            className="ui-body ui-focus h-8 w-full rounded-lg border border-border/40 bg-background/50 pl-8 pr-8 text-foreground placeholder:text-muted-foreground/70 focus:border-ring focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t("hotkeys.empty.clear")}
              className="ui-focus absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </div>
        </Tooltip>
        <Tooltip content={t("hotkeys.reset.allHelp")}>
          <span className="inline-flex">
            <Button size="sm" onClick={handleResetAll} disabled={!anyChanged} aria-label={t("hotkeys.reset.allAria")}>
              <RotateCcw className="h-3 w-3" aria-hidden />
              {t("hotkeys.reset.all")}
            </Button>
          </span>
        </Tooltip>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title={t("hotkeys.empty.title", { query: query.trim() })}
          body={t("hotkeys.empty.body")}
          action={
            <Button size="sm" onClick={() => setQuery("")}>
              {t("hotkeys.empty.clear")}
            </Button>
          }
        />
      ) : (
        // Groups flow into as many columns as the width allows (34rem or more each).
        <div className="gap-x-6 [column-width:34rem]">
          {SHORTCUT_GROUPS.map((group) => {
            const rows = visible.filter((d) => d.group === group);
            if (rows.length === 0) return null;
            return (
              <SettingsSection
                key={group}
                title={t(`hotkeys.groups.${group}.title`)}
                description={t(`hotkeys.groups.${group}.description`)}
                className="mb-6 break-inside-avoid"
              >
                {rows.map((d) => {
                  const value = bindingFor(d.id, bindings);
                  return (
                    <ShortcutRow
                      key={d.id}
                      def={d}
                      name={name(d.id)}
                      description={t(`hotkeys.actions.${d.id}.description`)}
                      help={helpFor(d)}
                      note={
                        d.id === "capture" && !canReadImages
                          ? t("hotkeys.capture.noImages")
                          : heldByDesktop(d.id)
                            ? t("hotkeys.portalHeld", { keys: triggerOf(d.id as PortalActionId, portal) || t("hotkeys.notSet") })
                            : undefined
                      }
                      scopeLabel={t(`hotkeys.scope.${d.scope}`)}
                      value={value}
                      defaultValue={defaultKeyFor(d.id)}
                      recording={editingId === d.id}
                      on={!(isGlobalAction(d.id) && globalShortcutsOff.includes(d.id))}
                      onRecord={() => (heldByDesktop(d.id) ? showToast(t("hotkeys.portalChange"), "info") : setEditingId(d.id))}
                      onCancel={() => setEditingId(null)}
                      onReset={() => resetOne(d.id)}
                      onSwitch={(on) => isGlobalAction(d.id) && setGlobalShortcutOn(d.id, on)}
                    />
                  );
                })}
              </SettingsSection>
            );
          })}
        </div>
      )}

      <p className="ui-meta max-w-[70ch] text-muted-foreground/80">{t("hotkeys.footer")}</p>
    </div>
  );

  /** One key back to its default, refused (and said so) when another action has it by now. */
  function resetOne(id: ShortcutId) {
    const fallback = defaultKeyFor(id);
    const taken = shortcutConflict(fallback, id, bindings, undefined, captureSupported, stealthKeySupported);
    if (taken) {
      showToast(t("hotkeys.alreadyUsed", { keys: keyText(id, fallback), action: taken }), "error");
      return;
    }
    setShortcut(id, fallback);
  }
}
