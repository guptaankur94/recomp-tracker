/* Supplements: your own list, one tap a day, and a flower in the calendar.
   - A petal is one supplement: always the same colour and the same place, so a missing one can be read off. A full day
     has a tick in the middle. The same colour is on its button and its row.
   - Not logged is never the same as not taken: a day without an entry is a dot.
   - No streaks and no colour for "bad": one missed day costs nothing for any of these, and a broken streak makes people
     stop. Yellow and red are left out of the colours because they mean something else in the app.
   - Doses are only what you type from your own label; the app never tells you how much to take.
   Kept as recomp_supps { list: [{ id, name, c: colour 1–6, dose?, off?: paused, gone?: removed }],
   days: { date: { t: [ids taken], of: [ids on the list that day] } }, hide? }. `of` keeps old days right when the list
   changes. */
const SUPPS_KEY = 'recomp_supps';
const SUPP_PETALS = 6;
const SUPP_COLOURS = ['Aqua', 'Orange', 'Violet', 'Green', 'Pink', 'Sand'];
const SUPP_START = ['Creatine', 'Fish oil', 'B complex', 'Zinc', 'Vitamin C'].map((name, i) => ({ id: `s${i + 1}`, name, c: i + 1 }));

// One plain line each, only where it helps
const SUPP_HINTS = [
  [/creatine/i, 'Any time of day, rest days too'],
  [/fish|omega|krill|cod liver/i, 'With a meal. On blood thinners? Ask your doctor first'],
  [/zinc|zma/i, 'With food if it upsets your stomach. Keep it apart from antibiotics'],
  [/magnesium/i, 'Keep it apart from antibiotics'],
  [/vitamin d|\bd3\b/i, 'With a meal'],
  [/b.?complex|biotin/i, 'Biotin can disturb blood tests: mention it before one']
];
const suppHint = name => (SUPP_HINTS.find(([re]) => re.test(name)) || [])[1] || '';

function getSupps() {
  const s = readJSON(SUPPS_KEY, null);
  if (!s || typeof s !== 'object' || !Array.isArray(s.list)) return { list: SUPP_START.map(x => ({ ...x })), days: {} };
  return { ...s, list: s.list.filter(x => x && x.id && x.name), days: s.days && typeof s.days === 'object' && !Array.isArray(s.days) ? s.days : {} };
}

function saveSupps(s) {
  localStorage.setItem(SUPPS_KEY, JSON.stringify(s));
}

const suppActive = s => s.list.filter(x => !x.off && !x.gone);
const suppById = (s, id) => s.list.find(x => x.id === id);

/* A day: { logged, of: [items], taken: [items], all } */
function suppDay(date, s = getSupps()) {
  const e = s.days[date];
  const of = e ? e.of.map(id => suppById(s, id)).filter(Boolean) : suppActive(s);
  const taken = e ? of.filter(x => e.t.includes(x.id)) : [];
  return { logged: !!e, of, taken, all: !!e && of.length > 0 && taken.length === of.length };
}

const firstSuppDay = s => Object.keys(s.days).sort()[0] || null;

/* ---- The flower ---- */
const PETAL = 'M20 17.2C14.2 14 13.4 6.4 20 2.2C26.6 6.4 25.8 14 20 17.2z';

function suppFlower(day, size = 36) {
  if (!day.logged) return `<svg class="fl" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true"><circle class="fl-dot" cx="20" cy="20" r="2"/></svg>`;
  const items = day.of.slice(0, SUPP_PETALS);
  const thin = items.length > 5 ? 0.84 : 1;
  return `<svg class="fl" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">${items.map((x, i) => `<path class="fl-petal ${day.taken.includes(x) ? `on supp-${x.c}` : ''}" d="${PETAL}" transform="rotate(${(i * 360 / items.length).toFixed(1)} 20 20) translate(${(20 - 20 * thin).toFixed(2)} 0) scale(${thin} 1)"/>`).join('')}${day.all ? '<circle class="fl-mid" cx="20" cy="20" r="6.6"/><path class="fl-tick" d="M16.9 20.2l2.2 2.2 4.2-4.6"/>' : ''}</svg>`;
}

// One supplement on its own: a big petal, an empty one, or a dot
function suppPetal(item, day, size = 36) {
  if (!day.logged || !day.of.includes(item)) return suppFlower({ logged: false }, size);
  return `<svg class="fl" width="${size}" height="${size}" viewBox="8 -2 24 24" aria-hidden="true"><path class="fl-petal ${day.taken.includes(item) ? `on supp-${item.c}` : ''}" d="${PETAL}"/></svg>`;
}

