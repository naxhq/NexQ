import { useEffect, useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import type { ClaudeCodeMcpServer, FormPair, McpServer, McpServerForm } from "../lib/types";
import {
  checkMcpServer,
  classifySecretNames,
  discardPendingMcpServers,
  importClaudeCodeMcpServers,
  importMcpServersJson,
  listClaudeCodeMcpServers,
  saveMcpServerForm,
} from "../lib/ipc";
import { useT } from "../i18n";
import { useSecretStore } from "../lib/secretStore";
import { Button, IconButton, Segmented, SettingRow, Tooltip } from "../ui";
import { SourcesModal } from "./SourcesModal";
import { showToast } from "../stores/toastStore";
import { addMcpServers, alreadyInSettingsText, errorText, replaceMcpServer } from "./sourcesActions";
import { TruncatedText } from "../ui/TruncatedText";
import { checkErrorText } from "../lib/sourcesText";
import { isBackendCode } from "../lib/backendMessage";

type Tab = "json" | "form" | "claude";

interface AddMcpServerDialogProps {
  onClose: () => void;
  /**
   * Called after servers were added or an edit was saved. `alreadySaved` are the
   * ones Settings already had (only linked into the workspace, nothing new to check).
   */
  onAdded?: (servers: McpServer[], alreadySaved: McpServer[]) => void;
  /** Edit this server (the form only). */
  editing?: McpServer;
}

const inputClass =
  "w-full rounded-lg border border-border/50 bg-background/50 px-2.5 py-1.5 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground/50 focus-visible:border-primary/50 focus-visible:ring-1 focus-visible:ring-primary/30";

/** The form of an existing server, with its secrets blank (they are not kept here). */
function formOf(s: McpServer): { form: McpServerForm } {
  return {
    form: {
      id: s.id,
      key: s.key,
      label: s.label,
      transport: s.transport,
      env: s.env.map((e) => ({ name: e.name, value: e.secret ? "" : (e.value ?? "") })),
      headers: s.transport.type === "http" ? s.transport.header_names.map((name) => ({ name, value: "" })) : [],
    },
  };
}

export function AddMcpServerDialog({ onClose, onAdded, editing }: AddMcpServerDialogProps) {
  const t = useT("settings-sources");
  const secretStore = useSecretStore();
  const [tab, setTab] = useState<Tab>("json");
  const edit = editing ? formOf(editing).form : null;

  // ── Paste JSON ──
  const [json, setJson] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);

  // ── Form ──
  const [label, setLabel] = useState(edit?.label ?? "");
  const [kind, setKind] = useState<"stdio" | "http">(edit?.transport.type ?? "stdio");
  const [command, setCommand] = useState(edit?.transport.type === "stdio" ? edit.transport.command : "");
  const [argsText, setArgsText] = useState(edit?.transport.type === "stdio" ? edit.transport.args.join("\n") : "");
  const [url, setUrl] = useState(edit?.transport.type === "http" ? edit.transport.url : "");
  const [env, setEnv] = useState<FormPair[]>(edit?.env ?? []);
  const [headers, setHeaders] = useState<FormPair[]>(edit?.headers ?? []);
  const [formError, setFormError] = useState<string | null>(null);
  const [secretsError, setSecretsError] = useState<string | null>(null);
  const [checkResult, setCheckResult] = useState<{ ok: boolean; text: string } | null>(null);

  // ── Claude Code import ──
  const [ccServers, setCcServers] = useState<ClaudeCodeMcpServer[] | null>(null);
  const [ccError, setCcError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const [busy, setBusy] = useState<"json" | "form" | "check" | "claude" | null>(null);

  useEffect(() => {
    if (tab !== "claude" || ccServers || ccError) return;
    listClaudeCodeMcpServers()
      .then(setCcServers)
      .catch((e) => setCcError(errorText(e)));
  }, [tab, ccServers, ccError]);

  const tabs: Array<{ id: Tab; label: string; help: string }> = editing
    ? [{ id: "form", label: t("dialog.tabs.settings"), help: t("dialog.tabs.settingsHelp") }]
    : [
        { id: "json", label: t("dialog.tabs.json"), help: t("dialog.tabs.jsonHelp") },
        { id: "form", label: t("dialog.tabs.form"), help: t("dialog.tabs.formHelp") },
        { id: "claude", label: t("dialog.tabs.claude"), help: t("dialog.tabs.claudeHelp") },
      ];
  const activeTab: Tab = editing ? "form" : tab;

  // Which variable names hold a secret is the backend's call. A name it hasn't
  // answered for yet is hidden like a secret until it has.
  const [secretFlags, setSecretFlags] = useState<Record<string, boolean>>({});
  const envNames = env.map((p) => p.name.trim()).filter(Boolean);
  const envNamesKey = envNames.join("|");
  useEffect(() => {
    const unknown = envNames.filter((n) => !(n in secretFlags));
    if (unknown.length === 0) return;
    classifySecretNames(unknown)
      .then((flags) =>
        setSecretFlags((prev) => ({ ...prev, ...Object.fromEntries(unknown.map((n, i) => [n, flags[i] === true])) })),
      )
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [envNamesKey]);

  const finish = async (servers: McpServer[], replace = false) => {
    let alreadySaved: McpServer[] = [];
    try {
      if (replace) for (const s of servers) await replaceMcpServer(s);
      else alreadySaved = await addMcpServers(servers);
    } catch (e) {
      // Not saved: the backend must not keep their keys.
      if (!replace) void discardPendingMcpServers(servers.map((s) => s.id)).catch(() => {});
      throw e;
    }
    if (alreadySaved.length > 0) showToast(alreadyInSettingsText(), "info");
    onAdded?.(servers, alreadySaved);
    onClose();
  };

  const submitJson = async () => {
    setBusy("json");
    setJsonError(null);
    try {
      const servers = await importMcpServersJson(json);
      await finish(servers);
    } catch (e) {
      setJsonError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const buildForm = (): McpServerForm => ({
    id: edit?.id ?? null,
    key: edit?.key ?? null,
    label: label.trim(),
    transport:
      kind === "stdio"
        ? { type: "stdio", command: command.trim(), args: argsText.split(/\r?\n/).map((a) => a.trim()).filter(Boolean) }
        : { type: "http", url: url.trim(), header_names: headers.map((h) => h.name.trim()).filter(Boolean) },
    env: env.filter((p) => p.name.trim()).map((p) => ({ name: p.name.trim(), value: p.value })),
    headers: kind === "http" ? headers.filter((p) => p.name.trim()).map((p) => ({ name: p.name.trim(), value: p.value })) : [],
  });

  const formReady = label.trim() !== "" && (kind === "stdio" ? command.trim() !== "" : url.trim() !== "");

  const submitForm = async () => {
    setBusy("form");
    setFormError(null);
    setSecretsError(null);
    try {
      const saved = await saveMcpServerForm(buildForm());
      await finish([saved], !!editing);
    } catch (e) {
      const text = errorText(e);
      if (isBackendCode(e, "sources.formSecretsReset")) setSecretsError(text);
      else setFormError(text);
    } finally {
      setBusy(null);
    }
  };

  const checkForm = async () => {
    setBusy("check");
    setCheckResult(null);
    try {
      const result = await checkMcpServer(edit?.id ?? null, buildForm());
      const c = result.last_check;
      setCheckResult(
        c?.ok
          ? { ok: true, text: t("server.ready", { count: c.tool_count }) }
          : { ok: false, text: t("server.failed", { error: checkErrorText(c) ?? t("server.didNotStart") }) },
      );
    } catch (e) {
      setCheckResult({ ok: false, text: t("server.failed", { error: errorText(e) }) });
    } finally {
      setBusy(null);
    }
  };

  const submitClaude = async () => {
    setBusy("claude");
    setCcError(null);
    try {
      const servers = await importClaudeCodeMcpServers([...picked]);
      await finish(servers);
    } catch (e) {
      setCcError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SourcesModal title={editing ? t("dialog.editTitle", { name: editing.label }) : t("dialog.addTitle")} onClose={onClose} wide>
      {!editing && (
        <div role="tablist" aria-label={t("dialog.tabsLabel")} className="mb-4 flex rounded-lg border border-border/50 bg-secondary/30 p-0.5">
          {tabs.map((tabItem) => (
            <Tooltip key={tabItem.id} content={tabItem.help}>
              <button
                type="button"
                role="tab"
                aria-selected={tab === tabItem.id}
                onClick={() => setTab(tabItem.id)}
                className={`ui-focus flex-1 cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium outline-none transition-all duration-150 ${
                  tab === tabItem.id ? "bg-primary text-primary-foreground shadow-sm shadow-primary/20" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tabItem.label}
              </button>
            </Tooltip>
          ))}
        </div>
      )}

      {activeTab === "json" && (
        <div role="tabpanel" className="space-y-1">
          <SettingRow
            layout="stacked"
            label={t("json.label")}
            description={t("json.description")}
            help={{ body: t("json.help", secretStore) }}
          >
            {({ controlId }) => (
              <textarea
                id={controlId}
                value={json}
                onChange={(e) => setJson(e.target.value)}
                rows={9}
                spellCheck={false}
                placeholder={'{\n  "mcpServers": {\n    "notes": { "command": "node", "args": ["server.js"] }\n  }\n}'}
                className={`${inputClass} resize-none font-mono`}
              />
            )}
          </SettingRow>
          {jsonError && (
            <p role="alert" className="text-xs text-destructive">
              {jsonError}
            </p>
          )}
          <div className="flex justify-end pt-2">
            <Tooltip content={t("json.addHelp")}>
              <Button variant="primary" onClick={submitJson} disabled={!json.trim() || busy === "json"}>
                {busy === "json" ? t("json.adding") : t("json.add")}
              </Button>
            </Tooltip>
          </div>
        </div>
      )}

      {activeTab === "form" && (
        <div role="tabpanel" className="space-y-1">
          <SettingRow layout="stacked" label={t("form.name.label")} help={{ body: t("form.name.help") }}>
            {({ controlId }) => (
              <input id={controlId} value={label} onChange={(e) => setLabel(e.target.value)} className={inputClass} placeholder={t("form.name.placeholder")} />
            )}
          </SettingRow>

          <SettingRow layout="stacked" label={t("form.type.label")} help={{ body: t("form.type.help"), defaultValue: t("form.type.command") }}>
            <Segmented
              label={t("form.type.group")}
              value={kind}
              onChange={setKind}
              options={[
                { value: "stdio", label: t("form.type.command"), disabled: !!editing && editing.transport.type !== "stdio" },
                { value: "http", label: t("form.type.url"), disabled: !!editing && editing.transport.type !== "http" },
              ]}
            />
          </SettingRow>

          {kind === "stdio" ? (
            <>
              <SettingRow layout="stacked" label={t("form.command.label")} help={{ body: t("form.command.help") }}>
                {({ controlId }) => (
                  <input id={controlId} value={command} onChange={(e) => setCommand(e.target.value)} className={`${inputClass} font-mono`} placeholder={t("form.command.placeholder")} />
                )}
              </SettingRow>
              <SettingRow layout="stacked" label={t("form.args.label")} help={{ body: t("form.args.help") }}>
                {({ controlId }) => (
                  <textarea
                    id={controlId}
                    value={argsText}
                    onChange={(e) => setArgsText(e.target.value)}
                    rows={3}
                    spellCheck={false}
                    className={`${inputClass} resize-none font-mono`}
                    placeholder={"server.js\n--read-only"}
                  />
                )}
              </SettingRow>
            </>
          ) : (
            <SettingRow layout="stacked" label={t("form.url.label")} help={{ body: t("form.url.help") }}>
              {({ controlId }) => (
                <input id={controlId} value={url} onChange={(e) => setUrl(e.target.value)} className={`${inputClass} font-mono`} placeholder="https://example.com/mcp" />
              )}
            </SettingRow>
          )}

          <PairList
            kind={kind === "http" ? "headers" : "env"}
            pairs={kind === "http" ? headers : env}
            onChange={kind === "http" ? setHeaders : setEnv}
            isSecret={(name) => kind === "http" || (name.trim() !== "" && secretFlags[name.trim()] !== false)}
            keepHint={!!editing}
            invalidSecrets={!!secretsError}
          />

          {secretsError && (
            <p role="alert" className="text-xs text-destructive">
              {secretsError}
            </p>
          )}
          {formError && (
            <p role="alert" className="text-xs text-destructive">
              {formError}
            </p>
          )}
          {/* Always in the page, so a screen reader announces what lands in it. */}
          <p role="status" className={checkResult ? `text-xs ${checkResult.ok ? "text-success" : "text-destructive"}` : "sr-only"}>
            {checkResult?.text}
          </p>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Tooltip content={t("form.checkHelp")}>
              <Button onClick={checkForm} disabled={!formReady || busy !== null}>
                {busy === "check" && <Loader2 className="h-3 w-3 animate-spin" />}
                {t("form.check")}
              </Button>
            </Tooltip>
            <Tooltip content={editing ? t("form.saveHelp") : t("form.addHelp")}>
              <Button variant="primary" onClick={submitForm} disabled={!formReady || busy !== null}>
                {busy === "form" ? t("form.saving") : editing ? t("form.save") : t("form.add")}
              </Button>
            </Tooltip>
          </div>
        </div>
      )}

      {activeTab === "claude" && (
        <div role="tabpanel" className="space-y-1">
          <SettingRow layout="stacked" label={t("claude.label")} description={t("claude.description")} help={{ body: t("claude.help") }}>
            <div className="space-y-3">
              {!ccServers && !ccError && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  {t("claude.looking")}
                </div>
              )}
              {ccServers && ccServers.length === 0 && <p className="text-xs text-muted-foreground">{t("claude.none")}</p>}
              {ccServers && ccServers.length > 0 && (
                <ul className="space-y-1.5">
                  {ccServers.map((s) => {
                    const blocked = s.unsupported !== null;
                    const note = s.unsupported ?? (s.needs_sign_in ? t("server.needsSignIn") : null);
                    return (
                      <li key={s.name}>
                        <label
                          className={`flex items-start gap-2.5 rounded-lg border border-border/40 bg-secondary/20 px-3 py-2 ${
                            blocked ? "opacity-60" : "cursor-pointer hover:bg-secondary/40"
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={blocked}
                            checked={picked.has(s.name)}
                            onChange={(e) => {
                              const next = new Set(picked);
                              if (e.target.checked) next.add(s.name);
                              else next.delete(s.name);
                              setPicked(next);
                            }}
                            aria-label={s.name}
                            className="mt-0.5"
                          />
                          <span className="min-w-0 flex-1">
                            <TruncatedText text={s.name} className="block text-xs font-medium text-foreground" />
                            <TruncatedText text={s.summary} className="block font-mono text-xs text-muted-foreground" />
                            {note && <span className="mt-0.5 block text-xs text-destructive">{note}</span>}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
              {ccError && (
                <p role="alert" className="text-xs text-destructive">
                  {ccError}
                </p>
              )}
            </div>
          </SettingRow>
          <div className="flex justify-end pt-2">
            <Tooltip content={t("claude.importHelp")}>
              <Button variant="primary" onClick={submitClaude} disabled={picked.size === 0 || busy === "claude"}>
                {busy === "claude" ? t("claude.importing") : t("claude.import")}
              </Button>
            </Tooltip>
          </div>
        </div>
      )}
    </SourcesModal>
  );
}

interface PairListProps {
  /** Command servers take environment variables, URL servers take headers. */
  kind: "env" | "headers";
  pairs: FormPair[];
  onChange: (pairs: FormPair[]) => void;
  isSecret: (name: string) => boolean;
  /** Editing: a blank secret keeps its saved value. */
  keepHint: boolean;
  /** The backend asked for the secrets again: mark the blank ones. */
  invalidSecrets: boolean;
}

function PairList({ kind, pairs, onChange, isSecret, keepHint, invalidSecrets }: PairListProps) {
  const t = useT("settings-sources");
  const secretStore = useSecretStore();
  const title = t(`form.${kind}.label`);
  const set = (i: number, patch: Partial<FormPair>) => onChange(pairs.map((p, at) => (at === i ? { ...p, ...patch } : p)));
  return (
    <SettingRow layout="stacked" label={title} help={{ body: t(`form.${kind}.help`, secretStore) }}>
      <div>
        <div className="space-y-1.5">
          {pairs.map((p, i) => {
            const secret = isSecret(p.name);
            const missing = invalidSecrets && secret && p.value === "";
            return (
              <div key={i} className="flex items-center gap-1.5">
                <input
                  value={p.name}
                  onChange={(e) => set(i, { name: e.target.value })}
                  aria-label={t("form.pair.name", { title, n: i + 1 })}
                  placeholder={t("form.pair.namePlaceholder")}
                  className={`${inputClass} w-2/5 font-mono`}
                />
                <input
                  value={p.value}
                  onChange={(e) => set(i, { value: e.target.value })}
                  type={secret ? "password" : "text"}
                  autoComplete="off"
                  aria-label={t("form.pair.value", { title, n: i + 1 })}
                  aria-invalid={missing || undefined}
                  placeholder={secret ? (keepHint ? t("form.pair.saved") : t("form.pair.kept", secretStore)) : t("form.pair.valuePlaceholder")}
                  className={`${inputClass} flex-1 font-mono ${missing ? "border-destructive/60" : ""}`}
                />
                <Tooltip content={t("form.pair.removeHelp")}>
                  <IconButton aria-label={t(`form.${kind}.removeRow`, { n: i + 1 })} onClick={() => onChange(pairs.filter((_, at) => at !== i))}>
                    <X className="h-3.5 w-3.5" />
                  </IconButton>
                </Tooltip>
              </div>
            );
          })}
        </div>
        <Tooltip content={t(`form.${kind}.addHelp`)}>
          <Button size="sm" variant="ghost" className="mt-1.5" onClick={() => onChange([...pairs, { name: "", value: "" }])}>
            <Plus className="h-3 w-3" />
            {t(`form.${kind}.add`)}
          </Button>
        </Tooltip>
      </div>
    </SettingRow>
  );
}
