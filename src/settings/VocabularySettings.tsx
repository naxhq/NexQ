import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Check, Download, Minus, Upload, X } from "lucide-react";
import { getVocabulary, getVocabularyUsage, setVocabulary } from "../lib/ipc";
import type { VocabularyUsage } from "../lib/types";
import {
  DEEPGRAM_MAX_KEYTERMS,
  MAX_TERMS_PER_LIST,
  MAX_TERM_CHARS,
  WHISPER_PROMPT_TOKENS,
  cleanTerm,
  previewCsv,
  previewTerms,
  splitPasted,
  termsToCsv,
  type ImportPreview,
} from "../lib/vocabulary";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { Button, ConfirmDialog, IconButton, Select } from "../ui";
import { fieldClass, hintClass } from "../workspace/styles";

const GLOBAL = "";

/** Providers that have no way to use a list, and why (shown so nobody wonders). */
const UNSUPPORTED: Array<{ name: string; why: string }> = [
  { name: "Azure Speech", why: "its speech-to-text web API has no phrase list" },
  { name: "Azure MAI Transcribe", why: "it takes no phrase list" },
  { name: "Cartesia", why: "it takes no word list" },
  { name: "Local streaming models (Zipformer, Nemotron, Parakeet, Sherpa)", why: "they cannot be given words to favour" },
  { name: "Web Speech", why: "the browser's speech engine takes no list here" },
  { name: "Windows Speech", why: "the Windows engine takes no list here" },
];

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Settings → Meeting → Vocabulary: names, jargon and company terms for better recognition. */
export function VocabularySettings() {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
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
        setProblem(`Couldn't read your vocabulary: ${e instanceof Error ? e.message : String(e)}`);
      });
    refreshUsage();
    return () => {
      gone = true;
    };
  }, [scopeId, refreshUsage]);

  const save = useCallback(
    (next: string[]) => {
      if (readFailed.current) {
        setProblem("Your vocabulary could not be read, so it is not changed. Close this page and open it again.");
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
          setProblem(`Couldn't save your vocabulary: ${e instanceof Error ? e.message : String(e)}`);
          getVocabulary(scopeId)
            .then(setTerms)
            .catch(() => {});
        });
    },
    [scopeId, refreshUsage],
  );

  const addMany = (raw: string[]) => {
    const result = previewTerms(raw, terms);
    if (result.added > 0) save([...terms, ...result.terms]);
    const bits: string[] = [];
    if (result.added > 0) bits.push(`Added ${plural(result.added, "term")}`);
    if (result.duplicates > 0) bits.push(`${plural(result.duplicates, "duplicate")} skipped`);
    if (result.invalid > 0) bits.push(`${plural(result.invalid, "term")} not valid (empty or over ${MAX_TERM_CHARS} characters)`);
    if (result.overLimit > 0) bits.push(`${plural(result.overLimit, "term")} did not fit (a list holds ${MAX_TERMS_PER_LIST})`);
    setNote(bits.length > 0 ? bits.join(". ") + "." : null);
    return result;
  };

  const submitDraft = () => {
    if (!draft.trim()) return;
    const cleaned = cleanTerm(draft);
    if ("problem" in cleaned) {
      setNote(
        cleaned.problem === "too_long"
          ? `A term is at most ${MAX_TERM_CHARS} characters.`
          : "That term has characters that cannot be used.",
      );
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
    save(terms.filter((t) => t !== term));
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
      setNote(`Couldn't read ${file.name}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const confirmImport = () => {
    if (preview && preview.result.added > 0) {
      save([...terms, ...preview.result.terms]);
      setNote(`Added ${plural(preview.result.added, "term")} from ${preview.file}.`);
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
      { value: GLOBAL, label: "Every meeting", description: "Used everywhere, after a workspace's own terms" },
      ...workspaces
        .filter((w) => !w.archived)
        .map((w) => ({ value: w.id, label: w.name, description: "Used first in this workspace's meetings" })),
    ],
    [workspaces],
  );

  return (
    <div className="flex flex-col gap-8">
      <section aria-label="Vocabulary" className="flex flex-col gap-4">
        <div>
          <p className="ui-body text-muted-foreground">
            Names, jargon and company terms. Speech recognition favours them, and the AI spells them the way you do.
            Changes apply to your next meeting.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="ui-section">List</div>
          <div className="max-w-sm">
            <Select
              label="Vocabulary list"
              value={scope}
              onChange={(v) => setScope(v)}
              options={scopeOptions}
              filterable={scopeOptions.length > 8}
            />
          </div>
          <p className={hintClass}>
            {scope === GLOBAL
              ? "These terms are used in every meeting. A workspace can add terms of its own; those come first."
              : "Terms for meetings in this workspace. They come before the ones for every meeting."}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="vocab-add" className="ui-section">Add a term</label>
          <div className="flex gap-2">
            <input
              id="vocab-add"
              ref={addInput}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              placeholder="A name, product or phrase"
              aria-describedby="vocab-add-hint"
              autoComplete="off"
              spellCheck={false}
              className={fieldClass}
            />
            <Button variant="primary" onClick={submitDraft} disabled={!draft.trim()}>
              Add
            </Button>
          </div>
          <p id="vocab-add-hint" className={hintClass}>
            Press Enter to add. Paste several lines to add several terms. Up to {MAX_TERM_CHARS} characters each.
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

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <div className="ui-section" aria-live="polite">
              {loaded ? plural(terms.length, "term") : "Loading"}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInput}
                type="file"
                accept=".csv,text/csv,text/plain"
                className="sr-only"
                tabIndex={-1}
                aria-label="Choose a CSV file to import"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
              <Button size="sm" variant="quiet" onClick={() => fileInput.current?.click()}>
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Import CSV
              </Button>
              <Button size="sm" variant="quiet" onClick={exportCsv} disabled={terms.length === 0}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export CSV
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmClear(true)} disabled={terms.length === 0}>
                Remove all
              </Button>
            </div>
          </div>

          {preview && (
            <div role="group" aria-label="Import preview" className="ui-raised flex flex-col gap-2 rounded-lg p-3">
              <p className="ui-body">
                <span className="font-medium">{preview.file}</span>
              </p>
              <ul className="ui-body flex flex-wrap gap-x-4 gap-y-1">
                <li>
                  <span className="font-medium">{preview.result.added}</span> to add
                </li>
                <li>
                  <span className="font-medium">{preview.result.duplicates}</span> duplicate
                </li>
                <li>
                  <span className="font-medium">{preview.result.invalid}</span> invalid
                </li>
                {preview.result.overLimit > 0 && (
                  <li>
                    <span className="font-medium">{preview.result.overLimit}</span> over the {MAX_TERMS_PER_LIST} limit
                  </li>
                )}
              </ul>
              <p className={hintClass}>
                Duplicates ignore capital letters. Empty terms and terms over {MAX_TERM_CHARS} characters are invalid.
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="primary" onClick={confirmImport} disabled={preview.result.added === 0}>
                  {preview.result.added === 0 ? "Nothing to add" : `Add ${plural(preview.result.added, "term")}`}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPreview(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {loaded && terms.length === 0 ? (
            <p className="ui-body rounded-lg border border-dashed border-border/60 px-4 py-6 text-center text-muted-foreground">
              No terms yet. Add the names and words that get misheard: people, products, acronyms.
            </p>
          ) : (
            <ul aria-label="Terms" className="flex max-h-72 flex-wrap gap-1.5 overflow-y-auto p-0.5">
              {terms.map((term) => (
                <li
                  key={term}
                  className="ui-body flex items-center gap-1 rounded-md border border-border/50 bg-secondary/30 py-0.5 pl-2.5 pr-0.5"
                >
                  <span>{term}</span>
                  <IconButton aria-label={`Remove ${term}`} size="sm" onClick={() => remove(term)} className="h-6 w-6">
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="vocab-uses" className="flex flex-col gap-3">
        <div>
          <h2 id="vocab-uses" className="ui-dialog-title">Where it is used</h2>
          <p className="ui-body text-muted-foreground">
            What each provider takes from the list (terms first in the list are used first).
          </p>
        </div>
        <ul className="flex flex-col gap-2">
          <Use
            name="Deepgram (Nova-3 and Flux)"
            detail={
              usage && !usage.deepgram_model_supported
                ? "Your Deepgram model has no keyterms. Choose Nova-3 or Flux in STT Providers."
                : `Uses the first ${DEEPGRAM_MAX_KEYTERMS}${usage ? `: ${usage.deepgram} of your ${usage.total}` : ""}.`
            }
            active={!usage || usage.deepgram_model_supported}
          />
          <Use
            name="Groq Whisper and OpenAI-compatible Whisper"
            detail={`Sent as the prompt, about ${WHISPER_PROMPT_TOKENS} tokens${usage ? `: ${usage.whisper} of ${usage.total}` : ""}. Your own Groq prompt text stays and comes first.`}
            active
          />
          <Use
            name="Local Whisper (whisper.cpp)"
            detail={`Sent as the starting prompt, about ${WHISPER_PROMPT_TOKENS} tokens${usage ? `: ${usage.whisper} of ${usage.total}` : ""}.`}
            active
          />
          <Use
            name="AI answers, summaries and chat"
            detail={`A short spelling reference${usage ? `: the first ${usage.ai} of ${usage.total}` : ""}, about 800 characters.`}
            active
          />
        </ul>
        <div>
          <div className="ui-section mb-1.5">Not supported</div>
          <ul className="flex flex-col gap-1.5">
            {UNSUPPORTED.map((u) => (
              <li key={u.name} className="ui-body flex items-start gap-2 text-muted-foreground">
                <Minus className="mt-1 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  <span className="text-foreground/80">{u.name}</span>: {u.why}.
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <ConfirmDialog
        open={confirmClear}
        title="Remove every term?"
        body={`This empties ${scope === GLOBAL ? "the list for every meeting" : "this workspace's list"}. You can import a CSV again later.`}
        confirmLabel="Remove all"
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
