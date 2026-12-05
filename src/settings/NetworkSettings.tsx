import { useEffect, useState } from "react";
import { useConfigStore } from "../stores/configStore";
import { hasProxyPassword, setProxyConfig, setProxyPassword, testProxyConnection } from "../lib/ipc";
import { useT } from "../i18n";
import { useSecretStore } from "../lib/secretStore";
import { backendTextNow } from "../lib/backendMessage";
import { Button, Segmented, SettingRow } from "../ui";
import { SettingsSection } from "./SettingsSection";
import type { ProxyConfig, ProxyMode, ProxyTestResult } from "../lib/types";

const MODES: ProxyMode[] = ["system", "none", "manual"];

const INPUT =
  "w-full rounded-lg border border-border/50 bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20";

/** Settings → General: the proxy for every connection NexQ makes (AI, speech, translation, downloads, updates). */
export function NetworkSettings() {
  const t = useT("settings");
  const secretStore = useSecretStore();
  const proxy = useConfigStore((s) => s.proxy);
  const proxyError = useConfigStore((s) => s.proxyError);
  const setProxy = useConfigStore((s) => s.setProxy);

  // Typed values are applied when the field loses focus, so a half-typed address is never tried.
  const [url, setUrl] = useState(proxy.url);
  const [username, setUsername] = useState(proxy.username);
  const [bypass, setBypass] = useState(proxy.bypass);
  const [password, setPassword] = useState("");
  const [hasPassword, setHasPassword] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<ProxyTestResult | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // The saved values arrive after the first render (and from other windows).
  useEffect(() => setUrl(proxy.url), [proxy.url]);
  useEffect(() => setUsername(proxy.username), [proxy.username]);
  useEffect(() => setBypass(proxy.bypass), [proxy.bypass]);

  useEffect(() => {
    if (proxy.mode !== "manual") return;
    hasProxyPassword().then(setHasPassword).catch(() => setHasPassword(false));
  }, [proxy.mode]);

  const update = (patch: Partial<ProxyConfig>) => {
    setResult(null);
    setProxy({ ...proxy, ...patch });
  };

  /** The setting with what is typed in the fields, applied before a test. */
  const typed = (): ProxyConfig => ({ ...proxy, url: url.trim(), username: username.trim(), bypass: bypass.trim() });

  const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

  const savePassword = async () => {
    if (!password) return;
    try {
      await setProxyPassword(password);
      setPassword("");
      setHasPassword(true);
      setPasswordError(null);
    } catch (e) {
      setPasswordError(t("network.password.saveFailed", { error: errorText(e) }));
    }
  };

  const removePassword = async () => {
    try {
      await setProxyPassword("");
      setHasPassword(false);
      setPasswordError(null);
    } catch (e) {
      setPasswordError(t("network.password.removeFailed", { error: errorText(e) }));
    }
  };

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const config = typed();
      setProxy(config);
      await savePassword();
      // Apply now, so the test never runs against the previous setting.
      await setProxyConfig(config);
      setResult(await testProxyConnection());
    } catch (e) {
      setResult({ ok: false, via: "", status: null, latency_ms: 0, error: errorText(e) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <SettingsSection title={t("network.title")} description={t("network.description")}>
      <SettingRow
        label={t("network.mode.label")}
        description={
          <>
            {t(`network.mode.${proxy.mode}Note`)}
            <span className="mt-1 block">{t("network.webViewNote")}</span>
          </>
        }
        help={{ term: "proxy", body: t("network.mode.help"), defaultValue: t("network.mode.system") }}
      >
        <Segmented
          label={t("network.mode.label")}
          value={proxy.mode}
          onChange={(mode) => update({ mode })}
          options={MODES.map((m) => ({ value: m, label: t(`network.mode.${m}`) }))}
        />
      </SettingRow>

      {proxy.mode === "manual" && (
        <>
          <SettingRow
            label={t("network.url.label")}
            description={t("network.url.description")}
            help={{ body: t("network.url.help") }}
            layout="stacked"
          >
            {({ controlId }) => (
              <input
                id={controlId}
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onBlur={() => url.trim() !== proxy.url && update({ url: url.trim() })}
                placeholder={t("network.url.placeholder")}
                spellCheck={false}
                autoComplete="off"
                className={INPUT}
              />
            )}
          </SettingRow>

          <SettingRow label={t("network.user.label")} help={{ body: t("network.user.help"), defaultValue: t("network.user.none") }} layout="stacked">
            {({ controlId }) => (
              <input
                id={controlId}
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onBlur={() => username.trim() !== proxy.username && update({ username: username.trim() })}
                spellCheck={false}
                autoComplete="off"
                className={INPUT}
              />
            )}
          </SettingRow>

          <SettingRow
            label={t("network.password.label")}
            description={
              <>
                {t("network.password.description")}
                {passwordError && <span className="mt-0.5 block text-destructive">{passwordError}</span>}
              </>
            }
            help={{ body: t("network.password.help", secretStore) }}
            layout="stacked"
          >
            {({ controlId }) => (
              <div>
                <input
                  id={controlId}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onBlur={() => void savePassword()}
                  placeholder={hasPassword ? t("network.password.saved") : ""}
                  autoComplete="new-password"
                  className={INPUT}
                />
                {hasPassword && !password && (
                  <Button variant="ghost" size="sm" className="mt-1 -ml-2.5" onClick={() => void removePassword()}>
                    {t("network.password.remove")}
                  </Button>
                )}
              </div>
            )}
          </SettingRow>

          <SettingRow
            label={t("network.bypass.label")}
            description={t("network.bypass.description")}
            help={{ body: t("network.bypass.help"), defaultValue: t("network.bypass.none") }}
            layout="stacked"
          >
            {({ controlId }) => (
              <input
                id={controlId}
                type="text"
                value={bypass}
                onChange={(e) => setBypass(e.target.value)}
                onBlur={() => bypass.trim() !== proxy.bypass && update({ bypass: bypass.trim() })}
                placeholder={t("network.bypass.placeholder")}
                spellCheck={false}
                autoComplete="off"
                className={INPUT}
              />
            )}
          </SettingRow>
        </>
      )}

      {proxyError && (
        <p role="alert" className="text-xs text-destructive">
          {proxyError}
        </p>
      )}

      <SettingRow
        label={t("network.test.label")}
        description={
          <span aria-live="polite" className="block min-w-0">
            {result?.ok && (
              <span className="text-success">
                {result.via === "direct"
                  ? t("network.test.okDirect", { ms: result.latency_ms })
                  : t("network.test.okVia", { via: result.via, ms: result.latency_ms })}
              </span>
            )}
            {result && !result.ok && (
              <span className="text-destructive">
                {result.error_code
                  ? backendTextNow({ code: result.error_code, params: result.error_params ?? {}, message: result.error ?? "" })
                  : (result.error ?? t("network.test.failed"))}
              </span>
            )}
          </span>
        }
        help={{ body: t("network.test.help") }}
      >
        <Button variant="quiet" size="sm" onClick={() => void test()} disabled={testing}>
          {testing ? t("network.test.testing") : t("network.test.label")}
        </Button>
      </SettingRow>
    </SettingsSection>
  );
}
