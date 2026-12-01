#!/usr/bin/env python3
"""Apply the gates in baselines.json to a run's results and print the report.

    python3 report.py <results-dir> [--baselines <baselines.json>] [--json]
                      [--write-candidate <file>]

Reads every *.result.json in <results-dir> (written by analyze.py --write, lag.mjs --out,
alias.mjs / align.mjs / hpss.mjs --out). Prints one markdown table per result
(Metric | Baseline | Current | Δ | Gate | Status) and the proxy caveat. Exit code 1 if any
gate fails or a gated metric is missing, 0 otherwise.

--write-candidate writes a NEW baselines file from this run (gates kept, baseline values and
the "recorded" block replaced). It never touches the committed baselines unless you pass that
path yourself: update golden baselines only after the user has agreed to the change.
"""
import fnmatch
import glob
import json
import os
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_BASELINES = os.path.join(HERE, "..", "references", "baselines.json")

CAVEAT = (
    "> **Proxy caveat:** these numbers come from headless Chromium's Web Audio "
    "(`OfflineAudioContext` for renders, a live `AudioContext` with CDP main-thread throttling "
    "for timing) and a 400 Hz 4th-order Butterworth high-pass standing in for a phone speaker. "
    "They do not capture Safari/iOS `DynamicsCompressor` and oscillator behaviour, real iPhone "
    "speaker acoustics, or the physical silent switch: `navigator.audioSession.type = \"playback\"` "
    "still needs a check on a real iPhone/iPad."
)

OPS = {
    ">=": lambda a, b: a >= b,
    "<=": lambda a, b: a <= b,
    "==": lambda a, b: a == b,
    ">": lambda a, b: a > b,
    "<": lambda a, b: a < b,
}


def die(msg):
    sys.stderr.write(f"report.py: {msg}\n")
    sys.exit(2)


def parse(argv):
    opts = {"baselines": DEFAULT_BASELINES, "json": False, "write-candidate": None}
    pos = []
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--json":
            opts["json"] = True
        elif a in ("--baselines", "--write-candidate"):
            if i + 1 >= len(argv):
                die(f"{a} needs a value")
            opts[a[2:]] = argv[i + 1]
            i += 1
        elif a.startswith("--"):
            die(f"unknown option {a}")
        else:
            pos.append(a)
        i += 1
    if len(pos) != 1:
        die("usage: report.py <results-dir> [--baselines file] [--json] [--write-candidate file]")
    return pos[0], opts


def fmt(v):
    if v is None:
        return "—"
    if isinstance(v, float):
        return f"{v:.2f}".rstrip("0").rstrip(".") if abs(v) < 1000 else f"{v:.0f}"
    return str(v)


def evaluate(results, cfg):
    gates = cfg.get("gates", [])
    base = cfg.get("baselines", {})
    rows_by_id = {}
    failures = 0
    for rid in sorted(results):
        r = results[rid]
        metrics = r.get("metrics", {})
        b = base.get(rid, {})
        rows = []
        seen = set()
        for g in gates:
            if not fnmatch.fnmatchcase(rid, g["applies"]):
                continue
            # Expected names come from the baseline too, so a gated metric that a run
            # failed to report shows as MISSING instead of silently dropping its check.
            if any(ch in g["metric"] for ch in "*?["):
                names = sorted({m for m in list(metrics) + list(b) if fnmatch.fnmatchcase(m, g["metric"])})
            else:
                names = [g["metric"]]
            for m in names:
                cur = metrics.get(m)
                if cur is None:
                    status = "MISSING"
                    failures += 1
                elif OPS[g["op"]](cur, g["value"]):
                    status = "PASS"
                else:
                    status = "FAIL"
                    failures += 1
                rows.append(row(m, b.get(m), cur, f"{g['op']} {fmt(g['value'])}", status))
                seen.add(m)
        for m, cur in metrics.items():
            if m not in seen:
                rows.append(row(m, b.get(m), cur, "", "info"))
        rows_by_id[rid] = {"rows": rows, "warnings": r.get("warnings", [])}
    not_run = sorted(set(base) - set(results))
    return rows_by_id, failures, not_run


