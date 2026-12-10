import { parseFeed, parseDuration, parseDateToMs } from './feedParse.js';
import { detectSilenceRegions, realToEffective, effectiveToReal } from './silenceTrim.js';
import {
  computeTarget,
  smartSpeedTick,
  recordManualRate,
  updateShowPref,
  rhoBase,
  formatExplanation,
} from './smartSpeed.js';
import { parseOpml, exportOpml } from './opml.js';

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function runJsGoldenVectors(vectors) {
  const results = [];
  const check = (name, ok, detail = '', ms = 0) => {
    results.push({ name, ok: Boolean(ok), detail, ms: Math.round(ms * 1000) / 1000 });
  };

  // 1. feedparse
  const fp = vectors.feedparse;
  let t0 = performance.now();
  const durGot = fp.duration_vector.input.map((x) => parseDuration(x));
  check('feedparse/duration-grammar', deepEqual(durGot, fp.duration_vector.expected), JSON.stringify(durGot), performance.now() - t0);

  t0 = performance.now();
  const dateGot = fp.date_vector.input.map((x) => parseDateToMs(x));
  check('feedparse/date-grammar', deepEqual(dateGot, fp.date_vector.expected), JSON.stringify(dateGot), performance.now() - t0);

  t0 = performance.now();
  const rssGot = parseFeed(fp.rss_fixture.xml);
  check('feedparse/rss-fixture', deepEqual(rssGot, fp.rss_fixture.expected), 'rss mismatch', performance.now() - t0);

  t0 = performance.now();
  const atomGot = parseFeed(fp.atom_fixture.xml);
  check('feedparse/atom-fixture', deepEqual(atomGot, fp.atom_fixture.expected), 'atom mismatch', performance.now() - t0);

  const licOpen = parseFeed(fp.license_fixtures.open_xml);
  check('feedparse/license-open', licOpen.license === fp.license_fixtures.expected_open, licOpen.license);

  const licUnk = parseFeed(fp.license_fixtures.unknown_xml);
  check('feedparse/license-unknown', licUnk.license === fp.license_fixtures.expected_unknown, licUnk.license);

  // 2. silence
  const sv = vectors.silence;
  t0 = performance.now();
  const res = detectSilenceRegions(sv.envelope_db, sv.duration_ms);
  const dt = performance.now() - t0;
  const expSil = sv.expected;
  const okSil =
    deepEqual(res.regions, expSil.regions) &&
    Math.abs(res.rho - expSil.rho) <= 1e-12 &&
    Math.abs(res.rho - expSil.rho_spec) <= expSil.rho_tolerance &&
    res.timeSavedMs === expSil.timeSavedMs &&
    res.thresholdDbfs === expSil.thresholdDb;
  check('silence/golden-vector', okSil, JSON.stringify(res), dt);

  const eff = expSil.real_points.map((p) => realToEffective(p, res.regions));
  check('silence/time-map', deepEqual(eff, expSil.effective_points), JSON.stringify(eff));

  const inv = expSil.effective_to_real_points.map(([p]) => [p, effectiveToReal(p, res.regions)]);
  check('silence/time-map-inverse', deepEqual(inv, expSil.effective_to_real_points), JSON.stringify(inv));

  // 3. smartspeed
  const ss = vectors.smartspeed;
  t0 = performance.now();
  const tv = ss.target_vector;
  const tgt = computeTarget(tv.pref, tv.rho_base, tv.rho_ep);
  check('smartspeed/target', Math.abs(tgt - tv.expected_target_raw) <= tv.tolerance, String(tgt), performance.now() - t0);

  const tr = ss.trajectory_vector;
  let st = { prefShow: tr.pref, rhoBase: tr.rho_base, rhoEp: 0, currentRate: tr.start_rate, lastAdjustAtMs: null, lastManualAtMs: null, frozenForEpisode: false };
  const traj = [];
  for (let i = 0; i < tr.decide_times_s.length; i++) {
    st.rhoEp = tr.rho_ep_sequence[i];
    const out = smartSpeedTick(st, tr.decide_times_s[i] * 1000);
    st = out.state;
    traj.push(st.currentRate);
  }
  check('smartspeed/trajectory', deepEqual(traj, tr.expected_rates) && Math.max(...traj) <= tr.expected_max_rate, JSON.stringify(traj));

  const sc = ss.step_cap_vector;
  let stSc = { prefShow: sc.pref, rhoBase: sc.rho_base, rhoEp: sc.rho_ep, currentRate: sc.start_rate, lastAdjustAtMs: null, lastManualAtMs: null, frozenForEpisode: false };
  const scRates = sc.decide_times_s.map((t) => {
    const out = smartSpeedTick(stSc, t * 1000);
    stSc = out.state;
    return stSc.currentRate;
  });
  check('smartspeed/step-cap', deepEqual(scRates, sc.expected_rates), JSON.stringify(scRates));

  const ia = ss.inaction_vector;
  let stIa = { prefShow: ia.pref, rhoBase: ia.rho_base, rhoEp: ia.rho_ep, currentRate: ia.start_rate, lastAdjustAtMs: null, lastManualAtMs: null, frozenForEpisode: false };
  const iaOuts = ia.decide_times_s.map((t) => {
    const out = smartSpeedTick(stIa, t * 1000);
    stIa = out.state;
    return out;
  });
  check(
    'smartspeed/inaction',
    deepEqual(iaOuts.map((o) => o.state.currentRate), ia.expected_rates) &&
      deepEqual(iaOuts.map((o) => o.applied), ia.expected_changed),
    JSON.stringify(iaOuts.map((o) => o.state.currentRate))
  );

  const mo = ss.manual_override_vector;
  let stMo = { prefShow: mo.pref, rhoBase: mo.rho_base, rhoEp: mo.rho_ep, currentRate: mo.start_rate, lastAdjustAtMs: null, lastManualAtMs: null, frozenForEpisode: false };
  const firstOut = smartSpeedTick(stMo, mo.first_decide_s * 1000);
  stMo = recordManualRate(firstOut.state, mo.manual_rate, mo.manual_change_s * 1000);
  const frozenRates = mo.frozen_decide_times_s.map((t) => {
    const out = smartSpeedTick(stMo, t * 1000);
    stMo = out.state;
    return stMo.currentRate;
  });
  check(
    'smartspeed/manual-override',
    firstOut.state.currentRate === mo.expected_first_rate && frozenRates.every((r) => r === mo.expected_frozen_rate),
    JSON.stringify({ first: firstOut.state.currentRate, frozenRates })
  );

  const pl = ss.pref_learning_vector;
  let pref = pl.start_pref;
  const prefs = pl.manual_choices.map((r) => {
    pref = updateShowPref(pref, r);
    return pref;
  });
  check(
    'smartspeed/pref-learning',
    prefs.every((p, i) => Math.abs(p - pl.expected_prefs[i]) <= pl.tolerance),
    JSON.stringify(prefs)
  );

  const rv = ss.rho_base_vector;
  const rb1 = rhoBase(rv.ratios);
  const rb2 = rhoBase([]);
  const rb3 = rhoBase(rv.window_ratios);
  check(
    'smartspeed/rho-base',
    Math.abs(rb1 - rv.expected) <= 1e-9 && rb2 === rv.empty_expected && Math.abs(rb3 - rv.window_expected) <= 1e-9
  );

  const ev = ss.explanation_vector;
  const expText = formatExplanation({
    currentRate: ev.rate,
    prefShow: ev.pref,
    rhoEp: ev.rho_ep,
    rhoBase: ev.rho_base,
  });
  check('smartspeed/explanation', (ev.expected_contains || ev.expected_substrings || []).every((sub) => expText.includes(sub)), expText);

  // 4. opml
  const ov = vectors.opml;
  t0 = performance.now();
  const parsedOpml = parseOpml(ov.fixture_xml);
  check('opml/parse-fixture', deepEqual(parsedOpml, ov.expected_canonical), JSON.stringify(parsedOpml), performance.now() - t0);

  const xmlOut = exportOpml(parsedOpml);
  const reparsed = parseOpml(xmlOut);
  check('opml/round-trip', deepEqual(reparsed, ov.expected_canonical));
  check('opml/export-escapes', xmlOut.includes('Daily Tech &amp; News'));

  const passed = results.filter((r) => r.ok).length;
  return { passed, total: results.length, results };
}
