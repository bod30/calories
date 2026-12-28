'use strict';
{
const KEY = 'calories.v1';
const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
const OFF = 'https://world.openfoodfacts.org';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const round = n => Math.round(n);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- storage ---------- */
const blank = () => ({ settings: { target: 1810, fat: 78.2, addBurnt: true, unit: 'kg' }, settingsAt: 0, days: {}, weights: [], foods: {}, workouts: {}, savedMeals: {}, measures: {}, deleted: {}, meta: {} });
let S;
try { S = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { S = blank(); }
S.settings = Object.assign(blank().settings, S.settings);
S.deleted ||= {};
S.workouts ||= {};
S.savedMeals ||= {};
S.measures ||= {};
const save = (fromSync) => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save: storage full or blocked'); } if (!fromSync) window.CTSync?.changed(); };
const touchSettings = () => { S.settingsAt = Date.now(); };
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

let day = iso(new Date());
const dayData = (d = day) => (S.days[d] ||= { entries: [], burnt: null });

/* ---------- toast ---------- */
let tt, toastUndo = null;
const hideToast = () => { toastUndo = null; $('toast').classList.remove('show', 'act'); };
// Pass undo to offer an Undo button, which stays up for longer.
function toast(msg, undo) {
  toastUndo = undo || null;
  $('toastMsg').textContent = msg; $('toastUndo').hidden = !undo;
  $('toast').classList.add('show'); $('toast').classList.toggle('act', !!undo);
  clearTimeout(tt); tt = setTimeout(hideToast, undo ? 8000 : 2600);
}
$('toastUndo').onclick = () => { const f = toastUndo; clearTimeout(tt); hideToast(); f && f(); };

/* ---------- delete and undo ---------- */
// A restored item needs a newer time than its deletion, or the next Drive sync would delete it again.
const stampAfter = key => Math.max(Date.now(), (S.deleted[key] || 0) + 1);
const bury = key => { S.deleted[key] = Date.now(); };
function removeEntries(d, ids) {
  const dd = dayData(d);
  dd.entries = dd.entries.filter(x => !ids.includes(x.id)); ids.forEach(bury);
}
function restoreEntry(d, en, at) {
  const dd = dayData(d);
  if (dd.entries.some(x => x.id === en.id)) return;
  dd.entries.splice(at, 0, Object.assign({}, en, { u: stampAfter(en.id) }));
  delete S.deleted[en.id];
}

/* ---------- steps: storage ---------- */
// S.steps[date] = { n, u }. A cleared day keeps n: null, so that clearing it syncs too.
const STEP_GOAL = 70000; // steps a week, until another goal is set in Settings
const MAX_STEPS = 200000; // a day
const stepGoal = () => S.settings.stepGoal || STEP_GOAL;
const stepsOn = d => S.steps?.[d]?.n ?? null;
function setSteps(d, n) {
  S.steps ||= {};
  if (stepsOn(d) === n) return;
  S.steps[d] = { n, u: Math.max(Date.now(), (S.steps[d]?.u || 0) + 1) };
}
// Reads "2026-01-31:8123,2026-01-30:10250" in any order, with any separators. Repeated dates are added up.
function parseSteps(text) {
  const parts = String(text).split(/(\d{4}-\d{2}-\d{2})/), out = {}, today = iso(new Date());
  for (let i = 1; i < parts.length; i += 2) {
    const d = parts[i], n = parseFloat(parts[i + 1].replace(/,(?=\d{3}(?!\d))/g, '').match(/\d+(\.\d+)?/)?.[0]);
    if (iso(parseIso(d)) === d && d <= today && isFinite(n)) out[d] = (out[d] || 0) + n;
  }
  return out;
}
// Saves a list of days from the Shortcut and returns how many it took.
function importSteps(text) {
  const got = parseSteps(text), dates = Object.keys(got).sort();
  // "The last 14 days" can start part-way through a day, so the oldest day of a list may be incomplete.
  if (dates.length > 1) dates.shift();
  const ok = dates.filter(d => got[d] <= MAX_STEPS);
  ok.forEach(d => setSteps(d, round(got[d])));
  if (ok.length) { S.meta.lastHealth = new Date().toISOString(); save(); }
  return ok.length;
}
const importedMsg = n => `Apple Health: steps updated for ${n} day${n === 1 ? '' : 's'}`;

/* ---------- Apple Health via Shortcut: ?burnt=NNN[&date=YYYY-MM-DD] and ?steps=DATE:NNN,DATE:NNN ---------- */
(function readIncoming() {
  const q = new URLSearchParams(location.search);
  if (q.has('steps')) {
    const n = importSteps(q.get('steps'));
    setTimeout(() => toast(n ? importedMsg(n) : 'No steps found in that link'), 300);
    if (!q.has('burnt')) history.replaceState(null, '', location.pathname);
  }
  if (!q.has('burnt')) return;
  const n = parseFloat(String(q.get('burnt')).replace(/[^0-9.]/g, ''));
  const d = /^\d{4}-\d{2}-\d{2}$/.test(q.get('date') || '') ? q.get('date') : iso(new Date());
  if (isFinite(n) && n >= 0 && n < 20000) {
    dayData(d).burnt = round(n); dayData(d).burntAt = Date.now();
    S.meta.lastHealth = new Date().toISOString();
    save();
    day = d;
    setTimeout(() => toast(`Apple Health: ${round(n)} kcal burnt`), 300);
  }
  history.replaceState(null, '', location.pathname);
})();

/* ---------- weight units ---------- */
const fmtW = kg => {
  if (S.settings.unit === 'st') { const lb = kg * 2.20462; return `${Math.floor(lb / 14)}st ${(lb % 14).toFixed(1)}lb`; }
  return `${kg.toFixed(1)} kg`;
};
const fmtDelta = kg => {
  const sign = kg > 0 ? '+' : kg < 0 ? '−' : '';
  const a = Math.abs(kg);
  return S.settings.unit === 'st' ? `${sign}${(a * 2.20462).toFixed(1)} lb` : `${sign}${a.toFixed(1)} kg`;
};

/* ---------- length units ---------- */
// Lengths are stored in cm. Until a unit is picked in Settings, it follows the weight units.
const lenUnit = () => S.settings.lenUnit || (S.settings.unit === 'st' ? 'in' : 'cm');
const toLen = cm => lenUnit() === 'in' ? cm / 2.54 : cm;
const fromLen = v => +(lenUnit() === 'in' ? v * 2.54 : v).toFixed(2);
const fmtL = cm => `${toLen(cm).toFixed(1)} ${lenUnit()}`;
const fmtLDelta = cm => {
  const v = +toLen(cm).toFixed(1);
  return v ? `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} ${lenUnit()}` : 'No change';
};

/* ---------- goals ---------- */
// settings.goals keeps earlier goals as [{ from, target, fat, addBurnt }], oldest first, so that
// changing a goal doesn't re-mark past days. It stays empty until a goal is first changed.
function goalFor(d) {
  const gs = S.settings.goals || [];
  if (!gs.length || d >= iso(new Date())) return S.settings;
  return [...gs].reverse().find(g => g.from <= d) || gs[0];
}
function changeGoal(change) {
  const pick = s => ({ target: s.target, fat: s.fat, addBurnt: s.addBurnt });
  const today = iso(new Date());
  const old = S.settings.goals?.length ? S.settings.goals : [{ from: '', ...pick(S.settings) }];
  Object.assign(S.settings, change);
  S.settings.goals = old.filter(g => g.from !== today).concat({ from: today, ...pick(S.settings) });
  touchSettings(); save(); renderDiary();
}

/* ---------- diary render ---------- */
function totals(d = day) {
  const dd = S.days[d] || { entries: [], burnt: null };
  const goal = goalFor(d);
  const eaten = dd.entries.reduce((a, e) => a + e.kcal, 0);
  const burnt = dd.burnt || 0;
  const allowance = goal.target + (goal.addBurnt ? burnt : 0);
  const fat = dd.entries.reduce((a, e) => a + (e.fat || 0), 0);
  return { eaten, burnt, allowance, left: allowance - eaten, fat, fatLeft: goal.fat - fat, goal };
}

function renderDiary() {
  const today = iso(new Date());
  const d = parseIso(day);
  const diff = Math.round((parseIso(today) - d) / 864e5);
  $('dayTitle').textContent = diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'long' });
  $('daySub').textContent = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  $('next').disabled = diff <= 0;
  $('next').style.visibility = diff <= 0 ? 'hidden' : '';

  const t = totals();
  const dd = dayData();
  const f1 = n => (Math.round(n * 10) / 10).toFixed(1);
  $('fGoal').textContent = f1(t.goal.fat); $('fEaten').textContent = f1(t.fat); $('fLeft').textContent = f1(t.fatLeft);
  $('sTarget').textContent = round(t.goal.target).toLocaleString('en-GB');
  $('sLeft').textContent = round(t.left).toLocaleString('en-GB');
  $('sLeft').closest('tr').classList.toggle('over', t.left < 0);
  $('remaining').textContent = Math.abs(round(t.left)).toLocaleString('en-GB');
  $('remainingLabel').textContent = t.left >= 0 ? 'kcal left' : 'kcal over';
  $('sEaten').textContent = round(t.eaten).toLocaleString('en-GB');
  $('sBurnt').textContent = dd.burnt == null ? '–' : round(dd.burnt).toLocaleString('en-GB') + (t.goal.addBurnt ? '' : ' (not added)');
  const frac = Math.min(1, t.allowance ? t.eaten / t.allowance : 0);
  $('ringFill').style.strokeDashoffset = String(326.7 * (1 - frac));
  document.querySelector('.ring').classList.toggle('over', t.left < 0);

  renderWkToday();
  renderStepsCard();
  $('meals').innerHTML = MEALS.map(m => {
    const es = dd.entries.filter(e => e.meal === m);
    const sum = es.reduce((a, e) => a + e.kcal, 0);
    const fs = es.reduce((a, e) => a + (e.fat || 0), 0);
    return `<div class="card"><div class="meal-head"><span class="mt"><button class="addm" data-meal="${m}" aria-label="Add to ${m}">+</button><h3>${m}</h3></span><span class="meta">${round(sum)} kcal · ${fs.toFixed(1)}g fat</span></div>
      <ul class="list">${es.length ? es.map(e => `<li class="entry" tabindex="0" data-id="${esc(e.id)}"><span class="name"><b>${esc(e.name)}</b><span class="meta">${esc(e.brand ? e.brand + ' · ' : '')}${e.perItem ? esc(e.grams) + ' × item' : esc(round(e.grams)) + 'g'}</span></span><span class="kc">${round(e.kcal)}</span></li>`).join('') : '<li class="empty">Nothing yet</li>'}</ul>${mealActions(m, es)}</div>`;
  }).join('');
}

