/* Undo and redo for everything you change by tapping: sets, food, weight, tape, plans, saved workouts, Start.
   One recorder instead of an undo in every feature. Each tap opens a step; what the app then writes to its own data
   goes into it, and the step closes half a second later. So new features get undo for free, and what the app does by
   itself (a rest running out) is never mistaken for something you did.
   - ↶ at the top undoes the last step at once, with Redo in the message; an older one (10 minutes) asks first.
   - Last in, first out: taking back something older takes back what came after it, so the data always fits together.
   - Only the part of a value that changed is kept, up to UNDO_STEPS steps, so it survives closing the app.
   - Typing in a set that isn't ticked isn't a step (the field is right there), and neither are looks and settings. */
const UNDO_KEY = 'recomp_undo';
const UNDO_STEPS = 40;
const UNDO_CHARS = 400000;
const UNDO_CLOSE_MS = 500;
const UNDO_ASK_MS = 10 * 60e3;

// Your data. Everything else (looks, settings, tips, the rest timer) is left alone
const UNDO_DATA = {
  recomp_history: 'Saved workouts', recomp_food: 'Food', recomp_sleep: 'Sleep', recomp_activity: 'Steps', recomp_health_sync: 'Apple Health', recomp_home: 'Home training', recomp_supps: 'Supplements', recomp_bodyweight: 'Weight', recomp_measurements: 'Measurements', recomp_plan: 'Plan',
  recomp_profile: 'Profile', recomp_warmups: 'Warm-up', recomp_notes: 'Note', recomp_gear: 'Machine settings', recomp_care: 'Joint check',
  recomp_checkins: 'Check-in', recomp_ladder: 'Plan', recomp_light_week: 'Lighter week', recomp_cardio_draft: 'Cardio', recomp_clock: 'Workout'
};
const UNDO_DRAFT = /^((active_)?d\d+_|custom_ex_d\d+$|swap_d\d+_)/;
// Follow a real change around, but are never one themselves
const UNDO_PASSENGER = /_(meta|tickAt|rested|restOver|rest|pr|side|kind)$/;

const undoTracks = k => k in UNDO_DATA || UNDO_DRAFT.test(k);

let undoOpen = null;      // { t, keys: Map(key → value before), toast }
let undoTimer = null;
let undoBusy = false;     // our own writes while undoing

(() => {
  const real = { set: Storage.prototype.setItem, remove: Storage.prototype.removeItem, clear: Storage.prototype.clear };
  const note = k => { if (undoOpen && !undoBusy && undoTracks(k) && !undoOpen.keys.has(k)) undoOpen.keys.set(k, localStorage.getItem(k)); };
  Storage.prototype.setItem = function (k, v) { if (this === localStorage) note(String(k)); return real.set.call(this, k, v); };
  Storage.prototype.removeItem = function (k) { if (this === localStorage) note(String(k)); return real.remove.call(this, k); };
  // "Reset everything" takes the undo list with it
  Storage.prototype.clear = function () { if (this === localStorage) undoOpen = null; return real.clear.call(this); };
  const begin = e => {
    if (undoBusy) return;
    closeUndoStep();
    undoOpen = { t: Date.now(), keys: new Map(), toast: '', back: !!(e.target && e.target.closest && e.target.closest('#toast-action')) };
    undoTimer = setTimeout(closeUndoStep, UNDO_CLOSE_MS);
  };
  ['pointerdown', 'pointerup', 'click', 'change', 'keydown'].forEach(t => document.addEventListener(t, begin, true));
  // Leaving the app: keep the last step
  document.addEventListener('visibilitychange', () => { if (document.hidden) closeUndoStep(); });
})();

/* { done: [step], undone: [step] }; a step is { t, label, c: { key: change } } */
function undoList() {
  const u = readJSON(UNDO_KEY, null);
  return u && Array.isArray(u.done) && Array.isArray(u.undone) ? u : { done: [], undone: [] };
}

function saveUndo(u) {
  u.done = u.done.slice(-UNDO_STEPS);
  let text = JSON.stringify(u);
  while (text.length > UNDO_CHARS && (u.done.length || u.undone.length)) {
    if (u.done.length) u.done.shift();
    else u.undone.shift();
    text = JSON.stringify(u);
  }
  // Storage full: your data matters more than its undo list
  try { localStorage.setItem(UNDO_KEY, text); } catch (e) { localStorage.removeItem(UNDO_KEY); }
  showUndoState();
}

/* A change of one value: short ones as [before, after]; long ones as the middle that differs, between a shared start
   and end. n = the length after, to know it hasn't changed since */
