import { useEffect, useId, useState } from "react";
import { ChevronDown, Loader2, Pencil, Wrench, X } from "lucide-react";
import type { McpServer } from "../lib/types";
import { useT } from "../i18n";
import { Button, Switch, Tooltip } from "../ui";
import { TruncatedText } from "../ui/TruncatedText";
import { checkErrorText } from "../lib/sourcesText";

interface McpServerCardProps {
  server: McpServer;
  checking: boolean;
  onToggle: (enabled: boolean) => void;
  onCheck: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onToolToggle: (toolName: string, allowed: boolean) => void;
  /** Open the tool list (a new server's first successful Check). */
  autoOpen?: boolean;
}

/** `node s.js` or the URL. */
function summaryOf(server: McpServer): string {
  const t = server.transport;
  return t.type === "stdio" ? [t.command, ...t.args].join(" ") : t.url;
}

export function McpServerCard({ server, checking, onToggle, onCheck, onEdit, onRemove, onToolToggle, autoOpen = false }: McpServerCardProps) {
  const t = useT("settings-sources");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (autoOpen) setOpen(true);
  }, [autoOpen]);
  const statusId = useId();
  const [confirmRemove, setConfirmRemove] = useState(false);

  const status = ((): { text: string; tone: "ok" | "bad" | "quiet" } => {
    if (checking) return { text: t("server.checking"), tone: "quiet" };
    if (server.needs_sign_in) return { text: t("server.needsSignIn"), tone: "bad" };
    const c = server.last_check;
    if (!c) return { text: server.enabled ? t("server.notChecked") : t("server.notCheckedYet"), tone: "quiet" };
    if (c.ok) return { text: t("server.ready", { count: c.tool_count }), tone: "ok" };
    return { text: t("server.failed", { error: checkErrorText(c) ?? t("server.didNotStart") }), tone: "bad" };
  })();
  const ready = !!server.last_check?.ok && !server.needs_sign_in;
  // Off until a Check works; one that is on can always be switched off.
  const cantEnable = !server.enabled && !ready;
  const allowed = server.tools.filter((tool) => tool.allowed).length;
  const toolsId = `mcp-tools-${server.id}`;

  return (
    <div
      className={`rounded-xl border bg-secondary/20 p-3 transition-colors hover:bg-secondary/30 ${
        status.tone === "bad" ? "border-destructive/30" : "border-border/40"
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <Wrench className="h-4 w-4 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <TruncatedText as="div" text={server.label} className="text-sm font-medium text-foreground" />
          <TruncatedText as="div" text={summaryOf(server)} className="rounded font-mono text-xs text-muted-foreground outline-none ui-focus" tabIndex={0} />
          <div
            id={statusId}
            role="status"
            className={`mt-1 flex items-center gap-1.5 text-xs ${
              status.tone === "ok" ? "text-success" : status.tone === "bad" ? "text-destructive" : "text-muted-foreground/80"
            }`}
          >
            {checking && <Loader2 className="h-3 w-3 animate-spin" />}
            <span>{status.text}</span>
          </div>
        </div>
        <div className="flex items-center gap-2.5 pt-0.5">
          <Tooltip content={cantEnable ? t("server.switchBlocked") : t("server.switchHelp")}>
            <span className="inline-flex">
              <Switch checked={server.enabled} disabled={cantEnable} onChange={onToggle} aria-label={t("server.use", { name: server.label })} />
            </span>
          </Tooltip>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-11">
        <Tooltip content={t("server.checkHelp")}>
          <Button size="sm" onClick={onCheck} disabled={checking || server.needs_sign_in}>
            {t("server.check")}
          </Button>
        </Tooltip>
        <Tooltip content={t("server.editHelp")}>
          <Button size="sm" variant="ghost" onClick={onEdit} aria-label={t("server.edit", { name: server.label })}>
            <Pencil className="h-3 w-3" />
            {t("server.editLabel")}
          </Button>
        </Tooltip>
        <Tooltip content={confirmRemove ? t("server.removeConfirmHelp") : t("server.removeHelp")}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              if (confirmRemove) onRemove();
              else {
                setConfirmRemove(true);
                setTimeout(() => setConfirmRemove(false), 3000);
              }
            }}
            aria-label={confirmRemove ? t("server.confirmRemove", { name: server.label }) : t("server.remove", { name: server.label })}
            className={confirmRemove ? "bg-destructive/15 text-destructive hover:bg-destructive/20 hover:text-destructive" : undefined}
          >
            {confirmRemove ? (
              t("server.removeAsk")
            ) : (
              <>
                <X className="h-3 w-3" />
                {t("server.removeLabel")}
              </>
            )}
          </Button>
        </Tooltip>
        {server.tools.length > 0 && (
          <Tooltip content={t("server.toolsHelp")}>
            <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={toolsId} className="ml-auto">
              <span>{t("server.toolsAllowed", { allowed, count: server.tools.length })}</span>
              <ChevronDown className={`h-3 w-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
            </Button>
          </Tooltip>
        )}
      </div>

      {open && server.tools.length > 0 && (
        <ul id={toolsId} className="mt-2 space-y-1 pl-11">
          {server.tools.map((tool) => (
            <li key={tool.name} className="flex items-center justify-between gap-3 rounded-md px-2 py-1 hover:bg-accent/20">
              <TruncatedText text={tool.name} className="font-mono text-xs text-foreground/90" />
              <Tooltip content={t("server.toolHelp")}>
                <span className="inline-flex">
                  <Switch checked={tool.allowed} onChange={(next) => onToolToggle(tool.name, next)} aria-label={t("server.allow", { name: tool.name })} />
                </span>
              </Tooltip>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
