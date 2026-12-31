import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Check, ChevronDown, Download, Minus, Upload, X } from "lucide-react";
import { getVocabulary, getVocabularyUsage, setVocabulary } from "../lib/ipc";
import type { VocabularyUsage } from "../lib/types";
import {
  DEEPGRAM_MAX_KEYTERMS,
  MAX_TERMS_PER_LIST,
  MAX_TERM_CHARS,
  OPENAI_MAX_KEYWORDS,
  WHISPER_PROMPT_TOKENS,
  cleanTerm,
  previewCsv,
  previewTerms,
  splitPasted,
  termsToCsv,
  type ImportPreview,
} from "../lib/vocabulary";
import { usedNow } from "../lib/vocabularyUse";
import { useConfigStore } from "../stores/configStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { useMeetingStore } from "../stores/meetingStore";
import { skipYouStt } from "../lib/audioMode";
import { useT } from "../i18n";
import { Button, ConfirmDialog, HelpTip, IconButton, SettingRow, Select, Tooltip } from "../ui";
import { fieldClass, hintClass } from "../workspace/styles";
import { VocabularyOverflowNotice } from "./VocabularyOverflowNotice";
import { workspaceDisplayName } from "../lib/displayNames";

const GLOBAL = "";

/** Providers that have no way to use a list: the name and the reason, as catalog keys. */
const UNSUPPORTED = [
  { name: "providers.azure", why: "providers.azureWhy" },
  { name: "providers.mai", why: "providers.maiWhy" },
  { name: "providers.cartesia", why: "providers.cartesiaWhy" },
  { name: "providers.local", why: "providers.localWhy" },
  { name: "providers.webSpeech", why: "providers.webSpeechWhy" },
  { name: "providers.windows", why: "providers.windowsWhy" },
] as const;

