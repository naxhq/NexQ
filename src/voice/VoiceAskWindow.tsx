import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, BookOpen, Check, ChevronDown, Copy, CornerDownLeft, Mic, NotebookPen, Square, SquarePen, TriangleAlert, X } from "lucide-react";
import {
  addWorkspaceText,
  getVoiceStatus,
  listWorkspaces,
  voiceAskClose,
  voiceAskConversation,
  voiceAskReset,
  voiceAskSend,
  voiceAskStop,
  voiceCancel,
  voiceInsertText,
  voiceToggle,
} from "../lib/ipc";
import { onVoiceAskReset, onVoiceAskToken, onVoiceAskTurn, onVoiceAskWorkspace, onVoiceStatus } from "../lib/events";
import { backendTextNow } from "../lib/backendMessage";
import { noRemoteImages } from "../lib/answerMarkdown";
import { isLinuxPlatform } from "../lib/shortcutLabel";
import { cn } from "../lib/utils";
import type { VoiceStatus, VoiceTurn, WorkspaceSummary } from "../lib/types";
import { useT } from "../i18n";
import { BubbleText, BubbleTitle, Menu, Tooltip, TruncatedText, type MenuItemSpec } from "../ui";
import { useVoiceStore } from "../stores/voiceStore";
import { SoundStrip, demoLevels } from "./SoundStrip";
import { playCue } from "./cues";
import { openSettingsInLauncher } from "./openSettings";
import { useVoiceKeyLabel } from "./useVoiceKeyLabel";
import { applyToken, applyTurn } from "./conversation";
import { askPreview } from "./preview";

const markdown: Components = {
  p: ({ children }) => <p className="[&:not(:first-child)]:mt-2.5">{children}</p>,
  ul: ({ children }) => <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-muted-foreground">{children}</ul>,
  ol: ({ children }) => <ol className="mt-2 list-decimal space-y-1 pl-5 marker:text-muted-foreground">{children}</ol>,
  h1: ({ children }) => <p className="mt-3 font-semibold">{children}</p>,
  h2: ({ children }) => <p className="mt-3 font-semibold">{children}</p>,
  h3: ({ children }) => <p className="mt-3 font-semibold">{children}</p>,
  code: ({ children, className }) =>
    className ? (
      <code className={cn("block", className)}>{children}</code>
    ) : (
      <code className="rounded-[5px] bg-white/[0.07] px-1 py-px font-mono text-[0.86em]">{children}</code>
    ),
  pre: ({ children }) => <pre className="mt-2.5 overflow-x-auto rounded-lg border border-white/[0.06] bg-black/30 px-3 py-2.5 font-mono text-[12.5px] leading-relaxed">{children}</pre>,
  blockquote: ({ children }) => <blockquote className="mt-2.5 border-l-2 border-white/15 pl-3 text-foreground/80">{children}</blockquote>,
  table: ({ children }) => (
    <div className="mt-2.5 max-w-full overflow-x-auto">
      <table className="w-full border-collapse text-left text-[13px]">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border-b border-white/10 px-2 py-1 font-semibold">{children}</th>,
  td: ({ children }) => <td className="border-b border-white/[0.06] px-2 py-1 align-top">{children}</td>,
};

// Last: images never load and links wait for a confirm, as in every other AI answer in NexQ.
Object.assign(markdown, noRemoteImages);

const Answer = memo(function Answer({ text }: { text: string }) {
  return (
    <div className="text-[14px] leading-[1.6] text-foreground/95 [overflow-wrap:anywhere]">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdown}>
        {text}
      </ReactMarkdown>
    </div>
  );
});

function IconAction({ label, onClick, children, done }: { label: string; onClick: () => void; children: React.ReactNode; done?: boolean }) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium text-muted-foreground outline-none transition-colors duration-150 hover:bg-white/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        {done ? <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" /> : children}
      </button>
    </Tooltip>
  );
}

/** A note's title from the question it answers. */
function noteTitle(question: string): string {
  const flat = question.replace(/\s+/g, " ").trim();
  return flat.length > 80 ? `${flat.slice(0, 79).trimEnd()}…` : flat;
}

/**
 * Insert: pastes the answer into the app the person was in. Beside it, a menu to save it as a note
 * of a workspace instead (the one the answer searched first).
 */
