"""smartspeed.py — Section 2.3 adaptive rate controller (SMART-SPEED).

Python original. Bit-identical JS mirror: src/lib/engines/smartSpeed.js.
Parity is verified against python_pod/tests/golden_vectors.json.

Model:
  pref_show = exponentially weighted mean of the user's manual rate choices
              for that show, alpha = 0.3.
  rho_base  = running mean of the show's last 10 episode voiced-activity
              ratios (default 0.85).
  target    = clamp(pref * (1 + 0.5 * (rho_ep - rho_base)), 0.8, 3.0)
              (denser episode -> faster; sparser -> slower)

Hysteresis (hard rules):
  - adjust at most once per 60 s of playback
  - apply only if |snapped_target - current| >= 0.05
  - steps capped at +/-0.10 per adjustment
  - never within 90 s of a manual change
  - Smart-Speed never overrides a manual rate for the rest of that episode

Rates snap to a 0.05 grid. Internally the controller works in integer grid
units (rate * 20) so Python and JS agree bit-for-bit.
"""

from __future__ import annotations

import math

ALPHA = 0.3
RHO_BASE_DEFAULT = 0.85
RHO_BASE_WINDOW = 10
MIN_RATE = 0.8
MAX_RATE = 3.0
GRID = 0.05
GRID_UNITS = 20  # 1 / 0.05
ADJUST_COOLDOWN_S = 60
MANUAL_FREEZE_S = 90
MIN_DELTA_UNITS = 1  # 0.05
MAX_STEP_UNITS = 2  # 0.10


def clamp(x: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, x))


def learn_pref(pref: float, manual_choice: float, alpha: float = ALPHA) -> float:
    """EWMA update of the per-show learned preference."""
    return alpha * manual_choice + (1.0 - alpha) * pref


def rho_base(ratios, default: float = RHO_BASE_DEFAULT, window: int = RHO_BASE_WINDOW) -> float:
    """Running mean of the last `window` episode ratios (default 0.85)."""
    rs = list(ratios)[-window:] if ratios else []
    if not rs:
        return default
    total = 0.0
    for r in rs:
        total += r
    return total / len(rs)


def target_rate(pref: float, rho_base_value: float, rho_ep: float) -> float:
    """Raw (unsnapped) adaptive target rate."""
    return clamp(pref * (1.0 + 0.5 * (rho_ep - rho_base_value)), MIN_RATE, MAX_RATE)


def snap_units(rate: float) -> int:
    """Snap a rate to the 0.05 grid, returned as integer units (rate * 20)."""
    return int(math.floor(rate * GRID_UNITS + 0.5))


def units_to_rate(units: int) -> float:
    return units / GRID_UNITS


def _fmt_rate(rate: float) -> str:
    """Format a rate for the explanation chip: 1.35, 1.3, 2.0 (trailing zeros trimmed)."""
    s = "%.2f" % rate
    if "." in s:
        s = s.rstrip("0").rstrip(".")
    return s


def explain(rate: float, pref: float, rho_ep: float, rho_base_value: float) -> str:
    """Live 'why this speed' chip text. Identical string from both engines."""
    if rho_ep > rho_base_value:
        density = "denser than usual"
    elif rho_ep < rho_base_value:
        density = "sparser than usual"
    else:
        density = "typical density"
    return (
        f"{_fmt_rate(rate)}\u00d7 \u2014 your show pref {_fmt_rate(pref)}\u00d7 \u00b7 "
        f"this episode is {density} (\u03c1 {rho_ep:.2f} vs {rho_base_value:.2f})"
    )


class SmartSpeedController:
    """Stateful per-episode controller. `now_s` is playback seconds (monotonic)."""

    def __init__(self, pref: float, rho_base_value: float, rho_ep: float, current_rate: float):
        self.pref = float(pref)
        self.rho_base_value = float(rho_base_value)
        self.rho_ep = float(rho_ep)
        self.current_units = snap_units(float(current_rate))
        self.last_adjust_s = None  # playback seconds of last adjustment
        self.last_manual_s = None  # playback seconds of last manual change
        self.manual_override = False  # manual change this episode -> frozen

    def note_manual_change(self, now_s: float, new_rate: float):
        self.manual_override = True
        self.last_manual_s = float(now_s)
        self.current_units = snap_units(float(new_rate))

    def decide(self, now_s: float) -> dict:
        """Evaluate one decision tick. Returns a result dict (never mutates on no-op)."""
        now_s = float(now_s)
        target_raw = target_rate(self.pref, self.rho_base_value, self.rho_ep)
        target_units = snap_units(target_raw)
        current = units_to_rate(self.current_units)

        def no_op(reason):
            return {
                "changed": False,
                "rate": current,
                "targetRaw": target_raw,
                "reason": reason,
                "explanation": explain(current, self.pref, self.rho_ep, self.rho_base_value),
            }

        if self.manual_override:
            return no_op("manual-override-frozen")
        if self.last_manual_s is not None and (now_s - self.last_manual_s) < MANUAL_FREEZE_S:
            return no_op("within-90s-of-manual")
        if self.last_adjust_s is not None and (now_s - self.last_adjust_s) < ADJUST_COOLDOWN_S:
            return no_op("cooldown-60s")

        delta_units = target_units - self.current_units
        if abs(delta_units) < MIN_DELTA_UNITS:
            return no_op("delta-below-threshold")

        step_units = max(-MAX_STEP_UNITS, min(MAX_STEP_UNITS, delta_units))
        self.current_units += step_units
        self.last_adjust_s = now_s
        applied = units_to_rate(self.current_units)
        return {
            "changed": True,
            "rate": applied,
            "targetRaw": target_raw,
            "reason": "adjusted",
            "explanation": explain(applied, self.pref, self.rho_ep, self.rho_base_value),
        }