/* ---------- saved meals and copying ---------- */
// S.savedMeals[id] = { id, name, meal, items: [entry without id, meal or times], u }
const prevDay = () => iso(addDays(parseIso(day), -1));
const kcalOf = items => round(items.reduce((a, e) => a + e.kcal, 0)).toLocaleString('en-GB');
const plain = e => ({ name: e.name, brand: e.brand || '', code: e.code || null, grams: e.grams, kcal100: e.kcal100, fat100: e.fat100 ?? null, fat: e.fat ?? null, perItem: !!e.perItem, kcal: e.kcal });
// What the day before had for this meal that isn't already here.
function toCopy(m) {
  const same = (a, b) => a.name === b.name && a.brand === b.brand && a.grams === b.grams && a.kcal === b.kcal;
  const have = dayData().entries.filter(e => e.meal === m).map(plain);
  return (S.days[prevDay()]?.entries || []).filter(e => e.meal === m).map(plain).filter(x => {
    const i = have.findIndex(h => same(h, x));
    if (i >= 0) have.splice(i, 1);
    return i < 0;
  });
}
function mealActions(m, es) {
  const items = toCopy(m);
  const from = day === iso(new Date()) ? 'yesterday' : 'the day before';
  const copy = items.length ? `<button type="button" class="chip" data-copy="${m}">Copy from ${from} · ${kcalOf(items)} kcal</button>` : '';
  const keep = es.length ? `<button type="button" class="chip" data-keep="${m}">Save as a meal</button>` : '';
  return copy || keep ? `<div class="row wrap meal-acts">${copy}${keep}</div>` : '';
}
function addItems(items, m) {
  const d = day, t = Date.now();
  const added = items.map((x, i) => Object.assign({}, x, { id: uid(), meal: m, t: t + i }));
  dayData(d).entries.push(...added);
  save(); renderDiary();
  toast(`Added ${kcalOf(items)} kcal to ${m}`, () => { removeEntries(d, added.map(x => x.id)); save(); renderDiary(); });
}
function keepMeal(m) {
  const items = dayData().entries.filter(e => e.meal === m).map(plain);
  const first = items.slice(0, 2).map(x => x.name).join(', ').slice(0, 60);
  askText('Save as a meal', 'Name', first, v => {
    const name = v.trim(); if (!name) { toast('Give the meal a name'); return; }
    const old = Object.values(S.savedMeals).find(x => x.name.toLowerCase() === name.toLowerCase());
    const id = old ? old.id : 'm:' + uid();
    S.savedMeals[id] = { id, name, meal: m, items, u: Date.now() };
    save();
    if (old) toast(`Replaced “${name}”`, () => { S.savedMeals[id] = Object.assign({}, old, { u: Date.now() }); save(); });
    else toast('Saved. Find it under Add food › Meals');
  });
}
function renderSaved() {
  const ms = Object.values(S.savedMeals).sort((a, b) => a.name.localeCompare(b.name));
  $('savedList').innerHTML = ms.map(x => `<li><button type="button" class="saved-add" data-add="${esc(x.id)}"><b>${esc(x.name)}</b><span class="meta">${x.items.length} item${x.items.length === 1 ? '' : 's'} · ${kcalOf(x.items)} kcal · adds to ${esc(mealPick || x.meal)}</span></button><button type="button" class="icon" data-drop="${esc(x.id)}" aria-label="Delete saved meal ${esc(x.name)}">✕</button></li>`).join('')
    || '<li class="empty">No saved meals yet. Log a meal in the diary, then tap “Save as a meal” under it.</li>';
}
$('savedList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const x = S.savedMeals[b.dataset.add || b.dataset.drop]; if (!x) return;
  if (b.dataset.add) { closeSheet(); addItems(x.items, mealPick || x.meal); return; }
  delete S.savedMeals[x.id]; bury(x.id); save(); renderSaved();
  toast('Meal deleted', () => { S.savedMeals[x.id] = Object.assign({}, x, { u: stampAfter(x.id) }); delete S.deleted[x.id]; save(); renderSaved(); });
});
$('meals').addEventListener('click', e => {
  const b = e.target.closest('[data-copy],[data-keep]'); if (!b) return;
  if (b.dataset.copy) addItems(toCopy(b.dataset.copy), b.dataset.copy); else keepMeal(b.dataset.keep);
});

$('meals').addEventListener('click', e => { const b = e.target.closest('.addm'); if (b) { mealPick = b.dataset.meal; openSheet(); return; } const li = e.target.closest('.entry'); if (li) editEntry(li.dataset.id); });
$('meals').addEventListener('keydown', e => { if (e.key === 'Enter') { const li = e.target.closest('.entry'); if (li) editEntry(li.dataset.id); } });

$('prev').onclick = () => { const d = parseIso(day); d.setDate(d.getDate() - 1); day = iso(d); renderDiary(); };
$('next').onclick = () => { const d = parseIso(day); d.setDate(d.getDate() + 1); if (iso(d) <= iso(new Date())) { day = iso(d); renderDiary(); } };

/* ---------- small number dialog ---------- */
let dlgCb = null, dlgDel = null, dlgTake = null; // dlgTake(text) may handle a paste itself by returning true
function ask(title, label, value, cb, onDelete, paste) {
  $('dlgPaste').hidden = !paste; $('dlgPaste').textContent = 'Paste number from Shortcut'; dlgTake = null;
  $('dlgTitle').textContent = title; $('dlgLabel').textContent = label;
  $('dlgInput').type = 'number'; $('dlgInput').inputMode = 'decimal';
  $('dlgInput').value = value ?? '';
  dlgCb = cb; dlgDel = onDelete || null;
  $('dlgDelete').hidden = !onDelete;
  $('dlg').hidden = false; $('dlgInput').focus();
}
function askText(title, label, value, cb) {
  ask(title, label, '', cb);
  const i = $('dlgInput'); i.type = 'text'; i.inputMode = 'text'; i.value = value; i.select();
}
const closeDlg = () => { $('dlg').hidden = true; dlgCb = dlgDel = dlgTake = null; };
$('dlgForm').onsubmit = e => { e.preventDefault(); const v = $('dlgInput').value; const cb = dlgCb; closeDlg(); cb && cb(v); };
$('dlgCancel').onclick = closeDlg;
$('dlgDelete').onclick = () => { const f = dlgDel; closeDlg(); f && f(); };
$('dlgPaste').onclick = async () => {
  try { const t = await navigator.clipboard.readText(); if (dlgTake?.(t)) return; const n = parseFloat(String(t).replace(/[^0-9.]/g, '')); if (isFinite(n)) $('dlgInput').value = Math.round(n); else toast('No number on the clipboard'); }
  catch { toast('Paste was blocked. Long-press the box and choose Paste.'); }
};

$('dlgInput').addEventListener('paste', e => { if (dlgTake?.(e.clipboardData.getData('text'))) e.preventDefault(); });

$('editBurnt').onclick = () => ask('Calories burnt', 'kcal burnt today (Apple Health active energy)', dayData().burnt, v => {
  dayData().burnt = v === '' ? null : Math.max(0, round(+v)); dayData().burntAt = Date.now(); if (v !== '') S.meta.lastHealth = new Date().toISOString(); save(); renderDiary();
}, null, true);