/** Settings → Meeting → Vocabulary: names, jargon and company terms for better recognition. */
export function VocabularySettings() {
  const t = useT("vocabulary");
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const audioConfig = useConfigStore((s) => s.meetingAudioConfig);
  const deepgramModel = useConfigStore((s) => s.deepgramConfig.model);
  const inPerson = useMeetingStore((s) => skipYouStt(s.audioMode));
  const [scope, setScope] = useState<string>(GLOBAL);
  const [terms, setTerms] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [usage, setUsage] = useState<VocabularyUsage | null>(null);
  const [preview, setPreview] = useState<{ file: string; result: ImportPreview } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const addInput = useRef<HTMLInputElement | null>(null);
  // Saves go one after the other, so a quick second change never lands before the first.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(0);
  // The list of this scope could not be read (the meetings file is not open, or damaged): no save goes out.
  const readFailed = useRef(false);

  const scopeId = scope === GLOBAL ? null : scope;
  const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

  const refreshUsage = useCallback(() => {
    getVocabularyUsage(scopeId)
      .then(setUsage)
      .catch(() => setUsage(null));
  }, [scopeId]);

  // Load the list of the chosen scope. An older install has none: an empty list, never an error.
  useEffect(() => {
    let gone = false;
    setLoaded(false);
    setPreview(null);
    setNote(null);
    setProblem(null);
    readFailed.current = false;
    getVocabulary(scopeId)
      .then((list) => {
        if (gone) return;
        setTerms(Array.isArray(list) ? list : []);
        setLoaded(true);
      })
      .catch((e) => {
        if (gone) return;
        // The list could not be read: it is not empty, so nothing may be saved over it until it reads again.
        readFailed.current = true;
        setTerms([]);
        setLoaded(true);
        setProblem(t("notes.loadFailed", { why: why(e) }));
      });
    refreshUsage();
    return () => {
      gone = true;
    };
    // `t` changes with the language only; a new language must not reload the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeId, refreshUsage]);

  const save = useCallback(
    (next: string[]) => {
      if (readFailed.current) {
        setProblem(t("notes.notChanged"));
        return;
      }
      const ticket = ++latest.current;
      setTerms(next);
      setProblem(null);
      saving.current = saving.current
        .catch(() => {})
        .then(() => setVocabulary(next, scopeId))
        .then((stored) => {
          // Only the newest save may redraw the list (a quick second change is still on its way).
          if (ticket === latest.current && Array.isArray(stored)) setTerms(stored);
          refreshUsage();
        })
        .catch((e) => {
          if (ticket !== latest.current) return;
          setProblem(t("notes.saveFailed", { why: why(e) }));
          getVocabulary(scopeId)
            .then(setTerms)
            .catch(() => {});
        });
    },
    [scopeId, refreshUsage, t],
  );

  const addMany = (raw: string[]) => {
    const result = previewTerms(raw, terms);
    if (result.added > 0) save([...terms, ...result.terms]);
    const bits: string[] = [];
    if (result.added > 0) bits.push(t("notes.added", { count: result.added }));
    if (result.duplicates > 0) bits.push(t("notes.duplicates", { count: result.duplicates }));
    if (result.invalid > 0) bits.push(t("notes.invalid", { count: result.invalid, max: MAX_TERM_CHARS }));
    if (result.overLimit > 0) bits.push(t("notes.overLimit", { count: result.overLimit, max: MAX_TERMS_PER_LIST }));
    setNote(bits.length > 0 ? bits.join(". ") + "." : null);
    return result;
  };

  const submitDraft = () => {
    if (!draft.trim()) return;
    const cleaned = cleanTerm(draft);
    if ("problem" in cleaned) {
      setNote(cleaned.problem === "too_long" ? t("notes.tooLong", { max: MAX_TERM_CHARS }) : t("notes.unreadable"));
      return;
    }
    const result = addMany([draft]);
    // A repeat leaves what was typed so it can be corrected; an added term clears the box.
    if (result.added > 0) setDraft("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submitDraft();
    }
  };

  // Several lines pasted at once are several terms.
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text");
    if (!/[\r\n]/.test(text)) return;
    e.preventDefault();
    addMany(splitPasted(text));
    setDraft("");
  };

  const remove = (term: string) => {
    save(terms.filter((x) => x !== term));
    setNote(null);
    addInput.current?.focus();
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      setPreview({ file: file.name, result: previewCsv(text, terms) });
      setNote(null);
    } catch (e) {
      setNote(t("notes.readFailed", { file: file.name, why: why(e) }));
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const confirmImport = () => {
    if (preview && preview.result.added > 0) {
      save([...terms, ...preview.result.terms]);
      setNote(t("notes.importDone", { count: preview.result.added, file: preview.file }));
    }
    setPreview(null);
  };

  const exportCsv = () => {
    const blob = new Blob([termsToCsv(terms)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const workspace = workspaces.find((w) => w.id === scope);
    a.download = `nexq-vocabulary${workspace ? `-${workspace.name.replace(/[^\w.-]+/g, "_")}` : ""}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const scopeOptions = useMemo(
    () => [
      { value: GLOBAL, label: t("scope.every"), description: t("scope.everyDescription") },
      ...workspaces
        .filter((w) => !w.archived)
        .map((w) => ({ value: w.id, label: workspaceDisplayName(w, t), description: t("scope.workspaceDescription") })),
    ],
    [workspaces, t],
  );

  const lines = usedNow(audioConfig, deepgramModel, usage, inPerson);

  return (
    <div className="flex flex-col gap-8">
      <section aria-label={t("usedNow.heading")} className="flex flex-col gap-3">
        <p className="ui-body text-muted-foreground">{t("intro")}</p>
        <VocabularyOverflowNotice />

        <div className="ui-raised rounded-xl p-4" data-testid="vocabulary-used-now">
          <div className="flex items-center">
            <h2 className="ui-section">{t("usedNow.heading")}</h2>
            <HelpTip label={t("usedNow.heading")} term="vocabulary" body={t("usedNow.help")} className="ml-0.5" />
          </div>
          <ul className="mt-2 grid grid-cols-[max-content_1fr] items-baseline gap-x-3 gap-y-1.5">
            {lines.map(({ side, use }) => (
              <li key={side} role="listitem" className="ui-body contents">
                <span className="font-medium">{t(`usedNow.sides.${side}`)}</span>
                <span className="text-muted-foreground">{t(use.key, use.values)}</span>
              </li>
            ))}
            <li role="listitem" className="ui-body contents">
              <span className="font-medium">{t("usedNow.sides.ai")}</span>
              <span className="text-muted-foreground">
                {usage ? t("usedNow.aiDetail", { n: usage.ai, total: usage.total }) : t("usedNow.aiDetailLoading")}
              </span>
            </li>
          </ul>
        </div>
      </section>

      <section aria-label={t("list.label")} className="flex flex-col gap-4">
        <SettingRow label={t("scope.label")} layout="stacked" help={{ body: t("scope.help"), defaultValue: t("scope.every") }}>
          <div className="max-w-sm">
            <Select
              label={t("scope.select")}
              value={scope}
              onChange={(v) => setScope(v)}
              options={scopeOptions}
              filterable={scopeOptions.length > 8}
            />
          </div>
          <p className={`${hintClass} mt-1.5`}>{scope === GLOBAL ? t("scope.hintGlobal") : t("scope.hintWorkspace")}</p>
        </SettingRow>

        <SettingRow label={t("add.label")} layout="stacked" help={{ term: "vocabulary", body: t("add.help") }}>
          {({ controlId }) => (
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <input
                  id={controlId}
                  ref={addInput}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={onKeyDown}
                  onPaste={onPaste}
                  placeholder={t("add.placeholder")}
                  aria-describedby="vocab-add-hint"
                  autoComplete="off"
                  spellCheck={false}
                  className={fieldClass}
                />
                <Tooltip content={t("add.buttonHelp")}>
                  <Button variant="primary" onClick={submitDraft} disabled={!draft.trim()}>
                    {t("add.button")}
                  </Button>
                </Tooltip>
              </div>
              <p id="vocab-add-hint" className={hintClass}>
                {t("add.hint", { max: MAX_TERM_CHARS })}
              </p>
              <p role="status" aria-live="polite" className={`${hintClass} min-h-[1rem] text-foreground/80`}>
                {note}
              </p>
              {problem && (
                <p role="alert" className="ui-body text-destructive">
                  {problem}
                </p>
              )}
            </div>
          )}
        </SettingRow>

        <div className="flex flex-col gap-2" data-help-row="">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center">
              <div className="ui-section" aria-live="polite">
                {loaded ? t("terms", { count: terms.length }) : t("loading")}
              </div>
              <HelpTip label={t("list.label")} body={t("list.help")} className="ml-0.5" />
            </div>
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInput}
                type="file"
                accept=".csv,text/csv,text/plain"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                aria-label={t("list.chooseFile")}
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
              <Tooltip content={t("list.importHelp")}>
                <Button size="sm" variant="quiet" onClick={() => fileInput.current?.click()}>
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("list.importCsv")}
                </Button>
              </Tooltip>
              <Tooltip content={t("list.exportHelp")}>
                <Button size="sm" variant="quiet" onClick={exportCsv} disabled={terms.length === 0}>
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("list.exportCsv")}
                </Button>
              </Tooltip>
              <Tooltip content={t("list.removeAllHelp")}>
                <Button size="sm" variant="ghost" onClick={() => setConfirmClear(true)} disabled={terms.length === 0}>
                  {t("list.removeAll")}
                </Button>
              </Tooltip>
            </div>
          </div>

          {preview && (
            <div role="group" aria-label={t("preview.label")} className="ui-raised flex flex-col gap-2 rounded-lg p-3">
              <p className="ui-body">
                <span className="font-medium">{preview.file}</span>
              </p>
              <ul className="ui-body flex flex-wrap gap-x-4 gap-y-1">
                <li>
                  <span className="font-medium">{preview.result.added}</span> {t("preview.toAdd")}
                </li>
                <li>
                  <span className="font-medium">{preview.result.duplicates}</span> {t("preview.duplicate")}
                </li>
                <li>
                  <span className="font-medium">{preview.result.invalid}</span> {t("preview.invalid")}
                </li>
                {preview.result.overLimit > 0 && (
                  <li>
                    <span className="font-medium">{preview.result.overLimit}</span> {t("preview.overLimit", { max: MAX_TERMS_PER_LIST })}
                  </li>
                )}
              </ul>
              <p className={hintClass}>{t("preview.rules", { max: MAX_TERM_CHARS })}</p>
              <div className="flex gap-2">
                <Tooltip content={t("preview.confirmHelp")}>
                  <Button size="sm" variant="primary" onClick={confirmImport} disabled={preview.result.added === 0}>
                    {preview.result.added === 0 ? t("preview.nothing") : t("preview.confirm", { count: preview.result.added })}
                  </Button>
                </Tooltip>
                <Tooltip content={t("preview.cancelHelp")}>
                  <Button size="sm" variant="ghost" onClick={() => setPreview(null)}>
                    {t("preview.cancel")}
                  </Button>
                </Tooltip>
              </div>
            </div>
          )}

          {loaded && terms.length === 0 ? (
            <p className="ui-body rounded-lg border border-dashed border-border/60 px-4 py-6 text-center text-muted-foreground">
              {t("list.empty")}
            </p>
          ) : (
            <ul aria-label={t("list.label")} className="flex max-h-72 flex-wrap gap-1.5 overflow-y-auto p-0.5">
              {terms.map((term) => (
                <li
                  key={term}
                  className="ui-body flex items-center gap-1 rounded-md border border-border/50 bg-secondary/30 py-0.5 pl-2.5 pr-0.5"
                >
                  <span>{term}</span>
                  <IconButton aria-label={t("list.remove", { term })} size="sm" onClick={() => remove(term)} className="h-6 w-6">
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <details className="group/providers" data-testid="vocabulary-providers">
        <summary className="ui-dialog-title flex cursor-pointer list-none items-center gap-1.5 rounded-md outline-none ui-focus">
          <ChevronDown className="h-4 w-4 transition-transform group-open/providers:rotate-180" aria-hidden="true" />
          {t("providers.heading")}
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <p className="ui-body text-muted-foreground">{t("providers.intro")}</p>
          <ul className="flex flex-col gap-2">
            <Use
              name={t("providers.deepgramName")}
              detail={
                usage && !usage.deepgram_model_supported
                  ? t("providers.deepgramNoList")
                  : usage
                    ? t("providers.deepgramDetailCount", { max: DEEPGRAM_MAX_KEYTERMS, n: usage.deepgram, total: usage.total })
                    : t("providers.deepgramDetail", { max: DEEPGRAM_MAX_KEYTERMS })
              }
              active={!usage || usage.deepgram_model_supported}
            />
            <Use
              name="OpenAI Live"
              detail={
                usage
                  ? t("providers.deepgramDetailCount", { max: OPENAI_MAX_KEYWORDS, n: usage.openai_live, total: usage.total })
                  : t("providers.deepgramDetail", { max: OPENAI_MAX_KEYWORDS })
              }
              active
            />
            <Use
              name={t("providers.groqName")}
              detail={
                usage
                  ? t("providers.groqDetailCount", { tokens: WHISPER_PROMPT_TOKENS, n: usage.whisper, total: usage.total })
                  : t("providers.groqDetail", { tokens: WHISPER_PROMPT_TOKENS })
              }
              active
            />
            <Use
              name={t("providers.whisperName")}
              detail={
                usage
                  ? t("providers.whisperDetailCount", { tokens: WHISPER_PROMPT_TOKENS, n: usage.whisper, total: usage.total })
                  : t("providers.whisperDetail", { tokens: WHISPER_PROMPT_TOKENS })
              }
              active
            />
            <Use
              name={t("providers.aiName")}
              detail={usage ? t("usedNow.aiDetail", { n: usage.ai, total: usage.total }) : t("usedNow.aiDetailLoading")}
              active
            />
          </ul>
          <div>
            <div className="ui-section mb-1.5">{t("providers.unsupported")}</div>
            <ul className="flex flex-col gap-1.5">
              {UNSUPPORTED.map((u) => (
                <li key={u.name} className="ui-body flex items-start gap-2 text-muted-foreground">
                  <Minus className="mt-1 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    <span className="text-foreground/80">{t(u.name)}</span>: {t(u.why)}.
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </details>

      <ConfirmDialog
        open={confirmClear}
        title={t("clear.title")}
        body={scope === GLOBAL ? t("clear.bodyGlobal") : t("clear.bodyWorkspace")}
        confirmLabel={t("clear.confirm")}
        tone="danger"
        onConfirm={() => {
          setConfirmClear(false);
          save([]);
          setNote(null);
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}

function Use({ name, detail, active }: { name: string; detail: string; active: boolean }) {
  return (
    <li className="ui-body flex items-start gap-2">
      {active ? (
        <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
      ) : (
        <Minus className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
      <span>
        <span className="font-medium">{name}</span>
        <span className="text-muted-foreground">. {detail}</span>
      </span>
    </li>
  );
}
