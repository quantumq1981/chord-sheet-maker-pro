#!/usr/bin/env python3
"""Measure what a listener gets from a rendered playback.

    python3 analyze.py <render.f32> [...] [--json] [--write]

Reads raw little-endian float32 mono PCM and its <render.f32>.json sidecar (written by
render.mjs / ttp-render.mjs). The sidecar MUST carry sampleRate and t0; nothing is guessed.

Metrics (the definitions behind the baselines; change them only with new baselines):
  rmsDbfs, samplePeakDbfs     whole file
  energyBelow300Pct, energy300to2kPct, energyAbove2kPct   FFT power shares
  phoneLevelDb                RMS through the phone-speaker model, relative to full range
  phoneRmsDbfs                RMS through the phone-speaker model
  onsetRise{Full,Phone}{Median,P10}Db
      10 ms RMS envelope; per scheduled strike (t0 + strike time): max of the 6 frames
      (60 ms) from the strike minus min of the 6 frames before it, in dB. A RELATIVE measure:
      a faint strike after near-silence scores high (the pre-rebuild player read 43 dB), so
      never gate on it alone.
  onsetPeak{Full,Phone}MedianDbfs
      the same loudest frame after each strike, in dBFS (median over strikes): how loud a
      strike actually is. Through the phone model this is the "is each strike audible" gate.
  clippedSamples              |x| >= 1.0
Phone-speaker model: 4th-order high-pass at 400 Hz (two cascaded Butterworth biquads, Q 0.7071).
It is a filter, not a measured iPhone response.

--json   print one JSON array of results instead of text
--write  also write <render>.result.json next to each render (what report.py reads)
"""
import json
import math
import sys

import numpy as np

PHONE_HZ = 400.0
FRAME_SEC = 0.01
ONSET_FRAMES = 6
SILENCE = 1e-4


def die(msg):
    sys.stderr.write(f"analyze.py: {msg}\n")
    sys.exit(2)


def load(path):
    try:
        meta = json.load(open(path + ".json"))
    except FileNotFoundError:
        die(f"no sidecar {path}.json (render with render.mjs / ttp-render.mjs)")
    for key in ("sampleRate", "t0", "strikeT"):
        if key not in meta:
            die(f"{path}.json has no '{key}' (re-render with the current render scripts)")
    if meta.get("channels", 1) != 1:
        die(f"{path}: only mono renders are supported")
    return np.fromfile(path, dtype="<f4").astype(np.float64), meta


