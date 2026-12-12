import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, ColorSwatches, HelpTip, Select, Switch, Button, type SelectOption } from "../ui";
import { VoiceprintMark } from "../voiceprint";
import i18n, { useT } from "../i18n";
import { useMeetingScenarios } from "../stores/scenarioStore";
import { GENERAL_ID, useWorkspaceStore } from "../stores/workspaceStore";
import { workspaceDisplayName } from "../lib/displayNames";
import type { AIScenario, WorkspaceDetail, WorkspaceSummary } from "../lib/types";
import { fieldClass, hintClass, labelClass } from "./styles";
import { BringOverPicker, useBringOver } from "./BringOverPicker";

export interface WorkspaceFormValues {
  name: string;
  color: string | null;
  description: string;
  instructions: string;
  include_general: boolean;
  keep_separate: boolean;
  default_scenario: AIScenario | null;
  makeDefault: boolean;
}

/** How many things General holds, said once, for the "Also use General" line. */
export function generalCounts(general: Pick<WorkspaceSummary, "item_count"> | undefined): string {
  const n = general?.item_count ?? 0;
  if (n === 0) return i18n.t("workspace:dialog.generalNone");
  return i18n.t("workspace:dialog.generalCount", { count: n });
}

const NO_SCENARIO = "__none";
const BLANK = "__blank";

/** The form's fields a person can change by hand: a pre-filled value never overwrites one they touched. */
type Field = Exclude<keyof WorkspaceFormValues, "makeDefault">;

const BLANK_FIELDS: Pick<WorkspaceFormValues, Field> = {
  name: "",
  color: null,
  description: "",
  instructions: "",
  include_general: false,
  keep_separate: false,
  default_scenario: null,
};

/** The fields a new workspace takes from the one it starts from (blank when there is none). The instructions wait for the source's detail. */
function fieldsFrom(
  source: WorkspaceSummary | null,
  detail: WorkspaceDetail | null,
  t: (key: string, options?: Record<string, unknown>) => string,
): Pick<WorkspaceFormValues, Field> {
  if (!source) return BLANK_FIELDS;
  return {
    name: t("clone.defaultName", { name: workspaceDisplayName(source, t as never) }),
    color: source.color,
    description: source.description,
    instructions: detail?.instructions ?? "",
    include_general: source.keep_separate ? false : source.include_general,
    keep_separate: source.keep_separate,
    default_scenario: source.default_scenario,
  };
}

/**
 * One calm dialog for a new workspace or the settings of an existing one.
 * `workspace` null = create. Saving never closes on an error; the error shows in place.
 */
