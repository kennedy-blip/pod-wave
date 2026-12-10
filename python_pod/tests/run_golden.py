#!/usr/bin/env python3
"""Run the Section-2 golden vectors against the Python engines.

Usage: python3 python_pod/tests/run_golden.py [--json]
Exit 0 iff every vector passes. Prints a per-vector report (the same report
the Admin Inspector renders for the Python column).
"""

import json
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from python_pod import feedparse, silence, smartspeed, opml  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
VECTORS = json.load(open(os.path.join(HERE, "golden_vectors.json"), encoding="utf-8"))


def deep_equal(a, b, tol=0.0):
    """Deep equality with float tolerance (tol=0 -> exact)."""
    if isinstance(a, bool) or isinstance(b, bool):
        return a is b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) <= tol
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(deep_equal(x, y, tol) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return set(a.keys()) == set(b.keys()) and all(deep_equal(a[k], b[k], tol) for k in a)
    return a == b


def run_all():
    results = []

    def check(name, ok, detail="", ms=None):
        results.append({"name": name, "pass": bool(ok), "detail": detail, "ms": ms})

    # ---- feedparse: duration vector -------------------------------------
    t0 = time.perf_counter()
    dv = VECTORS["feedparse"]["duration_vector"]
    got = [feedparse.parse_duration_to_sec(x) for x in dv["input"]]
    check("feedparse/duration-grammar", got == dv["expected"], f"got {got}", (time.perf_counter() - t0) * 1000)

    # ---- feedparse: date vector -----------------------------------------
    t0 = time.perf_counter()
    dv = VECTORS["feedparse"]["date_vector"]
    got = [feedparse.parse_date_to_ms(x) for x in dv["input"]]
    check("feedparse/date-grammar", got == dv["expected"], f"got {got}", (time.perf_counter() - t0) * 1000)

    # ---- feedparse: RSS fixture -----------------------------------------
    t0 = time.perf_counter()
    got = feedparse.parse_feed(VECTORS["feedparse"]["rss_fixture"]["xml"])
    exp = VECTORS["feedparse"]["rss_fixture"]["expected"]
    check("feedparse/rss-fixture", deep_equal(got, exp), "" if deep_equal(got, exp) else f"got {json.dumps(got)[:400]}", (time.perf_counter() - t0) * 1000)

    # ---- feedparse: Atom fixture ----------------------------------------
    t0 = time.perf_counter()
    got = feedparse.parse_feed(VECTORS["feedparse"]["atom_fixture"]["xml"])
    exp = VECTORS["feedparse"]["atom_fixture"]["expected"]
    check("feedparse/atom-fixture", deep_equal(got, exp), "" if deep_equal(got, exp) else f"got {json.dumps(got)[:400]}", (time.perf_counter() - t0) * 1000)

    # ---- feedparse: license fixtures ------------------------------------
    lf = VECTORS["feedparse"]["license_fixtures"]
    got_open = feedparse.parse_feed(lf["open_xml"])["license"]
    got_unknown = feedparse.parse_feed(lf["unknown_xml"])["license"]
    check("feedparse/license-open", got_open == lf["expected_open"], f"got {got_open}")
    check("feedparse/license-unknown", got_unknown == lf["expected_unknown"], f"got {got_unknown}")

    # ---- silence: golden vector -----------------------------------------
    t0 = time.perf_counter()
    sv = VECTORS["silence"]
    res = silence.detect_regions(sv["envelope_db"], sv["duration_ms"])
    exp = sv["expected"]
    ok = (
        res["regions"] == exp["regions"]
        and abs(res["rho"] - exp["rho"]) <= 1e-12
        and abs(res["rho"] - exp["rho_spec"]) <= exp["rho_tolerance"]
        and res["timeSavedMs"] == exp["timeSavedMs"]
        and res["thresholdDb"] == exp["thresholdDb"]
    )
    detail = f"regions={res['regions']} rho={res['rho']:.6f} saved={res['timeSavedMs']}"
    check("silence/golden-vector", ok, detail, (time.perf_counter() - t0) * 1000)

    eff = silence.time_map_checkpoints(res["regions"], sv["duration_ms"], exp["real_points"])
    check("silence/time-map", eff == exp["effective_points"], f"got {eff}")
    inv = [[p, silence.effective_to_real(p, res["regions"])] for p, _ in exp["effective_to_real_points"]]
    exp_inv = exp["effective_to_real_points"]
    check("silence/time-map-inverse", inv == exp_inv, f"got {inv}")

    # ---- smartspeed: target ---------------------------------------------
    t0 = time.perf_counter()
    tv = VECTORS["smartspeed"]["target_vector"]
    got = smartspeed.target_rate(tv["pref"], tv["rho_base"], tv["rho_ep"])
    check("smartspeed/target", abs(got - tv["expected_target_raw"]) <= tv["tolerance"], f"got {got}", (time.perf_counter() - t0) * 1000)

    # ---- smartspeed: trajectory -----------------------------------------
    tr = VECTORS["smartspeed"]["trajectory_vector"]
    ctrl = smartspeed.SmartSpeedController(tr["pref"], tr["rho_base"], 0.0, tr["start_rate"])
    rates = []
    for t, rho_ep in zip(tr["decide_times_s"], tr["rho_ep_sequence"]):
        ctrl.rho_ep = rho_ep
        rates.append(ctrl.decide(t)["rate"])
    check("smartspeed/trajectory", rates == tr["expected_rates"] and max(rates) <= tr["expected_max_rate"], f"got {rates}")

    # ---- smartspeed: step cap -------------------------------------------
    sc = VECTORS["smartspeed"]["step_cap_vector"]
    ctrl = smartspeed.SmartSpeedController(sc["pref"], sc["rho_base"], sc["rho_ep"], sc["start_rate"])
    rates = [ctrl.decide(t)["rate"] for t in sc["decide_times_s"]]
    check("smartspeed/step-cap", rates == sc["expected_rates"], f"got {rates}")

    # ---- smartspeed: inaction -------------------------------------------
    iv = VECTORS["smartspeed"]["inaction_vector"]
    ctrl = smartspeed.SmartSpeedController(iv["pref"], iv["rho_base"], iv["rho_ep"], iv["start_rate"])
    outs = [ctrl.decide(t) for t in iv["decide_times_s"]]
    rates = [o["rate"] for o in outs]
    changed = [o["changed"] for o in outs]
    check("smartspeed/inaction", rates == iv["expected_rates"] and changed == iv["expected_changed"], f"got {rates} changed={changed}")

    # ---- smartspeed: manual override ------------------------------------
    mv = VECTORS["smartspeed"]["manual_override_vector"]
    ctrl = smartspeed.SmartSpeedController(mv["pref"], mv["rho_base"], mv["rho_ep"], mv["start_rate"])
    first = ctrl.decide(mv["first_decide_s"])["rate"]
    ctrl.note_manual_change(mv["manual_change_s"], mv["manual_rate"])
    frozen = [ctrl.decide(t)["rate"] for t in mv["frozen_decide_times_s"]]
    check("smartspeed/manual-override", first == mv["expected_first_rate"] and all(r == mv["expected_frozen_rate"] for r in frozen), f"first={first} frozen={frozen}")

    # ---- smartspeed: pref learning --------------------------------------
    pv = VECTORS["smartspeed"]["pref_learning_vector"]
    pref = pv["start_pref"]
    prefs = []
    for choice in pv["manual_choices"]:
        pref = smartspeed.learn_pref(pref, choice, pv["alpha"])
        prefs.append(pref)
    ok = all(abs(a - b) <= pv["tolerance"] for a, b in zip(prefs, pv["expected_prefs"]))
    check("smartspeed/pref-learning", ok, f"got {prefs}")

    # ---- smartspeed: rho_base -------------------------------------------
    rv = VECTORS["smartspeed"]["rho_base_vector"]
    got = smartspeed.rho_base(rv["ratios"])
    got_empty = smartspeed.rho_base([])
    got_window = smartspeed.rho_base(rv["window_ratios"])
    ok = (
        abs(got - rv["expected"]) <= 1e-9
        and got_empty == rv["empty_expected"]
        and abs(got_window - rv["window_expected"]) <= 1e-9
    )
    check("smartspeed/rho-base", ok, f"got {got} {got_empty} {got_window}")

    # ---- smartspeed: explanation ----------------------------------------
    ev = VECTORS["smartspeed"]["explanation_vector"]
    got = smartspeed.explain(ev["rate"], ev["pref"], ev["rho_ep"], ev["rho_base"])
    check("smartspeed/explanation", got == ev["expected"], f"got {got!r}")

    # ---- opml: parse fixture --------------------------------------------
    t0 = time.perf_counter()
    ov = VECTORS["opml"]
    got = opml.parse_opml(ov["fixture_xml"])
    check("opml/parse-fixture", deep_equal(got, ov["expected_canonical"]), "" if deep_equal(got, ov["expected_canonical"]) else f"got {json.dumps(got)[:400]}", (time.perf_counter() - t0) * 1000)

    # ---- opml: round-trip ------------------------------------------------
    exported = opml.export_opml(got)
    reimported = opml.parse_opml(exported)
    check("opml/round-trip", deep_equal(reimported, ov["expected_canonical"]), "" if deep_equal(reimported, ov["expected_canonical"]) else f"got {json.dumps(reimported)[:400]}")
    check("opml/export-escapes", "&amp;" in exported and "podwave:subId" in exported, "export escaping/subId")

    return results


def main():
    results = run_all()
    passed = sum(1 for r in results if r["pass"])
    if "--json" in sys.argv:
        print(json.dumps({"engine": "python", "passed": passed, "total": len(results), "results": results}, indent=2))
    else:
        print(f"Python golden vectors: {passed}/{len(results)} passed")
        for r in results:
            mark = "✔" if r["pass"] else "✖"
            ms = f" ({r['ms']:.2f} ms)" if r["ms"] is not None else ""
            print(f"  {mark} {r['name']}{ms}" + (f" — {r['detail']}" if r["detail"] and not r["pass"] else ""))
    sys.exit(0 if passed == len(results) else 1)


if __name__ == "__main__":
    main()