function suppWords(day) {
  if (!day.logged) return 'supplements not logged';
  if (day.all) return `all ${day.of.length} supplements taken`;
  return `${day.taken.length} of ${day.of.length} supplements taken${day.taken.length ? `: ${day.taken.map(x => x.name).join(', ')}` : ''}`;
}

/* ---- Logging ---- */
function setSuppDay(date, taken, message) {
  const s = getSupps();
  const old = s.days[date];
  const of = old ? old.of.slice() : suppActive(s).map(x => x.id);
  // Something added to the list since this morning belongs to today too
  if (old && date === localDateStr(new Date())) suppActive(s).forEach(x => { if (!of.includes(x.id)) of.push(x.id); });
  if (taken === null) delete s.days[date];
  else s.days[date] = { t: of.filter(id => taken.includes(id)), of };
  saveSupps(s);
  haptic(taken && taken.length ? 'success' : 'light');
  showToast(message, { actionLabel: 'Undo', onAction: undoLast });
  renderSuppSpots();
}

const suppWhen = date => (date === localDateStr(new Date()) ? '' : ` on ${shortDate(bwDateMs(date))}`);

function tookAll(date) {
  const s = getSupps();
  const e = s.days[date];
  setSuppDay(date, [...(e ? e.of : []), ...suppActive(s).map(x => x.id)], `All supplements taken${suppWhen(date)}`);
}

function tookNone(date) {
  setSuppDay(date, [], `No supplements${suppWhen(date) || ' today'}`);
}

function toggleSupp(date, id) {
  const s = getSupps();
  const e = s.days[date];
  const now = e ? e.t : [];
  const name = suppById(s, id).name;
  const on = !now.includes(id);
  const next = on ? [...now, id] : now.filter(x => x !== id);
  // The last one taken off by hand: the day is blank again, not "none"
  setSuppDay(date, next.length ? next : null, on ? `${name} taken${suppWhen(date)}` : `${name} not taken${suppWhen(date)}`);
}

// The day as it can be changed: today follows the list as it is now
function suppShown(date, s) {
  const day = suppDay(date, s);
  const extra = date === localDateStr(new Date()) ? suppActive(s).filter(x => !day.of.includes(x)) : [];
  return { ...day, of: [...day.of, ...extra], all: day.all && !extra.length };
}

function suppLogHtml(date, s) {
  const day = suppShown(date, s);
  return `
    <button class="btn tonal supp-all ${day.all ? 'done' : ''}" onclick="${day.all ? `openSuppDay('${date}')` : `tookAll('${date}')`}">${day.all ? `${icon('check', 3)}All taken` : 'Took all'}</button>
    <div class="supp-chips">${day.of.map(x => { const on = day.taken.includes(x); return `<button class="supp-${x.c}" aria-pressed="${on}" onclick="toggleSupp('${date}', '${x.id}')">${on ? icon('check', 3) : ''}<span>${escapeHtml(x.name)}</span></button>`; }).join('')}`;
}

/* The Workout tab, under protein */
function suppCardHtml() {
  const s = getSupps();
  if (s.hide || !getHistory().length) return '<div id="supp-card" hidden></div>';
  const today = localDateStr(new Date());
  const yesterday = shiftDate(today, -1);
  const first = firstSuppDay(s);
  if (!suppActive(s).length) return `<section class="card supp-card" id="supp-card"><div class="home-line"><h2 class="section-title">Supplements</h2></div><button class="btn tonal supp-all" onclick="openSuppList()">Make your list</button></section>`;
  const day = suppShown(today, s);
  return `
    <section class="card supp-card" id="supp-card" aria-label="Supplements">
      <button class="supp-head" onclick="openSuppDay('${today}')" aria-label="Supplements today: ${escapeHtml(suppWords(day))}. Open"><span class="section-title">Supplements today</span><span class="supp-count">${day.logged ? `${day.taken.length} of ${day.of.length}` : ''}</span>${suppFlower(day.logged ? day : { ...day, logged: true }, 30)}</button>
      ${suppLogHtml(today, s)}
        <button class="supp-edit" onclick="openSuppList()">Edit list</button>
      </div>
      ${first && first < yesterday && !s.days[yesterday] ? `<div class="supp-yesterday"><span>Yesterday is blank</span><button class="due-do" onclick="tookAll('${yesterday}')">Took all</button><button class="due-do" onclick="openSuppDay('${yesterday}')">Some</button></div>` : ''}
    </section>`;
}

