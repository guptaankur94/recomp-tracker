/* Food: tag what you ate, protein first; calories, fat and carbs fill in by themselves.
   - Home shows today's protein and up to three foods you usually have by now and haven't logged yet, with the amount
     you usually have. One tap logs it, with Undo. Everything else is in the Food sheet.
   - The same protein target every day, training or not. Two gentler levels: a good day (about 1.6 g per kg, where most
     of the benefit is) and a low day (about 1.25 g per kg). What counts is the 7-day average.
   - A day with nothing logged is "not logged", never 0 g, and a day marked "partly" stays out of the averages.
   - No red, no "over": numbers, not verdicts.
   Kept as recomp_food { days: { date: { items: [{ id, q, p, k, f, c }], done } }, own: [foods] }; the values per unit
   are stored with each item, so changing a food counts from the day you're looking at on, and earlier days stay.
   Your own numbers for a food from the list are kept as edits: { id: { p, k, f, c } }. */
const FOOD_KEY = 'recomp_food';

function getFood() {
  const f = readJSON(FOOD_KEY, {});
  return { days: f && f.days && typeof f.days === 'object' && !Array.isArray(f.days) ? f.days : {}, own: f && Array.isArray(f.own) ? f.own : [], ...(f && f.edits && typeof f.edits === 'object' && !Array.isArray(f.edits) ? { edits: f.edits } : {}) };
}

function saveFood(food) {
  localStorage.setItem(FOOD_KEY, JSON.stringify(food));
}

function foodById(id, food = getFood()) {
  // A food from the list with your own numbers (your whey has 30 g a scoop, not 25)
  const base = FOODS.get(id);
  if (base) return food.edits && food.edits[id] ? { ...base, ...food.edits[id] } : base;
  return food.own.find(o => o.id === id) || null;
}

function foodDay(dateStr, food = getFood()) {
  const d = food.days[dateStr];
  return d && Array.isArray(d.items) ? d : { items: [] };
}

const perUnit = item => (item.g ? item.q / 100 : item.q);

function foodTotals(day) {
  return day.items.reduce((t, i) => {
    const n = perUnit(i);
    return { p: t.p + i.p * n, k: t.k + i.k * n, f: t.f + i.f * n, c: t.c + i.c * n };
  }, { p: 0, k: 0, f: 0, c: 0 });
}

/* { protein, kcal, good, floor }: your own targets or the worked-out ones; good and floor follow bodyweight */
function foodTargets() {
  const profile = getProfile() || {};
  const t = nutritionTargets(profile);
  const kg = currentWeightKg(profile);
  const round5 = n => Math.round(n / 5) * 5;
  const protein = (t && t.protein) || profile.proteinG || (kg ? round5(kg * 2) : 0);
  const kcal = (t && t.calories) || profile.kcalG || 0;
  if (!protein) return { protein: 0, kcal, good: 0, floor: 0, fat: 0 };
  return { protein, kcal, fat: t ? t.fat : 0, good: Math.min(protein, kg ? round5(kg * 1.6) : round5(protein * 0.77)), floor: Math.min(protein, kg ? round5(kg * 1.25) : round5(protein * 0.6)) };
}

function shiftDate(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return localDateStr(new Date(y, m - 1, d + days));
}

/* Can this day be read? Marked complete, or not marked and at least half a day's calories in it (a day with one
   snack logged says nothing about what you ate) */
function foodDayCounts(d) {
  if (!d.items.length || d.done === 'part') return false;
  return d.done === 'all' || foodTotals(d).k >= (foodTargets().kcal || 1800) / 2;
}

/* Averages over the days that can be read, in the last n (today joins once it's marked complete) */
function foodAverage(days = 7, food = getFood(), today = localDateStr(new Date())) {
  const end = foodDay(today, food).done === 'all' ? today : shiftDate(today, -1);
  const rows = Array.from({ length: days }, (_, i) => foodDay(shiftDate(end, -i), food)).filter(foodDayCounts).map(foodTotals);
  if (!rows.length) return { n: 0, p: 0, k: 0, f: 0 };
  const mean = key => rows.reduce((s, r) => s + r[key], 0) / rows.length;
  return { n: rows.length, p: mean('p'), k: mean('k'), f: mean('f') };
}