function InsertActions({ turn, workspaces }: { turn: VoiceTurn; workspaces: WorkspaceSummary[] }) {
  const t = useT("voice");
  const [note, setNote] = useState<{ ok: boolean; name: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const say = (ok: boolean, name: string) => {
    window.clearTimeout(timer.current);
    setNote({ ok, name });
    timer.current = window.setTimeout(() => setNote(null), ok ? 2200 : 4000);
  };
  const save = (w: WorkspaceSummary) => {
    addWorkspaceText(w.id, noteTitle(turn.question), turn.answer)
      .then(() => say(true, w.name))
      .catch(() => say(false, w.name));
  };
  const ordered = [...workspaces].sort((a, b) => Number(b.name === turn.workspace) - Number(a.name === turn.workspace));
  const items: MenuItemSpec[] = [
    { id: "app", label: t("ask.insertApp"), section: t("ask.insertInto"), icon: CornerDownLeft, onSelect: () => voiceInsertText(turn.answer).catch(() => {}) },
    ...ordered.map((w, i) => ({
      id: w.id,
      label: w.name,
      section: i === 0 ? t("ask.saveTo") : undefined,
      icon: NotebookPen,
      onSelect: () => save(w),
    })),
  ];
  return (
    <>
      <div className="flex items-center">
        <IconAction label={t("ask.insertHelp")} onClick={() => voiceInsertText(turn.answer).catch(() => {})}>
          <CornerDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("ask.insert")}</span>
        </IconAction>
        <Menu
          items={items}
          label={t("ask.insertMenu")}
          renderTrigger={(props, { open }) => (
            <Tooltip content={t("ask.insertMenu")}>
              <button
                {...props}
                type="button"
                aria-label={t("ask.insertMenu")}
                className={cn(
                  "-ml-1 flex h-7 w-5 items-center justify-center rounded-md outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/60",
                  open ? "bg-white/[0.08] text-foreground" : "text-muted-foreground hover:bg-white/[0.06] hover:text-foreground",
                )}
              >
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              </button>
            </Tooltip>
          )}
        />
      </div>
      {note && (
        <span role="status" className="voice-fade-in flex min-w-0 items-center gap-1 pl-1 text-[12px] text-muted-foreground">
          {note.ok ? <Check className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" /> : <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />}
          <TruncatedText text={note.ok ? t("ask.saved", { name: note.name }) : t("ask.saveFailed", { name: note.name })} bare className="min-w-0" />
        </span>
      )}
    </>
  );
}

function TurnView({ turn, last, workspaces }: { turn: VoiceTurn; last: boolean; workspaces: WorkspaceSummary[] }) {
  const t = useT("voice");
  const [copied, setCopied] = useState(false);
  const working = turn.status === "searching" || turn.status === "answering";
  const copy = () => {
    navigator.clipboard
      .writeText(turn.answer)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1400);
      })
      .catch(() => {});
  };
  return (
    <article className={cn("voice-fade-in flex flex-col gap-3", !last && "pb-2")}>
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-white/[0.07] px-3.5 py-2 text-[14px] leading-snug text-foreground [overflow-wrap:anywhere]">
          {turn.spoken && <Mic className="mr-1.5 inline h-3 w-3 -translate-y-px text-muted-foreground" aria-label={t("ask.spoken")} />}
          {turn.question}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        {turn.status === "searching" && <p className="voice-shimmer-text text-[13px]">{t("ask.searching")}</p>}
        {turn.answer && <Answer text={turn.answer} />}
        {turn.status === "answering" && !turn.answer && <p className="voice-shimmer-text text-[13px]">{t("ask.thinking")}</p>}
        {turn.status === "failed" && turn.error && (
          <p className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/[0.08] px-3 py-2 text-[13px] text-foreground/90">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            <span>{backendTextNow(turn.error)}</span>
          </p>
        )}
        {turn.status === "stopped" && <p className="text-[12px] text-muted-foreground">{t("ask.stopped")}</p>}

        {!working && (turn.sources.length > 0 || (turn.searched && turn.status !== "stopped")) && (
          <div className="flex flex-wrap items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            {turn.workspace && <span className="mr-0.5 text-[12px] font-medium text-muted-foreground">{turn.workspace}</span>}
            {turn.sources.length === 0 ? (
              <span className="text-[12px] text-muted-foreground">{t("ask.noExcerpts")}</span>
            ) : (
              uniqueSources(turn).map((s) => (
                <Tooltip
                  key={s.name}
                  content={
                    <>
                      <BubbleTitle>{s.name}</BubbleTitle>
                      <BubbleText>{s.preview}</BubbleText>
                    </>
                  }
                >
                  <span tabIndex={0} className="flex max-w-[180px] rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[12px] text-foreground/80 outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
                    <TruncatedText text={s.name} bare className="min-w-0" />
                  </span>
                </Tooltip>
              ))
            )}
          </div>
        )}

        {turn.status === "done" && turn.answer && (
          <div className="-ml-2 flex items-center gap-0.5">
            <IconAction label={t("ask.copy")} onClick={copy} done={copied}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            </IconAction>
            <InsertActions turn={turn} workspaces={workspaces} />
            {turn.model && <TruncatedText text={turn.model} className="ml-auto min-w-0 pl-2 text-[11px] text-muted-foreground/70" />}
          </div>
        )}
      </div>
    </article>
  );
}