function editEntry(id) {
  const d = day, dd = dayData(); const en = dd.entries.find(x => x.id === id); if (!en) return;
  ask(en.name, en.perItem ? 'Number of items' : 'Amount in grams', en.grams, v => {
    const g = +v; if (!(g > 0)) return;
    en.grams = g; const k = en.perItem ? g : g / 100; en.kcal = en.kcal100 * k; if (en.fat100 != null) en.fat = en.fat100 * k; en.u = Date.now(); save(); renderDiary();
  }, () => {
    const at = dayData(d).entries.findIndex(x => x.id === id);
    removeEntries(d, [id]); save(); renderDiary();
    toast(`Removed ${en.name}`, () => { restoreEntry(d, en, Math.max(0, at)); save(); renderDiary(); });
  });
}

/* ---------- tabs ---------- */
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => showView(b.dataset.view));
function showView(v) {
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  document.querySelectorAll('.view').forEach(s => s.hidden = s.id !== 'view-' + v);
  $('addBtn').hidden = v !== 'diary';
  document.querySelector('.top').hidden = v !== 'diary';
  if (v === 'history') renderHistory();
  if (v === 'workouts') renderWorkouts();
  if (v === 'weight') renderWeight();
  if (v === 'settings') renderSettings();
}

/* ---------- foods: normalise ---------- */
// A food: { key, name, brand, code, kcal100 (per 100g, or per item when perItem), serving (g), perItem }
function fromOFF(p) {
  const n = p.nutriments || {};
  let kcal = n['energy-kcal_100g'];
  if (kcal == null && n.energy_100g != null) kcal = n.energy_100g / 4.184;
  if (kcal == null || !isFinite(kcal)) return null;
  const serving = parseFloat(p.serving_quantity) || null;
  const fat100 = isFinite(parseFloat(n.fat_100g)) ? +(+n.fat_100g).toFixed(2) : null;
  return { fat100, key: 'off:' + p.code, code: p.code, name: (p.product_name_en || p.product_name || 'Unnamed product').trim(), brand: (p.brands || '').split(',')[0].trim(), kcal100: +(+kcal).toFixed(1), serving, perItem: false };
}
function remember(f) {
  const old = S.foods[f.key] || {};
  S.foods[f.key] = Object.assign({}, f, { uses: (old.uses || 0) + 1, last: Date.now(), lastGrams: f.lastGrams ?? old.lastGrams });
}

async function lookupBarcode(code) {
  code = String(code).replace(/\D/g, '');
  if (code.length < 6) { toast('That barcode looks too short'); return; }
  const saved = Object.values(S.foods).find(f => f.code === code);
  if (saved) return openPortion(saved);
  $('scanMsg').textContent = `Looking up ${code}…`;
  try {
    const r = await fetch(`${OFF}/api/v2/product/${code}.json?fields=code,product_name,product_name_en,brands,nutriments,serving_quantity`);
    const j = await r.json();
    const f = j.status === 1 && j.product ? fromOFF(Object.assign({ code }, j.product)) : null;
    if (f) return openPortion(f);
    $('scanMsg').textContent = `Barcode ${code} isn't in Open Food Facts with calories. Enter it from the label.`;
    switchTab('manual'); $('mCode').value = code; $('mName').focus();
  } catch {
    $('scanMsg').textContent = 'No connection. Enter the food manually.';
    switchTab('manual'); $('mCode').value = code;
  }
}

/* ---------- add sheet ---------- */
let curTab = 'scan', mealPick = null;
function openSheet() {
  $('sheet').hidden = false; $('pickStep').hidden = false; $('portionStep').hidden = true;
  switchTab(Object.keys(S.foods).length ? 'recent' : 'scan');
}
function closeSheet() { stopScan(); $('sheet').hidden = true; }
$('addBtn').onclick = () => { mealPick = null; openSheet(); };
$('closeSheet').onclick = closeSheet;
$('sheet').addEventListener('click', e => { if (e.target === $('sheet')) closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('dlg').hidden) closeDlg(); else if (!$('sheet').hidden) closeSheet(); } });

document.querySelectorAll('.seg button').forEach(b => b.onclick = () => switchTab(b.dataset.tab));
function switchTab(t) {
  curTab = t;
  document.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  document.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== t);
  if (t === 'scan') startScan(); else stopScan();
  if (t === 'recent') renderRecent();
  if (t === 'saved') renderSaved();
  if (t === 'search') $('searchInput').focus();
}

function foodRow(f) {
  const unit = f.perItem ? 'per item' : 'per 100g';
  return `<li tabindex="0" data-key="${esc(f.key)}"><span class="name"><b>${esc(f.name)}</b><span class="meta">${esc(f.brand ? f.brand + ' · ' : '')}${esc(round(f.kcal100))} kcal ${unit}</span></span><span class="kc">›</span></li>`;
}
let listFoods = {};
function bindPick(ul, foods) {
  foods.forEach(f => listFoods[f.key] = f);
  ul.innerHTML = foods.map(foodRow).join('') || '<li class="empty">Nothing here yet</li>';
}
for (const id of ['recentList', 'searchList']) {
  $(id).addEventListener('click', e => { const li = e.target.closest('[data-key]'); if (li) openPortion(listFoods[li.dataset.key]); });
  $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { const li = e.target.closest('[data-key]'); if (li) openPortion(listFoods[li.dataset.key]); } });
}
function renderRecent() {
  const fs = Object.values(S.foods).sort((a, b) => (b.last || 0) - (a.last || 0)).slice(0, 40);
  bindPick($('recentList'), fs);
}

$('searchForm').onsubmit = async e => {
  e.preventDefault();
  const q = $('searchInput').value.trim(); if (!q) return;
  const words = q.toLowerCase().split(/\s+/);
  const mine = Object.values(S.foods).filter(f => words.every(w => (f.name + ' ' + (f.brand || '')).toLowerCase().includes(w)));
  bindPick($('searchList'), mine);
  $('searchMsg').textContent = 'Searching Open Food Facts…';
  try {
    const url = `${OFF}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=25&fields=code,product_name,product_name_en,brands,nutriments,serving_quantity&tagtype_0=countries&tag_contains_0=contains&tag_0=united-kingdom`;
    const j = await (await fetch(url)).json();
    const off = (j.products || []).map(fromOFF).filter(Boolean).filter(f => !mine.some(m => m.key === f.key));
    bindPick($('searchList'), mine.concat(off));
    $('searchMsg').textContent = off.length || mine.length ? `${mine.length} saved, ${off.length} from Open Food Facts` : 'No matches. Try fewer words, or add it manually.';
  } catch {
    $('searchMsg').textContent = mine.length ? 'Open Food Facts is unreachable; showing your saved foods.' : 'Open Food Facts is unreachable. Add it manually.';
  }
};

$('codeForm').onsubmit = e => { e.preventDefault(); lookupBarcode($('codeInput').value); };

$('manualForm').onsubmit = e => {
  e.preventDefault();
  const code = $('mCode').value || null;
  const perItem = $('mPer').value === 'item';
  const serving = perItem ? null : parseFloat($('mServing').value) || null;
  const fatv = $('mFat').value === '' ? null : +$('mFat').value;
  const f = { fat100: fatv, key: code ? 'off:' + code : 'own:' + uid(), code, name: $('mName').value.trim(), brand: '', kcal100: +$('mKcal').value, serving, perItem, own: true };
  $('manualForm').reset(); $('mCode').value = ''; $('mServingLabel').hidden = false;
  openPortion(f);
};
$('mPer').onchange = () => { $('mServingLabel').hidden = $('mPer').value === 'item'; };