def row(metric, baseline, current, gate, status):
    delta = None
    if isinstance(baseline, (int, float)) and isinstance(current, (int, float)):
        delta = round(current - baseline, 2)
    return {"metric": metric, "baseline": baseline, "current": current, "delta": delta, "gate": gate, "status": status}


def markdown(rows_by_id, failures, not_run, cfg):
    out = []
    rec = cfg.get("recorded", {})
    if rec:
        out.append(
            f"Baselines recorded {rec.get('date', '?')} on CSMP {rec.get('csmpCommit', '?')}, "
            f"TTP {rec.get('ttpCommit', '?')}, {rec.get('chromium', '?')}, {rec.get('cpus', '?')} CPUs."
        )
        out.append("")
    for rid, block in rows_by_id.items():
        out.append(f"### {rid}")
        out.append("")
        out.append("| Metric | Baseline | Current | Δ | Gate | Status |")
        out.append("|---|---|---|---|---|---|")
        for r in block["rows"]:
            d = "" if r["delta"] is None else (f"+{fmt(r['delta'])}" if r["delta"] > 0 else fmt(r["delta"]))
            status = {"PASS": "✅ pass", "FAIL": "❌ FAIL", "MISSING": "❌ missing", "info": "info"}[r["status"]]
            out.append(f"| {r['metric']} | {fmt(r['baseline'])} | {fmt(r['current'])} | {d} | {r['gate']} | {status} |")
        for w in block["warnings"]:
            out.append(f"\n⚠ {w}")
        out.append("")
    if not_run:
        out.append("Not run this time: " + ", ".join(not_run))
        out.append("")
    out.append(f"**{'All gates pass.' if failures == 0 else f'{failures} gate(s) failed.'}**")
    out.append("")
    out.append(CAVEAT)
    return "\n".join(out)


def candidate(results, cfg):
    new = json.loads(json.dumps(cfg))
    # Merge: ids this run did not measure keep their golden values (a partial run with
    # --only or without --ttp must not delete them).
    merged = dict(new.get("baselines", {}))
    for rid, r in results.items():
        merged[rid] = r.get("metrics", {})
    new["baselines"] = dict(sorted(merged.items()))
    ctx = {}
    for r in results.values():
        c = r.get("context", {})
        repo = c.get("repo") or {}
        if r.get("id", "").startswith("ttp:"):
            ctx.setdefault("ttpCommit", repo.get("commit"))
        elif repo:
            ctx.setdefault("csmpCommit", repo.get("commit"))
        if c.get("chromium"):
            ctx.setdefault("chromium", "Chromium " + c["chromium"])
        m = c.get("machine") or {}
        if m:
            ctx.setdefault("node", m.get("node"))
            ctx.setdefault("cpus", m.get("cpus"))
            ctx.setdefault("cpuModel", m.get("cpuModel"))
    new["recorded"] = {"date": date.today().isoformat(), **ctx}
    return new


def main(argv):
    rdir, opts = parse(argv)
    files = sorted(glob.glob(os.path.join(rdir, "*.result.json")))
    if not files:
        die(f"no *.result.json in {rdir}")
    results = {}
    for f in files:
        r = json.load(open(f))
        if "id" not in r or "metrics" not in r:
            die(f"{f} is not a result file (needs id and metrics)")
        if r["id"] in results:
            die(f"two results with id {r['id']}")
        results[r["id"]] = r
    cfg = json.load(open(opts["baselines"])) if os.path.exists(opts["baselines"]) else {}
    rows_by_id, failures, not_run = evaluate(results, cfg)
    if opts["write-candidate"]:
        with open(opts["write-candidate"], "w") as fh:
            json.dump(candidate(results, cfg), fh, indent=2)
            fh.write("\n")
    if opts["json"]:
        print(json.dumps({"failures": failures, "notRun": not_run, "results": rows_by_id}, indent=2))
    else:
        print(markdown(rows_by_id, failures, not_run, cfg))
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main(sys.argv[1:])
