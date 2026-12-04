#!/usr/bin/env python3
"""Scores the output of the ignored `eval_*` tests in src-tauri/src/stt/eval_harness.rs.

Standard library only; run it with `python -I scripts/stt-eval/score.py ...`. No data lives in
the repository: the audio and reference transcripts are downloaded to a scratch folder.

  ami     WER of one AMI meeting against its manual word transcripts, plus the dropped stretches
          python -I score.py ami --words <dir with ES2008a.A.words.xml ...> --meeting ES2008a --hyp out.jsonl
  text    WER against a plain reference text, and what the segmenter did at the 15 s cuts (continuous speech)
          python -I score.py text --ref ref.txt --hyp out.jsonl
  fleurs  WER (and, when the run was paced, first-partial latency) over FLEURS utterances
          python -I score.py fleurs --tsv test.tsv --hyp out.jsonl --lang ru

Normalisation (both sides): lower case, punctuation removed, apostrophes kept, hyphens split
(except in "uh-huh"/"mm-hmm" style fillers), digits spelled out for English, "e" for the
Russian letter yo. English also drops the fillers um/uh/mm/hmm/mhm from both sides.
"""
import argparse
import json
import re
import statistics
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

FILLERS = {"um", "uh", "uhm", "umm", "hm", "hmm", "mm", "mmm", "mhm", "uh-huh", "mm-hmm", "uhhuh", "mmhmm", "erm"}

ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()