function undoDiff(a, b) {
  if (a === null || b === null || a.length + b.length < 300) return [a, b];
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return { p, s, a: a.slice(p, a.length - s), b: b.slice(p, b.length - s) };
}

// The value with the change taken back (or made again), or undefined when it isn't what the change left behind
function undoApply(now, c, redo = false) {
  if (Array.isArray(c)) { const [from, to] = redo ? c : [c[1], c[0]]; return now === from ? to : undefined; }
  const [from, to] = redo ? [c.a, c.b] : [c.b, c.a];
  if (now === null || now.length !== c.p + from.length + c.s || now.substr(c.p, from.length) !== from) return undefined;
  return now.slice(0, c.p) + to + now.slice(c.p + from.length);
}

function closeUndoStep() {
  clearTimeout(undoTimer);
  const open = undoOpen;
  undoOpen = null;
  if (!open || !open.keys.size) return;
  const changes = [...open.keys].map(([k, before]) => ({ k, before, after: localStorage.getItem(k) })).filter(x => x.before !== x.after);
  const label = undoLabel(changes, open.toast);
  if (!label) return;
  const u = undoList();
  // The message's own Undo was tapped: that's this step taken back, not a new one. (Only then: putting something
  // back by hand is a change like any other, or the next Undo would take one too many)
  const top = u.done[u.done.length - 1];
  const real = changes.filter(x => !UNDO_PASSENGER.test(x.k) && x.k !== CLOCK_KEY);
  if (open.back && top && real.length && real.every(x => top.c[x.k] && undoApply(x.before, top.c[x.k]) === x.after)) {
    u.undone.push(u.done.pop());
    return saveUndo(u);
  }
  u.done.push({ t: open.t, label, c: Object.fromEntries(changes.map(x => [x.k, undoDiff(x.before, x.after)])) });
  u.undone = [];
  saveUndo(u);
}

// A change that comes later than its tap (a paste the phone asks about first): recorded as its own step
function undoStep(change) {
  closeUndoStep();
  undoOpen = { t: Date.now(), keys: new Map(), toast: '', back: false };
  change();
  closeUndoStep();
}

// The message shown with a change is its best name
function undoToast(message, type) {
  if (undoOpen && type !== 'error' && type !== 'pr' && !/^(Done|Plan updated|Good|Fine)\b/.test(message) && !undoOpen.toast) undoOpen.toast = String(message);
}

/* What a step is called, or '' when nothing in it is a change of yours */
function undoLabel(changes, toast) {
  const ticked = (d, e, s) => localStorage.getItem(setKey(d, e, s, 'done')) === 'true';
  const main = changes.filter(({ k, before, after }) => {
    if (UNDO_PASSENGER.test(k)) return false;
    if (k === CLOCK_KEY) return before === null || after === null;
    const typed = k.match(/^active_d(\d+)_e(\d+)_s(\d+)_(w|r|drops)$/);
    if (typed && !ticked(typed[1], typed[2], typed[3]) && !changes.some(x => x.k === setKey(typed[1], typed[2], typed[3], 'done') && x.before === 'true')) return false;
    if (/_s\d+_done$/.test(k)) return (before === 'true') !== (after === 'true');
    return true;
  });
  if (!main.length) return '';
  const has = k => main.find(x => x.k === k);
  const count = v => { try { return JSON.parse(v || '[]').length; } catch (e) { return 0; } };
  const hist = has(HISTORY_KEY);
  if (hist && count(hist.after) > count(hist.before)) return 'Workout saved';
  const nameOf = (d, e) => { const ex = getAllExercisesForDay(Number(d))[Number(e)]; return ex ? ex.name : 'an exercise'; };
  const sets = main.map(x => ({ x, m: x.k.match(/^active_d(\d+)_e(\d+)_s(\d+)_(done|w|r|drops)$/) })).filter(o => o.m);
  const tick = sets.filter(o => o.m[4] === 'done');
  if (tick.length === 1 && !toast) return `${nameOf(tick[0].m[1], tick[0].m[2])}: set ${tick[0].m[3]} ${tick[0].x.after === 'true' ? 'logged' : 'unticked'}`;
  if (toast) return toast.replace(/[.!]$/, '');
  if (tick.length > 1) return `${tick.length} sets cleared`;
  if (sets.length) return `${nameOf(sets[0].m[1], sets[0].m[2])}: set ${sets[0].m[3]} changed`;
  const other = main.map(x => ({ x, m: x.k.match(/^active_d(\d+)_e(\d+)_(wu\d+|closed|effort|pain|skip|ease)$/) })).find(o => o.m);
  if (other) {
    const { x, m } = other;
    const name = nameOf(m[1], m[2]);
    if (/^wu/.test(m[3])) return `${name}: warm-up ${Number(m[3].slice(2)) + 1} ${x.after === 'true' ? 'done' : 'unticked'}`;
    if (main.some(o => /_closed$/.test(o.k))) return `${name} ${main.find(o => /_closed$/.test(o.k)).after === 'true' ? 'marked done' : 'reopened'}`;
    return `${name}: ${m[3] === 'effort' ? 'effort' : m[3] === 'pain' ? 'joint check' : 'today\'s change'}`;
  }
  const clock = has(CLOCK_KEY);
  if (clock && main.length === 1) return clock.before === null ? 'Workout started' : 'Workout ended';
  const data = main.find(x => x.k in UNDO_DATA && x.k !== CLOCK_KEY);
  if (data) return `${UNDO_DATA[data.k]} changed`;
  return 'Change to today\'s workout';
}

