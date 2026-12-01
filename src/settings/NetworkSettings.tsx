import { useEffect, useState } from "react";
import { Globe } from "lucide-react";
import { useConfigStore } from "../stores/configStore";
import { hasProxyPassword, setProxyConfig, setProxyPassword, testProxyConnection } from "../lib/ipc";
import { Button, Segmented } from "../ui";
import type { ProxyConfig, ProxyMode, ProxyTestResult } from "../lib/types";

const MODES: Array<{ value: ProxyMode; label: string }> = [
  { value: "system", label: "System" },
  { value: "none", label: "No proxy" },
  { value: "manual", label: "Manual" },
];

const MODE_HELP: Record<ProxyMode, string> = {
  system:
    "Uses the proxy from your system settings and from HTTPS_PROXY, HTTP_PROXY and NO_PROXY. Proxy auto-config scripts (PAC, WPAD) are not supported: use Manual and enter the proxy address.",
  none: "Connects directly, ignoring any proxy on this computer.",
  manual: "Sends AI, speech and translation traffic through the proxy below.",
};

/** Not reached through the app's own connections, so the mode above does not change them. */
export const WEB_VIEW_NOTE =
  "Web Speech, Azure MAI Streaming and the update notes run inside the app's web view. They follow the Windows proxy settings only, whichever mode you pick here.";

const INPUT =
  "w-full rounded-lg border border-border/50 bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20";

/** Settings → General: the proxy for every connection NexQ makes (AI, speech, translation, downloads, updates). */
export function NetworkSettings() {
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

  const savePassword = async () => {
    if (!password) return;
    try {
      await setProxyPassword(password);
      setPassword("");
      setHasPassword(true);
      setPasswordError(null);
    } catch (e) {
      setPasswordError(`Couldn't save the password: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const removePassword = async () => {
    try {
      await setProxyPassword("");
      setHasPassword(false);
      setPasswordError(null);
    } catch (e) {
      setPasswordError(`Couldn't remove the password: ${e instanceof Error ? e.message : String(e)}`);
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
      setResult({ ok: false, via: "", status: null, latency_ms: 0, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="rounded-xl border border-border/30 bg-card/50 p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex gap-2.5">
          <Globe className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div>
            <span id="network-label" className="text-sm font-medium text-foreground">
              Network
            </span>
            <p className="mt-0.5 text-xs text-muted-foreground">
              How NexQ reaches AI, speech and translation services. Local apps such as Ollama and LM Studio never use a proxy.
            </p>
          </div>
        </div>
        <Segmented
          label="Proxy mode"
          value={proxy.mode}
          onChange={(mode) => update({ mode })}
          options={MODES}
        />
      </div>

      <p className="text-meta text-muted-foreground/70">{MODE_HELP[proxy.mode]}</p>
      <p className="text-meta text-muted-foreground/70">{WEB_VIEW_NOTE}</p>

      {proxy.mode === "manual" && (
        <div className="space-y-3">
          <div>
            <label htmlFor="proxy-url" className="mb-1.5 block text-xs font-medium text-foreground/80">
              Proxy address
            </label>
            <input
              id="proxy-url"
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onBlur={() => url.trim() !== proxy.url && update({ url: url.trim() })}
              placeholder="http://proxy.company.com:8080"
              spellCheck={false}
              autoComplete="off"
              className={INPUT}
            />
            <p className="mt-1 text-meta text-muted-foreground/60">http, https or socks5. Without a prefix, http is used.</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="proxy-user" className="mb-1.5 block text-xs font-medium text-foreground/80">
                User name <span className="text-muted-foreground/60">(optional)</span>
              </label>
              <input
                id="proxy-user"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onBlur={() => username.trim() !== proxy.username && update({ username: username.trim() })}
                spellCheck={false}
                autoComplete="off"
                className={INPUT}
              />
            </div>
            <div>
              <label htmlFor="proxy-password" className="mb-1.5 block text-xs font-medium text-foreground/80">
                Password
              </label>
              <input
                id="proxy-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onBlur={() => void savePassword()}
                placeholder={hasPassword ? "Saved. Type to replace" : ""}
                autoComplete="new-password"
                className={INPUT}
              />
              {hasPassword && !password && (
                <button
                  type="button"
                  onClick={() => void removePassword()}
                  className="mt-1 cursor-pointer text-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  Remove saved password
                </button>
              )}
            </div>
          </div>
          {passwordError && <p className="text-meta text-destructive">{passwordError}</p>}
          <p className="-mt-1 text-meta text-muted-foreground/60">The password is kept in the system credential store, not in settings.</p>

          <div>
            <label htmlFor="proxy-bypass" className="mb-1.5 block text-xs font-medium text-foreground/80">
              Skip the proxy for <span className="text-muted-foreground/60">(optional)</span>
            </label>
            <input
              id="proxy-bypass"
              type="text"
              value={bypass}
              onChange={(e) => setBypass(e.target.value)}
              onBlur={() => bypass.trim() !== proxy.bypass && update({ bypass: bypass.trim() })}
              placeholder="intranet.company.com, *.internal, 10.0.0.0/8"
              spellCheck={false}
              autoComplete="off"
              className={INPUT}
            />
            <p className="mt-1 text-meta text-muted-foreground/60">Separate with commas. Host names, *.domain, IP addresses and ranges work.</p>
          </div>
        </div>
      )}

      {proxyError && (
        <p role="alert" className="text-xs text-destructive">
          {proxyError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="quiet" size="sm" onClick={() => void test()} disabled={testing}>
          {testing ? "Testing…" : "Test connection"}
        </Button>
        <div aria-live="polite" className="min-w-0 text-xs">
          {result?.ok && (
            <span className="text-success">
              Connected {result.via === "direct" ? "directly" : `through ${result.via}`} in {result.latency_ms} ms.
            </span>
          )}
          {result && !result.ok && (
            <span className="text-destructive">{result.error ?? "The connection failed."}</span>
          )}
        </div>
      </div>
    </div>
  );
}