/* ---------- portion step ---------- */
let cur = null;
function openPortion(f) {
  stopScan();
  cur = Object.assign({}, f);
  $('pickStep').hidden = true; $('portionStep').hidden = false;
  $('pName').textContent = f.name;
  $('pInfo').textContent = `${f.brand ? f.brand + ' · ' : ''}${round(f.kcal100)} kcal ${f.perItem ? 'per item' : 'per 100g'}${f.code ? ' · ' + f.code : ''}`;
  $('pAmountLabel').firstChild.textContent = f.perItem ? 'Number of items ' : 'Amount (g) ';
  const def = f.lastGrams || (f.perItem ? 1 : f.serving || 100);
  $('pGrams').value = def;
  const quick = f.perItem ? [0.5, 1, 2] : [f.serving, 100, 50, 200].filter((v, i, a) => v && a.indexOf(v) === i);
  $('pQuick').innerHTML = quick.map(q => `<button type="button" class="chip" data-g="${esc(q)}">${f.perItem ? esc(q) + ' item' + (q === 1 ? '' : 's') : esc(round(q)) + 'g' + (q === f.serving ? ' (portion)' : '')}</button>`).join('');
  $('pMeal').innerHTML = MEALS.map(m => `<option>${m}</option>`).join('');
  $('pMeal').value = mealPick || guessMeal();
  calcPortion();
  $('pGrams').focus(); $('pGrams').select();
}
function guessMeal() { const h = new Date().getHours(); return day !== iso(new Date()) ? 'Snacks' : h < 11 ? 'Breakfast' : h < 15 ? 'Lunch' : h < 21 ? 'Dinner' : 'Snacks'; }
function calcPortion() {
  const g = +$('pGrams').value || 0; const m = cur.perItem ? g : g / 100; const k = cur.kcal100 * m;
  $('pKcal').textContent = round(k);
  $('pFat').textContent = cur.fat100 != null ? `· ${(cur.fat100 * m).toFixed(1)}g fat` : '· fat unknown';
  return k;
}
$('pGrams').addEventListener('input', calcPortion);
$('pQuick').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) { $('pGrams').value = b.dataset.g; calcPortion(); } });
$('pBack').onclick = () => { $('portionStep').hidden = true; $('pickStep').hidden = false; switchTab(curTab); };
$('portionStep').onsubmit = e => {
  e.preventDefault();
  const g = +$('pGrams').value; if (!(g > 0)) return;
  const kcal = calcPortion();
  const m = cur.perItem ? g : g / 100;
  dayData().entries.push({ id: uid(), meal: $('pMeal').value, name: cur.name, brand: cur.brand || '', code: cur.code || null, grams: g, kcal100: cur.kcal100, fat100: cur.fat100 ?? null, fat: cur.fat100 != null ? cur.fat100 * m : null, perItem: !!cur.perItem, kcal, t: Date.now() });
  remember(Object.assign({}, cur, { lastGrams: g }));
  save(); closeSheet(); renderDiary(); toast(`Added ${round(kcal)} kcal to ${$('pMeal').value}`);
};

/* ---------- barcode scanning ---------- */
let stream = null, scanning = false, zx = null, native = null, lastCode = '';
async function startScan() {
  if (scanning) return;
  const v = $('video');
  if (!navigator.mediaDevices?.getUserMedia) { $('scanMsg').textContent = 'Camera not available here. Type the barcode instead.'; return; }
  scanning = true; lastCode = '';
  $('scanMsg').textContent = 'Point the camera at a barcode.';
  try {
    if ('BarcodeDetector' in window) {
      native = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      if (!scanning) return stopScan();
      v.srcObject = stream; await v.play();
      const tick = async () => {
        if (!scanning) return;
        try { const r = await native.detect(v); if (r[0]) return gotCode(r[0].rawValue); } catch {}
        setTimeout(tick, 200);
      };
      tick();
    } else if (window.ZXing) {
      const hints = new Map();
      hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E]);
      zx = new ZXing.BrowserMultiFormatReader(hints, 300);
      await zx.decodeFromConstraints({ video: { facingMode: 'environment' }, audio: false }, v, (res) => { if (res && scanning) gotCode(res.getText()); });
      if (!scanning) stopScan();
    } else {
      $('scanMsg').textContent = 'Scanner failed to load. Type the barcode instead.'; scanning = false;
    }
  } catch (err) {
    scanning = false;
    $('scanMsg').textContent = err && err.name === 'NotAllowedError' ? 'Camera permission was refused. Allow it in Settings › Safari › Camera, or type the barcode.' : 'Could not start the camera. Type the barcode instead.';
  }
}
function stopScan() {
  scanning = false;
  try { zx && zx.reset(); } catch {}
  zx = null;
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  const v = $('video'); if (v) v.srcObject = null;
}
function gotCode(code) {
  if (code === lastCode) return; lastCode = code;
  if (navigator.vibrate) navigator.vibrate(60);
  stopScan(); lookupBarcode(code);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopScan(); });

