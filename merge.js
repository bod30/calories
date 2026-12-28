// Merges two copies of the app's data (this device and Google Drive).
// Newest change wins for each item; deletions are kept as dated tombstones so they spread too.
(function (root) {
  'use strict';
  const ts = x => (x && (x.u || x.t)) || 0;

  function merge(a, b) {
    a = a || {}; b = b || {};
    const out = {};
    const aNewer = (a.settingsAt || 0) >= (b.settingsAt || 0);
    out.settings = Object.assign({}, aNewer ? a.settings : b.settings);
    out.settingsAt = Math.max(a.settingsAt || 0, b.settingsAt || 0);

    out.deleted = Object.assign({}, a.deleted);
    for (const [k, v] of Object.entries(b.deleted || {})) out.deleted[k] = Math.max(out.deleted[k] || 0, v);

    out.days = {};
    const dates = new Set([...Object.keys(a.days || {}), ...Object.keys(b.days || {})]);
    for (const d of dates) {
      const da = (a.days || {})[d] || { entries: [] }, db = (b.days || {})[d] || { entries: [] };
      const byId = new Map();
      for (const e of [...(da.entries || []), ...(db.entries || [])]) {
        const cur = byId.get(e.id);
        if (!cur || ts(e) > ts(cur)) byId.set(e.id, e);
      }
      const entries = [...byId.values()]
        .filter(e => !(out.deleted[e.id] && out.deleted[e.id] >= ts(e)))
        .sort((x, y) => (x.t || 0) - (y.t || 0));
      const useB = (db.burntAt || 0) > (da.burntAt || 0);
      const day = { entries, burnt: useB ? db.burnt ?? null : da.burnt ?? null, burntAt: Math.max(da.burntAt || 0, db.burntAt || 0) };
      if (entries.length || day.burnt != null) out.days[d] = day;
    }

    const w = new Map();
    for (const x of [...(a.weights || []), ...(b.weights || [])]) {
      const cur = w.get(x.date);
      if (!cur || (x.u || 0) > (cur.u || 0)) w.set(x.date, x);
    }
    out.weights = [...w.values()].sort((x, y) => x.date < y.date ? -1 : 1).filter(x => !(out.deleted['w:' + x.date] && out.deleted['w:' + x.date] >= (x.u || 0)));

    out.foods = {};
    const fa = a.foods || {}, fb = b.foods || {};
    for (const k of new Set([...Object.keys(fa), ...Object.keys(fb)])) {
      const x = fa[k], y = fb[k];
      const pick = !x ? y : !y ? x : (y.last || 0) > (x.last || 0) ? y : x;
      out.foods[k] = Object.assign({}, pick, { uses: Math.max((x && x.uses) || 0, (y && y.uses) || 0) });
    }

    // Workout log: one record per date, newest edit (u) wins.
    out.workouts = {};
    const wa = a.workouts || {}, wb = b.workouts || {};
    for (const d of new Set([...Object.keys(wa), ...Object.keys(wb)])) {
      const x = wa[d], y = wb[d];
      out.workouts[d] = !x ? y : !y ? x : (y.u || 0) > (x.u || 0) ? y : x;
    }

    // Saved meals: newest edit (u) wins, and deletions carry across.
    out.savedMeals = {};
    const ma = a.savedMeals || {}, mb = b.savedMeals || {};
    for (const k of new Set([...Object.keys(ma), ...Object.keys(mb)])) {
      const x = ma[k], y = mb[k];
      const pick = !x ? y : !y ? x : (y.u || 0) > (x.u || 0) ? y : x;
      if (!(out.deleted[k] && out.deleted[k] >= (pick.u || 0))) out.savedMeals[k] = pick;
    }

    // Steps: one record per date, newest edit (u) wins. A cleared day is kept as n: null.
    out.steps = {};
    const sa = a.steps || {}, sb = b.steps || {};
    for (const d of new Set([...Object.keys(sa), ...Object.keys(sb)])) {
      const x = sa[d], y = sb[d];
      out.steps[d] = !x ? y : !y ? x : (y.u || 0) > (x.u || 0) ? y : x;
    }

    // Body measurements: one record per measurement per date, same rules as saved meals.
    out.measures = {};
    const ba = a.measures || {}, bb = b.measures || {};
    for (const k of new Set([...Object.keys(ba), ...Object.keys(bb)])) {
      const x = ba[k], y = bb[k];
      const pick = !x ? y : !y ? x : (y.u || 0) > (x.u || 0) ? y : x;
      if (!(out.deleted[k] && out.deleted[k] >= (pick.u || 0))) out.measures[k] = pick;
    }

    // Drop tombstones older than 120 days so the file doesn't grow forever.
    const cutoff = Date.now() - 120 * 864e5;
    for (const [k, v] of Object.entries(out.deleted)) if (v < cutoff) delete out.deleted[k];

    out.meta = Object.assign({}, b.meta, a.meta);
    return out;
  }

  // Key-order-independent JSON, so two devices agree on whether anything changed.
  const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
    : v && typeof v === 'object' ? '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
    : JSON.stringify(v === undefined ? null : v);
  // Compare only the parts that sync (meta is per-device).
  const fingerprint = s => canon([s.settings, s.settingsAt || 0, s.days || {}, [...(s.weights || [])].sort((x, y) => x.date < y.date ? -1 : 1), s.foods || {}, s.deleted || {}, s.workouts || {}, s.savedMeals || {}, s.steps || {}, s.measures || {}]);

  const api = { merge, fingerprint };
  if (typeof module !== 'undefined') module.exports = api; else root.CTMerge = api;
})(this);