/* Amounts in words: "8 egg whites", "150 g", "1½ katori" */
function amountText(food, q) {
  if (food.unit === 'g') return `${fmtNum(q)} g`;
  const half = q % 1 === 0.5;
  const n = half ? `${Math.floor(q) || ''}½` : fmtNum(q);
  const plural = q > 1 && /^(egg white|egg|scoop|bar|roti|banana|apple|plate|dosa)$/.test(food.unit) ? 's' : '';
  return food.unit === '10 almonds' ? `${fmtNum(q * 10)} almonds` : `${n} ${food.unit}${plural}`;
}

// Short enough for a tile: "Chicken, cooked", "Whey"
const foodLabel = f => f.name.replace(/ breast, (cooked|raw) weight$/, ', $1').replace(/^Whey protein$/, 'Whey').replace(/, (boiled|no ghee|home style|mixed vegetables|plain|firm)$/, '').replace(/^(Fish|Rice), cooked$/, '$1').replace(/, dry weight$/, ', dry');

function itemProtein(item) {
  return Math.round(item.p * perUnit(item));
}

/* Changing a day */
function changeFood(dateStr, fn) {
  const food = getFood();
  const before = localStorage.getItem(FOOD_KEY);
  const day = { ...foodDay(dateStr, food) };
  day.items = day.items.map(i => ({ ...i }));
  fn(day, food);
  if (day.items.length || day.done) food.days[dateStr] = day;
  else delete food.days[dateStr];
  saveFood(food);
  renderFoodSpots();
  return () => { if (before === null) localStorage.removeItem(FOOD_KEY); else localStorage.setItem(FOOD_KEY, before); renderFoodSpots(); };
}

function addFood(id, q = null, dateStr = foodDate) {
  const f = foodById(id);
  if (!f) return;
  const amount = q || usualAmount(id) || f.first;
  const undo = changeFood(dateStr, day => {
    const have = day.items.find(i => i.id === id);
    if (have) have.q = Math.round((have.q + amount) * 100) / 100;
    else day.items.push({ id, q: amount, p: f.p, k: f.k, f: f.f, c: f.c, ...(f.unit === 'g' ? { g: 1 } : {}) });
    delete day.done;
  });
  haptic('success');
  const on = dateStr === localDateStr(new Date()) ? '' : ` to ${shortDate(bwDateMs(dateStr))}`;
  showToast(`${amountText(f, amount)}${/egg|roti|idli|dosa|banana|apple|almonds|bar/.test(f.unit) ? '' : ` ${foodLabel(f).toLowerCase()}`} added${on}`, { actionLabel: 'Undo', onAction: undo });
}

function stepFood(id, dir) {
  const f = foodById(id) || { step: 1, first: 1 };
  let gone = false;
  const undo = changeFood(foodDate, day => {
    const item = day.items.find(i => i.id === id);
    if (!item) return;
    item.q = Math.round((item.q + dir * f.step) * 100) / 100;
    if (item.q <= 0) { day.items = day.items.filter(i => i !== item); gone = true; }
  });
  haptic('light');
  if (gone) showToast(`${foodLabel(f)} removed`, { actionLabel: 'Undo', onAction: undo });
}

async function typeFood(id) {
  const f = foodById(id);
  const item = foodDay(foodDate).items.find(i => i.id === id);
  if (!f || !item) return;
  const text = await openDialog({ title: foodLabel(f), message: f.unit === 'g' ? 'How many grams?' : `How many? (1 = one ${f.unit})`, input: { placeholder: String(item.q), value: String(item.q), decimal: true }, confirmLabel: 'Save' });
  if (text === null || text === undefined) return;
  const q = parseFloat(String(text).replace(',', '.'));
  const max = f.unit === 'g' ? 3000 : 60;
  if (!(q > 0 && q <= max)) {
    haptic('error');
    showToast(`Between 1 and ${max}`, { type: 'error' });
    return;
  }
  changeFood(foodDate, day => { day.items.find(i => i.id === id).q = Math.round(q * 100) / 100; });
  haptic('success');
}

