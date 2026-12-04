import { useEffect, useRef, useState } from "react";
import { Button, ConfirmDialog } from "../ui";
import { formatFileSize } from "../lib/utils";
import { formatDate, useT } from "../i18n";
import { openUpdateDialog } from "../hooks/useUpdater";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { showToast } from "../stores/toastStore";
import { messageOf } from "../lib/plainError";
import {
  PROBLEM_COPY,
  copyDate,
  fileNameOf,
  openDataFolder,
  problemDetail,
  isMissingCommand,
  restartApp,
  restoreDatabaseCopy,
  retryOpenDatabase,
  startWithNewDatabase,
  type DatabaseBackup,
  type DatabaseProblem,
} from "./databaseProblem";


type Working = "reopen" | "restart" | "open" | "restore" | "fresh";
type RestartWhy = "canOpen" | "copyBack" | "freshReady";
type Phase = { kind: "idle" } | { kind: "working"; what: Working } | { kind: "restart"; why: RestartWhy } | { kind: "error"; text: string } | { kind: "still" };

/** "12 Nov 2026, 09:40": the date of a copy, with the time, so two copies of one day differ. */
export function formatCopyDate(created_at: number): string {
  const d = copyDate(created_at);
  return formatDate(d, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function BackupRow({ backup, busy, onRestore }: { backup: DatabaseBackup; busy: boolean; onRestore: () => void }) {
  const t = useT("workspace");
  const when = formatCopyDate(backup.created_at);
  const counted = backup.meetings == null ? t("dbProblem.notCounted") : t("dbProblem.meetingCount", { count: backup.meetings });
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="ui-body font-medium text-foreground">{t("dbProblem.copyFrom", { when })}</p>
        <p className="ui-meta text-muted-foreground">
          {counted}, {formatFileSize(backup.bytes)}
        </p>
      </div>
      <Button variant="quiet" onClick={onRestore} disabled={busy} aria-label={t("dbProblem.restoreLabel", { when, counted })}>
        {t("dbProblem.restore")}
      </Button>
    </li>
  );
}

/**
 * Shown in place of the home when the meetings file can't be used. It says what
 * happened in one sentence, that nothing was deleted and where the file is, and
 * offers only the choices that fit that kind. Nothing here is a red alarm: the
 * data is safe, the question is what to do next.
 */
export function DatabaseProblemScreen({ problem }: { problem: DatabaseProblem }) {
  const t = useT("workspace");
  const copy = PROBLEM_COPY[problem.kind];
  const refresh = useWorkspaceStore((s) => s.refresh);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const restart = useRef<HTMLButtonElement | null>(null);
  const busy = phase.kind === "working";
  const fileName = fileNameOf(problem.path);
  const workingText = (what: Working) =>
    ({
      reopen: t("dbProblem.working.reopen"),
      restart: t("dbProblem.working.restart"),
      open: t("dbProblem.working.open"),
      restore: t("dbProblem.working.restore"),
      fresh: t("dbProblem.working.fresh"),
    })[what];

  // A screen reader lands on what happened; after a fix, on the one thing left to do.
  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (phase.kind === "restart") restart.current?.focus();
  }, [phase.kind]);

  const run = async (what: Working, action: () => Promise<void>, then: Phase) => {
    setPhase({ kind: "working", what });
    try {
      await action();
      setPhase(then);
    } catch (e) {
      setPhase({ kind: "error", text: messageOf(e) });
    }
  };

  // Locked: ask the backend to open the file again, then look. Without that command, a restart does the same.
  const recheck = async () => {
    setPhase({ kind: "working", what: "reopen" });
    let found: Awaited<ReturnType<typeof retryOpenDatabase>>;
    try {
      found = await retryOpenDatabase();
    } catch (e) {
      if (isMissingCommand(e)) {
        await run("restart", restartApp, { kind: "idle" });
        return;
      }
      setPhase({ kind: "error", text: messageOf(e) });
      return;
    }
    // It opens now, but the running app cannot take it in: say so and offer the restart.
    if (found?.ok && found.needs_restart) {
      setPhase({ kind: "restart", why: "canOpen" });
      return;
    }
    if (found && !found.ok) {
      setPhase({ kind: "still" });
      return;
    }
    await refresh();
    // Cleared: the home takes this screen's place. Still there: say so.
    const now = useWorkspaceStore.getState().database;
    if (now) setPhase({ kind: "still" });
    else showToast(t("dbProblem.reopened"), "success");
  };

  const openFolder = () => void run("open", openDataFolder, { kind: "idle" });

  if (phase.kind === "restart") {
    return (
      <Shell>
        <h1 ref={heading} tabIndex={-1} style={{ outline: "none" }} className="ui-title text-foreground">
          {t("dbProblem.restartTitle")}
        </h1>
        <p role="status" className="ui-body ui-measure mt-2 text-muted-foreground">
          {phase.why === "canOpen" ? t("dbProblem.restartCanOpen") : phase.why === "copyBack" ? t("dbProblem.restartCopyBack") : t("dbProblem.restartFreshReady")}
        </p>
        <div className="mt-5">
          <Button ref={restart} variant="primary" size="lg" onClick={() => void run("restart", restartApp, { kind: "idle" })} disabled={busy}>
            {t("dbProblem.restartNexq")}
          </Button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 ref={heading} tabIndex={-1} style={{ outline: "none" }} className="ui-title text-foreground">
        {copy.title}
      </h1>
      <p className="ui-body ui-measure mt-2 text-foreground">{copy.what}</p>
      <p className="ui-body ui-measure mt-3 text-muted-foreground">
        {t("dbProblem.nothingDeleted")}
      </p>
      <p className="ui-body mt-1 break-all rounded-lg bg-accent px-3 py-2 text-foreground" data-testid="db-path">
        {problem.path}
      </p>
      {problem.message && (
        <p className="ui-meta mt-2 text-muted-foreground">
          <span className="sr-only">{t("dbProblem.details")}</span>
          {problemDetail(problem)}
        </p>
      )}

      <div className="mt-6 space-y-6">
        {problem.kind === "unreadable" && (
          <section aria-labelledby="db-copies">
            <h2 id="db-copies" className="ui-section text-foreground">
              {t("dbProblem.restoreTitle")}
            </h2>
            {problem.backups.length > 0 ? (
              <ul className="mt-1 divide-y divide-border border-y border-border" aria-label={t("dbProblem.copiesLabel")}>
                {[...problem.backups].sort((x, y) => copyDate(y.created_at).getTime() - copyDate(x.created_at).getTime()).map((b) => (
                  <BackupRow
                    key={b.name}
                    backup={b}
                    busy={busy}
                    onRestore={() => void run("restore", () => restoreDatabaseCopy(b.name), { kind: "restart", why: "copyBack" })}
                  />
                ))}
              </ul>
            ) : (
              <p className="ui-body mt-1 text-muted-foreground">{t("dbProblem.noCopies")}</p>
            )}
          </section>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {problem.kind === "newer" && (
            <Button variant="primary" onClick={() => openUpdateDialog()}>
              {t("dbProblem.installNewer")}
            </Button>
          )}
          {problem.kind === "upgrade_failed" && (
            <Button variant="primary" onClick={() => void run("restart", restartApp, { kind: "idle" })} disabled={busy}>
              {t("dbProblem.tryAgain")}
            </Button>
          )}
          {problem.kind === "locked" && (
            <Button variant="primary" onClick={() => void recheck()} disabled={busy}>
              {t("dbProblem.tryAgain")}
            </Button>
          )}
          <Button variant="quiet" onClick={openFolder} disabled={busy}>
            {t("dbProblem.openFolder")}
          </Button>
          {problem.kind === "unreadable" && (
            <Button variant="ghost" onClick={() => setConfirmEmpty(true)} disabled={busy}>
              {t("dbProblem.startEmpty")}
            </Button>
          )}
        </div>

        <div aria-live="polite" className="min-h-[1.25rem]">
          {phase.kind === "working" && <p className="ui-meta text-muted-foreground">{workingText(phase.what)}</p>}
          {phase.kind === "still" && (
            <p role="status" className="ui-body text-foreground">
              {t("dbProblem.stillInUse")}
            </p>
          )}
          {phase.kind === "error" && (
            <p role="alert" className="ui-body text-foreground">
              {t("dbProblem.failed", { text: phase.text })}
            </p>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmEmpty}
        title={t("dbProblem.emptyTitle")}
        body={t("dbProblem.emptyBody", { fileName })}
        confirmLabel={t("dbProblem.emptyConfirm")}
        onCancel={() => setConfirmEmpty(false)}
        onConfirm={() => {
          setConfirmEmpty(false);
          void run("fresh", startWithNewDatabase, { kind: "restart", why: "freshReady" });
        }}
      />
    </Shell>
  );
}

/** One calm column, left aligned, with room: not a card, not a banner. */
function Shell({ children }: { children: React.ReactNode }) {
  const t = useT("workspace");
  return (
    <main className="h-full overflow-y-auto" aria-label={t("dbProblem.shellLabel")}>
      <div className="mx-auto max-w-[34rem] px-6 py-12">{children}</div>
    </main>
  );
}
