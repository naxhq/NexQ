import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ipc = vi.hoisted(() => ({
  hasProxyPassword: vi.fn(async () => false),
  setProxyConfig: vi.fn(async (_c: unknown) => {}),
  setProxyPassword: vi.fn(async (_p: string) => {}),
  testProxyConnection: vi.fn(async (): Promise<import("../lib/types").ProxyTestResult> => ({ ok: true, via: "direct", status: 200, latency_ms: 42, error: null })),
}));
vi.mock("../lib/ipc", async (orig) => ({ ...(await orig<typeof import("../lib/ipc")>()), ...ipc }));

import { NetworkSettings } from "./NetworkSettings";
import { englishText } from "../i18n";
import { DEFAULT_PROXY, useConfigStore } from "../stores/configStore";

const WEB_VIEW_NOTE = englishText("settings", "network.webViewNote") ?? "";

beforeEach(() => {
  useConfigStore.setState({ proxy: DEFAULT_PROXY, proxyError: null });
  Object.values(ipc).forEach((f) => f.mockClear());
});

afterEach(() => cleanup());

/** The row (a group) and its field both carry the label: this is the field. */
const field = (name: string | RegExp) => screen.getAllByLabelText(name).find((el) => el.tagName === "INPUT") as HTMLInputElement;
const hasField = (name: string | RegExp) => screen.queryAllByLabelText(name).some((el) => el.tagName === "INPUT");

describe("NetworkSettings", () => {
  it("starts on System and says PAC scripts are not supported", () => {
    render(<NetworkSettings />);
    expect(screen.getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/PAC, WPAD\) are not supported/)).toBeInTheDocument();
    expect(hasField("Proxy address")).toBe(false);
  });

  it("says what runs in the web view and follows only the system proxy, in every mode", () => {
    render(<NetworkSettings />);
    expect(WEB_VIEW_NOTE).toMatch(/Web Speech/);
    expect(WEB_VIEW_NOTE).toMatch(/Azure MAI/);
    expect(WEB_VIEW_NOTE).toMatch(/update notes/);
    expect(WEB_VIEW_NOTE).toMatch(/web view/);
    expect(WEB_VIEW_NOTE).toMatch(/system proxy settings only/);
    // The web view is WebView2, WKWebView or WebKitGTK: no single OS is named.
    expect(WEB_VIEW_NOTE).not.toMatch(/Windows|macOS|Linux/);
    expect(screen.getByText(WEB_VIEW_NOTE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Manual" }));
    expect(screen.getByText(WEB_VIEW_NOTE)).toBeInTheDocument();
  });

  it("Manual shows the address, user, password and bypass fields", () => {
    render(<NetworkSettings />);
    fireEvent.click(screen.getByRole("radio", { name: "Manual" }));
    expect(useConfigStore.getState().proxy.mode).toBe("manual");
    expect(field("Proxy address")).toBeInTheDocument();
    expect(field(/User name/)).toBeInTheDocument();
    expect(field("Password")).toHaveAttribute("type", "password");
    expect(field(/Skip the proxy for/)).toBeInTheDocument();
  });

  it("applies the typed address when the field loses focus, and keeps the password out of settings", async () => {
    useConfigStore.setState({ proxy: { ...DEFAULT_PROXY, mode: "manual" } });
    render(<NetworkSettings />);
    fireEvent.change(field("Proxy address"), { target: { value: " proxy.corp:8080 " } });
    fireEvent.blur(field("Proxy address"));
    expect(useConfigStore.getState().proxy.url).toBe("proxy.corp:8080");

    fireEvent.change(field("Password"), { target: { value: "s3cret" } });
    fireEvent.blur(field("Password"));
    await waitFor(() => expect(ipc.setProxyPassword).toHaveBeenCalledWith("s3cret"));
    expect(JSON.stringify(useConfigStore.getState().proxy)).not.toContain("s3cret");
  });

  it("Test connection applies the setting, runs the test and reports it", async () => {
    render(<NetworkSettings />);
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    await waitFor(() => expect(screen.getByText(/Connected directly in 42 ms/)).toBeInTheDocument());
    expect(ipc.setProxyConfig).toHaveBeenCalled();
  });

  it("shows the reason when the test fails", async () => {
    ipc.testProxyConnection.mockResolvedValueOnce({ ok: false, via: "p:8080", status: null, latency_ms: 5, error: "Couldn't connect to the proxy" });
    render(<NetworkSettings />);
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    await waitFor(() => expect(screen.getByText("Couldn't connect to the proxy")).toBeInTheDocument());
  });
});