/* What you usually have: foods from the last 14 days, the most useful first, with the amount you had most recently */
function usualFoods(food = getFood()) {
  const today = localDateStr(new Date());
  const seen = new Map();
  for (let i = 1; i <= 14; i++) {
    foodDay(shiftDate(today, -i), food).items.forEach(it => {
      const u = seen.get(it.id) || { id: it.id, n: 0, q: it.q };
      u.n++;
      seen.set(it.id, u);
    });
  }
  // How often, times the protein it brings: the ones worth a tap come first
  const worth = u => { const f = foodById(u.id, food); return u.n * (3 + Math.min(30, f.p * (f.unit === 'g' ? u.q / 100 : u.q))); };
  return [...seen.values()].filter(u => foodById(u.id, food)).sort((a, b) => worth(b) - worth(a));
}

function usualAmount(id) {
  const u = usualFoods().find(x => x.id === id);
  return u ? u.q : null;
}

// Up to n one-tap tiles: your usual ones not logged on that day, then the protein staples
function foodTiles(n, dateStr) {
  const have = new Set(foodDay(dateStr).items.map(i => i.id));
  const ids = [...usualFoods().map(u => u.id), 'egg-white', 'chicken', 'whey', 'curd', 'dal', 'egg'];
  return [...new Set(ids)].filter(id => !have.has(id)).slice(0, n).map(id => ({ food: foodById(id), q: usualAmount(id) || foodById(id).first }));
}

function tileHtml({ food, q }) {
  const p = Math.round(food.p * (food.unit === 'g' ? q / 100 : q));
  return `<button class="food-tile" onclick="addFood('${escapeHtml(food.id)}', ${q}, foodTileDate())" aria-label="Add ${escapeHtml(amountText(food, q))} ${escapeHtml(foodLabel(food))}, ${p} grams of protein"><span>${escapeHtml(foodLabel(food))}</span><b>${escapeHtml(food.unit === 'g' || /katori|scoop|glass|plate|bar/.test(food.unit) ? amountText(food, q) : `× ${food.unit === '10 almonds' ? fmtNum(q * 10) : fmtNum(q)}`)}</b><i>+${p} g</i></button>`;
}

/* One way to close the gap, from what you already eat (else the staples) */
function gapIdea(left) {
  if (left < 5) return '';
  const had = new Set(foodDay(localDateStr(new Date())).items.map(i => i.id));
  const recent = usualFoods().map(u => u.id);
  const lean = id => { const f = foodById(id); return f && f.k > 0 && f.p * 4 / f.k >= 0.4; };
  const usual = recent.filter(lean);
  const pool = (usual.length ? usual : ['whey', 'egg-white', 'chicken']).filter(id => !had.has(id));
  const options = pool.map(id => {
    const f = foodById(id);
    const each = f.unit === 'g' ? f.p / 100 : f.p;
    const q = Math.ceil(left / each / f.step) * f.step;
    const cap = f.unit === 'g' ? 200 : f.unit === 'scoop' ? 1 : 8;
    return { f, q: Math.min(q, cap), covers: q <= cap, adds: Math.min(q, cap) * each };
  });
  const pick = options.find(o => o.covers) || options.sort((a, b) => b.adds - a.adds)[0];
  if (!pick) return '';
  return `${amountText(pick.f, pick.q)}${/egg/.test(pick.f.unit) ? '' : ` ${foodLabel(pick.f).toLowerCase().replace(/,.*/, '')}`} ${pick.covers ? 'would do it' : `would add ${Math.round(pick.adds)} g`}`;
}

// The line under the bar: where you are, what's next. Never a telling-off
function foodMessage(p, t, trainedToday) {
  if (!t.protein) return 'Set your height, weight and age, and your target shows here.';
  if (p <= 0) return trainedToday ? 'You trained today. Now feed it.' : `Same ${t.protein} g on days off: that's when muscle is built.`;
  if (p >= t.protein - 2) return 'Target reached.';
  const left = Math.round(t.protein - p);
  const idea = gapIdea(left);
  if (p >= t.good) return `Good day already. ${left} g to the full target.`;
  if (p >= t.floor) return `Low day covered. ${t.good - Math.round(p)} g more for a good one.`;
  return `${left} g to go.${idea ? ` ${idea.charAt(0).toUpperCase()}${idea.slice(1)}.` : ''}`;
}

