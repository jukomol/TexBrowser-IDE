#!/usr/bin/env python3
"""Classify each run as defined in research/PROTOCOL.md and summarise.

Usage: python3 research/bench/compare.py <out-dir> [<sample.json> <n>]
<out-dir> is the --out of run.mjs. With a sample file, only the first n eligible papers
in draw order count; later ones are marked "unused".
Writes <out-dir>/outcomes.csv and prints a summary.
"""
import collections, csv, json, math, pathlib, re, statistics, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

PIXEL_LEVELS, PAGE_TOLERANCE = 32, 0.001
ORDER = ["match", "visual", "pages", "refs", "errors", "fail"]


def render(pdf, d):
    subprocess.run(["pdftoppm", "-r", "72", "-gray", str(pdf), f"{d}/p"], check=True, capture_output=True)
    return [np.asarray(Image.open(p), dtype=np.int16) for p in sorted(pathlib.Path(d).glob("p*.pgm"))]


def words(pdf):
    return collections.Counter(subprocess.run(["pdftotext", str(pdf), "-"], capture_output=True).stdout.split())


def compare(x, y):
    """Return (pages_x, pages_y, differing pages, worst page fraction, word overlap F1)."""
    with tempfile.TemporaryDirectory() as dx, tempfile.TemporaryDirectory() as dy:
        a, b = render(x, dx), render(y, dy)
    fr = [1.0 if p.shape != q.shape else float((np.abs(p - q) > PIXEL_LEVELS).mean()) for p, q in zip(a, b)]
    wx, wy = words(x), words(y)
    total = sum(wx.values()) + sum(wy.values())
    f1 = 2 * sum((wx & wy).values()) / total if total else 1.0
    return len(a), len(b), sum(f > PAGE_TOLERANCE for f in fr), max(fr, default=1.0), f1


def errors(log):
    tex, _, blg = log.partition("=== blg ===")
    # "! ..." or "./file.tex:12: ..." (from -file-line-error)
    out = re.findall(r"^(?:! .*|\S+\.\w+:\d+: .*)$", tex, re.M)
    out += re.findall(r"^(?:I couldn't open .*|.*---line \d+ of file .*|\(There w(?:as|ere) \d+ error messages?\))$", blg, re.M)
    return out


def undefined(log):
    flat = log.replace("\n", "")
    return len(set(re.findall(r"(?:Citation|Reference) [`'][^']*' on page \S+ undefined", flat)))


def judge(d, run):
    b, n = run["browser"], run["native"]
    read = lambda f: (d / f).read_text("latin1") if (d / f).exists() else ""
    row = dict(id=d.name, engine=b.get("engine"), outcome="", reason="", cold_ms=b.get("coldMs"), warm_ms=b.get("warmMs"),
               incremental_ms=b.get("incrementalMs"), native_ms=n and n["ms"], download_mb=round(b["downloadBytes"] / 1e6, 1),
               damaged_files=len(b.get("damaged", [])))
    nlog, blog = read("native.log"), read("browser.log")
    if not n:
        return row | dict(outcome="excluded", reason=b.get("error", ""))
    if n["timedOut"] or not (d / "native.pdf").exists():
        return row | dict(outcome="excluded", reason="desktop: no PDF")
    if e := errors(nlog):
        return row | dict(outcome="excluded", reason=f"desktop: {e[0][:120]}")
    if (d / "native2.pdf").exists():
        c = compare(d / "native.pdf", d / "native2.pdf")
        row["control_ok"] = c[0] == c[1] and c[2] == 0 and c[4] == 1
    if not (d / "browser.pdf").exists():
        return row | dict(outcome="fail", reason=(b.get("error") or (errors(blog) or ["no PDF"])[0])[:160])
    pn, pb, diff, worst, f1 = compare(d / "native.pdf", d / "browser.pdf")
    row |= dict(pages_native=pn, pages_browser=pb, pages_differing=diff, worst_page=round(worst, 5), word_f1=round(f1, 4))
    if e := errors(blog):
        return row | dict(outcome="errors", reason=e[0][:160])
    if (ub := undefined(blog)) > (un := undefined(nlog)):
        return row | dict(outcome="refs", reason=f"{ub} undefined vs {un}")
    return row | dict(outcome="pages" if pn != pb else "visual" if diff or f1 < 1 else "match")


def wilson(k, n, z=1.96):
    if not n:
        return 0.0, 0.0
    p, d = k / n, 1 + z * z / n
    m, h = (p + z * z / (2 * n)) / d, z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return m - h, m + h


def main():
    out = pathlib.Path(sys.argv[1])
    runs = json.loads((out / "runs.json").read_text())
    with ThreadPoolExecutor(4) as ex:
        rows = list(ex.map(lambda i: judge(out / i, runs[i]), sorted(runs)))
    if len(sys.argv) > 3:
        sample = json.loads(pathlib.Path(sys.argv[2]).read_text())
        if missing := [s["id"] for s in sample if not s.get("excluded") and s["id"] not in runs]:
            sys.exit(f"incomplete run, {len(missing)} papers missing: {', '.join(missing)}")
        order = {s["id"]: s["draw"] for s in sample}
        rows.sort(key=lambda r: order[r["id"]])
        for r in [r for r in rows if r["outcome"] != "excluded"][int(sys.argv[3]):]:
            r["outcome"], r["reason"] = "unused", f'beyond the first {sys.argv[3]} eligible ({r["outcome"]})'
    keys = list(dict.fromkeys(k for r in rows for k in r))
    with open(out / "outcomes.csv", "w", newline="") as f:
        w = csv.DictWriter(f, keys)
        w.writeheader()
        w.writerows(rows)
    for r in rows:
        print(f'{r["id"]:<18}{r["outcome"]:<10}{r.get("pages_native", "")!s:>4}{r.get("pages_browser", "")!s:>4}  {r["reason"]}')
    el = [r for r in rows if r["outcome"] not in ("excluded", "unused")]
    n, c = len(el), collections.Counter(r["outcome"] for r in el)
    print(f"\neligible {n} of {len(rows)};", ", ".join(f"{k} {c[k]}" for k in ORDER))
    for label, k in ("clean-compile", sum(c[x] for x in ORDER[:3])), ("match", c["match"]):
        lo, hi = wilson(k, n)
        print(f"{label}: {k}/{n} (95% CI {lo:.0%} to {hi:.0%})")
    ctl = [r["control_ok"] for r in el if "control_ok" in r]
    print(f"desktop-vs-itself control: {sum(ctl)}/{len(ctl)} match")
    for k in ("cold_ms", "warm_ms", "incremental_ms"):
        v = [r[k] / r["native_ms"] for r in el if r.get(k)]
        if v:
            print(f"{k}/desktop: median {statistics.median(v):.2f}x")
    if el:
        print(f'download: median {statistics.median(r["download_mb"] for r in el)} MB')


main()