export function WorkspaceDialog({
  open,
  workspace,
  detail,
  startFrom = null,
  onClose,
}: {
  open: boolean;
  workspace: WorkspaceSummary | null;
  detail: WorkspaceDetail | null;
  /** A new workspace starts from this one (the "Clone" action); null = blank. Ignored when editing. */
  startFrom?: string | null;
  onClose: (saved?: WorkspaceDetail) => void;
}) {
  const t = useT("workspace");
  const unavailable = useWorkspaceStore((s) => s.unavailable);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const create = useWorkspaceStore((s) => s.create);
  const update = useWorkspaceStore((s) => s.update);
  const cloneFrom = useWorkspaceStore((s) => s.clone);
  const loadDetail = useWorkspaceStore((s) => s.loadDetail);
  const makeDefault = useWorkspaceStore((s) => s.makeDefault);
  const scenarios = useMeetingScenarios();
  const general = workspaces.find((w) => w.id === GENERAL_ID);
  const nameRef = useRef<HTMLInputElement | null>(null);
  const editing = workspace !== null;
  // Only the detail of the workspace being edited counts: a late answer for another one is ignored.
  const matching = detail && workspace && detail.id === workspace.id ? detail : null;
  const detailPending = editing && !matching;

  const initial = useMemo<WorkspaceFormValues>(() => {
    if (!workspace) {
      // A new workspace starts from the one asked for already filled in (no blank frame before the effect).
      const from = startFrom ? workspaces.find((w) => w.id === startFrom) ?? null : null;
      const cached = startFrom ? useWorkspaceStore.getState().details[startFrom] : undefined;
      return { ...fieldsFrom(from, cached && cached.id === startFrom ? cached : null, t as never), makeDefault: false };
    }
    return {
      name: workspaceDisplayName(workspace, t),
      color: workspace.color ?? null,
      description: workspace.description ?? "",
      instructions: matching?.instructions ?? "",
      include_general: workspace.include_general ?? false,
      keep_separate: workspace.keep_separate ?? false,
      default_scenario: workspace.default_scenario ?? null,
      makeDefault: workspace.is_default ?? false,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace?.id, startFrom]);
  const [v, setV] = useState<WorkspaceFormValues>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A new workspace is created with this id, so the preview is its real mark.
  const [draftId] = useState(() => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `draft-${Math.random().toString(36).slice(2, 10)}`));

  // Fields the person changed by hand: starting from a workspace (or going back to blank) never overwrites them.
  const touched = useRef<Set<Field>>(new Set());
  const instructionsTouched = useRef(false);

  // A new workspace can start from another one: the form fills in from it, and "Bring over" lists what it holds.
  const [sourceId, setSourceId] = useState<string | null>(!editing ? startFrom : null);
  const source = sourceId ? workspaces.find((w) => w.id === sourceId) ?? null : null;
  const cachedSource = useWorkspaceStore((s) => (sourceId ? s.details[sourceId] : undefined));
  const sourceDetail = cachedSource && cachedSource.id === sourceId ? cachedSource : null;
  const [sourceFailed, setSourceFailed] = useState(false);
  // The name of a source that went away while the dialog was open (said once, in place).
  const [goneName, setGoneName] = useState<string | null>(null);
  const sourceNameRef = useRef("");
  if (source) sourceNameRef.current = workspaceDisplayName(source, t);
  const bring = useBringOver(open && !editing ? sourceId : null);

  // A fresh form every time it opens.
  useEffect(() => {
    if (open) {
      instructionsTouched.current = false;
      touched.current = new Set();
      setV(initial);
      setSourceId(!editing ? startFrom : null);
      setGoneName(null);
      setError(null);
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial]);

  // The source's own detail (its instructions and hidden settings) is read fresh when it is picked.
  useEffect(() => {
    setSourceFailed(false);
    if (!open || editing || !sourceId) return;
    let live = true;
    void loadDetail(sourceId).then((d) => {
      if (live && !d) setSourceFailed(true);
    });
    return () => {
      live = false;
    };
  }, [open, editing, sourceId, loadDetail]);

  // A source that is gone from the list (deleted while the dialog opened) starts the form blank instead.
  useEffect(() => {
    if (open && !editing && sourceId && workspaces.length > 0 && !workspaces.some((w) => w.id === sourceId)) {
      if (sourceNameRef.current) setGoneName(sourceNameRef.current);
      setSourceId(null);
    }
  }, [open, editing, sourceId, workspaces]);

  // Picking a source fills what the person has not typed; going back to blank empties those fields again.
  useEffect(() => {
    if (!open || editing) return;
    const target = fieldsFrom(source, sourceDetail, t as never);
    setV((cur) => {
      const next = { ...cur };
      for (const key of Object.keys(target) as Field[]) {
        if (!touched.current.has(key)) (next as Record<Field, unknown>)[key] = target[key];
      }
      return next;
    });
    // `t` changes with the language only: the name is not re-made for it once the form is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, source, sourceDetail]);

  // The instructions arrive with the detail: they fill in unless the person already typed.
  useEffect(() => {
    if (open && matching && !instructionsTouched.current) setV((cur) => ({ ...cur, instructions: matching.instructions }));
  }, [open, matching]);

  const set = <K extends keyof WorkspaceFormValues>(key: K, value: WorkspaceFormValues[K]) => {
    if (key !== "makeDefault") touched.current.add(key as Field);
    setV((cur) => ({ ...cur, [key]: value }));
  };
  const isGeneral = workspace?.id === GENERAL_ID;
  const name = v.name.trim();
  // The field starts with the name as shown (the default workspace shows in the UI language). Saving it unchanged keeps the saved name.
  const shownName = workspace ? workspaceDisplayName(workspace, t) : null;
  const clash = workspaces.some(
    (w) => w.id !== workspace?.id && [w.name, workspaceDisplayName(w, t)].some((n) => n.trim().toLowerCase() === name.toLowerCase()),
  );
  const nameError = !name ? t("dialog.nameRequired") : clash ? t("clone.nameClash") : null;

  const scenarioOptions = useMemo(
    () => [
      { value: NO_SCENARIO, label: t("dialog.noPreset") },
      ...scenarios.map((s) => ({ value: s.id, label: s.name, description: s.description })),
    ],
    [scenarios, t],
  );

  // Blank, then every workspace (archived ones last, said so).
  const sourceOptions = useMemo<SelectOption[]>(() => {
    const live = workspaces.filter((w) => !w.archived).sort((a, b) => a.sort - b.sort);
    const archived = workspaces.filter((w) => w.archived).sort((a, b) => a.sort - b.sort);
    const option = (w: WorkspaceSummary): SelectOption => ({
      value: w.id,
      label: workspaceDisplayName(w, t),
      description: w.archived ? t("startFrom.archived") : undefined,
      icon: <VoiceprintMark id={w.id} hue={w.color} size={16} />,
    });
    return [{ value: BLANK, label: t("startFrom.blank"), description: t("startFrom.blankHint") }, ...live.map(option), ...archived.map(option)];
  }, [workspaces, t]);
  const sourceName = source ? workspaceDisplayName(source, t) : "";
  // A source that is not read yet (or cannot be) has no instructions or contents to bring: Create waits, or Blank is the way out.
  const sourcePending = !editing && !!sourceId && (!source || !sourceDetail || bring.loading || !!bring.error || !bring.contents || sourceFailed);

  const save = async () => {
    if (nameError || busy || sourcePending) return;
    setBusy(true);
    setError(null);
    try {
      const patch = {
        name: workspace && name === shownName ? workspace.name : name,
        color: v.color,
        description: v.description.trim(),
        // Keep separate never includes General: the switch is off and the field false.
        include_general: v.keep_separate ? false : v.include_general,
        keep_separate: v.keep_separate,
        default_scenario: v.default_scenario,
      };
      // Instructions are only sent once the matching detail is in: never an empty field that was just not loaded yet.
      const withInstructions = editing && !matching ? patch : { ...patch, instructions: v.instructions };
      const saved = editing
        ? await update(workspace.id, withInstructions)
        : sourceId && sourceDetail
          ? await cloneFrom(
              sourceId,
              { ...withInstructions, id: draftId, icon: source?.icon ?? null, suggest_memory: sourceDetail.suggest_memory, brief_enabled: sourceDetail.brief_enabled ?? false },
              bring.selection(),
            )
          : await create({ ...withInstructions, id: draftId });
      if (v.makeDefault && !saved.is_default) await makeDefault(saved.id);
      onClose(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const title = !editing ? t("allWorkspaces.newWorkspace") : isGeneral ? t("dialog.titleGeneral") : t("dialog.titleSettings", { name: shownName ?? workspace.name });
  const previewId = workspace?.id ?? draftId;

  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      title={title}
      description={
        editing
          ? undefined
          : t("dialog.description")
      }
      size="lg"
      dismissible={!busy}
      initialFocusRef={nameRef}
      footer={
        <>
          <Button onClick={() => onClose()} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" onClick={save} disabled={busy || !!nameError || sourcePending}>
            {busy ? t("instructions.saving") : editing ? t("common.save") : t("dialog.create")}
          </Button>
        </>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {!editing && (
          <div>
            <div className="mb-1.5 flex items-center gap-1.5">
              <span id="ws-start-label" className="ui-section text-foreground">
                {t("startFrom.label")}
              </span>
              <HelpTip label={t("startFrom.label")}>{t("startFrom.help")}</HelpTip>
            </div>
            <Select
              label={t("startFrom.select")}
              value={sourceId ?? BLANK}
              onChange={(val) => {
                setGoneName(null);
                setSourceId(val === BLANK ? null : val);
              }}
              options={sourceOptions}
              filterable={sourceOptions.length > 8}
            />
            {source && !sourceFailed && <p className={`${hintClass} mt-1`}>{t("startFrom.hintSource", { name: sourceName })}</p>}
            {goneName && !sourceId && (
              <p role="alert" className="ui-meta mt-1 text-destructive">
                {t("startFrom.gone", { name: goneName })}
              </p>
            )}
            {sourceFailed && (
              <p role="alert" className="ui-meta mt-1 text-destructive">
                {t("startFrom.readFailed", { name: sourceName })}
              </p>
            )}
          </div>
        )}

        <div className="flex items-end gap-4">
          <div className="min-w-0 flex-1">
            <label htmlFor="ws-name" className={labelClass}>
              {t("dialog.name")}
            </label>
            <input
              id="ws-name"
              ref={nameRef}
              value={v.name}
              onChange={(e) => set("name", e.target.value)}
              maxLength={60}
              placeholder={t("dialog.namePlaceholder")}
              disabled={isGeneral}
              aria-invalid={!!name && !!nameError}
              aria-describedby={name && nameError ? "ws-name-err" : undefined}
              className={fieldClass}
            />
            {name && nameError && (
              <p id="ws-name-err" role="alert" className="ui-meta mt-1 text-destructive">
                {nameError}
              </p>
            )}
          </div>
          <div className="flex h-9 shrink-0 items-center" aria-live="polite">
            <VoiceprintMark id={previewId} hue={v.color} size={28} label={t("dialog.markPreview", { color: v.color ?? t("dialog.noColour") })} />
          </div>
        </div>

        <div>
          <span id="ws-colour-label" className={labelClass}>
            {t("dialog.colour")}
          </span>
          <ColorSwatches value={v.color} onChange={(c) => set("color", c)} label={t("dialog.colourLabel")} />
        </div>

        <div>
          <label htmlFor="ws-desc" className={labelClass}>
            {t("dialog.purpose")}
          </label>
          <input
            id="ws-desc"
            value={v.description}
            onChange={(e) => set("description", e.target.value)}
            maxLength={160}
            placeholder={t("dialog.purposePlaceholder")}
            className={fieldClass}
          />
        </div>

        <div>
          <label htmlFor="ws-instr" className={labelClass}>
            {t("instructions.fieldLabel")}
          </label>
          <textarea
            id="ws-instr"
            value={v.instructions}
            onChange={(e) => {
              instructionsTouched.current = true;
              set("instructions", e.target.value);
            }}
            disabled={detailPending || (!editing && !!sourceId && !sourceDetail)}
            rows={4}
            placeholder={detailPending || (!editing && !!sourceId && !sourceDetail) ? t("meetings.loading") : t("dialog.instructionsPlaceholder")}
            className={`${fieldClass} resize-y`}
          />
          <p className={`${hintClass} mt-1`}>{t("dialog.instructionsHint")}</p>
        </div>

        <div>
          <span id="ws-scn-label" className={labelClass}>
            {t("dialog.startsAs")}
          </span>
          <Select
            label={t("dialog.scenarioLabel")}
            value={v.default_scenario ?? NO_SCENARIO}
            onChange={(val) => set("default_scenario", val === NO_SCENARIO ? null : (val as AIScenario))}
            options={scenarioOptions}
          />
          <p className={`${hintClass} mt-1`}>{t("dialog.scenarioHint")}</p>
        </div>

        <div className="space-y-3 border-t border-border pt-4">
          {!isGeneral && (
            <Switch
              checked={v.include_general && !v.keep_separate}
              onChange={(c) => set("include_general", c)}
              disabled={v.keep_separate}
              label={t("dialog.alsoGeneral")}
              description={v.keep_separate ? t("dialog.alsoGeneralOff") : generalCounts(general)}
            />
          )}
          {!isGeneral && (
            <Switch
              checked={v.keep_separate}
              onChange={(c) => {
                touched.current.add("keep_separate");
                touched.current.add("include_general");
                setV((cur) => ({ ...cur, keep_separate: c, include_general: c ? false : cur.include_general }));
              }}
              label={t("dialog.keepSeparate")}
              description={t("dialog.keepSeparateHint")}
            />
          )}
          <Switch
            checked={v.makeDefault}
            onChange={(c) => set("makeDefault", c)}
            disabled={workspace?.is_default}
            label={t("actions.makeDefault")}
            description={workspace?.is_default ? t("dialog.makeDefaultIsDefault") : t("dialog.makeDefaultHint")}
          />
        </div>

        {!editing && source && <BringOverPicker sourceName={sourceName} bring={bring} />}

        {error && (
          <p role="alert" className="ui-body text-destructive">
            {error}
          </p>
        )}
        {/* The button above is outside the form: Enter in a field saves through the form. */}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} aria-label={t("common.save")} />
        {unavailable && (
          <p className={hintClass}>{t("dialog.unavailable")}</p>
        )}
      </form>
    </Dialog>
  );
}
