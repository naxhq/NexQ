// What the model picker shows under a local model besides size and ratings:
// whether it is live, what it needs in memory, which languages it covers and
// its licence (with a link to the licence text).

import type { ReactNode } from "react";
import { open } from "@tauri-apps/plugin-shell";
import type { LocalSTTModelDetails } from "../lib/types";
import { WHISPER_TOO_SLOW_REASON } from "../lib/whisperLive";

/** "Spanish", "Japanese": language names in the app's language; the code itself when the browser does not know it. */
export function languageNames(codes: string[], locale?: string): string[] {
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames(locale ? [locale] : undefined, { type: "language" });
  } catch {
    names = null;
  }
  return codes.map((code) => {
    try {
      return names?.of(code) ?? code;
    } catch {
      return code;
    }
  });
}

/** "750 MB", "1.5 GB". */
export function formatRam(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`;
}

/** Opens a link in the browser, not inside the app. */
function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="underline decoration-dotted underline-offset-2 hover:text-foreground"
      onClick={(event) => {
        event.preventDefault();
        void open(href).catch(() => {});
      }}
    >
      {children}
    </a>
  );
}

/** "WER 1.93% on LibriSpeech test-clean (greedy decoding), Model card". */
export function PublishedAccuracy({ info }: { info: LocalSTTModelDetails }) {
  const numbers = info.benchmarks ?? [];
  if (numbers.length === 0) {
    return (
      <div data-testid="model-accuracy" className="text-meta text-muted-foreground">
        Published accuracy: not published
      </div>
    );
  }
  return (
    <ul data-testid="model-accuracy" className="space-y-0.5 text-meta text-muted-foreground">
      {numbers.map((wer) => (
        <li key={`${wer.dataset}-${wer.source_url}-${wer.percent}`}>
          <span className="font-medium text-foreground/80">
            {wer.metric} {wer.percent}%
          </span>{" "}
          on {wer.dataset}
          {wer.note ? ` (${wer.note})` : ""},{" "}
          <ExternalLink href={wer.source_url}>{wer.source}</ExternalLink>
        </li>
      ))}
    </ul>
  );
}

export function ModelDetails({ info, tooSlowForLive = false }: { info: LocalSTTModelDetails; tooSlowForLive?: boolean }) {
  const languagesKnown = info.languages_known !== false;
  const multilingual = languagesKnown && info.languages.length > 0;
  const estimated = (info.ram_source ?? "").toLowerCase().startsWith("estimated");
  return (
    <div className="mt-0.5 space-y-0.5 text-meta text-muted-foreground" data-testid="model-details">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {info.live && !tooSlowForLive ? (
          <span className="rounded bg-success/15 px-1.5 py-0.5 font-semibold text-success">Live</span>
        ) : info.live ? (
          <span
            className="rounded bg-muted px-1.5 py-0.5 font-semibold text-foreground/70"
            title={`${WHISPER_TOO_SLOW_REASON}. It reads a finished recording well; a faster model follows a meeting better.`}
          >
            Files only on most PCs
          </span>
        ) : (
          <span
            className="rounded bg-muted px-1.5 py-0.5 font-semibold text-foreground/70"
            title="It reads a finished recording; it cannot follow a meeting as it happens."
          >
            Files only
          </span>
        )}
        <span title={info.ram_source}>
          {estimated ? "~" : ""}
          {formatRam(info.ram_mb)} memory per side
        </span>
        <span>
          {!languagesKnown ? "Languages: Unknown" : multilingual ? `${info.languages.length} languages` : "English only"}
        </span>
        {info.license_url ? <ExternalLink href={info.license_url}>{info.license}</ExternalLink> : <span>{info.license}</span>}
      </div>
      {multilingual && (
        <details>
          <summary className="cursor-pointer select-none hover:text-foreground">Languages</summary>
          <p className="mt-0.5">{languageNames(info.languages).join(", ")}</p>
        </details>
      )}
      <PublishedAccuracy info={info} />
    </div>
  );
}