/* ---------- weight ---------- */
function renderWeightInputs() {
  $('wInputs').innerHTML = S.settings.unit === 'st'
    ? '<input id="wSt" type="number" inputmode="numeric" placeholder="st" aria-label="Stone" min="3" max="60"><input id="wLb" type="number" inputmode="decimal" step="0.1" placeholder="lb" aria-label="Pounds" min="0" max="13.9">'
    : '<input id="wKg" type="number" inputmode="decimal" step="0.1" placeholder="kg" aria-label="Weight in kg" min="20" max="400">';
}
function renderWeight() {
  if (!$('wDate').value) $('wDate').value = iso(new Date());
  $('wDate').max = iso(new Date());
  renderWeightInputs();
  const ws = [...S.weights].sort((a, b) => a.date < b.date ? -1 : 1);
  $('wList').innerHTML = ws.length ? [...ws].reverse().map((w, i, arr) => {
    const prev = arr[i + 1];
    return `<li class="entry" tabindex="0" data-date="${esc(w.date)}"><span class="name"><b>${esc(fmtW(w.kg))}</b><span class="meta">${esc(parseIso(w.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))}</span></span><span class="meta">${prev ? esc(fmtDelta(w.kg - prev.kg)) : ''}</span></li>`;
  }).join('') : '<li class="empty">No weigh-ins yet</li>';
  $('wChange').textContent = ws.length > 1 ? `${fmtDelta(ws[ws.length - 1].kg - ws[0].kg)} since ${parseIso(ws[0].date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : '';
  renderBmi(ws[ws.length - 1]);
  drawWeightChart();
  renderMeasures();
}
// Standard adult BMI bands. settings.height is in cm.
const BMI = [[18.5, 'Underweight'], [25, 'Healthy weight'], [30, 'Overweight'], [Infinity, 'Obese']];
function renderBmi(latest) {
  const cm = S.settings.height;
  if (!cm || !latest) {
    $('bmi').innerHTML = `<h3>BMI</h3><p class="meta">${cm ? 'Log a weigh-in to see your BMI.' : 'Add your height to see your BMI here.'}</p>${cm ? '' : '<button type="button" class="btn" id="bmiAdd">Add height</button>'}`;
    return;
  }
  const m2 = (cm / 100) ** 2, bmi = Math.round(latest.kg / m2 * 10) / 10;
  const band = BMI.find(b => bmi < b[0])[1];
  $('bmi').innerHTML = `<h3>BMI</h3><p class="bmi-n"><b class="big">${bmi.toFixed(1)}</b> <span>${band}</span></p>
    <p class="meta">From your ${esc(parseIso(latest.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }))} weigh-in. For your height, a healthy BMI (18.5 to 24.9) is about ${fmtW(18.5 * m2)} to ${fmtW(24.9 * m2)}.</p>
    <p class="meta" style="margin-bottom:0">BMI is a rough guide for adults. It can't tell muscle from fat, and for people of Asian, Middle Eastern, Black African or African-Caribbean background the NHS counts 23 as overweight and 27.5 as obese.</p>`;
}
$('bmi').addEventListener('click', e => { if (e.target.id === 'bmiAdd') { showView('settings'); $('setHeight').querySelector('input').focus(); } });
$('weightForm').onsubmit = e => {
  e.preventDefault();
  let kg;
  if (S.settings.unit === 'st') kg = ((+$('wSt').value || 0) * 14 + (+$('wLb').value || 0)) / 2.20462;
  else kg = +$('wKg').value;
  if (!(kg > 20 && kg < 400)) { toast('Enter a weight'); return; }
  const date = $('wDate').value || iso(new Date());
  S.weights = S.weights.filter(w => w.date !== date).concat({ date, kg: +kg.toFixed(2), u: Date.now() });
  delete S.deleted['w:' + date];
  save(); renderWeight(); toast(`Saved ${fmtW(kg)}`);
};
$('wList').addEventListener('click', e => {
  const li = e.target.closest('[data-date]'); if (!li) return;
  const d = li.dataset.date; const w = S.weights.find(x => x.date === d);
  ask('Weigh-in ' + d, 'Weight in kg', w.kg.toFixed(1), v => { if (+v > 20) { w.kg = +v; w.u = Date.now(); save(); renderWeight(); } },
    () => {
      S.weights = S.weights.filter(x => x.date !== d); bury('w:' + d); save(); renderWeight();
      toast(`Removed ${fmtW(w.kg)}`, () => {
        if (S.weights.some(x => x.date === d)) return;
        S.weights.push(Object.assign({}, w, { u: stampAfter('w:' + d) })); delete S.deleted['w:' + d]; save(); renderWeight();
      });
    });
});
const chartObs = new ResizeObserver(() => { if (!$('view-weight').hidden) { drawWeightChart(); drawMeasureChart(); } });
chartObs.observe($('wChart')); chartObs.observe($('mChart'));
function drawWeightChart() {
  const st = S.settings.unit === 'st';
  const pts = [...S.weights].sort((a, b) => a.date < b.date ? -1 : 1).map(w => ({ date: w.date, v: st ? w.kg * 2.20462 : w.kg }));
  drawChart($('wChart'), pts, st ? 'lb' : 'kg', 0, 'Add two weigh-ins to see a trend');
}
// Draws a trend line from points [{ date, v }], oldest first.
function drawChart(svg, pts, unit, decimals, emptyText) {
  const W = svg.clientWidth || 300, H = 200, P = { l: decimals ? 56 : 44, r: 12, t: 12, b: 24 };
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  if (pts.length < 2) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#667080" font-size="13">${emptyText}</text>`; return; }
  const xs = pts.map(p => parseIso(p.date).getTime()), ys = pts.map(p => p.v);
  const x0 = Math.min(...xs), x1 = Math.max(...xs) || x0 + 1;
  let y0 = Math.min(...ys), y1 = Math.max(...ys); const padY = Math.max(1, (y1 - y0) * 0.15); y0 -= padY; y1 += padY;
  const X = t => P.l + (W - P.l - P.r) * (x1 === x0 ? 0.5 : (t - x0) / (x1 - x0));
  const Y = v => P.t + (H - P.t - P.b) * (1 - (v - y0) / (y1 - y0));
  const ticks = [y0 + padY, (y0 + y1) / 2, y1 - padY];
  const grid = ticks.map(v => `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#E0E2D8"/><text x="${P.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="#667080">${v.toFixed(decimals)}${unit}</text>`).join('');
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(xs[i]).toFixed(1)},${Y(ys[i]).toFixed(1)}`).join('');
  const dots = pts.map((p, i) => `<circle cx="${X(xs[i])}" cy="${Y(ys[i])}" r="3" fill="#263B52"/>`).join('');
  const fmtD = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  svg.innerHTML = `${grid}<path d="${path}" fill="none" stroke="#263B52" stroke-width="2"/>${dots}
    <text x="${P.l}" y="${H - 6}" font-size="11" fill="#667080">${fmtD(x0)}</text><text x="${W - P.r}" y="${H - 6}" text-anchor="end" font-size="11" fill="#667080">${fmtD(x1)}</text>`;
}

/* ---------- body measurements ---------- */
// Listed top to bottom. To track another one, add it here; the rest of the app follows this list.
const MEASURES = [['neck', 'Neck'], ['chest', 'Chest'], ['arm', 'Arm'], ['waist', 'Waist'], ['thigh', 'Thigh'], ['calf', 'Calf']];
// S.measures holds one record per measurement per date: { 'm:waist:2026-01-31': { kind, date, cm, u } }.
const mKey = (kind, date) => `m:${kind}:${date}`;
const mLog = kind => Object.values(S.measures).filter(m => m.kind === kind).sort((a, b) => a.date < b.date ? -1 : 1);
const validCm = cm => cm >= 10 && cm <= 300;
let mSel = 'waist';
function renderMeasures() {
  const shortDate = (d, year) => parseIso(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year });
  if (!$('mDate').value) $('mDate').value = iso(new Date());
  $('mDate').max = iso(new Date());
  // Only rebuilt when the unit changes, so a Drive sync can't wipe a half-typed number.
  if ($('mInputs').dataset.unit !== lenUnit()) {
    $('mInputs').dataset.unit = lenUnit();
    $('mInputs').innerHTML = MEASURES.map(([k, name]) => `<label class="field">${name} (${lenUnit()})<input data-kind="${k}" type="number" inputmode="decimal" step="any" min="0"></label>`).join('');
  }
  $('mTiles').innerHTML = MEASURES.map(([k, name]) => {
    const log = mLog(k), first = log[0], last = log[log.length - 1];
    const note = !last ? 'Not logged yet' : log.length > 1 ? `${fmtLDelta(last.cm - first.cm)} since ${shortDate(first.date)}` : shortDate(last.date);
    return `<button type="button" class="m-tile" data-kind="${k}" aria-pressed="${k === mSel}"><span>${name}</span><b>${last ? fmtL(last.cm) : '–'}</b><span class="meta">${esc(note)}</span></button>`;
  }).join('');
  const name = MEASURES.find(m => m[0] === mSel)[1], log = mLog(mSel).reverse();
  $('mChart').setAttribute('aria-label', `${name} over time`);
  $('mListTitle').textContent = `${name} history`;
  $('mList').innerHTML = log.length ? log.map((m, i) => {
    const prev = log[i + 1];
    return `<li class="entry" role="button" tabindex="0" data-date="${esc(m.date)}"><span class="name"><b>${fmtL(m.cm)}</b><span class="meta">${esc(shortDate(m.date, 'numeric'))}</span></span><span class="meta">${prev ? fmtLDelta(m.cm - prev.cm) : ''}</span></li>`;
  }).join('') : '<li class="empty">Nothing logged yet</li>';
  drawMeasureChart();
}
function drawMeasureChart() {
  drawChart($('mChart'), mLog(mSel).map(m => ({ date: m.date, v: toLen(m.cm) })), lenUnit(), 1, 'Add two measurements to see a trend');
}
function setMeasure(kind, date, cm) {
  const key = mKey(kind, date);
  S.measures[key] = { kind, date, cm, u: stampAfter(key) };
  delete S.deleted[key];
}
$('measureForm').onsubmit = e => {
  e.preventDefault();
  const filled = [...$('mInputs').querySelectorAll('input')].filter(i => i.value !== '');
  if (!filled.length) { toast('Enter a measurement'); return; }
  const bad = filled.find(i => !validCm(fromLen(+i.value)));
  if (bad) { toast('Check that measurement'); bad.focus(); return; }
  const date = $('mDate').value || iso(new Date());
  filled.forEach(i => { setMeasure(i.dataset.kind, date, fromLen(+i.value)); i.value = ''; });
  if (!filled.some(i => i.dataset.kind === mSel)) mSel = filled[0].dataset.kind;
  save(); renderMeasures(); toast(filled.length > 1 ? 'Measurements saved' : 'Measurement saved');
};
$('mTiles').addEventListener('click', e => {
  const b = e.target.closest('[data-kind]'); if (!b) return;
  mSel = b.dataset.kind; renderMeasures();
  $('mTiles').querySelector(`[data-kind="${mSel}"]`).focus();
});
function editMeasure(date) {
  const kind = mSel, key = mKey(kind, date), m = S.measures[key]; if (!m) return;
  const name = MEASURES.find(x => x[0] === kind)[1];
  const day = parseIso(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  ask(`${name}, ${day}`, `${name} in ${lenUnit()}`, toLen(m.cm).toFixed(1), v => {
    const cm = fromLen(+v);
    if (!validCm(cm)) { toast('Check that measurement'); return; }
    setMeasure(kind, date, cm); save(); renderMeasures();
  }, () => {
    delete S.measures[key]; bury(key); save(); renderMeasures();
    toast(`Removed ${name.toLowerCase()} ${fmtL(m.cm)}`, () => {
      if (S.measures[key]) return;
      setMeasure(kind, date, m.cm); save(); renderMeasures();
    });
  });
}
$('mList').addEventListener('click', e => { const li = e.target.closest('[data-date]'); if (li) editMeasure(li.dataset.date); });
$('mList').addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const li = e.target.closest('[data-date]'); if (li) { e.preventDefault(); editMeasure(li.dataset.date); } });

/* ---------- calorie history ---------- */
let hMode = 'week', hDay = iso(new Date());
const num = n => round(n).toLocaleString('en-GB');
// Adds up the finished days that have food logged. Today is left out because it isn't over.
function summarise(keys) {
  const today = iso(new Date());
  const ts = keys.filter(k => k < today && S.days[k]?.entries.length).map(k => totals(k));
  const avg = f => ts.reduce((a, t) => a + f(t), 0) / ts.length;
  return ts.length ? { n: ts.length, eaten: avg(t => t.eaten), left: avg(t => t.left), on: ts.filter(t => round(t.left) >= 0).length } : { n: 0 };
}
function renderHistory() {
  const today = iso(new Date()), sel = parseIso(hDay), week = hMode === 'week';
  document.querySelectorAll('#hSeg button').forEach(b => { b.classList.toggle('on', b.dataset.mode === hMode); b.setAttribute('aria-pressed', b.dataset.mode === hMode); });
  const start = week ? mondayOf(sel) : new Date(sel.getFullYear(), sel.getMonth(), 1);
  const len = week ? 7 : new Date(sel.getFullYear(), sel.getMonth() + 1, 0).getDate();
  const keys = Array.from({ length: len }, (_, i) => iso(addDays(start, i)));
  const short = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  $('hTitle').textContent = week ? `${short(start)} to ${short(addDays(start, 6))}` : start.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  $('hNext').style.visibility = keys[len - 1] >= today ? 'hidden' : '';
  $('hPrev').setAttribute('aria-label', week ? 'Previous week' : 'Previous month');
  $('hNext').setAttribute('aria-label', week ? 'Next week' : 'Next month');

  const info = k => {
    const t = S.days[k]?.entries.length ? totals(k) : null;
    const left = t ? round(t.left) : 0;
    const say = !t ? (k > today ? '' : 'Nothing logged') : left < 0 ? `${num(-left)} over` : `${num(left)} left`;
    return { t, over: left < 0, say, long: parseIso(k).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) };
  };
  if (week) {
    const infos = keys.map(info);
    const max = Math.max(1, ...infos.filter(x => x.t).flatMap(x => [x.t.eaten, x.t.allowance]));
    $('hBody').innerHTML = keys.map((k, i) => {
      const { t, over, say, long } = infos[i];
      const label = t ? `${long}: ${num(t.eaten)} of ${num(t.allowance)} kcal, ${say}` : `${long}: ${say || 'still to come'}`;
      return `<button type="button" class="h-row${over ? ' over' : ''}" data-day="${k}"${k > today ? ' disabled' : ''} aria-label="${esc(label)}">
        <span class="h-d">${parseIso(k).toLocaleDateString('en-GB', { weekday: 'short' })}<span class="meta">${k === today ? 'Today' : short(parseIso(k))}</span></span>
        <span class="h-track">${t ? `<i style="width:${(Math.max(0, t.eaten) / max * 100).toFixed(1)}%"></i><u style="left:${(Math.max(0, t.allowance) / max * 100).toFixed(1)}%"></u>` : ''}</span>
        <span class="h-n">${t ? num(t.eaten) : '–'}<span class="meta">${over ? '▲ ' : ''}${say}</span></span></button>`;
    }).join('') + '<p class="meta h-key">The upright line is that day’s allowance.</p>';
  } else {
    const lead = (start.getDay() + 6) % 7;
    $('hBody').innerHTML = `<div class="h-cal">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(x => `<span class="meta">${x}</span>`).join('')}${'<span></span>'.repeat(lead)}${keys.map(k => {
      const { t, over, say, long } = info(k);
      return `<button type="button" class="h-cell${t ? over ? ' over' : ' in' : ''}${k === today ? ' today' : ''}" data-day="${k}"${k > today ? ' disabled' : ''} aria-label="${esc(long)}: ${t ? `${num(t.eaten)} kcal, ${say}` : say || 'still to come'}"><b>${parseIso(k).getDate()}</b><span>${t ? num(t.eaten) : ''}</span><span>${over ? '▲' : ''}</span></button>`;
    }).join('')}</div><p class="meta h-key">Shaded green: within your allowance. ▲ Over it. Blank: nothing logged.</p>`;
  }

  const now = new Date();
  const roll = summarise(Array.from({ length: 7 }, (_, i) => iso(addDays(now, -i - 1))));
  const s = summarise(keys), unit = week ? 'week' : 'month';
  const vs = s.n ? (round(s.left) >= 0 ? `${num(s.left)} kcal a day under` : `${num(-s.left)} kcal a day over`) : '';
  $('hStats').innerHTML = `<h3>Averages</h3><div class="wk-stats"><div><b>${roll.n ? num(roll.eaten) : '–'}</b><span class="meta">kcal a day, last 7 days</span></div><div><b>${s.n ? num(s.eaten) : '–'}</b><span class="meta">kcal a day, this ${unit}</span></div><div><b>${s.n ? s.on : '–'}${s.n ? `<span class="meta"> / ${s.n}</span>` : ''}</b><span class="meta">days within allowance</span></div></div>
    <p class="meta" style="margin-bottom:0">${s.n ? `This ${unit} you averaged ${vs} your allowance. ` : ''}Counts finished days with food logged, so today and blank days are left out. A half-logged day will pull the average down.</p>`;
  renderStepHistory(keys);
}
document.querySelectorAll('#hSeg button').forEach(b => b.onclick = () => { hMode = b.dataset.mode; renderHistory(); });
function moveHistory(n) {
  const d = parseIso(hDay), today = iso(new Date());
  const to = iso(hMode === 'week' ? addDays(d, 7 * n) : new Date(d.getFullYear(), d.getMonth() + n, 1));
  hDay = to > today ? today : to; renderHistory();
}
$('hPrev').onclick = () => moveHistory(-1);
$('hNext').onclick = () => moveHistory(1);
$('hBody').addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (b) { day = b.dataset.day; showView('diary'); renderDiary(); scrollTo(0, 0); } });

/* ---------- steps ---------- */
// Weeks run Monday to Sunday.
function stepWeek(mon) {
  const keys = weekKeys(mon), today = iso(new Date());
  const past = keys.filter(k => k < today), logged = keys.filter(k => stepsOn(k) != null);
  const total = logged.reduce((a, k) => a + stepsOn(k), 0);
  return {
    total, logged: logged.length, current: keys[0] <= today && today <= keys[6], finished: keys[6] < today,
    missing: past.filter(k => stepsOn(k) == null).length,
    toGo: stepGoal() - total, daysLeft: keys.filter(k => k >= today).length,
  };
}
// Average over the last four finished weeks. A week with a day missing would drag it down, so only full weeks count.
function stepAverage() {
  const mon = mondayOf(new Date());
  const full = [1, 2, 3, 4].map(i => stepWeek(addDays(mon, -7 * i))).filter(w => w.logged === 7);
  return { weeks: full.length, avg: full.length ? full.reduce((a, w) => a + w.total, 0) / full.length : null };
}
function stepNote(w) {
  const days = n => `${n} day${n === 1 ? '' : 's'}`;
  let s = w.toGo <= 0 ? 'Goal reached ✓' : !w.current ? `${num(w.toGo)} short`
    : w.daysLeft === 1 ? `${num(w.toGo)} to go today` : `${num(w.toGo)} to go, about ${num(Math.ceil(w.toGo / w.daysLeft))} a day to Sunday`;
  if (w.missing) s += ` · ${days(w.missing)} not logged`;
  return s;
}
const stepBar = w => `<div class="st-bar" aria-hidden="true"><i style="width:${Math.min(100, w.total / stepGoal() * 100).toFixed(1)}%"></i></div>`;
function renderStepsCard() {
  const today = iso(new Date()), w = stepWeek(mondayOf(parseIso(day))), n = stepsOn(day), a = stepAverage();
  $('stepsCard').innerHTML = `<div class="st-head"><h3>${w.current ? 'Steps this week' : 'Steps that week'}</h3><button type="button" class="btn" id="stepsAdd">${n == null ? 'Add steps' : 'Update'}</button></div>
    <p class="st-n"><b>${num(w.total)}</b> <span class="meta">of ${num(stepGoal())}</span></p>${stepBar(w)}
    <p class="meta">${stepNote(w)}</p>
    <p class="meta">${day === today ? 'Today' : 'This day'}: ${n == null ? 'not logged' : num(n)}${a.weeks ? ` · Average ${num(a.avg)} a week` : ''}</p>`;
}
$('stepsCard').addEventListener('click', e => { if (e.target.id === 'stepsAdd') askSteps(day); });
function stepsChanged() { renderStepsCard(); if (!$('view-history').hidden) renderHistory(); }
function askSteps(d) {
  const when = d === iso(new Date()) ? 'today' : parseIso(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  ask('Steps', `Steps ${d === iso(new Date()) ? '' : 'on '}${when}. Leave blank to clear.`, stepsOn(d), v => {
    const n = v === '' ? null : round(+v);
    if (n != null && !(n >= 0 && n <= MAX_STEPS)) { toast('Check that number of steps'); return; }
    setSteps(d, n); save(); stepsChanged();
  }, null, true);
  $('dlgPaste').textContent = 'Paste from Shortcut';
  dlgTake = text => {
    const n = importSteps(text); if (!n) return false;
    closeDlg(); stepsChanged(); toast(importedMsg(n)); return true;
  };
}
// Follows the period picked on the History tab: days of a week, or the weeks that touch a month.
function renderStepHistory(keys) {
  const today = iso(new Date()), goal = stepGoal(), a = stepAverage(), week = hMode === 'week';
  const short = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const row = (attr, label, off, title, sub, n, max, mark, note) => `<button type="button" class="h-row" ${attr}${off ? ' disabled' : ''} aria-label="${esc(label)}">
    <span class="h-d">${title}<span class="meta">${sub}</span></span>
    <span class="h-track">${n != null ? `<i style="width:${(n / max * 100).toFixed(1)}%"></i>` : ''}<u style="left:${(mark / max * 100).toFixed(1)}%"></u></span>
    <span class="h-n">${n != null ? num(n) : '–'}<span class="meta">${note}</span></span></button>`;
  let rows, head = '', key;
  if (week) {
    const w = stepWeek(parseIso(keys[0])), share = goal / 7, max = Math.max(share, ...keys.map(k => stepsOn(k) || 0));
    head = `<p class="st-n"><b>${num(w.total)}</b> <span class="meta">of ${num(goal)}</span></p>${stepBar(w)}<p class="meta">${stepNote(w)}</p>`;
    rows = keys.map(k => {
      const n = stepsOn(k), d = parseIso(k), note = n == null ? (k > today ? '' : 'Not logged') : '';
      return row(`data-steps="${k}"`, `${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}: ${n == null ? note || 'still to come' : `${num(n)} steps`}`, k > today, d.toLocaleDateString('en-GB', { weekday: 'short' }), k === today ? 'Today' : short(d), n, max, share, note);
    });
    key = `The upright line is an even daily share of your goal (${num(share)}). Tap a day to change it.`;
  } else {
    const mons = [...new Set(keys.map(k => iso(mondayOf(parseIso(k)))))].filter(k => k <= today);
    const ws = mons.map(k => stepWeek(parseIso(k))), max = Math.max(goal, ...ws.map(w => w.total));
    rows = mons.map((k, i) => {
      const w = ws[i], d = parseIso(k);
      const note = !w.logged ? 'Not logged' : w.toGo <= 0 ? 'Reached ✓' : w.current ? 'So far' : w.missing ? `${w.logged} of 7 days` : `${num(w.toGo)} short`;
      return row(`data-week="${k}"`, `Week from ${short(d)}: ${w.logged ? `${num(w.total)} steps, ` : ''}${note}`, false, short(d), 'week', w.logged ? w.total : null, max, goal, note);
    });
    key = `Weeks start on the Monday shown. The upright line is your goal of ${num(goal)}.`;
  }
  const gap = a.weeks ? round(a.avg - goal) : 0;
  $('hSteps').innerHTML = `<h2>Steps</h2>${head}${rows.join('')}<p class="meta h-key">${key}</p>
    <div class="st-avg"><b>${a.weeks ? num(a.avg) : '–'}</b><span class="meta">${a.weeks ? `average steps a week, ${gap >= 0 ? `${num(gap)} above` : `${num(-gap)} below`} your goal` : 'average steps a week'}</span></div>
    <p class="meta" style="margin-bottom:0">${a.weeks ? `From ${a.weeks} of the last 4 finished weeks.` : 'Shows once a full Monday to Sunday week is logged.'} Weeks with a missing day are left out.</p>`;
}
$('hSteps').addEventListener('click', e => {
  const b = e.target.closest('[data-steps],[data-week]'); if (!b) return;
  if (b.dataset.steps) askSteps(b.dataset.steps); else { hMode = 'week'; hDay = b.dataset.week; renderHistory(); }
});

/* ---------- workouts ---------- */
// One record per date in S.workouts: { warm, sets:{key:n}, stretch, walkMin, effort, yoga, act, actMin, note, u }
const WDAY = { 1: ['strength', 'Strength day'], 2: ['walk', 'Walking day'], 3: ['yoga', 'Yoga or rest'], 4: ['strength', 'Strength day'], 5: ['walk', 'Walking day'], 6: ['recovery', 'Active recovery'], 0: ['rest', 'Full rest'] };
const WEX = [
  ['pushup', 'Wall push-ups', '8–10 reps', 'Arm’s length from the wall. Push away slowly.'],
  ['squat', 'Chair squats', '8–10 reps', 'Stand fully without pushing off your hands. Sit back slowly.'],
  ['bridge', 'Glute bridges', '10 reps', 'Squeeze at the top. Lower slowly.'],
  ['row', 'Standing band row', '10 reps', 'Band round a door handle, elbows back. No band yet: squeeze your shoulder blades for 3 seconds.'],
  ['deadbug', 'Dead bug', '8 reps each side', 'Keep your lower back flat on the floor.'],
  ['calf', 'Calf raises', '12 reps', 'Hold a chair for balance. Rise slowly, lower slowly.'],
];
const WSTRETCH = ['Chest and shoulders, in a doorway', 'Upper back, hands clasped and pushed away', 'Hip flexor, kneeling on a cushion', 'Hamstring, seated on the edge of a chair', 'Glutes, seated figure 4', 'Calf, against a wall', 'Neck, ear towards shoulder (never roll your head back)'];
const WACT = { walk: 'Leisure walk', garden: 'Gardening', swim: 'Swimming', other: 'Something else' };
const WEFFORT = { easy: 'Easy', brisk: 'Brisk', hard: 'Hard' };
const setsFor = w => w <= 2 ? 1 : w <= 4 ? 2 : 3;
const walkFor = w => w <= 2 ? 30 : 35;
const mondayOf = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const weekOf = d => Math.max(1, Math.round((mondayOf(d) - (S.settings.wstart ? parseIso(S.settings.wstart) : mondayOf(new Date()))) / (7 * 864e5)) + 1);
const wtype = k => WDAY[parseIso(k).getDay()][0];
const getW = k => S.workouts[k] || {};
let wkSel = iso(new Date());

function wstatus(k) {
  const d = getW(k), t = wtype(k), w = weekOf(parseIso(k));
  if (t === 'rest') return 'rest';
  if (t === 'strength') {
    const n = setsFor(w), sets = d.sets || {};
    const full = WEX.filter(e => (sets[e[0]] || 0) >= n).length;
    if (full === WEX.length) return 'done';
    return (WEX.some(e => sets[e[0]] > 0) || d.warm || d.stretch) ? 'part' : 'none';
  }
  if (t === 'walk') { const m = d.walkMin || 0; return m >= walkFor(w) ? 'done' : (m > 0 || d.stretch) ? 'part' : 'none'; }
  if (t === 'yoga') return d.yoga ? 'done' : 'none';
  if (t === 'recovery') return d.act ? 'done' : 'none';
  return 'none';
}
const isCore = k => { const t = wtype(k); return t === 'strength' || t === 'walk'; };
const weekKeys = mon => Array.from({ length: 7 }, (_, i) => iso(addDays(mon, i)));

function editW(k, fn, quiet) {
  const o = JSON.parse(JSON.stringify(S.workouts[k] || {}));
  fn(o); o.u = Date.now(); S.workouts[k] = o;
  if (!S.settings.wstart) { S.settings.wstart = iso(mondayOf(parseIso(k))); touchSettings(); }
  save(); renderWkToday(); if (!quiet) renderWorkouts();
}

const check = (a, on, label) => `<button type="button" class="wk-check" data-a="${a}" aria-pressed="${on ? 'true' : 'false'}"><span class="box" aria-hidden="true"></span><span>${label}</span></button>`;
const pill = (a, v, on, label) => `<button type="button" class="chip" data-a="${a}" data-v="${v}" aria-pressed="${on ? 'true' : 'false'}"${on ? ' style="background:var(--navy);color:#fff;border-color:var(--navy)"' : ''}>${label}</button>`;

function renderWorkouts() {
  const today = iso(new Date()), sel = parseIso(wkSel), mon = mondayOf(sel), w = weekOf(sel), keys = weekKeys(mon);
  const fmtD = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  $('wkTitle').textContent = `Week ${w}`;
  $('wkSub').textContent = `${fmtD(mon)} to ${fmtD(addDays(mon, 6))}`;
  $('wkStrip').innerHTML = keys.map(k => {
    const d = parseIso(k), st = wstatus(k);
    return `<button type="button" class="wk-d${k === wkSel ? ' sel' : ''}${k === today ? ' today' : ''}" data-day="${k}" aria-label="${esc(d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))}, ${st === 'done' ? 'done' : st === 'part' ? 'started' : st === 'rest' ? 'rest day' : 'not done'}"><span>${d.toLocaleDateString('en-GB', { weekday: 'short' })}</span><b>${d.getDate()}</b><span class="dot ${st}"></span></button>`;
  }).join('');

  const d = getW(wkSel), t = wtype(wkSel), n = setsFor(w), m = walkFor(w), sets = d.sets || {};
  const head = `<h2>${esc(WDAY[sel.getDay()][1])}</h2><p class="meta" style="margin:0 0 8px">${esc(sel.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))}</p>`;
  let body = '';
  if (t === 'strength') {
    body = `<p class="meta">${n} set${n > 1 ? 's' : ''} of each exercise this week. Tap a number when you finish that set.</p>`
      + check('warm', d.warm, 'Warm-up done (5 minutes)')
      + WEX.map(e => `<div class="wk-ex"><b>${esc(e[1])}</b> <span class="meta">${esc(e[2])}</span><p class="cue">${esc(e[3])}</p><div class="pips">${Array.from({ length: n }, (_, i) => `<button type="button" class="pip" data-a="set" data-k="${e[0]}" data-i="${i + 1}" aria-pressed="${(sets[e[0]] || 0) > i}" aria-label="${esc(e[1])} set ${i + 1}">${i + 1}</button>`).join('')}</div></div>`).join('')
      + check('stretch', d.stretch, 'Cool-down stretches done')
      + `<ul class="wk-stretch">${WSTRETCH.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  } else if (t === 'walk') {
    const cur = d.walkMin || 0;
    body = `<p class="meta">Target ${m} minutes at a pace where you can talk but not sing.</p>`
      + `<label class="field">Minutes walked<input id="wkMin" type="number" inputmode="numeric" min="0" max="300" value="${cur || ''}" placeholder="0"></label>`
      + `<p class="meta" style="margin:0 0 8px">${cur} of ${m} minutes${cur >= m ? ' · target reached' : ''}</p>`
      + `<div class="row wrap">${Object.entries(WEFFORT).map(([v, l]) => pill('eff', v, d.effort === v, l)).join('')}</div>`
      + check('stretch', d.stretch, 'Stretches after the walk done');
  } else if (t === 'yoga') {
    body = '<p class="meta">Gentle yoga for 20 to 30 minutes, or take the day off.</p>' + check('yoga', d.yoga, 'Yoga done');
  } else if (t === 'recovery') {
    body = '<p class="meta">Something easy and enjoyable.</p>'
      + `<div class="row wrap">${Object.entries(WACT).map(([v, l]) => pill('act', v, d.act === v, l)).join('')}</div>`
      + (d.act ? `<label class="field">Minutes (optional)<input id="wkActMin" type="number" inputmode="numeric" min="0" max="600" value="${d.actMin || ''}"></label>` : '');
  } else {
    body = '<p class="meta">Full rest. Nothing to log.</p>';
  }
  const note = t === 'rest' ? '' : `<label class="field">Notes<textarea id="wkNote" class="wk-note" placeholder="How did it feel?">${esc(d.note || '')}</textarea></label>`;
  $('wkDay').innerHTML = head + body + note;

  const core = keys.filter(k => isCore(k) && wstatus(k) === 'done').length;
  const mins = keys.reduce((a, k) => a + (wtype(k) === 'walk' ? (getW(k).walkMin || 0) : 0), 0);
  const total = Object.keys(S.workouts).filter(k => /^\d{4}-\d\d-\d\d$/.test(k) && isCore(k) && wstatus(k) === 'done').length;
  $('wkStats').innerHTML = `<h3>This week</h3><div class="wk-stats"><div><b>${core}<span class="meta"> / 4</span></b><span class="meta">core sessions</span></div><div><b>${mins}</b><span class="meta">walking minutes</span></div><div><b>${total}</b><span class="meta">sessions in total</span></div></div>`
    + `<p class="meta" style="margin-bottom:0">Core sessions are the two strength days and two walks. Workouts are not added to your calorie allowance. Calories burnt come from Apple Health on the Diary tab.</p>`;
}