/* Take one step back (or forward again). Returns the step, or null when the data has moved on since */
function applyUndoStep(step, redo) {
  const writes = [];
  for (const [k, c] of Object.entries(step.c)) {
    const now = localStorage.getItem(k);
    let to = undoApply(now, c, redo);
    if (to === undefined) {
      // The running workout's small values may have moved by themselves (a rest that ran out): back all the same.
      // The clock only matters when it was started or ended
      if (k === CLOCK_KEY && Array.isArray(c) && c[0] !== null && c[1] !== null) continue;
      if ((UNDO_DRAFT.test(k) || k === CLOCK_KEY) && Array.isArray(c)) to = redo ? c[1] : c[0];
      else return null;
    }
    writes.push([k, to]);
    // What a set's rest wrote by itself after the tick goes with the tick, and is over when it comes back
    const tick = k.match(/^(active_d\d+_e\d+_s\d+_)done$/);
    if (tick && !(`${tick[1]}restOver` in step.c)) writes.push([`${tick[1]}restOver`, to === 'true' ? 'true' : null]);
  }
  undoBusy = true;
  writes.forEach(([k, v]) => (v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)));
  undoBusy = false;
  return step;
}

function moveUndo(redo = false, steps = 1) {
  closeUndoStep();
  const u = undoList();
  const [from, to] = redo ? [u.undone, u.done] : [u.done, u.undone];
  const moved = [];
  for (let i = 0; i < steps && from.length; i++) {
    const step = from.pop();
    if (!applyUndoStep(step, redo)) {
      // Something else changed the same data: this step and the ones under it no longer fit
      from.length = 0;
      break;
    }
    to.push(step);
    moved.push(step);
  }
  saveUndo(u);
  if (moved.length) afterUndo(moved);
  return moved;
}

// Everything on screen is drawn from the data again; the screen shows the day the change was on
function afterUndo(moved) {
  loadActivePlan();
  const keys = moved.flatMap(s => Object.keys(s.c));
  const day = keys.map(k => k.match(/^active_d(\d+)_e\d+/)).filter(Boolean).map(m => Number(m[1])).pop();
  if (day !== undefined && day <= programData.length) currentDayIdx = day;
  if (currentDayIdx > programData.length) currentDayIdx = 0;
  Object.keys(upcomingChoice).forEach(k => delete upcomingChoice[k]);
  // A rest that belongs to a set no longer ticked ends without a trace
  if (restTimer && (!restTimer.owner || localStorage.getItem(setKey(restTimer.owner.d, restTimer.owner.e, restTimer.owner.s, 'done')) !== 'true')) {
    restTimer.owner = null;
    undoBusy = true;
    stopRestTimer();
    undoBusy = false;
  }
  updateHeader();
  initNav();
  renderWorkout();
  if (currentView !== 'workout') renderViewContent(currentView);
  if (openSheets.includes(document.getElementById('food-sheet'))) renderFoodSheet();
  renderSleepSpots();
  renderSuppSpots();
  if (openSheets.includes(document.getElementById('watch-sheet'))) renderHealthSheet();
  showUndoState();
}

const undoWhen = t => {
  const min = Math.round((Date.now() - t) / 60e3);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const time = new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return localDateStr(new Date(t)) === localDateStr(new Date()) ? time : `${new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}, ${time}`;
};

