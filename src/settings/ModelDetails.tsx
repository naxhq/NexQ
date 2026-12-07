// What the model picker shows under a local model besides size and ratings:
// whether it is live, what it needs in memory, which languages it covers and
// its licence (with a link to the licence text), and the published accuracy.

import type { ReactNode } from "react";
import { open } from "@tauri-apps/plugin-shell";
import type { LocalSTTModelDetails } from "../lib/types";
import { groupAccuracy } from "../lib/publishedAccuracy";
import { whisperTooSlowReason } from "../lib/whisperLive";
import { intlLocale, useLanguage, useT } from "../i18n";
import { HelpTip, Term } from "../ui";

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

/**
 * "Published accuracy" (with the WER explanation), then one line per source with one link:
 * "WER 1.93% LibriSpeech clean · 3.59% LibriSpeech other · Model card".
 */
export function PublishedAccuracy({ info }: { info: LocalSTTModelDetails }) {
  const t = useT("models");
  const lines = groupAccuracy(info.benchmarks ?? []);
  const heading = (
    <span className="font-medium text-foreground/80">
      <Term id="wer">{t("accuracy.heading")}</Term>
    </span>
  );
  if (lines.length === 0) {
    return (
      <div data-testid="model-accuracy" className="text-meta text-muted-foreground">
        {heading}: {t("accuracy.notPublished")}
      </div>
    );
  }
  return (
    <div data-testid="model-accuracy" className="text-meta text-muted-foreground">
      {heading}
      <ul className="space-y-0.5">
        {lines.map((line) => (
          <li key={line.url}>
            {line.parts.map((part, i) => (
              <span key={`${part.dataset}-${i}`}>
                {i > 0 && " · "}
                {part.metric === "CER" ? <Term id="cer">CER</Term> : part.metric}
                {part.metric ? " " : ""}
                <span className="font-medium text-foreground/80">{part.percent}%</span> {part.dataset}
                {part.note ? ` ${t("accuracy.note", { note: part.note })}` : ""}
              </span>
            ))}
            {line.sharedNote ? ` ${t("accuracy.note", { note: line.sharedNote })}` : ""}
            {" · "}
            <ExternalLink href={line.url}>{line.source}</ExternalLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ModelDetails({ info, tooSlowForLive = false }: { info: LocalSTTModelDetails; tooSlowForLive?: boolean }) {
  const t = useT("models");
  const locale = intlLocale(useLanguage());
  const languagesKnown = info.languages_known !== false;
  const multilingual = languagesKnown && info.languages.length > 0;
  const estimated = (info.ram_source ?? "").toLowerCase().startsWith("estimated");
  return (
    <div className="mt-0.5 space-y-0.5 text-meta text-muted-foreground" data-testid="model-details">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {info.live && !tooSlowForLive ? (
          <span className="rounded bg-success/15 px-1.5 py-0.5 font-semibold text-success">
            <Term id="liveVsFiles">{t("details.live")}</Term>
          </span>
        ) : info.live ? (
          <span className="rounded bg-muted px-1.5 py-0.5 font-semibold text-foreground/70">
            {t("details.filesOnlyMostPcs")}
            <HelpTip label={t("details.filesOnlyMostPcs")} term="liveVsFiles" body={t("details.filesOnlyMostPcsHelp", { reason: whisperTooSlowReason() })} className="-my-1 ml-0.5" />
          </span>
        ) : (
          <span className="rounded bg-muted px-1.5 py-0.5 font-semibold text-foreground/70">
            <Term id="liveVsFiles">{t("details.filesOnly")}</Term>
          </span>
        )}
        <span>
          {estimated ? "~" : ""}
          {t("details.memoryPerSide", { size: formatRam(info.ram_mb) })}
          <HelpTip
            label={t("details.memoryPerSide", { size: formatRam(info.ram_mb) })}
            body={<MemoryHelp source={info.ram_source} />}
            className="-my-1 ml-0.5"
          />
        </span>
        <span>
          {!languagesKnown ? t("details.languagesUnknown") : multilingual ? t("details.languageCount", { count: info.languages.length }) : t("details.englishOnly")}
        </span>
        <span>
          {info.license_url ? <ExternalLink href={info.license_url}>{info.license}</ExternalLink> : info.license}
          <HelpTip label={t("details.licenseLabel")} body={t("details.licenseHelp")} className="-my-1 ml-0.5" />
        </span>
      </div>
      {multilingual && (
        <details>
          <summary className="cursor-pointer select-none hover:text-foreground">{t("details.languages")}</summary>
          <p className="mt-0.5">{languageNames(info.languages, locale).join(", ")}</p>
        </details>
      )}
      <PublishedAccuracy info={info} />
    </div>
  );
}

/** The glossary line on memory, then where this model's figure comes from. */
function MemoryHelp({ source }: { source?: string }) {
  const tHelp = useT("help");
  return (
    <>
      {tHelp("memoryPerSide.body")}
      {source ? <span className="mt-1 block">{source}.</span> : null}
    </>
  );
}