function renderWkToday() {
  const k = day, st = wstatus(k), t = wtype(k), d = getW(k), w = weekOf(parseIso(k));
  const name = WDAY[parseIso(k).getDay()][1];
  let txt = st === 'done' ? 'Done' : st === 'rest' ? 'Rest day' : st === 'part' ? 'Started' : 'Not started';
  if (t === 'walk' && st !== 'done' && st !== 'rest') txt += ` · ${d.walkMin || 0} of ${walkFor(w)} min`;
  $('wkToday').innerHTML = `<span class="l"><span class="meta">${k === iso(new Date()) ? 'Workout today' : 'Workout that day'}</span><b>${esc(name)}</b></span><span class="st ${st}">${esc(txt)}${st === 'done' ? ' ✓' : ' ›'}</span>`;
}
$('wkToday').onclick = () => { wkSel = day; showView('workouts'); };
$('wkStrip').addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (b) { wkSel = b.dataset.day; renderWorkouts(); } });
$('wkPrev').onclick = () => { wkSel = iso(addDays(parseIso(wkSel), -7)); renderWorkouts(); };
$('wkNext').onclick = () => { wkSel = iso(addDays(parseIso(wkSel), 7)); renderWorkouts(); };
$('wkDay').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, k = wkSel;
  if (a === 'set') editW(k, o => { o.sets ||= {}; const i = +b.dataset.i; o.sets[b.dataset.k] = (o.sets[b.dataset.k] || 0) === i ? i - 1 : i; });
  else if (a === 'warm' || a === 'stretch' || a === 'yoga') editW(k, o => { o[a] = !o[a]; });
  else if (a === 'eff') editW(k, o => { o.effort = o.effort === b.dataset.v ? null : b.dataset.v; });
  else if (a === 'act') editW(k, o => { o.act = o.act === b.dataset.v ? null : b.dataset.v; });
});
$('wkDay').addEventListener('change', e => {
  const id = e.target.id, k = wkSel;
  if (id === 'wkMin') editW(k, o => { o.walkMin = Math.max(0, Math.min(300, Math.round(+e.target.value || 0))); });
  else if (id === 'wkActMin') editW(k, o => { o.actMin = Math.max(0, Math.min(600, Math.round(+e.target.value || 0))) || null; });
  else if (id === 'wkNote') editW(k, o => { o.note = e.target.value.slice(0, 1000); }, true);
});

