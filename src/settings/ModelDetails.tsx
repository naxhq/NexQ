// What the model picker shows under a local model besides size and ratings:
// whether it is live, what it needs in memory, which languages it covers and
// its licence (with a link to the licence text).

import { open } from "@tauri-apps/plugin-shell";
import type { LocalSTTModelDetails } from "../lib/types";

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

export function ModelDetails({ info }: { info: LocalSTTModelDetails }) {
  const multilingual = info.languages.length > 0;
  return (
    <div className="mt-0.5 space-y-0.5 text-meta text-muted-foreground" data-testid="model-details">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {info.live && (
          <span className="rounded bg-success/15 px-1.5 py-0.5 font-semibold text-success">Live</span>
        )}
        <span>{formatRam(info.ram_mb)} memory per side</span>
        <span>{multilingual ? `${info.languages.length} languages` : "English only"}</span>
        <a
          href={info.license_url}
          className="underline decoration-dotted underline-offset-2 hover:text-foreground"
          onClick={(event) => {
            event.preventDefault();
            void open(info.license_url).catch(() => {});
          }}
        >
          {info.license}
        </a>
      </div>
      {multilingual && (
        <details>
          <summary className="cursor-pointer select-none hover:text-foreground">Languages</summary>
          <p className="mt-0.5">{languageNames(info.languages).join(", ")}</p>
        </details>
      )}
    </div>
  );
}