function proteinBarHtml(p, t) {
  if (!t.protein) return '';
  const pct = Math.min(100, p / t.protein * 100);
  return `<div class="food-bar ${p >= t.good ? 'good' : ''}" role="img" aria-label="${Math.round(p)} of ${t.protein} grams of protein"><i style="width:${pct}%"></i>${t.good < t.protein ? `<b style="left:${t.good / t.protein * 100}%"></b>` : ''}</div>`;
}

function kcalLine(tot, t) {
  return `${Math.round(tot.k).toLocaleString('en-US')}${t.kcal ? ` of ${t.kcal.toLocaleString('en-US')}` : ''} kcal · ${Math.round(tot.f)} g fat`;
}

/* Home */
function foodCardHtml() {
  const today = localDateStr(new Date());
  const tot = foodTotals(foodDay(today));
  const t = foodTargets();
  const trained = !!(todaysSession() && todaysSession().exercises.length);
  return `
    <div class="food-card" id="food-card">
      <button class="food-head" onclick="openFoodSheet()" aria-label="Food today: ${Math.round(tot.p)} grams of protein. Open">
        <span class="food-title">Protein today</span>
        <span class="food-num"><b>${Math.round(tot.p)}</b>${t.protein ? ` of ${t.protein} g` : ' g'}</span>
      </button>
      ${proteinBarHtml(tot.p, t)}
      <div class="food-msg">${foodMessage(tot.p, t, trained)}</div>
      <div class="food-tiles">${foodTiles(3, today).map(x => tileHtml(x)).join('')}</div>
      <button class="food-more" onclick="openFoodSheet()">${tot.p ? `${kcalLine(tot, t)}` : 'All foods'}${icon('chevron', 2.4)}</button>
    </div>`;
}

// Only the food parts are re-drawn, so nothing else on the page moves
function renderFoodSpots() {
  const card = document.getElementById('food-card');
  if (card) card.outerHTML = foodCardHtml();
  if (openSheets.includes(document.getElementById('food-sheet'))) renderFoodSheet();
  if (currentView === 'progress') { renderFoodProgress(); renderProgressTiles(); }
  renderDiarySpots();
  renderDueCard();
}

/* The Food sheet: one day, its foods, and everything you can add */
let foodDate = localDateStr(new Date());
let foodQuery = '';

function foodTileDate() {
  return openSheets.includes(document.getElementById('food-sheet')) ? foodDate : localDateStr(new Date());
}

function openFoodSheet(dateStr = localDateStr(new Date())) {
  foodDate = dateStr;
  foodQuery = '';
  document.getElementById('food-search').value = '';
  haptic('light');
  renderFoodSheet();
  openSheet('food-sheet');
}

function shiftFoodDay(n) {
  const next = shiftDate(foodDate, n);
  if (next > localDateStr(new Date())) return;
  foodDate = next;
  haptic('light');
  renderFoodSheet();
}