/** One chip per document (an answer often uses several excerpts of one file). */
function uniqueSources(turn: VoiceTurn) {
  const seen = new Set<string>();
  return turn.sources.filter((s) => (seen.has(s.name) ? false : (seen.add(s.name), true)));
}

/** The documents the next question searches: a menu to pick a workspace's, or none. */
function DocumentsMenu({ workspaces }: { workspaces: WorkspaceSummary[] }) {
  const t = useT("voice");
  const options = useVoiceStore((s) => s.settings.ask_options);
  const defaultWs = workspaces.find((w) => w.is_default);
  const current = workspaces.find((w) => w.id === options.workspace_id) ?? defaultWs;
  const label = options.use_documents ? (current?.name ?? t("ask.docs.default")) : t("ask.docs.off");
  const set = (patch: Partial<typeof options>) => useVoiceStore.getState().update({ ask_options: patch });
  const items: MenuItemSpec[] = [
    ...workspaces.map((w, i) => ({
      id: w.id,
      label: w.name,
      section: i === 0 ? t("ask.docs.section") : undefined,
      checked: options.use_documents && (current?.id === w.id),
      // By its id, the default one too: the next question searches the same, whatever becomes the default.
      onSelect: () => set({ use_documents: true, workspace_id: w.id }),
    })),
    { id: "off", label: t("ask.docs.offItem"), separatorBefore: workspaces.length > 0, checked: !options.use_documents, onSelect: () => set({ use_documents: false }) },
  ];
  return (
    <Menu
      items={items}
      label={t("ask.docs.menu")}
      renderTrigger={(props, { open }) => (
        <button
          {...props}
          type="button"
          className={cn(
            "flex h-7 min-w-0 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/60",
            open ? "bg-white/[0.08] text-foreground" : "text-muted-foreground hover:bg-white/[0.06] hover:text-foreground",
          )}
        >
          <BookOpen className={cn("h-3.5 w-3.5 shrink-0", options.use_documents && "text-primary")} aria-hidden="true" />
          <TruncatedText text={label} bare className="min-w-0" />
          <ChevronDown className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
        </button>
      )}
    />
  );
}

/**
 * The voice question window: the conversation with the AI. A question comes from the voice key (spoken)
 * or the box at the bottom (typed); the answer streams in, with the documents it used.
 */
