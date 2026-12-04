import { useEffect, useRef, useState } from "react";
import { Dialog, Button } from "../ui";
import { cn } from "../lib/utils";
import { markdownTitle, markdownToDoc } from "./doc/markdown";
import { countWords, docPlainText, type TpDoc } from "./doc/model";
import { useT } from "../i18n";
import { TruncatedText } from "../ui/TruncatedText";

interface Props {
  open: boolean;
  onClose: () => void;
  onImport: (result: { title: string; doc: TpDoc }) => Promise<void> | void;
}

const MAX_FILE_BYTES = 2_000_000;

/** Markdown from a file or pasted text becomes a new note. Links turn to text, images and HTML are dropped. */
export function ImportDialog({ open, onClose, onImport }: Props) {
  const t = useT("talkingPoints");
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement | null>(null);
  const picker = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setText("");
      setFileName("");
      setError(null);
      setBusy(false);
    }
  }, [open]);

  const words = text.trim() ? countWords(docPlainText(markdownToDoc(text))) : 0;

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_FILE_BYTES) {
      setError(t("import.tooLarge"));
      return;
    }
    try {
      setText(await f.text());
      setFileName(f.name.replace(/\.(md|markdown|txt)$/i, ""));
      setError(null);
    } catch {
      setError(t("import.unreadable"));
    }
  };

  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const doc = markdownToDoc(text);
      await onImport({ title: markdownTitle(text, fileName || t("import.fallbackTitle")), doc });
      onClose();
    } catch (e) {
      setError(typeof e === "string" ? e : e instanceof Error ? e.message : t("import.failed"));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("import.title")}
      description={t("import.description")}
      initialFocusRef={area}
      dismissible={!busy}
      size="lg"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("actions.cancel")}
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={!text.trim() || busy}>
            {t("import.submit")}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" onClick={() => picker.current?.click()}>
            {t("import.chooseFile")}
          </Button>
          <TruncatedText text={fileName ? `${fileName}` : t("import.fileHint")} className="ui-meta min-w-0 text-muted-foreground" />
          <input
            ref={picker}
            type="file"
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            className="sr-only"
            tabIndex={-1}
            aria-label={t("import.fileLabel")}
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        <textarea
          ref={area}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={t("import.textLabel")}
          placeholder={t("import.placeholder")}
          rows={10}
          spellCheck={false}
          className="ui-body block max-h-[50vh] w-full resize-y rounded-lg border border-border bg-background p-3 font-[inherit] outline-none ui-focus ui-r-lg"
        />
        <p className="ui-meta text-muted-foreground" aria-live="polite">
          {words > 0 ? t("import.willImport", { count: words }) : t("import.nothing")}
        </p>
        {error && (
          <p role="alert" className="ui-meta text-destructive">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