function renderSuppSpots() {
  const card = document.getElementById('supp-card');
  if (card) card.outerHTML = suppCardHtml();
  if (openSheets.includes(document.getElementById('supp-sheet'))) renderSuppSheet();
  renderDiarySpots();
}

/* ---- The sheet: one day, the list, or one supplement ---- */
let suppSheet = { view: 'day', date: '', id: null, c: 1 };

function openSuppDay(date) {
  suppSheet = { view: 'day', date, id: null, c: 1 };
  haptic('light');
  renderSuppSheet();
  openSheet('supp-sheet');
}

function openSuppList() {
  suppSheet = { view: 'list', date: suppSheet.date, id: null, c: 1 };
  haptic('light');
  renderSuppSheet();
  openSheet('supp-sheet');
}

function openSuppItem(id = null) {
  const s = getSupps();
  const used = suppActive(s).map(x => x.c);
  suppSheet = { ...suppSheet, view: 'item', id, c: id ? suppById(s, id).c : [1, 2, 3, 4, 5, 6].find(c => !used.includes(c)) || used.length % 6 + 1 };
  haptic('light');
  renderSuppSheet();
}

function shiftSuppDay(n) {
  const to = shiftDate(suppSheet.date, n);
  if (to > localDateStr(new Date())) return;
  suppSheet.date = to;
  haptic('light');
  renderSuppSheet();
}