def spell(n):
    if n < 20:
        return [ONES[n]]
    if n < 100:
        return [TENS[n // 10]] + ([ONES[n % 10]] if n % 10 else [])
    if n < 1000:
        return [ONES[n // 100], "hundred"] + (spell(n % 100) if n % 100 else [])
    if n < 1_000_000:
        return spell(n // 1000) + ["thousand"] + (spell(n % 1000) if n % 1000 else [])
    return [ONES[int(d)] for d in str(n)]


def normalize(text, lang):
    text = text.lower().replace("’", "'").replace("‘", "'")
    if lang == "ru":
        text = text.replace("ё", "е")
    else:
        text = text.replace("%", " percent ").replace("$", " dollars ")
        text = re.sub(r"(\d),(\d{3})", r"\1\2", text)
        text = re.sub(r"(\d+)\.(\d+)", lambda m: " ".join(spell(int(m.group(1))) + ["point"] + [ONES[int(d)] for d in m.group(2)]), text)
        text = re.sub(r"\d+", lambda m: " " + " ".join(spell(int(m.group(0)))) + " ", text)
    text = re.sub(r"(?<=uh)-(?=huh)|(?<=mm)-(?=hmm)", "", text)
    text = re.sub(r"[^\w']+", " ", text, flags=re.UNICODE).replace("_", " ")
    words = [w.strip("'") for w in text.split()]
    words = [w for w in words if w]
    if lang != "ru":
        words = [w for w in words if w not in FILLERS]
    return words


def align(ref, hyp):
    """Word-level Levenshtein with backtrace. Returns (errors, ops) where ops are
    ('C'|'S'|'D'|'I', ref_index|None, hyp_index|None)."""
    n, m = len(ref), len(hyp)
    prev = list(range(m + 1))
    back = [bytearray(m + 1) for _ in range(n + 1)]  # 0 diag, 1 up (D), 2 left (I)
    for j in range(1, m + 1):
        back[0][j] = 2
    for i in range(1, n + 1):
        cur = [i] + [0] * m
        back[i][0] = 1
        ri = ref[i - 1]
        row = back[i]
        for j in range(1, m + 1):
            sub = prev[j - 1] + (0 if ri == hyp[j - 1] else 1)
            dele = prev[j] + 1
            ins = cur[j - 1] + 1
            if sub <= dele and sub <= ins:
                cur[j] = sub
                row[j] = 0
            elif dele <= ins:
                cur[j] = dele
                row[j] = 1
            else:
                cur[j] = ins
                row[j] = 2
        prev = cur
    ops = []
    i, j = n, m
    while i > 0 or j > 0:
        b = back[i][j]
        if i > 0 and j > 0 and b == 0:
            ops.append(("C" if ref[i - 1] == hyp[j - 1] else "S", i - 1, j - 1))
            i, j = i - 1, j - 1
        elif i > 0 and (j == 0 or b == 1):
            ops.append(("D", i - 1, None))
            i -= 1
        else:
            ops.append(("I", None, j - 1))
            j -= 1
    ops.reverse()
    return prev[m], ops


def counts(ops):
    c = {"C": 0, "S": 0, "D": 0, "I": 0}
    for op, _, _ in ops:
        c[op] += 1
    return c


def load_jsonl(path):
    return [json.loads(l) for l in Path(path).read_text(encoding="utf-8").splitlines() if l.strip()]


# ---------------------------------------------------------------- AMI

def ami_reference(words_dir, meeting):
    items = []
    for path in sorted(Path(words_dir).glob(f"{meeting}.*.words.xml")):
        speaker = path.name.split(".")[1]
        root = ET.parse(path).getroot()
        for el in root:
            tag = el.tag.split("}")[-1]
            if tag != "w" or el.get("punc") == "true" or not (el.text or "").strip():
                continue
            if el.get("starttime") is None:
                continue
            items.append((float(el.get("starttime")), float(el.get("endtime")), el.text.strip(), speaker))
    items.sort(key=lambda x: (x[0], x[1]))
    ref, times = [], []
    for start, end, text, _ in items:
        for w in normalize(text, "en"):
            ref.append(w)
            times.append((start, end))
    return ref, times


def deleted_runs(ops, times, min_words=10, min_secs=5.0):
    """Stretches of the reference where words were deleted back to back (the model wrote nothing for them)."""
    runs, cur = [], []
    for op, i, _ in ops:
        if op == "D" and i is not None:
            cur.append(i)
        elif op in ("C", "S"):
            if len(cur) >= min_words:
                runs.append(cur)
            cur = []
    if len(cur) >= min_words:
        runs.append(cur)
    out = []
    for r in runs:
        span = times[r[-1]][1] - times[r[0]][0]
        if span >= min_secs:
            out.append((times[r[0]][0], times[r[-1]][1], len(r)))
    return out


def window_drops(ops, times, window=10.0, min_ref=15, frac=0.8):
    """Non-overlapping windows of the reference timeline that hold speech but where >= `frac` of the words are missing."""
    status = {}
    for op, i, _ in ops:
        if i is not None:
            status[i] = op
    end = max(t[1] for t in times)
    dropped, speech = [], 0
    t = 0.0
    while t < end:
        idx = [k for k, (s, _) in enumerate(times) if t <= s < t + window]
        if len(idx) >= min_ref:
            speech += 1
            deleted = sum(1 for k in idx if status.get(k) == "D")
            if deleted / len(idx) >= frac:
                dropped.append((t, t + window, len(idx), deleted))
        t += window
    return dropped, speech


def segment_trace(rows, finals, ref, times, min_ref):
    """What the segmenter decided for every segment (needs the trace lines of the harness): how many were
    empty or near-empty although the reference has speech there, and how many of those were 15 s cuts."""
    trace = [r for r in rows if r["kind"] == "trace"]
    if not trace:
        print("no trace lines in this file")
        return None
    decoded = [t for t in trace if t["what"] == "final"]
    with_text = [t for t in decoded if t["text_chars"] > 0]
    if len(with_text) != len(finals):
        print(f"warning: {len(with_text)} traced finals with text but {len(finals)} final lines")
    paired = iter(finals)
    flagged, cuts, cut_flagged = [], 0, []
    empty_total = 0
    for t in decoded:
        words_here = sum(1 for (s, _) in times if t["start_s"] <= s < t["end_s"])
        hyp_words = len(normalize(next(paired)["text"], "en")) if t["text_chars"] > 0 else 0
        if t["continues"]:
            cuts += 1
        if t["text_chars"] == 0:
            empty_total += 1
        if words_here >= min_ref and hyp_words <= 0.2 * words_here:
            row = (t["start_s"], t["end_s"], words_here, hyp_words, t["continues"], t["had_partial"], t["fresh_decode"])
            flagged.append(row)
            if t["continues"]:
                cut_flagged.append(row)
    discards = [t for t in trace if t["what"] == "discard"]
    lost = [(t["start_s"], t["end_s"], sum(1 for (s, _) in times if t["start_s"] <= s < t["end_s"])) for t in discards]
    lost = [x for x in lost if x[2] >= min_ref]
    print(f"segments decoded: {len(decoded)} (empty text: {empty_total}); 15 s hard cuts: {cuts}; discarded unheard (too little speech): {len(discards)}")
    print(f"dropped or near-empty segments (reference has >= {min_ref} words, hypothesis <= 20% of them): {len(flagged)}; of these hard cuts: {len(cut_flagged)}")
    for row in flagged[:15]:
        print("   %7.1f - %7.1f s  ref %3d words, hyp %3d  cut=%s partial_shown=%s fresh_decode=%s" % row)
    if lost:
        print(f"discarded segments over reference speech: {len(lost)}: " + ", ".join(f"{a:.0f}-{b:.0f}s ({n} words)" for a, b, n in lost[:8]))
    return {"decoded": len(decoded), "empty": empty_total, "cuts": cuts, "dropped": len(flagged), "dropped_cuts": len(cut_flagged), "discarded": len(discards),
            "discarded_over_speech": len(lost), "dropped_detail": flagged}


def cmd_ami(a):
    ref, times = ami_reference(a.words, a.meeting)
    rows = load_jsonl(a.hyp)
    finals = [r for r in rows if r["kind"] == "final"]
    summary = next((r for r in rows if r["kind"] == "summary"), {})
    hyp, owner = [], []
    for k, f in enumerate(finals):
        for w in normalize(f["text"], "en"):
            hyp.append(w)
            owner.append(k)
    errors, ops = align(ref, hyp)
    c = counts(ops)
    print(f"meeting {a.meeting}: {len(ref)} reference words, {len(hyp)} hypothesis words, {len(finals)} final lines")
    print(f"WER {100 * errors / len(ref):.2f}%  (C {c['C']}  S {c['S']}  D {c['D']}  I {c['I']})")
    if summary:
        print(f"RTF {summary['rtf']:.3f}  audio {summary['audio_secs']:.0f} s  decode {summary.get('decode_secs', summary.get('wall_secs', 0)):.1f} s  load {summary['load_secs']:.1f} s  threads {summary['threads']}  partials {summary.get('partials', '-')}")
    runs = deleted_runs(ops, times)
    print(f"deleted runs (>= 10 words in a row and >= 5 s of reference): {len(runs)}")
    for s, e, n in sorted(runs, key=lambda r: -(r[1] - r[0]))[:8]:
        print(f"   {s:7.1f} - {e:7.1f} s  ({e - s:5.1f} s, {n} words)")
    dropped, speech = window_drops(ops, times)
    print(f"10 s windows with speech: {speech}; dropped (>= 80% of words missing): {len(dropped)}")
    for s, e, n, d in dropped[:12]:
        print(f"   {s:7.1f} - {e:7.1f} s  {d}/{n} words missing")
    # Hard-cut lines: the segmenter's 15 s cap.
    long_lines = [f for f in finals if (f.get("duration_ms") or 0) >= 14_800]
    print(f"lines cut at the 15 s cap: {len(long_lines)}; their mean words {statistics.mean([len(normalize(f['text'], 'en')) for f in long_lines]):.1f}" if long_lines else "lines cut at the 15 s cap: 0")
    seg_stats = segment_trace(rows, finals, ref, times, a.min_ref)
    if a.json:
        Path(a.json).write_text(json.dumps({
            "meeting": a.meeting, "ref_words": len(ref), "wer": errors / len(ref), **c,
            "deleted_runs": runs, "dropped_windows": dropped, "speech_windows": speech,
            "finals": len(finals), "capped_lines": len(long_lines), "segments": seg_stats, **{k: v for k, v in summary.items() if k != "kind"},
        }), encoding="utf-8")


# ---------------------------------------------------------------- continuous speech (stress set)

def cmd_text(a):
    """WER against a plain reference text, plus what the segmenter did with the segments (continuous speech,
    so every 15 s cut lands inside speech and a segment that came back empty is a lost stretch)."""
    ref = normalize(Path(a.ref).read_text(encoding="utf-8"), a.lang)
    rows = load_jsonl(a.hyp)
    finals = [r for r in rows if r["kind"] == "final"]
    summary = next((r for r in rows if r["kind"] == "summary"), {})
    hyp = normalize(" ".join(f["text"] for f in finals), a.lang)
    errors, ops = align(ref, hyp)
    c = counts(ops)
    print(f"{len(ref)} reference words, {len(hyp)} hypothesis words, {len(finals)} final lines")
    print(f"WER {100 * errors / len(ref):.2f}%  (C {c['C']}  S {c['S']}  D {c['D']}  I {c['I']})")
    if summary:
        print(f"RTF {summary['rtf']:.3f}  audio {summary['audio_secs']:.0f} s  decode {summary['decode_secs']:.1f} s  threads {summary['threads']}")
    trace = [r for r in rows if r["kind"] == "trace" and r["what"] == "final"]
    cuts = [t for t in trace if t["continues"]]
    empty = [t for t in trace if t["text_chars"] == 0 and t["speech_s"] >= 1.0]
    empty_cuts = [t for t in cuts if t["text_chars"] == 0]
    rate = lambda ts: statistics.mean(t["text_chars"] / max(0.1, t["end_s"] - t["start_s"]) for t in ts) if ts else float("nan")
    rest = [t for t in trace if not t["continues"] and t["end_s"] - t["start_s"] >= 5]
    print(f"segments {len(trace)}, hard cuts {len(cuts)}, empty over >= 1 s of speech {len(empty)} (of which hard cuts {len(empty_cuts)})")
    print(f"characters per second: hard-cut segments {rate(cuts):.1f}, other segments of >= 5 s {rate(rest):.1f}")
    low = [t for t in cuts if t["text_chars"] / max(0.1, t["end_s"] - t["start_s"]) < 0.4 * rate(rest)]
    print(f"hard cuts writing under 40% of the usual rate: {len(low)}")
    for t in low[:8]:
        print(f"   {t['start_s']:.1f}-{t['end_s']:.1f} s, {t['text_chars']} chars")
    if a.json:
        Path(a.json).write_text(json.dumps({"ref_words": len(ref), "wer": errors / len(ref), **c, "segments": len(trace), "cuts": len(cuts), "empty": len(empty),
                                            "empty_cuts": len(empty_cuts), "low_rate_cuts": len(low), **{k: v for k, v in summary.items() if k != "kind"}}), encoding="utf-8")


# ---------------------------------------------------------------- FLEURS

def cmd_fleurs(a):
    table = {}
    for line in Path(a.tsv).read_text(encoding="utf-8").splitlines():
        cols = line.split("\t")
        if len(cols) >= 4:
            table[cols[1]] = cols[3]
    rows = load_jsonl(a.hyp)
    utts = [r for r in rows if r["kind"] == "utterance"]
    finals = [r for r in rows if r["kind"] == "final"]
    interims = [r for r in rows if r["kind"] == "interim"]
    summary = next(r for r in rows if r["kind"] == "summary")
    # The utterances are played one after another, and the lines come out in order, so the whole run is one
    # alignment of all reference words against all written words (a line's own start time cannot say which
    # utterance it belongs to: after a 15 s cut the next line's start can lie seconds before its first word).
    ref, owner = [], []
    for k, u in enumerate(utts):
        words = normalize(table[u["name"] + ".wav"] if u["name"] + ".wav" in table else table[u["name"]], a.lang)
        ref.extend(words)
        owner.extend([k] * len(words))
    hyp = normalize(" ".join(f["text"] for f in finals), a.lang)
    total_err, ops = align(ref, hyp)
    total_ref = len(ref)
    cnt = counts(ops)
    deleted_per = [0] * len(utts)
    words_per = [0] * len(utts)
    for op, i, _ in ops:
        if i is not None:
            words_per[owner[i]] += 1
            if op == "D":
                deleted_per[owner[i]] += 1
    empty = sum(1 for d, w in zip(deleted_per, words_per) if w and d / w >= 0.9)
    digit_words = sum(1 for w in hyp if any(ch.isdigit() for ch in w))
    print(f"{len(utts)} utterances, {total_ref} reference words, {len(hyp)} written; utterances with 90% or more of their words missing: {empty}; written numbers as digits: {digit_words}; lines: {len(finals)}")
    print(f"WER {100 * total_err / total_ref:.2f}%  (C {cnt['C']}  S {cnt['S']}  D {cnt['D']}  I {cnt['I']})  interval {summary['interval_ms']} ms")
    print(f"RTF {summary['rtf']:.3f} (wall {summary['wall_secs']:.1f} s for {summary['audio_secs']:.0f} s, paced={summary['paced']})  load {summary['load_secs']:.1f} s  threads {summary['threads']}")
    result = {"interval_ms": summary["interval_ms"], "utterances": len(utts), "ref_words": total_ref, "wer": total_err / total_ref, **cnt, "empty": empty, "digit_words": digit_words,
              "rtf": summary["rtf"], "paced": summary["paced"], "load_secs": summary["load_secs"], "threads": summary["threads"]}
    if summary["paced"]:
        first, final_delay = [], []
        for u in utts:
            if u["onset_ms"] is None:
                continue
            onset = u["onset_ms"] / 1000
            end = u["end_ms"] / 1000
            got = [r["arrival_s"] for r in interims if onset <= r["arrival_s"] <= end + 4 and r["text"]]
            if got:
                first.append(min(got) - onset)
            fin = [r["arrival_s"] for r in finals if end - 0.5 <= r["arrival_s"] <= end + 6]
            if fin:
                final_delay.append(min(fin) - end)

        def q(xs, p):
            xs = sorted(xs)
            return xs[min(len(xs) - 1, int(p * len(xs)))]

        if first:
            print(f"first partial after speech onset: median {statistics.median(first):.2f} s, p90 {q(first, 0.9):.2f} s, n {len(first)}")
            result.update(first_partial_median_s=statistics.median(first), first_partial_p90_s=q(first, 0.9), first_partial_n=len(first))
        if final_delay:
            print(f"final line after the clip's end: median {statistics.median(final_delay):.2f} s, p90 {q(final_delay, 0.9):.2f} s, n {len(final_delay)}")
            result.update(final_delay_median_s=statistics.median(final_delay), final_delay_n=len(final_delay))
    if a.json:
        Path(a.json).write_text(json.dumps(result), encoding="utf-8")


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("ami")
    a.add_argument("--words", required=True)
    a.add_argument("--meeting", required=True)
    a.add_argument("--hyp", required=True)
    a.add_argument("--json")
    a.add_argument("--min-ref", type=int, default=8)
    t = sub.add_parser("text")
    t.add_argument("--ref", required=True)
    t.add_argument("--hyp", required=True)
    t.add_argument("--lang", default="en")
    t.add_argument("--json")
    f = sub.add_parser("fleurs")
    f.add_argument("--tsv", required=True)
    f.add_argument("--hyp", required=True)
    f.add_argument("--lang", default="ru")
    f.add_argument("--json")
    args = p.parse_args()
    {"ami": cmd_ami, "fleurs": cmd_fleurs, "text": cmd_text}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
