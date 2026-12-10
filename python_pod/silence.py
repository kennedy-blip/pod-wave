"""silence.py — Section 2.2 envelope & silence-region detector.

Python original. Bit-identical JS mirror: src/lib/engines/silenceTrim.js.
Parity is verified against python_pod/tests/golden_vectors.json.

Pipeline (web): decodeAudioData in a Worker -> downmix mono -> 8 kHz resample
(analysis only, playback untouched) -> RMS envelope (50 ms window, 25 ms hop)
-> dBFS 20*log10(rms + 1e-9) -> detect_regions() below.

Region rules:
  thr = max(-45 dBFS, envelopeMean - 20 dB)
  silence region = consecutive sub-threshold windows >= 300 ms
  trim 150 ms keep-edges on both sides (never clip speech attack/release)
  merge regions < 100 ms apart

Outputs: regions [[startMs, endMs], ...] (post keep-edge), voiced-activity
ratio rho = 1 - (sum regionLen / duration), time map realMs <-> effectiveMs,
time-saved total.
"""

from __future__ import annotations

import math

WINDOW_MS = 50
HOP_MS = 25
MIN_REGION_MS = 300
KEEP_EDGE_MS = 150
MERGE_GAP_MS = 100
FLOOR_DB = -45.0
MEAN_DROP_DB = 20.0
EPS = 1e-9


def rms_to_db(rms: float) -> float:
    """RMS amplitude -> dBFS. 20*log10(rms + 1e-9)."""
    return 20.0 * math.log10(rms + EPS)


def envelope_from_pcm(samples, sample_rate: int, window_ms: int = WINDOW_MS, hop_ms: int = HOP_MS):
    """Mono PCM samples -> dBFS envelope frames (50 ms window, 25 ms hop).

    `samples` is a sequence of floats in [-1, 1]. Returns a list of dBFS floats.
    NOTE: parity on real audio is not asserted bit-for-bit (log10 may differ by
    1 ulp across engines); golden vectors use synthetic dBFS arrays.
    """
    win = max(1, int(round(sample_rate * window_ms / 1000)))
    hop = max(1, int(round(sample_rate * hop_ms / 1000)))
    n = len(samples)
    if n == 0:
        return []
    frames = []
    start = 0
    while start < n:
        end = min(start + win, n)
        acc = 0.0
        for i in range(start, end):
            acc += samples[i] * samples[i]
        rms = math.sqrt(acc / (end - start))
        frames.append(rms_to_db(rms))
        start += hop
    return frames


def _num(x: float):
    """Emit ints when integral (clean JSON, identical after parse in JS)."""
    if x == int(x):
        return int(x)
    return x


def detect_regions(envelope_db, duration_ms: float) -> dict:
    """Detect silence regions from a dBFS envelope.

    envelope_db: sequence of dBFS frame values, evenly spaced across duration_ms.
    duration_ms: total episode duration in milliseconds.

    Returns {
      "regions": [[startMs, endMs], ...],   # post keep-edge
      "rho": float,                          # voiced-activity ratio
      "timeSavedMs": float,
      "thresholdDb": float,
      "durationMs": float,
    }
    """
    frames = list(envelope_db)
    n = len(frames)
    duration = float(duration_ms)
    if n == 0 or duration <= 0:
        return {
            "regions": [],
            "rho": 1.0,
            "timeSavedMs": 0,
            "thresholdDb": FLOOR_DB,
            "durationMs": duration,
        }

    frame_dur = duration / n

    # Threshold: max(-45 dBFS, envelopeMean - 20 dB). Summation order is
    # left-to-right in both engines -> bit-identical mean.
    total = 0.0
    for v in frames:
        total += v
    mean = total / n
    thr = max(FLOOR_DB, mean - MEAN_DROP_DB)

    # Raw sub-threshold runs (frame-index space).
    raw = []  # [startFrame, endFrameExclusive]
    i = 0
    while i < n:
        if frames[i] < thr:
            j = i
            while j < n and frames[j] < thr:
                j += 1
            raw.append([i, j])
            i = j
        else:
            i += 1

    # Convert to ms, keep runs >= 300 ms.
    runs_ms = []
    for s, e in raw:
        start_ms = s * frame_dur
        end_ms = e * frame_dur
        if end_ms - start_ms >= MIN_REGION_MS:
            runs_ms.append([start_ms, end_ms])

    # Merge runs < 100 ms apart.
    merged = []
    for r in runs_ms:
        if merged and (r[0] - merged[-1][1]) < MERGE_GAP_MS:
            merged[-1][1] = r[1]
        else:
            merged.append([r[0], r[1]])

    # Trim 150 ms keep-edges on both sides; drop regions that vanish.
    regions = []
    for s, e in merged:
        s2 = s + KEEP_EDGE_MS
        e2 = e - KEEP_EDGE_MS
        if e2 > s2:
            regions.append([_num(s2), _num(e2)])

    time_saved = 0.0
    for s, e in regions:
        time_saved += e - s

    rho = 1.0 - (time_saved / duration)

    return {
        "regions": regions,
        "rho": rho,
        "timeSavedMs": _num(time_saved),
        "thresholdDb": thr,
        "durationMs": duration,
    }


def real_to_effective(real_ms: float, regions) -> float:
    """Map real playback time -> effective (post-trim) time."""
    eff = float(real_ms)
    for s, e in regions:
        if real_ms <= s:
            break
        eff -= min(float(real_ms), float(e)) - float(s)
    return eff


def effective_to_real(effective_ms: float, regions) -> float:
    """Map effective time -> real playback time (inverse of real_to_effective)."""
    eff = float(effective_ms)
    removed = 0.0
    for s, e in regions:
        s = float(s)
        e = float(e)
        eff_at_start = s - removed
        if eff < eff_at_start:
            return eff + removed
        removed += e - s
    return eff + removed


def time_map_checkpoints(regions, duration_ms: float, real_points):
    """Helper for golden vectors: real -> effective for each real point."""
    return [_num(real_to_effective(float(p), regions)) for p in real_points]