function renderFoodSheet() {
  const today = localDateStr(new Date());
  const day = foodDay(foodDate);
  const tot = foodTotals(day);
  const t = foodTargets();
  const avg = foodAverage(7);
  document.getElementById('food-title').textContent = foodDate === today ? 'Food today' : foodDate === shiftDate(today, -1) ? 'Yesterday' : new Date(bwDateMs(foodDate)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  document.getElementById('food-next').disabled = foodDate >= today;
  document.getElementById('food-sum').innerHTML = `
    <div class="food-big"><b>${Math.round(tot.p)}</b>${t.protein ? ` of ${t.protein} g protein` : ' g protein'}</div>
    ${proteinBarHtml(tot.p, t)}
    <div class="food-sub">${kcalLine(tot, t)} · ${Math.round(tot.c)} g carbs</div>
    ${avg.n ? `<div class="food-sub">7-day average: ${Math.round(avg.p)} g protein (${avg.n} day${avg.n === 1 ? '' : 's'} logged)</div>` : ''}`;

  const last = shiftDate(foodDate, -1);
  const have = new Set(day.items.map(i => i.id));
  const same = foodDay(last).items.filter(i => !have.has(i.id));
  document.getElementById('food-day').innerHTML = day.items.length ? `
    <div class="food-items">${day.items.map(i => {
      const f = foodById(i.id) || { name: 'Food', unit: i.g ? 'g' : 'portion', step: 1 };
      const id = escapeHtml(i.id);
      return `
      <div class="food-item">
        <button class="food-item-text" onclick="openFoodEdit('${id}')" aria-label="${escapeHtml(foodLabel(f))}: ${itemProtein(i)} grams of protein. Change its numbers"><b>${escapeHtml(foodLabel(f))}</b><span>${itemProtein(i)} g protein · ${Math.round(i.k * perUnit(i))} kcal ${icon('pencil', 2)}</span></button>
        <div class="food-step">
          <button onclick="stepFood('${id}', -1)" aria-label="Less ${escapeHtml(foodLabel(f))}">${icon('minus', 2.4)}</button>
          <button class="food-q" onclick="typeFood('${id}')" aria-label="${escapeHtml(amountText(f, i.q))}. Type an amount">${f.unit === 'g' ? `${fmtNum(i.q)}<small>g</small>` : f.unit === '10 almonds' ? fmtNum(i.q * 10) : fmtKg(i.q)}</button>
          <button onclick="stepFood('${id}', 1)" aria-label="More ${escapeHtml(foodLabel(f))}">${icon('plus', 2.4)}</button>
        </div>
      </div>`; }).join('')}
    </div>
    <div class="food-done">
      <span>Was that everything?</span>
      <div class="food-done-btns"><button aria-pressed="${day.done === 'all'}" onclick="markFoodDay('all')">Yes</button><button aria-pressed="${day.done === 'part'}" onclick="markFoodDay('part')">Partly</button></div>
    </div>` : `<div class="food-empty">Nothing logged${foodDate === today ? ' yet' : ''}. Tap what you had.</div>`;
  document.getElementById('food-usual').innerHTML = `
    ${same.length ? `<button class="btn btn-secondary food-same" onclick="copyYesterday()">Same as the day before (${same.length} more)</button>` : ''}
    <div class="food-tiles">${foodTiles(6, foodDate).map(tileHtml).join('')}</div>`;
  renderFoodList();
}

function searchFoods(text) {
  foodQuery = text;
  renderFoodList();
}

function renderFoodList() {
  const q = foodQuery.trim().toLowerCase();
  const food = getFood();
  const own = food.own;
  const all = [...own.map(o => ({ ...o, group: 'Yours' })), ...[...FOODS.keys()].map(id => foodById(id, food))];
  const hit = f => !q || `${f.name} ${f.also || ''}`.toLowerCase().includes(q);
  const groups = ['Yours', ...FOOD_GROUPS].map(g => ({ g, list: all.filter(f => f.group === g && hit(f)) })).filter(x => x.list.length);
  document.getElementById('food-list').innerHTML = `
    <button class="btn btn-secondary food-new" onclick="openOwnFood()">${icon('plus', 2.4)}${q ? `Add “${escapeHtml(foodQuery.trim())}” as your own` : 'Add your own food'}</button>
    ${groups.map(({ g, list }) => `
      <div class="choice-section">${g}</div>
      <div class="food-group">${list.map(f => `
        <div class="food-row">
          <button class="food-row-add" onclick="addFood('${escapeHtml(f.id)}')"><span><b>${escapeHtml(f.name)}</b><i>${f.unit === 'g' ? 'per 100 g' : `per ${escapeHtml(f.unit)}`}: ${fmtNum(f.p)} g protein · ${Math.round(f.k)} kcal · ${fmtNum(f.f)} g fat${food.edits && food.edits[f.id] ? ' · yours' : ''}</i></span>${icon('plus', 2.6)}</button>
          <button class="food-row-edit" onclick="openFoodEdit('${escapeHtml(f.id)}')" aria-label="Edit ${escapeHtml(f.name)}">${icon('pencil', 2)}</button>
        </div>`).join('')}
      </div>`).join('')}
    ${groups.length ? '' : '<div class="empty-list">Not in the list. Add it once and it\'s yours from then on.</div>'}`;
}

function markFoodDay(v) {
  const day = foodDay(foodDate);
  changeFood(foodDate, d => { if (day.done === v) delete d.done; else d.done = v; });
  haptic('success');
}

function copyYesterday() {
  const from = foodDay(shiftDate(foodDate, -1)).items;
  const undo = changeFood(foodDate, day => {
    const have = new Set(day.items.map(i => i.id));
    from.filter(i => !have.has(i.id)).forEach(i => day.items.push({ ...i }));
  });
  haptic('success');
  showToast('Copied. Change what was different.', { actionLabel: 'Undo', onAction: undo });
}

/* Your own foods, and your own numbers for the ones in the list: from a label, per piece or per 100 g */
let ownEditing = null;

const openFoodEdit = id => openOwnFood(id);

function openOwnFood(id = null) {
  const el = x => document.getElementById(x);
  const listed = !!id && FOODS.has(id);
  const f = id ? foodById(id) : null;
  ownEditing = f ? f.id : null;
  el('own-title').textContent = !f ? 'Add your own food' : listed ? f.name : 'Edit food';
  el('own-sub').textContent = !f ? 'From the label. Saved for next time.'
    : `${listed ? `Your numbers per ${f.unit === 'g' ? '100 g' : f.unit}, from the label. ` : ''}Counts from ${foodDate === localDateStr(new Date()) ? 'today' : 'this day'} on; earlier days stay as logged.`;
  // A food from the list keeps its name and unit: only the numbers are yours
  ['own-name-row', 'own-per-row', 'own-q-row'].forEach(x => { el(x).hidden = listed; });
  el('own-name').value = f ? f.name : foodQuery.trim();
  el('own-per').value = f && f.unit === 'g' ? 'g' : 'one';
  ['p', 'k', 'f', 'c'].forEach(k => { el(`own-${k}`).value = f ? String(f[k]) : ''; });
  el('own-q').value = f && !listed ? fmtKg(f.first) : '';
  ownPerChanged();
  el('own-delete').hidden = !f || listed;
  el('own-reset').hidden = !listed || !(getFood().edits || {})[id];
  openSheet('own-sheet');
}

function ownPerChanged() {
  const g = document.getElementById('own-per').value === 'g';
  document.getElementById('own-q-label').textContent = g ? 'How much you have, g' : 'How many you have';
  document.getElementById('own-q').placeholder = g ? '100' : '1';
}

// The food's new numbers on the day you're looking at and any later one; q stays
function applyFoodFrom(food, f) {
  Object.keys(food.days).filter(d => d >= foodDate).forEach(d => foodDay(d, food).items.filter(i => i.id === f.id).forEach(i => {
    // (a food switched between pieces and grams can't be converted: those stay as logged)
    if (!!i.g === (f.unit === 'g')) ['p', 'k', 'f', 'c'].forEach(k => { i[k] = f[k]; });
  }));
}

function saveOwnFood() {
  const field = k => document.getElementById(`own-${k}`);
  const listed = !!ownEditing && FOODS.has(ownEditing);
  const nameEl = field('name');
  const name = listed ? FOODS.get(ownEditing).name : nameEl.value.trim().slice(0, 60);
  if (!name) return fieldError(nameEl, 'Give it a name.');
  const per = listed ? (FOODS.get(ownEditing).unit === 'g' ? 'g' : 'one') : field('per').value;
  const vals = {};
  for (const [k, max, label] of [['p', per === 'g' ? 100 : 200, 'protein'], ['k', per === 'g' ? 900 : 3000, 'kcal'], ['f', per === 'g' ? 100 : 300, 'fat'], ['c', per === 'g' ? 100 : 500, 'carbs']]) {
    const el = field(k);
    const text = el.value.trim().replace(',', '.');
    const v = text ? parseFloat(text) : 0;
    if (k === 'p' && !text) return fieldError(el, 'Protein is the one that matters.');
    if (!(v >= 0 && v <= max)) return fieldError(el, `That ${label} looks off (0–${max}).`);
    vals[k] = Math.round(v * 10) / 10;
  }
  if (per === 'g' && vals.p + vals.f + vals.c > 101) return fieldError(field('p'), 'That adds up to more than 100 g. Are these numbers for 100 g?');
  const first = parseFloat(field('q').value.trim().replace(',', '.'));
  if (!listed && field('q').value.trim() && !(first > 0 && first <= (per === 'g' ? 3000 : 60))) return fieldError(field('q'), `Between ${per === 'g' ? '1 and 3000 g' : '0.5 and 60'}.`);
  // Calories left empty come from the parts. On an edit where only the protein changed, never less than the parts hold
  const parts = Math.round(vals.p * 4 + vals.c * 4 + vals.f * 9);
  const old = ownEditing ? foodById(ownEditing) : null;
  if (!field('k').value.trim()) vals.k = parts;
  else if (old && vals.p !== old.p && vals.k === old.k) vals.k = Math.max(vals.k, parts);
  const food = getFood();
  let f;
  if (listed) {
    const base = FOODS.get(ownEditing);
    const edits = { ...(food.edits || {}) };
    if (['p', 'k', 'f', 'c'].every(k => base[k] === vals[k])) delete edits[ownEditing];
    else edits[ownEditing] = vals;
    setFoodEdits(food, edits);
    f = { ...base, ...vals };
  } else {
    f = { id: ownEditing || `own-${Date.now()}`, name, unit: per === 'g' ? 'g' : 'portion', first: first > 0 ? Math.round(first * 100) / 100 : per === 'g' ? 100 : 1, step: per === 'g' ? 25 : 0.5, ...vals };
    food.own = [...food.own.filter(o => o.id !== f.id), f];
  }
  if (ownEditing) applyFoodFrom(food, f);
  saveFood(food);
  closeSheet('own-sheet');
  if (ownEditing) { haptic('success'); showToast(`${foodLabel(f)}: ${fmtNum(f.p)} g protein per ${f.unit === 'g' ? '100 g' : f.unit}`, { actionLabel: 'Undo', onAction: undoLast }); renderFoodSpots(); } else addFood(f.id);
  foodQuery = '';
  document.getElementById('food-search').value = '';
  renderFoodList();
}

function setFoodEdits(food, edits) {
  if (Object.keys(edits).length) food.edits = edits;
  else delete food.edits;
}

// Back to the list's own numbers
function resetFood() {
  const food = getFood();
  const edits = { ...(food.edits || {}) };
  delete edits[ownEditing];
  setFoodEdits(food, edits);
  const f = FOODS.get(ownEditing);
  applyFoodFrom(food, f);
  saveFood(food);
  closeSheet('own-sheet');
  renderFoodSpots();
  haptic('success');
  showToast(`${foodLabel(f)}: back to ${fmtNum(f.p)} g protein`, { actionLabel: 'Undo', onAction: undoLast });
}

function deleteOwnFood() {
  const food = getFood();
  const before = JSON.stringify(food);
  const f = food.own.find(o => o.id === ownEditing);
  food.own = food.own.filter(o => o.id !== ownEditing);
  saveFood(food);
  closeSheet('own-sheet');
  renderFoodSpots();
  showToast(`${f ? f.name : 'Food'} deleted`, { actionLabel: 'Undo', onAction: () => { localStorage.setItem(FOOD_KEY, before); renderFoodSpots(); } });
}

/* Progress: the last 14 days at a glance. An empty day is empty, not a failure. */
function renderFoodProgress() {
  const box = document.getElementById('food-progress');
  if (!box) return;
  const food = getFood();
  const any = Object.values(food.days).some(d => d.items && d.items.length);
  document.getElementById('food-progress-card').hidden = false;
  if (!any) {
    box.innerHTML = '<div class="section-meta">Log a few days of food and your protein shows here.</div><button class="btn btn-secondary" onclick="openFoodSheet()">Log food</button>';
    return;
  }
  const today = localDateStr(new Date());
  const t = foodTargets();
  const a = foodAverage(7, food);
  const days = Array.from({ length: 14 }, (_, i) => shiftDate(today, i - 13));
  const top = Math.max(t.protein * 1.3, ...days.map(d => foodTotals(foodDay(d, food)).p), 1);
  box.innerHTML = `
    <div class="stat-tiles">
      <div class="stat-tile"><div class="stat-tile-val">${a.n ? `${Math.round(a.p)}<small>g</small>` : '—'}</div><div class="stat-tile-lbl">Protein, 7-day</div></div>
      <div class="stat-tile"><div class="stat-tile-val">${a.n ? Math.round(a.k).toLocaleString('en-US') : '—'}</div><div class="stat-tile-lbl">kcal, 7-day</div></div>
      <div class="stat-tile"><div class="stat-tile-val">${a.n}<small>of 7</small></div><div class="stat-tile-lbl">Days logged</div></div>
    </div>
    <div class="food-chart" role="group" aria-label="Protein a day, last 14 days">
      ${t.protein ? `<span class="food-goal" style="bottom:calc(22px + (100% - 22px) * ${t.protein / top})"><i>${t.protein} g</i></span>` : ''}
      ${days.map(d => {
        const day = foodDay(d, food);
        const p = foodTotals(day).p;
        const cls = !day.items.length ? 'none' : day.done === 'part' ? 'part' : t.good && p >= t.good ? 'good' : '';
        return `<button class="food-col ${cls}" onclick="openFoodSheet('${d}')" aria-label="${new Date(bwDateMs(d)).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}: ${day.items.length ? `${Math.round(p)} grams${day.done === 'part' ? ', partly logged' : ''}` : 'not logged'}"><span style="height:${Math.max(day.items.length ? 4 : 0, p / top * 100)}%"></span><em>${new Date(bwDateMs(d)).toLocaleDateString('en-US', { weekday: 'narrow' })}</em></button>`;
      }).join('')}
    </div>
    <div class="food-key"><span class="k good"></span>${t.good} g or more <span class="k"></span>less <span class="k none"></span>not logged</div>`;
}

function restoreFood(data) {
  if (!data || typeof data !== 'object' || !data.days) return false;
  const mine = getFood();
  let added = 0;
  const num = v => (Number(v) >= 0 ? Number(v) : 0);
  Object.entries(data.days).forEach(([date, d]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || mine.days[date] || !d || !Array.isArray(d.items)) return;
    const items = d.items.filter(i => i && typeof i.id === 'string' && i.q > 0).map(i => ({ id: i.id, q: num(i.q), p: num(i.p), k: num(i.k), f: num(i.f), c: num(i.c), ...(i.g ? { g: 1 } : {}) }));
    mine.days[date] = { items, ...(['all', 'part'].includes(d.done) ? { done: d.done } : {}) };
    added++;
  });
  (Array.isArray(data.own) ? data.own : []).forEach(o => {
    if (!o || typeof o.name !== 'string' || !/^own-\d+$/.test(o.id) || mine.own.some(x => x.id === o.id)) return;
    mine.own.push({ id: o.id, name: o.name.slice(0, 60), unit: o.unit === 'g' ? 'g' : 'portion', first: num(o.first) || 1, step: num(o.step) || 1, p: num(o.p), k: num(o.k), f: num(o.f), c: num(o.c) });
    added++;
  });
  if (data.edits && typeof data.edits === 'object' && !Array.isArray(data.edits)) {
    Object.entries(data.edits).forEach(([id, e]) => {
      if (!FOODS.has(id) || !e || (mine.edits && mine.edits[id])) return;
      mine.edits = { ...(mine.edits || {}), [id]: { p: num(e.p), k: num(e.k), f: num(e.f), c: num(e.c) } };
      added++;
    });
  }
  if (added) saveFood(mine);
  return added > 0;
}