def biquad_hp(x, fc, sr, q=0.7071):
    """RBJ high-pass, direct form I (same coefficients as the original harness)."""
    w = 2 * math.pi * fc / sr
    a = math.sin(w) / (2 * q)
    c = math.cos(w)
    a0 = 1 + a
    b0, b1, b2 = (1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0
    a1, a2 = -2 * c / a0, (1 - a) / a0
    out = [0.0] * len(x)
    x1 = x2 = y1 = y2 = 0.0
    for i, xi in enumerate(x.tolist()):
        yi = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1, y2, y1 = x1, xi, y1, yi
        out[i] = yi
    return np.asarray(out)


def phone(x, sr):
    return biquad_hp(biquad_hp(x, PHONE_HZ, sr), PHONE_HZ, sr)


def envelope(x, sr):
    n = int(sr * FRAME_SEC)
    k = len(x) // n
    return np.sqrt(np.mean(x[: k * n].reshape(k, n) ** 2, axis=1) + 1e-12), n


def onsets(x, sr, times):
    """Per strike: (rise in dB over the 60 ms before, loudest 10 ms frame after in dBFS)."""
    e, n = envelope(x, sr)
    rise, peak = [], []
    for t in times:
        i = int(t * sr / n)
        if i < ONSET_FRAMES or i + ONSET_FRAMES >= len(e):
            continue
        post = e[i : i + ONSET_FRAMES].max()
        rise.append(20 * math.log10(post / e[i - ONSET_FRAMES : i].min()))
        peak.append(20 * math.log10(post))
    return np.array(rise), np.array(peak)


def band_share(power, freqs, lo, hi):
    return float(power[(freqs >= lo) & (freqs < hi)].sum() / power.sum())


def db(v):
    return 20 * math.log10(v + 1e-12)


def analyze(path):
    x, meta = load(path)
    sr = int(meta["sampleRate"])
    t0 = float(meta["t0"])
    if not len(x) or not np.any(np.abs(x) > SILENCE):
        die(f"{path} is silent")
    times = [t0 + float(t) for t in meta["strikeT"]]
    ph = phone(x, sr)
    power = np.abs(np.fft.rfft(x)) ** 2
    freqs = np.fft.rfftfreq(len(x), 1 / sr)
    r_full, p_full = onsets(x, sr, times)
    r_ph, p_ph = onsets(ph, sr, times)
    rms = float(np.sqrt(np.mean(x**2)))
    rms_ph = float(np.sqrt(np.mean(ph**2)))
    warnings = []
    first = meta.get("firstSoundSec")
    first_event = min(meta["strikeT"]) if meta["strikeT"] else 0.0
    if first is not None and not (-0.001 <= first - (t0 + first_event) <= 0.012):
        warnings.append(
            f"first sound at {first:.4f} s is not within 0–12 ms of t0 + first event "
            f"({t0 + first_event:.4f} s): check the sidecar's t0"
        )
    if len(r_full) < max(1, len(times) // 2):
        warnings.append(f"only {len(r_full)} of {len(times)} strikes had a full onset window")
    pct = lambda v: round(100 * v, 1)
    metrics = {
        "rmsDbfs": round(db(rms), 2),
        "samplePeakDbfs": round(db(float(np.abs(x).max())), 2),
        "clippedSamples": int(np.sum(np.abs(x) >= 1.0)),
        "energyBelow300Pct": pct(band_share(power, freqs, 0, 300)),
        "energy300to2kPct": pct(band_share(power, freqs, 300, 2000)),
        "energyAbove300Pct": pct(band_share(power, freqs, 300, sr / 2 + 1)),
        "energyAbove2kPct": pct(band_share(power, freqs, 2000, sr / 2 + 1)),
        "phoneRmsDbfs": round(db(rms_ph), 2),
        "phoneLevelDb": round(db(rms_ph) - db(rms), 2),
        "onsetRiseFullMedianDb": round(float(np.median(r_full)), 2) if len(r_full) else None,
        "onsetRiseFullP10Db": round(float(np.percentile(r_full, 10)), 2) if len(r_full) else None,
        "onsetRisePhoneMedianDb": round(float(np.median(r_ph)), 2) if len(r_ph) else None,
        "onsetRisePhoneP10Db": round(float(np.percentile(r_ph, 10)), 2) if len(r_ph) else None,
        "onsetPeakFullMedianDbfs": round(float(np.median(p_full)), 2) if len(p_full) else None,
        "onsetPeakPhoneMedianDbfs": round(float(np.median(p_ph)), 2) if len(p_ph) else None,
        "strikesMeasured": int(len(r_full)),
    }
    return {
        "id": meta.get("id", path),
        "kind": "render",
        "source": path,
        "metrics": metrics,
        "context": {
            "sampleRate": sr,
            "t0": t0,
            "t0Source": meta.get("t0Source"),
            "outputDelayMs": meta.get("outputDelayMs"),
            "durationSec": round(len(x) / sr, 3),
            "strikes": meta.get("strikes"),
            "repo": meta.get("repo"),
            "chromium": meta.get("chromium"),
        },
        "warnings": warnings,
    }


def text(r):
    m = r["metrics"]
    lines = [
        f"{r['id']}  ({r['source']})",
        f"   RMS {m['rmsDbfs']:.1f} dBFS   sample peak {m['samplePeakDbfs']:.1f} dBFS   clipped {m['clippedSamples']}",
        f"   energy <300 Hz {m['energyBelow300Pct']:.1f}%   300–2k {m['energy300to2kPct']:.1f}%   "
        f">2k {m['energyAbove2kPct']:.1f}%   (above 300 Hz {m['energyAbove300Pct']:.1f}%)",
        f"   phone-speaker model: {m['phoneLevelDb']:.1f} dB vs full range ({m['phoneRmsDbfs']:.1f} dBFS)",
        f"   onset rise dB  full: median {m['onsetRiseFullMedianDb']}  p10 {m['onsetRiseFullP10Db']}   "
        f"phone: median {m['onsetRisePhoneMedianDb']}  p10 {m['onsetRisePhoneP10Db']}   "
        f"({m['strikesMeasured']} strikes)",
        f"   onset peak dBFS  full: median {m['onsetPeakFullMedianDbfs']}   phone: median {m['onsetPeakPhoneMedianDbfs']}",
    ]
    lines += [f"   WARNING: {w}" for w in r["warnings"]]
    return "\n".join(lines)


def main(argv):
    flags = {a for a in argv if a.startswith("--")}
    files = [a for a in argv if not a.startswith("--")]
    unknown = flags - {"--json", "--write"}
    if unknown or not files:
        die(f"usage: analyze.py <render.f32> [...] [--json] [--write]" + (f"  (unknown {unknown})" if unknown else ""))
    results = [analyze(f) for f in files]
    if "--write" in flags:
        for f, r in zip(files, results):
            base = f[: -len(".f32")] if f.endswith(".f32") else f
            with open(base + ".result.json", "w") as fh:
                json.dump(r, fh, indent=2)
                fh.write("\n")
    if "--json" in flags:
        print(json.dumps(results, indent=2))
    else:
        print("\n".join(text(r) for r in results))


if __name__ == "__main__":
    main(sys.argv[1:])