/* ---------- settings ---------- */
function renderSettings() {
  $('setTarget').value = S.settings.target;
  $('setAddBurnt').checked = S.settings.addBurnt;
  $('setFat').value = S.settings.fat;
  $('setUnit').value = S.settings.unit;
  $('setSteps').value = stepGoal();
  $('setLen').value = lenUnit();
  const cm = S.settings.height, inches = cm ? Math.round(cm / 2.54 * 2) / 2 : 0;
  $('setHeight').innerHTML = S.settings.unit === 'st'
    ? `<input id="hFt" type="number" inputmode="numeric" min="3" max="8" placeholder="ft" aria-label="Height, feet" value="${cm ? Math.floor(inches / 12) : ''}"><span>ft</span><input id="hIn" type="number" inputmode="decimal" step="0.5" min="0" max="11.5" placeholder="in" aria-label="Height, inches" value="${cm ? inches % 12 : ''}"><span>in</span>`
    : `<input id="hCm" type="number" inputmode="decimal" step="0.5" min="100" max="250" placeholder="cm" aria-label="Height in cm" value="${cm ? Math.round(cm * 2) / 2 : ''}"><span>cm</span>`;
  $('shortcutUrl').textContent = location.origin + location.pathname + '?burnt=';
  $('stepsUrl').textContent = location.origin + location.pathname + '?steps=';
  $('lastHealth').textContent = S.meta.lastHealth ? new Date(S.meta.lastHealth).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'never';
  $('lastBackup').textContent = S.meta.lastBackup ? 'Last backup: ' + new Date(S.meta.lastBackup).toLocaleDateString('en-GB') : 'No backup yet.';
}
$('setTarget').onchange = () => { const v = round(+$('setTarget').value); if (v >= 800 && v <= 6000) { changeGoal({ target: v }); toast('Target saved'); } };
$('setFat').onchange = () => { const v = +$('setFat').value; if (v >= 0 && v <= 400) { changeGoal({ fat: v }); toast('Fat target saved'); } };
$('setSteps').onchange = () => {
  const v = round(+$('setSteps').value);
  if (!(v >= 1000 && v <= 500000)) { toast('Enter a goal from 1,000 to 500,000'); $('setSteps').value = stepGoal(); return; }
  S.settings.stepGoal = v; touchSettings(); save(); renderStepsCard(); toast('Steps goal saved');
};
$('setAddBurnt').onchange = () => changeGoal({ addBurnt: $('setAddBurnt').checked });
$('setUnit').onchange = () => { S.settings.unit = $('setUnit').value; touchSettings(); save(); renderSettings(); };
$('setLen').onchange = () => { S.settings.lenUnit = $('setLen').value; touchSettings(); save(); };
$('setHeight').addEventListener('change', () => {
  const st = S.settings.unit === 'st';
  // Wait for both boxes, so that typing the feet doesn't save a height without the inches.
  if (st && ($('hFt').value === '') !== ($('hIn').value === '')) return;
  const cm = st ? ((+$('hFt').value || 0) * 12 + (+$('hIn').value || 0)) * 2.54 : +$('hCm').value;
  if (cm && !(cm >= 100 && cm <= 250)) { toast('Check that height'); return; }
  S.settings.height = cm ? +cm.toFixed(2) : null; touchSettings(); save(); toast(cm ? 'Height saved' : 'Height removed');
});

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
$('exportJson').onclick = () => { S.meta.lastBackup = new Date().toISOString(); save(); download(`calories-backup-${iso(new Date())}.json`, JSON.stringify(S, null, 1), 'application/json'); renderSettings(); };
$('exportCsv').onclick = () => {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['date', 'meal', 'food', 'brand', 'amount', 'unit', 'kcal', 'fat_g', 'barcode', 'burnt_that_day']];
  Object.keys(S.days).sort().forEach(d => S.days[d].entries.forEach(e => rows.push([d, e.meal, e.name, e.brand, e.grams, e.perItem ? 'items' : 'g', round(e.kcal), e.fat != null ? e.fat.toFixed(1) : '', e.code, S.days[d].burnt ?? ''])));
  download(`calories-diary-${iso(new Date())}.csv`, rows.map(r => r.map(q).join(',')).join('\n'), 'text/csv');
};
$('importJson').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!d || typeof d !== 'object' || !d.days || !d.settings) throw 0;
    S = Object.assign(blank(), d); S.settings = Object.assign(blank().settings, d.settings); S.deleted ||= {}; S.workouts ||= {}; S.savedMeals ||= {}; S.measures ||= {};
    save(); toast('Backup restored'); renderSettings(); renderDiary();
  } catch { toast("That file isn't a backup from this app"); }
  e.target.value = '';
};

/* ---------- hooks for sync.js ---------- */
window.CT = {
  get: () => S,
  replace: next => { S = next; S.settings = Object.assign(blank().settings, S.settings); S.deleted ||= {}; S.workouts ||= {}; S.savedMeals ||= {}; S.measures ||= {}; save(true); renderDiary(); if (!$('view-history').hidden) renderHistory(); if (!$('view-workouts').hidden) renderWorkouts(); if (!$('view-weight').hidden) renderWeight(); if (!$('view-settings').hidden) renderSettings(); },
  toast,
};

/* ---------- boot ---------- */
renderDiary();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
