#!/usr/bin/env python3
"""Summarises eval_ort_wav outputs of the retry A/B: lines written, partial/final decode times and
how many model runs a decode made. Standard library only.

  python -I scripts/stt-eval/ab.py out/pk-music-off.jsonl out/pk-music-all.jsonl ...

Each file needs NEXQ_EVAL_PARTIALS=1 for the partial line counts. Prints one table row per file and,
with --json, writes the numbers as JSON.
"""
import argparse
import json
import os


def pct(values, p):
    if not values:
        return 0
    values = sorted(values)
    k = (len(values) - 1) * p / 100
    lo, hi = int(k), min(int(k) + 1, len(values) - 1)
    return values[lo] + (values[hi] - values[lo]) * (k - lo)


def summarise(path):
    rows = [json.loads(line) for line in open(path, encoding="utf-8") if line.strip()]
    finals = [r for r in rows if r["kind"] == "final"]
    partials = [r for r in rows if r["kind"] == "partial"]
    decodes = [r for r in rows if r["kind"] == "decode"]
    summary = next((r for r in rows if r["kind"] == "summary"), {})
    part = [d["ms"] for d in decodes if not d["final_pass"]]
    fin = [d["ms"] for d in decodes if d["final_pass"]]
    return {
        "file": os.path.basename(path),
        "audio_secs": round(summary.get("audio_secs", 0), 1),
        "finals": len(finals),
        "final_words": sum(len(r["text"].split()) for r in finals),
        "partial_lines": len(partials) or summary.get("partials", 0),
        "partial_decodes": len(part),
        "partial_p50_ms": round(pct(part, 50)),
        "partial_p95_ms": round(pct(part, 95)),
        "partial_runs_per_decode": round(sum(d["calls"] for d in decodes if not d["final_pass"]) / max(1, len(part)), 3),
        "final_decodes": len(fin),
        "final_p50_ms": round(pct(fin, 50)),
        "final_p95_ms": round(pct(fin, 95)),
        "final_runs_per_decode": round(sum(d["calls"] for d in decodes if d["final_pass"]) / max(1, len(fin)), 3),
        "rtf": round(summary.get("rtf", 0), 3),
        "decode_secs": round(summary.get("decode_secs", 0), 1),
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("files", nargs="+")
    p.add_argument("--json")
    a = p.parse_args()
    results = [summarise(f) for f in a.files]
    cols = list(results[0].keys())
    print(" | ".join(cols))
    for r in results:
        print(" | ".join(str(r[c]) for c in cols))
    if a.json:
        json.dump(results, open(a.json, "w", encoding="utf-8"), indent=1)


if __name__ == "__main__":
    main()