export function VoiceAsk({ demo }: { demo?: { turns: VoiceTurn[]; status: VoiceStatus } } = {}) {
  const t = useT("voice");
  const [turns, setTurns] = useState<VoiceTurn[]>(demo?.turns ?? []);
  const [status, setStatus] = useState<VoiceStatus>(demo?.status ?? { phase: "idle" });
  const [draft, setDraft] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const sounds = useVoiceStore((s) => s.settings.sounds);
  const savedKey = useVoiceKeyLabel("ask");
  const keyLabel = demo ? "Ctrl+Alt+Shift+A" : savedKey;
  const levels = demo ? demoLevels : undefined;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);

  // The workspaces, read again each time the window comes forward (one may have been added).
  useEffect(() => {
    if (demo) return;
    const read = () =>
      listWorkspaces()
        .then((list) => setWorkspaces(list.filter((w) => !w.archived)))
        .catch(() => {});
    read();
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, []);

  useEffect(() => {
    if (demo) return;
    void useVoiceStore.getState().load();
    let gone = false;
    const offs: Array<() => void> = [];
    const keep = (p: Promise<() => void>) => p.then((fn) => (gone ? fn() : offs.push(fn))).catch(() => {});
    voiceAskConversation().then((list) => !gone && setTurns(list)).catch(() => {});
    getVoiceStatus().then((s) => !gone && setStatus(s)).catch(() => {});
    keep(onVoiceStatus(setStatus));
    // The answer's pieces come many a second: they are put together and drawn once a frame (each draw
    // lays the whole answer out again). A turn event carries the whole turn, pieces included.
    const pending = new Map<string, string>();
    let frame = 0;
    const flush = () => {
      frame = 0;
      const pieces = [...pending];
      pending.clear();
      if (pieces.length) setTurns((list) => pieces.reduce((l, [id, delta]) => applyToken(l, id, delta), list));
    };
    keep(onVoiceAskTurn(({ index, turn }) => {
      pending.delete(turn.request_id);
      setTurns((list) => applyTurn(list, index, turn));
    }));
    keep(onVoiceAskToken(({ request_id, delta }) => {
      pending.set(request_id, (pending.get(request_id) ?? "") + delta);
      frame ||= requestAnimationFrame(flush);
    }));
    keep(onVoiceAskReset(() => {
      pending.clear();
      setTurns([]);
    }));
    offs.push(() => cancelAnimationFrame(frame));
    // A question named its workspace: the next ones search it too.
    keep(onVoiceAskWorkspace((id) => useVoiceStore.getState().update({ ask_options: { use_documents: true, workspace_id: id } })));
    return () => {
      gone = true;
      offs.forEach((fn) => fn());
    };
  }, []);

  const askStatus = status.phase !== "idle" && status.mode === "ask" ? status : null;
  const listening = askStatus?.phase === "listening";
  const transcribing = askStatus?.phase === "transcribing";
  const answering = turns.some((turn) => turn.status === "searching" || turn.status === "answering");

  // The start and stop sounds.
  const previous = useRef(askStatus?.phase);
  useEffect(() => {
    const was = previous.current;
    previous.current = askStatus?.phase;
    if (!sounds || was === askStatus?.phase) return;
    if (askStatus?.phase === "listening") playCue("start");
    else if (was === "listening") playCue("stop");
  }, [sounds, askStatus?.phase]);

  // The newest turn stays in view while it is written, unless the person scrolled up to read.
  const pinned = useRef(true);
  const lastAnswerLength = turns.length ? turns[turns.length - 1].answer.length : 0;
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [turns.length, lastAnswerLength, listening]);
  const onScroll = () => {
    const el = listRef.current;
    if (el) pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  };

  // The box grows with its text, up to five lines.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [draft]);

  const send = useCallback(() => {
    const text = draft.trim();
    if (!text || answering) return;
    setSendError(null);
    pinned.current = true;
    voiceAskSend(text)
      .then(() => setDraft(""))
      .catch((e) => setSendError(backendTextNow(e)));
  }, [draft, answering]);

  const close = useCallback(() => {
    voiceAskClose().catch(() => {});
  }, []);

  // Escape: drop the take, else stop the answer, else close.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      if (listening || transcribing) voiceCancel().catch(() => {});
      else if (answering) voiceAskStop().catch(() => {});
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listening, transcribing, answering, close]);

  const onInputKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const statusError = askStatus?.phase === "error" ? backendTextNow(askStatus.error) : askStatus?.phase === "nothing" ? t("ask.nothing") : null;
  const noModel = askStatus?.phase === "error" && askStatus.error.code === "voice.noModel";
  const empty = turns.length === 0;

  return (
    <div className="dark fixed inset-0 p-2 text-foreground">
      <section
        aria-label={t("ask.title")}
        className={cn(
          "voice-window-in flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[hsl(228_22%_8%/0.97)] shadow-[0_18px_48px_-12px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.04)]",
          !isLinuxPlatform() && "backdrop-blur-2xl",
        )}
      >
        <header data-tauri-drag-region className="flex h-11 shrink-0 items-center gap-1 border-b border-white/[0.06] pl-3.5 pr-1.5">
          <h1 data-tauri-drag-region className="mr-1 text-[13px] font-semibold tracking-[-0.005em]">
            {t("ask.title")}
          </h1>
          <DocumentsMenu workspaces={workspaces} />
          <div data-tauri-drag-region className="h-full flex-1" />
          {!empty && (
            <Tooltip content={t("ask.newConversation")}>
              <button
                type="button"
                aria-label={t("ask.newConversation")}
                onClick={() => voiceAskReset().catch(() => {})}
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors duration-150 hover:bg-white/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                <SquarePen className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </Tooltip>
          )}
          <Tooltip content={t("ask.close")}>
            <button
              type="button"
              aria-label={t("ask.close")}
              onClick={close}
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors duration-150 hover:bg-white/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </Tooltip>
        </header>

        <div ref={listRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
          {empty ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
              {listening || transcribing ? (
                <>
                  <SoundStrip live={listening} working={transcribing} source={levels} className="scale-[1.6] text-foreground/90" />
                  <p className="mt-3 text-[13px] text-muted-foreground">{listening ? (keyLabel ? t("ask.listeningHint", { keys: keyLabel }) : t("ask.listening")) : t("ask.transcribing")}</p>
                </>
              ) : (
                <>
                  <p className="text-[15px] font-semibold tracking-[-0.01em]">{t("ask.emptyTitle")}</p>
                  <p className="max-w-[36ch] text-[13px] leading-relaxed text-muted-foreground">
                    {keyLabel ? t("ask.emptyBody", { keys: keyLabel }) : t("ask.emptyBodyNoKey")}
                  </p>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {turns.map((turn, i) => (
                <TurnView key={turn.request_id} turn={turn} last={i === turns.length - 1} workspaces={workspaces} />
              ))}
            </div>
          )}
        </div>

        <footer className="shrink-0 px-3 pb-3">
          {(statusError || sendError) && (
            <div className="voice-fade-in mb-2 flex items-center gap-2 px-1 text-[12px] text-muted-foreground">
              <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
              <TruncatedText text={sendError ?? statusError ?? ""} lines={2} className="min-w-0 flex-1" />
              {noModel && (
                <button type="button" onClick={() => openSettingsInLauncher("llm").catch(() => {})} className="shrink-0 font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60">
                  {t("ask.chooseModel")}
                </button>
              )}
            </div>
          )}
          {listening || transcribing ? (
            <div className="flex h-12 items-center gap-3 rounded-xl border border-success/25 bg-white/[0.03] pl-3.5 pr-1.5">
              <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                {listening && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-50 motion-reduce:hidden" />}
                <span className={cn("relative inline-flex h-2 w-2 rounded-full", listening ? "bg-success" : "bg-muted-foreground")} />
              </span>
              {!empty && <SoundStrip live={listening} working={transcribing} source={levels} className="text-foreground/90" />}
              <TruncatedText text={listening ? t("ask.listening") : t("ask.transcribing")} className="min-w-0 flex-1 text-[12px] text-muted-foreground" />
              {listening && (
                <button
                  type="button"
                  onClick={() => voiceToggle("ask").catch(() => {})}
                  className="h-8 shrink-0 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground outline-none transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  {t("ask.send")}
                </button>
              )}
              <Tooltip content={t("ask.cancelTake")}>
                <button
                  type="button"
                  aria-label={t("ask.cancelTake")}
                  onClick={() => voiceCancel().catch(() => {})}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors duration-150 hover:bg-white/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </Tooltip>
            </div>
          ) : (
            <div className="flex items-end gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] py-1.5 pl-3.5 pr-1.5 transition-colors duration-150 focus-within:border-white/20">
              <textarea
                ref={inputRef}
                value={draft}
                rows={1}
                autoFocus
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onInputKey}
                placeholder={empty ? t("ask.placeholder") : t("ask.placeholderFollowUp")}
                aria-label={t("ask.inputLabel")}
                className="max-h-[132px] min-h-[24px] flex-1 resize-none bg-transparent py-1.5 text-[14px] leading-6 text-foreground outline-none placeholder:text-muted-foreground/70"
              />
              <Tooltip content={keyLabel ? t("ask.speakWithKey", { keys: keyLabel }) : t("ask.speak")}>
                <button
                  type="button"
                  aria-label={t("ask.speak")}
                  onClick={() => voiceToggle("ask").catch(() => {})}
                  disabled={answering}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors duration-150 hover:bg-white/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-40"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                </button>
              </Tooltip>
              {answering ? (
                <Tooltip content={t("ask.stop")}>
                  <button
                    type="button"
                    aria-label={t("ask.stop")}
                    onClick={() => voiceAskStop().catch(() => {})}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-foreground outline-none transition-colors duration-150 hover:bg-white/[0.12] focus-visible:ring-2 focus-visible:ring-ring/60"
                  >
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  </button>
                </Tooltip>
              ) : (
                <button
                  type="button"
                  aria-label={t("ask.send")}
                  onClick={send}
                  disabled={!draft.trim()}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground outline-none transition-[filter,opacity,transform] duration-150 hover:brightness-110 active:scale-[0.95] focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-30"
                >
                  <ArrowUp className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </footer>
      </section>
    </div>
  );
}

/** The question window's root: transparent around its rounded panel. */
export function VoiceAskWindow() {
  const demo = import.meta.env.DEV ? askPreview() : undefined;
  useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.style.background = demo ? "hsl(220 14% 84%)" : "transparent";
    document.body.style.background = "transparent";
  }, [demo]);
  return <VoiceAsk demo={demo} />;
}
