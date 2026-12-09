// Dev only: sample states for previewing the voice windows in a browser (`?view=voice-ask&demo=...`).
// Read only under import.meta.env.DEV, so release builds drop it. The sample text is English on purpose.

import type { VoiceStatus, VoiceTurn } from "../lib/types";

/** Dev only: `?view=voice-ask&demo=conversation|listening|empty` previews the window in a browser. */
export function askPreview(): { turns: VoiceTurn[]; status: VoiceStatus } | undefined {
  if (!import.meta.env.DEV) return undefined;
  const name = new URLSearchParams(window.location.search).get("demo");
  if (!name) return undefined;
  const base = { spoken: true, searched: true, error: null, model: "claude-sonnet-5-5" };
  const turns: VoiceTurn[] = [
    {
      ...base,
      request_id: "1",
      workspace: "Northwind",
      question: "What did we agree with Northwind about the renewal discount?",
      answer:
        "You offered **12% off** a two-year renewal, on two conditions (Source 1):\n\n- they sign before **March 31**\n- they move all three regions to the annual plan\n\nThe draft also caps price increases at 4% a year after that (Source 2).",
      sources: [
        { name: "Northwind renewal terms.pdf", score: 0.91, preview: "Discount of 12% applies to a 24-month renewal signed before 31 March, provided all regions move to the annual plan." },
        { name: "Q1 pricing notes.md", score: 0.74, preview: "Post-renewal increases capped at 4% per year for strategic accounts." },
      ],
      status: "done",
    },
    { ...base, request_id: "2", question: "Draft a one-line reply confirming that.", answer: "Confirming our offer: 12% off a two-year renewal if signed by March 31, with all three regions", sources: [], status: "answering" },
  ];
  if (name === "empty") return { turns: [], status: { phase: "idle" } };
  if (name === "listening") return { turns: turns.slice(0, 1), status: { phase: "listening", mode: "ask" } };
  return { turns, status: { phase: "idle" } };
}

