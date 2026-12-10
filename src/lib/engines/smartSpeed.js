export const ALPHA_PREF = 0.3;
export const DEFAULT_RHO_BASE = 0.85;
export const MIN_RATE = 0.8;
export const MAX_RATE = 3.0;
export const ADJUST_COOLDOWN_MS = 60_000;
export const MANUAL_FREEZE_MS = 90_000;
export const DEADBAND = 0.05;
export const MAX_STEP = 0.10;

export function clamp(val, lo, hi) {
  return Math.max(lo, Math.min(hi, val));
}

export function updateShowPref(prevPref, manualRate) {
  return (1.0 - ALPHA_PREF) * prevPref + ALPHA_PREF * manualRate;
}

export function rhoBase(historyRhos) {
  if (!historyRhos || historyRhos.length === 0) return DEFAULT_RHO_BASE;
  const recent = historyRhos.slice(-10);
  return recent.reduce((a, b) => a + b, 0) / recent.length;
}

export function computeTarget(prefShow, rhoBaseVal, rhoEp) {
  const raw = prefShow * (1.0 + 0.5 * (rhoEp - rhoBaseVal));
  return clamp(raw, MIN_RATE, MAX_RATE);
}

export function smartSpeedTick(state, nowMs) {
  const next = { ...state };
  if (next.frozenForEpisode) {
    return {
      state: next,
      applied: false,
      reason: 'frozen after manual override',
      target: next.currentRate,
    };
  }

  if (next.lastManualAtMs != null && nowMs - next.lastManualAtMs < MANUAL_FREEZE_MS) {
    return {
      state: next,
      applied: false,
      reason: 'manual-change guard (90 s)',
      target: next.currentRate,
    };
  }

  if (next.lastAdjustAtMs != null && nowMs - next.lastAdjustAtMs < ADJUST_COOLDOWN_MS) {
    return {
      state: next,
      applied: false,
      reason: 'cooldown (60 s)',
      target: next.currentRate,
    };
  }

  const rawTarget = computeTarget(next.prefShow, next.rhoBase, next.rhoEp);
  const target = clamp(Math.round(rawTarget * 20) / 20, MIN_RATE, MAX_RATE);
  const delta = target - next.currentRate;
  if (Math.abs(delta) < DEADBAND - 1e-9) {
    return {
      state: next,
      applied: false,
      reason: 'delta below 0.05x deadband',
      target,
    };
  }

  const step = clamp(delta, -MAX_STEP, MAX_STEP);
  const newRate = Math.round((next.currentRate + step) * 20) / 20;
  next.currentRate = clamp(newRate, MIN_RATE, MAX_RATE);
  next.lastAdjustAtMs = nowMs;

  return {
    state: next,
    applied: true,
    reason: 'adapted',
    target,
  };
}

export function recordManualRate(state, manualRate, nowMs) {
  return {
    ...state,
    prefShow: updateShowPref(state.prefShow, manualRate),
    currentRate: clamp(manualRate, 0.5, MAX_RATE),
    lastManualAtMs: nowMs,
    frozenForEpisode: true,
  };
}

export function formatExplanation(state) {
  const rateStr = state.currentRate.toFixed(2);
  const prefStr = state.prefShow.toFixed(1);
  const rhoEp = state.rhoEp;
  const rhoB = state.rhoBase;
  let densityNote;
  if (rhoEp > rhoB + 0.02) densityNote = 'this episode is denser than usual';
  else if (rhoEp < rhoB - 0.02) densityNote = 'this episode has more pauses than usual';
  else densityNote = 'typical density for this show';
  return `${rateStr}× — your show pref ${prefStr}× · ${densityNote} (ρ ${rhoEp.toFixed(2)} vs ${rhoB.toFixed(2)})`;
}