// ↶: the last thing you did. Something older asks first, so an absent-minded tap can't take back yesterday
async function undoLast() {
  closeUndoStep();
  const top = undoList().done.slice(-1)[0];
  if (!top) return showToast('Nothing to undo', { type: 'info' });
  if (Date.now() - top.t > UNDO_ASK_MS && !await confirmSheet('Undo this?', `${top.label} · ${undoWhen(top.t)}`, 'Undo')) return;
  const [step] = moveUndo();
  if (!step) {
    haptic('error');
    return showToast('That can\'t be undone any more', { type: 'error' });
  }
  haptic('success');
  showToast(`Undone: ${step.label}`, { type: 'info', actionLabel: 'Redo', onAction: redoLast });
}

function redoLast() {
  const [step] = moveUndo(true);
  if (!step) return showToast('Nothing to redo', { type: 'info' });
  haptic('success');
  showToast(`Back again: ${step.label}`);
}

/* The button: at the top of every tab and in the bar during a workout. Always there, dim when there's nothing */
function undoButtonHtml() {
  const top = undoList().done.slice(-1)[0];
  return `<button class="btn btn-ghost btn-square icon-btn undo-btn" onclick="undoLast()" ${top ? '' : 'disabled'} aria-label="${top ? `Undo: ${escapeHtml(top.label)}` : 'Nothing to undo'}">${icon('undo', 2.2)}</button>`;
}

function showUndoState() {
  const top = undoList().done.slice(-1)[0];
  document.querySelectorAll('.undo-btn').forEach(b => { b.disabled = !top; b.setAttribute('aria-label', top ? `Undo: ${top.label}` : 'Nothing to undo'); });
  if (openSheets.includes(document.getElementById('undo-sheet'))) renderUndoSheet();
}

/* Settings → Recent changes: go back to any point, or forward again */
function openUndoSheet() {
  closeUndoStep();
  renderUndoSheet();
  openSheet('undo-sheet');
}

function renderUndoSheet() {
  const { done, undone } = undoList();
  const row = (s, i, kind) => `
    <button class="undo-row ${kind}" onclick="${kind === 'gone' ? `redoTo(${i})` : `undoTo(${i})`}">
      <span class="due-text"><b>${escapeHtml(s.label)}</b><span>${kind === 'gone' ? 'Undone' : undoWhen(s.t)}</span></span>
      <span class="due-do">${kind === 'gone' ? 'Redo' : 'Undo'}</span>
    </button>`;
  document.getElementById('undo-body').innerHTML = done.length || undone.length
    ? undone.map((s, i) => row(s, undone.length - i, 'gone')).join('') + done.slice().reverse().map((s, i) => row(s, i + 1, 'done')).join('')
    : '<div class="empty-text undo-empty">Nothing yet. Sets, food, weigh-ins, plan changes and saved workouts show up here as you make them.</div>';
}

async function undoTo(n) {
  if (n > 1 && !await confirmSheet(`Undo ${n} changes?`, `This one and the ${n === 2 ? 'one' : n - 1} after it. You can redo them.`, `Undo ${n}`)) return;
  const moved = moveUndo(false, n);
  haptic(moved.length ? 'success' : 'error');
  showToast(moved.length ? `${moved.length === 1 ? 'Undone' : `${moved.length} changes undone`}` : 'That can\'t be undone any more', { type: moved.length ? 'info' : 'error' });
}

function redoTo(n) {
  const moved = moveUndo(true, n);
  haptic(moved.length ? 'success' : 'error');
  showToast(moved.length ? 'Back again' : 'That can\'t be redone any more', moved.length ? {} : { type: 'error' });
}

/* ---- Throwing a workout away ---- */
// Started by mistake, or just trying things: today's unsaved sets and the clock go. ↶ brings them back
async function discardWorkout() {
  const days = daysWithSetsToday();
  const custom = programData.length;
  if (!days.includes(custom) && getCustomExercises(custom).length) days.push(custom);
  const sets = setsTodayByDay().reduce((n, x) => n + x.n, 0);
  if (sets && !await confirmSheet('Throw this workout away?', `${sets} set${sets === 1 ? '' : 's'} won't be saved. Anything already in your History stays.`, 'Throw away', true)) return;
  closeSheet('finish-sheet');
  if (restTimer) { restTimer.owner = null; stopRestTimer(); }
  days.forEach(clearDayDraft);
  removeKeysMatching(/^active_d\d+_home$/);
  saveCardioDraft([]);
  saveClock(null);
  if (isCustomDay()) currentDayIdx = upNextDayIdx();
  openedDone.clear();
  updateHeader();
  initNav();
  renderWorkout();
  window.scrollTo(0, 0);
  haptic('success');
  showToast(sets ? 'Workout thrown away' : 'Workout cancelled', { actionLabel: 'Undo', onAction: undoLast });
}
