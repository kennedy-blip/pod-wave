export const WINDOW_MS = 50;
export const HOP_MS = 25;
export const MIN_SILENCE_MS = 300;
export const KEEP_EDGE_MS = 150;
export const MERGE_GAP_MS = 100;
export const MIN_THRESHOLD_DBFS = -45.0;

export function computeEnvelopeDbfs(samples, sampleRate = 8000) {
  const winLen = Math.max(1, Math.round((sampleRate * WINDOW_MS) / 1000));
  const hopLen = Math.max(1, Math.round((sampleRate * HOP_MS) / 1000));
  const n = samples.length;
  const out = [];
  for (let start = 0; start < n; start += hopLen) {
    const end = Math.min(n, start + winLen);
    let acc = 0.0;
    for (let i = start; i < end; i++) {
      const s = samples[i];
      acc += s * s;
    }
    const rms = Math.sqrt(acc / Math.max(1, end - start));
    out.push(20.0 * Math.log10(rms + 1e-9));
  }
  return out;
}

export function detectSilenceRegions(envelopeDbfs, durationMs, hopMs = HOP_MS) {
  if (!envelopeDbfs || envelopeDbfs.length === 0 || durationMs <= 0) {
    return {
      regions: [],
      rho: 1.0,
      timeSavedMs: 0,
      thresholdDbfs: MIN_THRESHOLD_DBFS,
      durationMs,
    };
  }

  let sum = 0.0;
  for (let i = 0; i < envelopeDbfs.length; i++) sum += envelopeDbfs[i];
  const meanDb = sum / envelopeDbfs.length;
  const threshold = Math.max(MIN_THRESHOLD_DBFS, meanDb - 20.0);

  const rawSpans = [];
  let inRun = false;
  let runStart = 0;

  for (let idx = 0; idx < envelopeDbfs.length; idx++) {
    const isSilent = envelopeDbfs[idx] < threshold;
    if (isSilent && !inRun) {
      inRun = true;
      runStart = idx;
    } else if (!isSilent && inRun) {
      inRun = false;
      const startMs = runStart * hopMs;
      const endMs = Math.min(durationMs, idx * hopMs);
      if (endMs - startMs >= MIN_SILENCE_MS) {
        rawSpans.push([startMs, endMs]);
      }
    }
  }
  if (inRun) {
    const startMs = runStart * hopMs;
    const endMs = Math.min(durationMs, envelopeDbfs.length * hopMs);
    if (endMs - startMs >= MIN_SILENCE_MS) {
      rawSpans.push([startMs, endMs]);
    }
  }

  const trimmed = [];
  for (const [s, e] of rawSpans) {
    const ts = s + KEEP_EDGE_MS;
    const te = e - KEEP_EDGE_MS;
    if (te > ts) trimmed.push([ts, te]);
  }

  const merged = [];
  for (const [s, e] of trimmed) {
    if (merged.length > 0 && s - merged[merged.length - 1][1] < MERGE_GAP_MS) {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e);
    } else {
      merged.push([s, e]);
    }
  }

  let timeSaved = 0;
  for (const [s, e] of merged) timeSaved += e - s;
  const rho = Math.max(0.0, Math.min(1.0, 1.0 - timeSaved / durationMs));

  return {
    regions: merged,
    rho,
    timeSavedMs: timeSaved,
    thresholdDbfs: threshold,
    durationMs,
  };
}

export function realToEffective(realMs, regions) {
  let saved = 0;
  for (const [s, e] of regions) {
    if (realMs <= s) break;
    if (realMs >= e) saved += e - s;
    else {
      saved += realMs - s;
      break;
    }
  }
  return Math.max(0, realMs - saved);
}

export function effectiveToReal(effectiveMs, regions) {
  let cursorEff = 0;
  let cursorReal = 0;
  for (const [s, e] of regions) {
    const playable = s - cursorReal;
    if (effectiveMs < cursorEff + playable) {
      return cursorReal + (effectiveMs - cursorEff);
    }
    cursorEff += playable;
    cursorReal = e;
  }
  return cursorReal + (effectiveMs - cursorEff);
}