function renderSuppSheet() {
  const s = getSupps();
  const { view, date, id, c } = suppSheet;
  const title = document.getElementById('supp-title');
  const body = document.getElementById('supp-body');
  if (view === 'day') {
    const today = localDateStr(new Date());
    const day = suppShown(date, s);
    const at = new Date(bwDateMs(date));
    title.textContent = date === today ? 'Supplements today' : `Supplements, ${at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`;
    body.innerHTML = `
      <div class="supp-day-top">
        <button class="btn btn-ghost btn-square icon-btn" onclick="shiftSuppDay(-1)" aria-label="Day before">${icon('chevron', 2.4)}</button>
        ${suppFlower(day, 96)}
        <button class="btn btn-ghost btn-square icon-btn" onclick="shiftSuppDay(1)" ${date >= today ? 'disabled' : ''} aria-label="Day after">${icon('chevron', 2.4)}</button>
      </div>
      <div class="supp-day-words">${!day.logged ? 'Not logged' : day.all ? 'All taken' : day.taken.length ? `${day.taken.length} of ${day.of.length} taken` : 'None taken'}</div>
      ${suppLogHtml(date, s)}</div>
      <div class="sheet-actions">
        ${day.logged && !day.taken.length ? '' : `<button class="btn btn-ghost" onclick="tookNone('${date}')">Took none</button>`}
        ${day.logged ? `<button class="btn btn-ghost" onclick="setSuppDay('${date}', null, 'Day cleared')">Clear this day</button>` : ''}
        <button class="btn btn-secondary" onclick="closeSheet('supp-sheet')">Done</button>
      </div>`;
    return;
  }
  if (view === 'item') {
    const x = id ? suppById(s, id) : null;
    title.textContent = x ? x.name : 'Add a supplement';
    body.innerHTML = `
      <div class="form-grid">
        <label class="full">Name<input type="text" id="supp-name" maxlength="30" autocomplete="off" value="${x ? escapeHtml(x.name) : ''}" placeholder="e.g. Vitamin D"></label>
        <label class="full">What you take, from the label<input type="text" id="supp-dose" maxlength="30" autocomplete="off" value="${x ? escapeHtml(x.dose || '') : ''}" placeholder="Optional, e.g. 5 g"></label>
      </div>
      <div class="group-label">Colour</div>
      <div class="supp-swatches" role="group" aria-label="Colour">${SUPP_COLOURS.map((n, i) => `<button class="supp-${i + 1}" aria-pressed="${c === i + 1}" aria-label="${n}" onclick="pickSuppColour(${i + 1})"><i></i></button>`).join('')}</div>
      <div class="sheet-actions">
        <button class="btn btn-primary" onclick="saveSuppItem()">Save</button>
        ${x ? `<button class="btn btn-secondary" onclick="pauseSupp('${x.id}')">${x.off ? 'Take it again' : 'Pause it'}</button><button class="btn btn-error btn-soft" onclick="removeSupp('${x.id}')">Remove</button>` : ''}
        <button class="btn btn-ghost" onclick="openSuppList()">Back</button>
      </div>`;
    return;
  }
  title.textContent = 'Your supplements';
  const list = s.list.filter(x => !x.gone);
  const active = suppActive(s);
  const zinc = active.filter(x => /zinc|zma|multi|b.?complex/i.test(x.name));
  body.innerHTML = `
    <div class="supp-list">${list.map(x => `
      <div class="supp-item ${x.off ? 'off' : ''}">
        <button class="supp-item-main" onclick="openSuppItem('${x.id}')" aria-label="${escapeHtml(x.name)}${x.off ? ', paused' : ''}. Change">
          ${petalMark(x)}<span class="due-text"><b>${escapeHtml(x.name)}</b>${x.off || x.dose || suppHint(x.name) ? `<span>${x.off ? 'Paused' : escapeHtml([x.dose, suppHint(x.name)].filter(Boolean).join(' · '))}</span>` : ''}</span>
        </button>
        <button class="btn btn-ghost btn-square icon-btn" onclick="moveSupp('${x.id}')" ${x === list[0] ? 'disabled' : ''} aria-label="Move ${escapeHtml(x.name)} up">${icon('arrowUp', 2.2)}</button>
      </div>`).join('')}
    </div>
    <button class="btn tonal supp-all" onclick="openSuppItem()">${icon('plus', 2.6)}Add a supplement</button>
    ${active.length > SUPP_PETALS ? `<div class="section-meta">The flower shows the first ${SUPP_PETALS}. The others have their own button and row.</div>` : ''}
    ${zinc.length > 1 ? `<div class="section-meta"><b>Check the zinc on your labels:</b> ${escapeHtml(zinc.map(x => x.name).join(', '))} can each contain some. Adults' daily limit is 25 mg in the EU and 40 mg in the US, all together.</div>` : ''}
    <div class="section-meta">Missed a day? It costs almost nothing. Carry on as usual, never double up.</div>
    <div class="sheet-actions">
      <button class="btn btn-primary" onclick="closeSheet('supp-sheet')">Done</button>
      <button class="btn btn-ghost" onclick="hideSupps(true)">Turn supplements off</button>
    </div>`;
}

const petalMark = x => `<svg class="fl petal-mark" width="14" height="20" viewBox="12 1 16 17" aria-hidden="true"><path class="fl-petal on supp-${x.c}" d="${PETAL}"/></svg>`;

function pickSuppColour(c) {
  suppSheet.c = c;
  haptic('light');
  document.querySelectorAll('.supp-swatches button').forEach((b, i) => b.setAttribute('aria-pressed', String(i + 1 === c)));
}

function saveSuppItem() {
  const nameEl = document.getElementById('supp-name');
  const name = nameEl.value.trim().slice(0, 30);
  if (!name) return fieldError(nameEl, 'Give it a name.');
  const s = getSupps();
  const { id, c } = suppSheet;
  if (s.list.some(x => !x.gone && x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return fieldError(nameEl, 'That one is on your list already.');
  const dose = document.getElementById('supp-dose').value.trim().slice(0, 30);
  const x = id ? suppById(s, id) : { id: `s${Date.now()}` };
  Object.assign(x, { name, c });
  if (dose) x.dose = dose; else delete x.dose;
  if (!id) s.list.push(x);
  saveSupps(s);
  suppSheet.view = 'list';
  haptic('success');
  showToast(id ? `${name} updated` : `${name} added`, { actionLabel: 'Undo', onAction: undoLast });
  renderSuppSpots();
}

function pauseSupp(id) {
  const s = getSupps();
  const x = suppById(s, id);
  if (x.off) delete x.off; else x.off = true;
  saveSupps(s);
  suppSheet.view = 'list';
  haptic('success');
  showToast(x.off ? `${x.name} paused. Its days are kept` : `${x.name} is back on the list`, { actionLabel: 'Undo', onAction: undoLast });
  renderSuppSpots();
}

// Off the list, but the days it was taken stay in the calendar
function removeSupp(id) {
  const s = getSupps();
  const x = suppById(s, id);
  if (Object.values(s.days).some(d => d.of.includes(id))) x.gone = true;
  else s.list = s.list.filter(y => y !== x);
  saveSupps(s);
  if (suppFilter === id) suppFilter = null;
  suppSheet.view = 'list';
  haptic('success');
  showToast(`${x.name} removed. Past days are kept`, { actionLabel: 'Undo', onAction: undoLast });
  renderSuppSpots();
}

function moveSupp(id) {
  const s = getSupps();
  const shown = s.list.filter(x => !x.gone);
  const x = suppById(s, id);
  const above = shown[shown.indexOf(x) - 1];
  if (!above) return;
  const i = s.list.indexOf(above);
  s.list.splice(s.list.indexOf(x), 1);
  s.list.splice(i, 0, x);
  saveSupps(s);
  haptic('light');
  showToast(`${x.name} moved up`, { actionLabel: 'Undo', onAction: undoLast });
  renderSuppSpots();
}

function hideSupps(hide) {
  const s = getSupps();
  if (hide) s.hide = true; else delete s.hide;
  saveSupps(s);
  if (hide) { calMode = 'training'; closeSheet('supp-sheet'); }
  haptic('success');
  showToast(hide ? 'Supplements off. Settings turns them on again' : 'Supplements on', { actionLabel: 'Undo', onAction: undoLast });
  renderSuppSpots();
  if (currentView === 'settings') renderSettings();
}

/* ---- The calendar's second face ---- */
let calMode = 'training';
let suppFilter = null; // one supplement's id: its days only

function setCalMode(mode) {
  calMode = mode;
  suppFilter = null;
  haptic('light');
  renderCalendarAndHistory();
}

const suppMode = () => calMode === 'supps' && !getSupps().hide;

function calModeHtml() {
  if (getSupps().hide) return '';
  const btn = (m, label) => `<button aria-pressed="${calMode === m}" onclick="setCalMode('${m}')">${label}</button>`;
  return `<div class="home-seg cal-mode" role="group" aria-label="What the calendar shows">${btn('training', 'Training')}${btn('supps', 'Supplements')}</div>`;
}

const suppCalGlyph = (day, s) => { const x = suppFilter && suppById(s, suppFilter); return x ? suppPetal(x, day) : suppFlower(day); };

// Days of a week that were full (or had the one you picked); null when nothing was logged
function suppWeek(monday, s) {
  const start = localDateStr(monday);
  const days = Array.from({ length: 7 }, (_, i) => suppDay(shiftDate(start, i), s)).filter(d => d.logged);
  return days.length ? days.filter(d => (suppFilter ? d.taken.some(x => x.id === suppFilter) : d.all)).length : null;
}

/* The last 30 days of one supplement: { taken, days, blank, cells }. Counted from the first day you ever logged; days it
   was paused or not on the list yet don't count, and today only once it's logged */
function suppStats(x, s, now = localDateStr(new Date())) {
  const first = firstSuppDay(s);
  const cells = Array.from({ length: 30 }, (_, i) => {
    const date = shiftDate(now, i - 29);
    const day = suppDay(date, s);
    if (!first || date < first || (!day.logged && date === now)) return '';
    if (!day.logged) return 'blank';
    return !day.of.includes(x) ? '' : day.taken.includes(x) ? 'on' : 'no';
  });
  // Blank days before it was first on the list aren't its gaps
  const from = cells.findIndex(c => c === 'on' || c === 'no');
  cells.forEach((c, i) => { if (c === 'blank' && (from < 0 || i < from)) cells[i] = ''; });
  const n = k => cells.filter(c => c === k).length;
  return { taken: n('on'), blank: n('blank'), days: n('on') + n('no') + n('blank'), cells };
}

function suppKeyHtml(s) {
  const demo = suppActive(s).slice(0, SUPP_PETALS);
  const key = (html, text) => `<span class="key-item">${html}${text}</span>`;
  const some = demo.filter((_, i) => i % 2 === 0);
  const shown = suppFilter ? suppById(s, suppFilter) : null;
  const rows = suppActive(s);
  return `
    ${shown ? `<div class="supp-only">${petalMark(shown)}<span>Only <b>${escapeHtml(shown.name)}</b></span><button class="home-link" onclick="filterSupp('${shown.id}')">Show all</button></div>`
    : `<div class="key-row">${key(suppFlower({ logged: true, of: demo, taken: demo, all: true }, 24), 'All taken')}${key(suppFlower({ logged: true, of: demo, taken: some, all: false }, 24), 'Some')}${key(suppFlower({ logged: false }, 24), 'Not logged')}</div>`}
    <div class="supp-rows">
      <div class="supp-rows-head"><b>Last 30 days</b><button class="home-link" onclick="openSuppList()">Edit list</button></div>
      ${rows.map(x => { const t = suppStats(x, s); return `
      <button class="supp-row supp-${x.c}" aria-pressed="${suppFilter === x.id}" onclick="filterSupp('${x.id}')" aria-label="${escapeHtml(x.name)}: ${t.taken} of ${t.days} days${t.blank ? `, ${t.blank} not logged` : ''}. ${suppFilter === x.id ? 'Show all' : 'Show only this one in the calendar'}">
        <span class="supp-row-line">${petalMark(x)}<b>${escapeHtml(x.name)}</b><span>${t.days ? `${t.taken} of ${t.days} days${t.blank ? ` · ${t.blank} not logged` : ''}` : 'Not logged yet'}</span></span>
        <span class="supp-strip" aria-hidden="true">${t.cells.map(c => `<i class="${c}"></i>`).join('')}</span>
      </button>`; }).join('')}
    </div>`;
}

function filterSupp(id) {
  suppFilter = suppFilter === id ? null : id;
  haptic('light');
  renderCalendarAndHistory();
}

function suppTodayHtml(s) {
  const today = localDateStr(new Date());
  const day = suppShown(today, s);
  const left = day.of.filter(x => !day.taken.includes(x)).map(x => x.name);
  const line = day.all ? 'All taken.' : `To take: ${left.slice(0, 3).join(', ')}${left.length > 3 ? ` and ${left.length - 3} more` : ''}.`;
  return `
    <button class="diary-today" onclick="openSuppDay('${today}')" aria-label="Today: ${escapeHtml(line)} Open">
      ${suppFlower({ ...day, logged: true }, 44)}
      <span class="diary-today-text"><b>Today</b><span>${escapeHtml(line)}</span></span>
      ${icon('chevron', 2.4)}
    </button>`;
}

// In a day's sheet, beside food and sleep
function daySuppHtml(date) {
  const s = getSupps();
  if (s.hide || !firstSuppDay(s)) return '';
  const day = suppDay(date, s);
  return `
    <button class="day-block day-moved" onclick="openSuppDay('${date}')" aria-label="${escapeHtml(suppWords(day))}. Change">
      <span class="day-block-head"><b>Supplements</b><span class="day-act">${day.logged ? 'Change' : 'Add'}${icon('chevron', 2.4)}</span></span>
      <span class="day-block-meta">${!day.logged ? 'Not logged.' : day.all ? 'All taken' : day.taken.length ? escapeHtml(day.taken.map(x => x.name).join(', ')) : 'None taken'}</span>
    </button>`;
}

// From a backup: the list when none was set here, and days missing here
function restoreSupps(data) {
  if (!data || !Array.isArray(data.list) || !data.days || typeof data.days !== 'object') return false;
  const fresh = localStorage.getItem(SUPPS_KEY) === null;
  const s = getSupps();
  const clean = data.list.filter(x => x && typeof x.id === 'string' && /^s\d+$/.test(x.id) && typeof x.name === 'string' && x.name.trim())
    .map(x => ({ id: x.id, name: x.name.trim().slice(0, 30), c: x.c >= 1 && x.c <= 6 ? Math.round(x.c) : 1, ...(typeof x.dose === 'string' && x.dose ? { dose: x.dose.slice(0, 30) } : {}), ...(x.off ? { off: true } : {}), ...(x.gone ? { gone: true } : {}) }));
  if (fresh) { s.list = clean; if (data.hide) s.hide = true; }
  // The same number can be another supplement on this phone: matched by name, else added as removed so its days still show
  const map = {};
  clean.forEach(x => {
    const mine = s.list.find(y => y.name.toLowerCase() === x.name.toLowerCase());
    if (mine) { map[x.id] = mine.id; return; }
    const id = suppById(s, x.id) ? `s${Date.now()}${x.id.slice(1)}` : x.id;
    s.list.push({ ...x, id, gone: true });
    map[x.id] = id;
  });
  let added = 0;
  Object.entries(data.days).forEach(([d, e]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || s.days[d] || !e || !Array.isArray(e.t) || !Array.isArray(e.of)) return;
    const ids = l => l.map(id => map[id]).filter(Boolean);
    s.days[d] = { t: ids(e.t), of: ids(e.of) };
    added++;
  });
  if (!added && !(fresh && clean.length)) return false;
  saveSupps(s);
  return added > 0;
}
