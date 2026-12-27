/* Workout logic: drafts, drop sets, warm-ups, rest choices, progression, saving to the log, weekly schedule. */

/* Unsaved workout ("draft") tracking: the workout is dated by when you started logging it */
function draftMetaKey(dayIdx) {
  return `active_d${dayIdx}_meta`;
}

// Each day's unsaved sets remember when they were started, so they're saved to that date
function touchDraft() {
  const now = Date.now();
  const meta = readJSON(draftMetaKey(currentDayIdx), null);
  const isStale = !meta || now - meta.lastEditAt > DRAFT_STALE_MS;
  localStorage.setItem(draftMetaKey(currentDayIdx), JSON.stringify(isStale ? { startedAt: now, lastEditAt: now } : { startedAt: meta.startedAt, lastEditAt: now }));
}

/* The workout clock: one for the whole app, started by Start (or the first ticked set) on any day and stopped by
   Finish. pausedMs is time already paused and pausedAt is set while paused; only the time in between counts.
   creditedMs is the part already added to today's saved workout (from an earlier Finish today). */
function clockActiveMs(clock, nowMs) {
  if (!clock) return 0;
  const paused = (clock.pausedMs || 0) + (clock.pausedAt ? Math.max(0, nowMs - clock.pausedAt) : 0);
  return Math.max(0, nowMs - clock.startedAt - paused);
}

// The running clock, or null (none, or left running for 12 hours: a new workout starts over)
function workoutClock(nowMs = Date.now()) {
  const clock = readJSON(CLOCK_KEY, null);
  return clock && typeof clock.startedAt === 'number' && nowMs - clock.lastEditAt <= DRAFT_STALE_MS ? clock : null;
}

function saveClock(clock) {
  if (clock) localStorage.setItem(CLOCK_KEY, JSON.stringify(clock));
  else localStorage.removeItem(CLOCK_KEY);
}

function resumedClock(clock, now) {
  if (!clock.pausedAt) return { ...clock, lastEditAt: now };
  const { pausedAt, ...rest } = clock;
  return { ...rest, pausedMs: (clock.pausedMs || 0) + Math.max(0, now - pausedAt), lastEditAt: now };
}

function startWorkout() {
  const now = Date.now();
  saveClock({ startedAt: now, lastEditAt: now });
  haptic('success');
  renderWorkout();
}

// Ticking a set starts the clock if it isn't running, and carries on a paused one
function clockOnSet() {
  const now = Date.now();
  const clock = workoutClock(now);
  saveClock(clock ? resumedClock(clock, now) : { startedAt: now, lastEditAt: now });
}

function pauseWorkout() {
  const clock = workoutClock();
  if (!clock || clock.pausedAt) return;
  const now = Date.now();
  saveClock({ ...clock, pausedAt: now, lastEditAt: now });
  haptic('light');
  renderWorkout();
}

function resumeWorkout() {
  const clock = workoutClock();
  if (!clock || !clock.pausedAt) return;
  saveClock(resumedClock(clock, Date.now()));
  haptic('light');
  renderWorkout();
}

function dayHasDraft(dayIdx) {
  if (getCustomExercises(dayIdx).length) return true;
  const regex = new RegExp(`^active_d${dayIdx}_e\\d+_s\\d+_(w|r|drops|done)$`);
  return Object.keys(localStorage).some(k => {
    if (!regex.test(k)) return false;
    const val = localStorage.getItem(k);
    if (k.endsWith('_drops')) return readJSON(k, []).some(d => d.w || d.r);
    if (k.endsWith('_done')) return val === 'true';
    return !!val;
  });
}

function clearDayDraft(dayIdx) {
  removeKeysMatching(new RegExp(`^(active_)?d${dayIdx}_e\\d+_`));
  localStorage.removeItem(draftMetaKey(dayIdx));
  localStorage.removeItem(`custom_ex_d${dayIdx}`);
  localStorage.removeItem(`active_d${dayIdx}_order`);
  localStorage.removeItem(quickKey(dayIdx));
  localStorage.removeItem(homeKey(dayIdx));
  if (isCustomDay(dayIdx)) localStorage.removeItem(freeKindKey());
  // Next time the day opens on its first exercise, not the one last tapped
  delete focusChoice[dayIdx];
  Object.keys(upcomingChoice).forEach(k => { if (k.startsWith(`${dayIdx}:`)) delete upcomingChoice[k]; });
}

async function discardDraft() {
  const dayIdx = currentDayIdx;
  if (!await confirmSheet('Clear unsaved sets?',
    `All unsaved sets, drop sets and extra exercises for ${dayAt(dayIdx).day === 'Custom' ? 'your free workout' : dayAt(dayIdx).day} will be removed. Saved workouts are not affected.`,
    'Clear Sets', true)) return;
  clearDayDraft(dayIdx);
  initNav();
  renderWorkout();
  showToast('Unsaved sets cleared');
}

/* Drop sets: extra lighter rows attached to a set, stored as [{ w, r }] */
function dropsKey(dayIdx, exIdx, setNum) {
  return `active_d${dayIdx}_e${exIdx}_s${setNum}_drops`;
}

function getDrops(dayIdx, exIdx, setNum) {
  const drops = readJSON(dropsKey(dayIdx, exIdx, setNum), []);
  return Array.isArray(drops) ? drops : [];
}

function saveDrops(exIdx, setNum, drops) {
  localStorage.setItem(dropsKey(currentDayIdx, exIdx, setNum), JSON.stringify(drops));
}

/* Drop sets, the way a trainer runs them: part of the set they follow, done straight after it, before resting.
   "+ Drop set" is under every ticked set, always the same (one way everywhere): you do the drop in the gym and log it
   when you can, so it can be logged later too. A drop is lighter than the set (about 20% off, then 15% for the
   next), logged in a focused sheet. While the set's rest is still to come or running, it starts again after the
   drop (the rest comes after the whole set); once that rest is over, the rest you took stays as recorded. Up to 3.
   On an exercise marked done, it asks to reopen it first. (Until 2026.12.01 it showed only while the set's rest
   ran, so it vanished as soon as the rest ended and read as removed.) */
const MAX_DROPS = 3;
let dropFor = null; // { exIdx, setNum }

function setWeight(exIdx, setNum) {
  return parseFloat(localStorage.getItem(setKey(currentDayIdx, exIdx, setNum, 'w'))) || 0;
}

// Can this set take a drop? Ticked and fewer than 3 drops (a done exercise asks to reopen first)
function canDrop(exIdx, setNum) {
  return localStorage.getItem(setKey(currentDayIdx, exIdx, setNum, 'done')) === 'true'
    && getDrops(currentDayIdx, exIdx, setNum).filter(d => Number(d.r) > 0).length < MAX_DROPS;
}

function dropRestOver(exIdx, setNum) {
  return localStorage.getItem(setKey(currentDayIdx, exIdx, setNum, 'restOver')) === 'true';
}

// The suggested drop: about 20% off the set (15% off the drop before), to 2.5 kg, same reps
function dropSuggestion(exIdx, setNum) {
  const drops = getDrops(currentDayIdx, exIdx, setNum).filter(d => Number(d.r) > 0);
  const prev = drops.length ? drops[drops.length - 1] : { w: setWeight(exIdx, setNum), r: localStorage.getItem(setKey(currentDayIdx, exIdx, setNum, 'r')) };
  const from = Number(prev.w) || 0;
  // In steps this machine has; one step down when the round number wouldn't be lighter
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  // At home: the next dumbbell down that you own
  if (ex.home && ex.own.length && from > 0) return { w: homeStepTo(ex.own, from, -1) || from, r: Number(prev.r) || 8, n: drops.length + 1 };
  const step = stepFor(ex);
  const w = from > 0 ? Math.max(0, Math.round(from * (drops.length ? 0.85 : 0.8) / step) * step) : 0;
  return { w: w < from ? w : Math.max(0, from - step), r: Number(prev.r) || 8, n: drops.length + 1 };
}

async function addDrop(exIdx, setNum) {
  if (!canDrop(exIdx, setNum)) {
    haptic('error');
    showToast(localStorage.getItem(setKey(currentDayIdx, exIdx, setNum, 'done')) === 'true' ? `${setName(exIdx, setNum)} has ${MAX_DROPS} drops already, the most.` : `Tick set ${setNum} first: a drop set comes straight after it.`, { type: 'error', duration: 3000 });
    return;
  }
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  // Marked done: your call to reopen it
  if (isClosed(currentDayIdx, exIdx)) {
    if (!await confirmSheet('Add a drop set?', `${ex.name} is marked done. Adding a drop to set ${setNum} reopens it.`, 'Reopen and add drop')) return;
    localStorage.removeItem(closedKey(currentDayIdx, exIdx));
    focusExercise(exIdx);
  }
  const sug = dropSuggestion(exIdx, setNum);
  dropFor = { exIdx, setNum };
  document.getElementById('drop-title').textContent = `Drop ${sug.n} · ${setName(exIdx, setNum)}`;
  document.getElementById('drop-sub').textContent = `${ex.name} · from ${sug.n === 1 ? `${fmtNum(setWeight(exIdx, setNum))} kg` : 'your last drop'}`;
  document.getElementById('drop-w').value = sug.w > 0 ? String(sug.w) : '';
  document.getElementById('drop-r').value = '';
  document.getElementById('drop-r').placeholder = String(sug.r);
  document.getElementById('drop-coach').textContent = dropRestOver(exIdx, setNum)
    ? `Logging the drop you did straight after set ${setNum}. The rest you took after it stays as recorded.`
    : 'Straight on, no rest. Strip the weight and go close to failure; the rest timer starts again after.';
  haptic('light');
  openSheet('drop-sheet');
}

function logDrop() {
  if (!dropFor) return;
  const { exIdx, setNum } = dropFor;
  const wText = document.getElementById('drop-w').value.trim().replace(',', '.');
  const rText = document.getElementById('drop-r').value.trim() || document.getElementById('drop-r').placeholder;
  const w = wText === '' ? 0 : parseFloat(wText);
  const r = parseInt(rText, 10);
  const fail = message => { haptic('error'); showToast(message, { type: 'error' }); };
  if (!(r >= 1 && r <= 100)) return fail('Reps for the drop: 1 to 100');
  if (!(w >= 0)) return fail('Weight can\'t be negative');
  const drops = getDrops(currentDayIdx, exIdx, setNum).filter(d => Number(d.r) > 0);
  const from = drops.length ? Number(drops[drops.length - 1].w) || 0 : setWeight(exIdx, setNum);
  if (from > 0 && w >= from) return fail(`A drop is lighter than ${drops.length ? 'the drop before' : 'the set'} (${fmtNum(from)} kg)`);
  drops.push({ w: wText === '' ? '' : String(w), r: String(r) });
  saveDrops(exIdx, setNum, drops);
  touchDraft();
  closeSheet('drop-sheet');
  dropFor = null;
  haptic('success');
  // The rest is after the whole set: it starts again now, unless it's already been taken (then it stays as recorded)
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  const restAgain = !dropRestOver(exIdx, setNum);
  if (restAgain) {
    if (restIsLive(currentDayIdx, exIdx, setNum)) restTimer.owner = null;
    if (pref('autoRest')) startRestTimer(getSetRest(currentDayIdx, exIdx, setNum, ex), nextSetLabel(exIdx, setNum), { d: currentDayIdx, e: exIdx, s: setNum });
  }
  anchorOn(`block_d${currentDayIdx}_e${exIdx}_s${setNum}`, `ex-card-${exIdx}`);
  renderWorkout();
  showToast(`Drop ${drops.length} logged: ${w > 0 ? `${fmtNum(w)} kg` : 'BW'} × ${r}.${restAgain ? ' Rest starts again.' : ''}`);
}

function removeDrop(exIdx, setNum, dropIdx) {
  const drops = getDrops(currentDayIdx, exIdx, setNum);
  drops.splice(dropIdx, 1);
  if (drops.length) saveDrops(exIdx, setNum, drops);
  else localStorage.removeItem(dropsKey(currentDayIdx, exIdx, setNum));
  renderWorkout();
}

function saveDropVal(exIdx, setNum, dropIdx, field, value) {
  const drops = getDrops(currentDayIdx, exIdx, setNum);
  if (!drops[dropIdx]) return;
  drops[dropIdx][field] = value;
  saveDrops(exIdx, setNum, drops);
  touchDraft();
  refreshDraftIndicators();
}

// Total kg moved in a set, including its drop sets
function setVolume(set) {
  return set.weight * set.reps + (set.drops || []).reduce((sum, d) => sum + d.weight * d.reps, 0);
}

function fmtSetLine(set) {
  return `${set.side ? `${sideName(set.side)} ` : ''}${fmtKg(set.weight)} kg × ${set.reps}`;
}

/* Warm-up sets: a short ramp to the working weight before the working sets. They are ticked off, not
   logged: they never count toward history, volume or PRs. */
const WARMUP_RAMPS = {
  1: [{ pct: 0.5, reps: 8 }],
  2: [{ pct: 0.5, reps: 8 }, { pct: 0.75, reps: 4 }],
  3: [{ pct: 0.4, reps: 8 }, { pct: 0.6, reps: 5 }, { pct: 0.8, reps: 2 }]
};

const COMPOUND_RE = /press|squat|deadlift|\bRDL|row|pull-?down|pull-?up|chin-?up|dip|lunge|leg press|hip thrust/i;

// Plans without warm-up counts (older or imported ones): 2 before the day's first exercise,
// 1 before a later compound lift, none for isolation work.
function defaultWarmup(ex, exIdx) {
  if (exIdx === 0) return 2;
  return COMPOUND_RE.test(ex.name) ? 1 : 0;
}

function warmupCount(ex, exIdx) {
  const n = parseInt(ex.warmup, 10);
  return Math.min(3, Number.isNaN(n) ? defaultWarmup(ex, exIdx) : Math.max(0, n));
}

function warmupKey(dayIdx, exIdx, i) {
  return `active_d${dayIdx}_e${exIdx}_wu${i}`;
}

// The working weight the ramp builds to: what's typed in set 1, else the suggestion, else the plan's target.
function workingWeight(ex, exIdx, suggestion) {
  const typed = parseFloat(localStorage.getItem(setKey(currentDayIdx, exIdx, 1, 'w')));
  if (typed > 0) return typed;
  if (suggestion && suggestion.w > 0) return suggestion.w;
  if (/\bBW\b|bodyweight/i.test(ex.weightTarget)) return 0;
  // Only a target with a weight in it counts ("40–55 kg", "12.5 kg DBs"), not "2 reps in reserve"
  const m = String(ex.weightTarget).match(/(\d+(?:\.\d+)?)\s*(?:[–-]\s*\d+(?:\.\d+)?\s*)?kg/i);
  return m ? parseFloat(m[1]) : 0;
}

// A warm-up set you set yourself: a weight (or none, for a light set) and reps
function ownWarmupSet(w) {
  return w.kg > 0 ? { label: `${fmtNum(w.kg)} kg × ${w.reps}`, kg: w.kg, reps: w.reps } : { label: `Light × ${w.reps}`, reps: w.reps };
}

function warmupSets(ex, exIdx, suggestion) {
  const own = customWarmup(ex.name);
  if (own) return own.map(ownWarmupSet);
  const n = warmupCount(ex, exIdx);
  if (!n) return [];
  const work = workingWeight(ex, exIdx, suggestion);
  const barbell = /barbell|\bbar\b|bench press|squat|deadlift|\bRDL/i.test(`${ex.name} ${ex.weightTarget}`) && !/\bDBs?\b/.test(ex.name);
  const dumbbell = /\bDBs?\b/.test(`${ex.name} ${ex.weightTarget}`);
  return WARMUP_RAMPS[n].map(({ pct, reps }) => {
    // No number to work from (machines "Moderate", bodyweight): name the effort instead
    if (!work) return { label: `${pct < 0.55 ? 'Light' : pct < 0.7 ? 'Moderate' : 'Heavier'} × ${reps}`, reps };
    let kg = work * pct;
    kg = dumbbell ? Math.max(1, Math.round(kg)) : barbell ? Math.max(20, Math.round(kg / 2.5) * 2.5) : toStep(kg, ex);
    // Too close to the working weight to be a warm-up (e.g. a 20 kg curl): just go light
    if (kg >= work * 0.85) return { label: `Light × ${reps}`, reps };
    if (barbell && kg <= 20) return { label: `Bar × ${reps}`, kg: 20, reps };
    return { label: `${fmtNum(kg)} kg × ${reps}`, kg, reps };
  });
}

// Typed into a warm-up row and ticked: that's this exercise's warm-up from now on (like the Edit sheet)
function keepTypedWarmup(exIdx, i) {
  const wKey = `${warmupKey(currentDayIdx, exIdx, i)}_w`;
  const rKey = `${warmupKey(currentDayIdx, exIdx, i)}_r`;
  const wText = (localStorage.getItem(wKey) || '').trim().replace(',', '.');
  const rText = (localStorage.getItem(rKey) || '').trim();
  localStorage.removeItem(wKey);
  localStorage.removeItem(rKey);
  if (!wText && !rText) return;
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  const suggestion = suggestFor(ex, getLastPerformance(ex.name, getHistory()), exIdx, 1);
  const list = warmupSets(ex, exIdx, suggestion).map(w => (w.kg > 0 ? { kg: w.kg, reps: w.reps } : { reps: w.reps }));
  if (!list[i]) return;
  const kg = wText ? parseFloat(wText) : list[i].kg || 0;
  const reps = rText ? parseInt(rText, 10) : list[i].reps;
  if (!(reps >= 1 && reps <= 50) || !(kg >= 0 && kg <= 1000)) return;
  if (kg === (list[i].kg || 0) && reps === list[i].reps) return;
  list[i] = kg > 0 ? { kg: Math.round(kg * 100) / 100, reps } : { reps };
  saveWarmup(ex.name, list);
  showToast(`Warm-up ${i + 1} is now ${kg > 0 ? `${fmtNum(kg)} kg` : 'light'} × ${reps}, next time too`);
}

// Tick a warm-up set; the next one (or set 1) is suggested after a short rest.
function toggleWarmup(exIdx, i, switchOk = false) {
  const key = warmupKey(currentDayIdx, exIdx, i);
  const done = localStorage.getItem(key) === 'true';
  if (!done && !switchOk && needsSwitchAsk(exIdx)) return askSwitch(exIdx, () => toggleWarmup(exIdx, i, true));
  if (done) localStorage.removeItem(key);
  else {
    localStorage.setItem(key, 'true');
    keepTypedWarmup(exIdx, i);
    noteTick(exIdx);
  }
  touchDraft();
  haptic(done ? 'light' : 'success');
  anchorOn(`wu_d${currentDayIdx}_e${exIdx}_${i}`, `ex-card-${exIdx}`);
  renderWorkout();
  if (done) return;
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  const suggestion = suggestFor(ex, getLastPerformance(ex.name, getHistory()), exIdx, 1);
  const ramp = warmupSets(ex, exIdx, suggestion);
  const nextIdx = ramp.findIndex((_, j) => j > i && localStorage.getItem(warmupKey(currentDayIdx, exIdx, j)) !== 'true');
  if (pref('autoRest')) startRestTimer(60, nextIdx !== -1 ? `Next: warm-up ${nextIdx + 1} · ${ramp[nextIdx].label}` : nextSetLabel(exIdx, 0));
}

/* The exercise you're logging now: the one you ticked last (a set or a warm-up), while it isn't called done or
   skipped; its superset partner counts as the same. Shown in the accent colour ("Now"), the others greyed. Ticking
   on a different one asks first: a slip, or a real switch? The time of the last tick is kept per exercise
   (active_d{n}_e{i}_tickAt), so it moves and clears with the exercise's other keys. */
const tickAtKey = (d, i) => `active_d${d}_e${i}_tickAt`;

function noteTick(exIdx) {
  localStorage.setItem(tickAtKey(currentDayIdx, exIdx), String(Date.now()));
}

function exerciseTicks(dayIdx, exIdx, ex) {
  const count = getSetCount(dayIdx, exIdx, ex.sets);
  let sets = 0;
  for (let s = 1; s <= count; s++) if (localStorage.getItem(setKey(dayIdx, exIdx, s, 'done')) === 'true') sets++;
  let warm = 0;
  for (let i = 0; i < 5; i++) if (localStorage.getItem(warmupKey(dayIdx, exIdx, i)) === 'true') warm++;
  return { sets, warm, count };
}

function loggingNow(dayIdx = currentDayIdx) {
  const exs = getAllExercisesForDay(dayIdx);
  let cur = null;
  let at = 0;
  exs.forEach((ex, i) => {
    const t = Number(localStorage.getItem(tickAtKey(dayIdx, i))) || 0;
    if (t > at) { cur = i; at = t; }
  });
  if (cur === null || isSkipped(dayIdx, cur)) return null;
  const t = exerciseTicks(dayIdx, cur, exs[cur]);
  if (!t.sets && !t.warm) return null;
  if (t.sets === t.count && isClosed(dayIdx, cur)) return null;
  return cur;
}

// The exercise you're on and its superset partner
function loggingNowSet(dayIdx = currentDayIdx) {
  const cur = loggingNow(dayIdx);
  if (cur === null) return new Set();
  const pair = supersetPartner(dayIdx, cur);
  return new Set(pair ? [cur, pair.partner] : [cur]);
}

// Ticking on exIdx while another exercise is the one you're on: true if it needs asking
function needsSwitchAsk(exIdx) {
  const now = loggingNowSet();
  return now.size > 0 && !now.has(exIdx);
}

// "Switch from Bench Press?": log here (and, if every set there is ticked, optionally call it done), or go back
async function askSwitch(exIdx, logHere) {
  const exs = getAllExercisesForDay(currentDayIdx);
  const cur = loggingNow();
  const from = exs[cur];
  const to = exs[exIdx];
  const t = exerciseTicks(currentDayIdx, cur, from);
  const allTicked = t.sets === t.count;
  haptic('light');
  const choice = await actionSheet(allTicked ? `Finished ${from.name}?` : `Switch from ${from.name}?`,
    allTicked
      ? `Every set of ${from.name} is ticked, but it isn't marked done. Log this on ${to.name}?`
      : `You're logging ${from.name} (${t.sets} of ${t.count} sets). Log this on ${to.name} instead?`, [
      ...(allTicked ? [{ label: `Mark ${from.name} done, log here`, value: 'done' }] : []),
      { label: allTicked ? `Log here, keep ${from.name} open` : `Yes, log on ${to.name}`, value: 'log' },
      { label: `Back to ${from.name}`, value: 'back' }
    ]);
  if (choice === 'done') {
    localStorage.setItem(closedKey(currentDayIdx, cur), 'true');
    showToast(`${from.name} marked done. Tap its Done row to rate how hard it was.`);
  }
  if (choice === 'done' || choice === 'log') return logHere();
  if (choice === 'back') focusExercise(cur);
}

// The swap choice is remembered (equipment rarely changes); entered values stay in place.
function toggleSwap(exIdx) {
  const key = swapKey(currentDayIdx, exIdx);
  if (localStorage.getItem(key) === 'true') localStorage.removeItem(key);
  else localStorage.setItem(key, 'true');
  // A different exercise has different records
  refreshPrs(currentDayIdx, exIdx);
  haptic('light');
  renderWorkout();
}

function setKey(dayIdx, exIdx, setNum, field) {
  return `active_d${dayIdx}_e${exIdx}_s${setNum}_${field}`;
}

/* Rest is a chosen setting, not a stopwatch: one value per exercise, which any set can override.
   Cutting it while keeping weight and reps is a form of progressive overload. */
function exRestKey(dayIdx, exIdx) {
  return `active_d${dayIdx}_e${exIdx}_rest`;
}

function getExerciseRest(dayIdx, exIdx, ex) {
  const v = parseInt(localStorage.getItem(exRestKey(dayIdx, exIdx)), 10);
  return v > 0 ? v : ex.rest;
}

function getSetRest(dayIdx, exIdx, setNum, ex) {
  const v = parseInt(localStorage.getItem(setKey(dayIdx, exIdx, setNum, 'rest')), 10);
  if (v > 0) return v;
  const rest = getExerciseRest(dayIdx, exIdx, ex);
  // One side at a time: a breather before the other side, the full rest after both
  return sidePairNext(dayIdx, exIdx, setNum, ex) ? Math.min(SIDE_REST, rest) : rest;
}

function fmtClock(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// 0:30 to 5:00 in 15-second steps
const REST_CHOICES = Array.from({ length: 19 }, (_, i) => 30 + i * 15);

function roundRest(sec) {
  return Math.round(sec / 15) * 15;
}

// Average rest chosen across a list of saved sets (sets from before rest was logged are skipped)
function avgRest(sets) {
  // (the breather between the two sides isn't a rest between sets)
  const full = (sets || []).filter(x => !(x.side && Number(x.restSec) <= SIDE_REST));
  const rests = full.map(x => Number(x.restSec)).filter(v => v > 0);
  return rests.length ? Math.round(rests.reduce((a, b) => a + b, 0) / rests.length) : 0;
}

function restDelta(sec, ref) {
  const d = sec - ref;
  return d === 0 ? '' : `${d < 0 ? '−' : '+'}${fmtClock(Math.abs(d))}`;
}

function restChoices(ex, current, lastRest, extra = []) {
  const values = [...new Set([...REST_CHOICES, current, ex.rest, lastRest, ...extra].filter(v => v > 0))].sort((a, b) => a - b);
  return values.map(sec => ({
    label: fmtClock(sec),
    value: sec,
    selected: sec === current,
    tag: sec === ex.rest && sec === lastRest ? 'Plan·Last' : sec === ex.rest ? 'Plan' : sec === lastRest ? 'Last' : ''
  }));
}

async function pickRest(exIdx) {
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  const current = getExerciseRest(currentDayIdx, exIdx, ex);
  const last = getLastPerformance(ex.name, getHistory());
  const lastRest = last ? roundRest(avgRest(last.sets)) : 0;
  const choice = await actionSheet('Rest between sets', `${ex.name} · applies to every set`,
    restChoices(ex, current, lastRest), { grid: true });
  if (!choice) return;
  localStorage.setItem(exRestKey(currentDayIdx, exIdx), String(choice));
  const count = getSetCount(currentDayIdx, exIdx, ex.sets);
  for (let s = 1; s <= count; s++) {
    const over = localStorage.getItem(setKey(currentDayIdx, exIdx, s, 'restOver')) === 'true';
    if (!over && !restIsLive(currentDayIdx, exIdx, s)) localStorage.removeItem(setKey(currentDayIdx, exIdx, s, 'rest'));
  }
  haptic('light');
  renderWorkout();
}

async function pickSetRest(exIdx, setNum) {
  if (localStorage.getItem(setKey(currentDayIdx, exIdx, setNum, 'restOver')) === 'true') return restTakenInfo(exIdx, setNum);
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  const current = getSetRest(currentDayIdx, exIdx, setNum, ex);
  const lastSet = lastFor(ex, getLastPerformance(ex.name, getHistory()), exIdx, setNum);
  const lastRest = lastSet && lastSet.restSec > 0 ? Number(lastSet.restSec) : 0;
  const live = restIsLive(currentDayIdx, exIdx, setNum);
  const choice = await actionSheet(`Rest after ${setName(exIdx, setNum).toLowerCase()}`, live ? `${ex.name} · running now: the timer changes too` : ex.name, restChoices(ex, live ? restLengthSec() : current, lastRest), { grid: true });
  if (!choice) return;
  if (live && restIsLive(currentDayIdx, exIdx, setNum)) setRestLength(choice);
  else setSetRest(exIdx, setNum, choice);
}

// − / + on the rest stepper under a set: 15 s at a time
let restBump = null;

function nudgeSetRest(exIdx, setNum, delta) {
  if (restIsLive(currentDayIdx, exIdx, setNum)) {
    restBump = `${exIdx}:${setNum}`;
    adjustRestTimer(delta);
    restBump = null;
    return;
  }
  if (localStorage.getItem(setKey(currentDayIdx, exIdx, setNum, 'restOver')) === 'true') return restTakenInfo(exIdx, setNum);
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  const next = Math.min(600, Math.max(15, getSetRest(currentDayIdx, exIdx, setNum, ex) + delta));
  restBump = `${exIdx}:${setNum}`;
  setSetRest(exIdx, setNum, next);
  restBump = null;
}

function setSetRest(exIdx, setNum, choice) {
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  const key = f => setKey(currentDayIdx, exIdx, setNum, f);
  if (choice === getExerciseRest(currentDayIdx, exIdx, ex)) localStorage.removeItem(key('rest'));
  else localStorage.setItem(key('rest'), String(choice));
  // The next set's rest record depends on this rest
  refreshPrs(currentDayIdx, exIdx);
  touchDraft();
  haptic('light');
  renderWorkout();
}

/* Double progression: once the top of the rep range is hit, add load (or slow the tempo when the DB is maxed). */
function repRange(ex) {
  const m = String(ex.repTarget).match(/(\d+)\s*[–-]\s*(\d+)/);
  return m ? [parseInt(m[1], 10), parseInt(m[2], 10)] : null;
}

function isDumbbellExercise(ex) {
  return /\bDBs?\b/.test(ex.name) || /\bDBs?\b/.test(ex.weightTarget);
}

function lastSetFor(last, setNum) {
  const set = last ? (last.sets.find(x => x.set === setNum) || last.sets[setNum - 1] || null) : null;
  // all: the whole exercise that day, so a step up can wait until every set is there
  return set ? { ...set, ...(last.effort ? { effort: last.effort } : {}), all: last.sets } : set;
}

// What to aim for in a set, based on the same set last time. Used for the placeholders and
// as the values a set takes when ✓ is tapped with empty fields.
function suggestSet(ex, lastSet, side = null) {
  if (ex.home) return homeSuggest(ex, lastSet);
  // Never done (or a set you didn't do last time): a starting weight worked out from your other lifts
  if (!lastSet) {
    const rec = recommendSet(ex, side);
    return rec ? { w: rec.w, r: rec.r, rec } : null;
  }
  const range = repRange(ex);
  const gear = gearFor(ex);
  // The next weight up, in this machine's own steps (help goes down instead)
  const up = gear.assist ? Math.max(0, lastSet.weight - stepFor(ex)) : lastSet.weight + stepFor(ex);
  const canStep = gear.step || !isDumbbellExercise(ex) ? lastSet.weight > 0 || gear.tare > 0 : false;
  if (range && canStep && lastSet.reps >= range[1]) {
    // Other sets at this weight still short of the top: bring them up first, then the whole exercise moves together
    const short = (lastSet.all || []).some(s => Number(s.weight) === Number(lastSet.weight) && Number(s.reps) < range[0]);
    if (!short) {
      // A big jump for a small weight (5 kg on 15 kg) would drop you far below the rep range: earn it with more reps
      const after = gear.assist || !(lastSet.weight > 0) || gear.tare ? range[0] : Math.floor((lastSet.weight * (1 + lastSet.reps / 30) / up - 1) * 30 + 1e-6);
      if (after < range[0] - 3 && lastSet.reps < range[1] + 5) return { w: lastSet.weight, r: lastSet.reps + 1, why: `the next step is ${fmtKg(up)} kg, a big jump: a few more reps first` };
      return { w: up, r: range[0] };
    }
  }
  // Two or more reps under the range: too heavy to build on. Down to what gives the low end of it, then up again
  // (later sets dropping off after a good first one is normal tiredness: the weight stays)
  const reached = range && (lastSet.all || []).some(s => Number(s.weight) === Number(lastSet.weight) && Number(s.reps) >= range[0]);
  if (range && !reached && lastSet.weight > 0 && canStep && lastSet.reps > 0 && lastSet.reps <= range[0] - 2) {
    const step = stepFor(ex);
    if (gear.assist) return { w: lastSet.weight + step, r: range[0], why: 'under the reps last time' };
    const w = Math.max(step, Math.round(lastSet.weight * (1 + lastSet.reps / 30) / (1 + (range[0] + 1) / 30) / step) * step);
    // On big steps the round number can land where it was: one step down, if that still keeps the reps in the range
    const lower = lastSet.weight - step;
    const there = lower > 0 ? Math.floor((lastSet.weight * (1 + lastSet.reps / 30) / lower - 1) * 30) - 1 : 0;
    if (w >= lastSet.weight && there >= range[0] && there <= range[1] + 1) return { w: lower, r: Math.min(there, range[1]), why: 'under the reps last time: lighter, then build' };
    if (w < lastSet.weight) return { w, r: range[0], why: 'under the reps last time: lighter, then build' };
  }
  // It felt easy last time (4+ reps left): the weight was too light, so a step up at the same reps
  if (lastSet.effort && lastSet.effort <= 6 && canStep) {
    return { w: up, r: lastSet.reps, why: 'felt easy last time' };
  }
  return { w: lastSet.weight, r: lastSet.reps };
}

// At the top of the rep range: add load, or keep it and cut 15 s of rest
function progressionTip(ex, lastSet, lastRest, next = suggestSet(ex, lastSet)) {
  const range = repRange(ex);
  if (next && /^(held|lighter)/.test(next.why || '')) return '';
  if (ex.home) return next && lastSet && next.w > lastSet.weight ? `Try ${fmtKg(next.w)} kg` : next && next.harder ? 'Harder version or slower' : '';
  if (!range || !lastSet || !(lastSet.weight > 0 || gearFor(ex).tare) || lastSet.reps < range[1]) return '';
  const cut = lastRest - 15 >= 30 ? ` or cut rest to ${fmtClock(roundRest(lastRest) - 15)}` : '';
  if (isDumbbellExercise(ex) && !gearFor(ex).step) return `Go heavier, slower${cut}`;
  return next.w !== lastSet.weight ? `Try ${fmtKg(next.w)} kg${cut}` : `Try ${next.r} reps${cut}`;
}

/* Day tabs: short names, done-this-week ticks and the next day in the rotation */
function shortDayTitle(title) {
  const t = String(title).replace(/\bfocus\b/i, '').split(/\s*[&,–—+/]\s*|\s+-\s+/)[0].trim();
  return t.length > 16 ? `${t.slice(0, 15)}…` : t;
}

/* One workout per date. Everything saved on a date goes into that date's session, whichever day tab it
   came from; each exercise remembers its plan day, and the session is named after those days. */
function dayNumber(label) {
  const m = String(label).match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 99;
}

function sessionDayLabels(s) {
  return s.days && s.days.length ? s.days : [s.day];
}

// The plan day this session mostly trained (by sets); drives "Up next"
function mainDayLabel(s) {
  const counts = {};
  s.exercises.forEach(e => { const d = e.day || s.day; counts[d] = (counts[d] || 0) + e.sets.length; });
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1] || dayNumber(a[0]) - dayNumber(b[0]))[0];
  return top ? top[0] : s.day;
}

function applySessionDays(session) {
  session.exercises.forEach(e => { if (!e.day) e.day = sessionDayLabels(session)[0]; });
  const days = [...new Set(session.exercises.map(e => e.day))].sort((a, b) => dayNumber(a) - dayNumber(b));
  const titleOf = label => (programData.find(d => d.day === label) || {}).title || '';
  session.days = days;
  if (days.length === 1) {
    session.day = days[0];
    session.title = days[0] === FREE_DAY ? freeTitle(session.exercises) : titleOf(days[0]) || session.title;
  } else {
    session.day = days.join(' + ');
    session.title = days.map(d => shortDayTitle(titleOf(d) || (d === FREE_DAY ? 'Free' : d))).join(' + ');
  }
}

// Collect the logged sets on a day tab, as saved-history exercises
function collectDaySets(dayIdx) {
  const dayData = dayAt(dayIdx);
  const logged = [];
  getAllExercisesForDay(dayIdx).forEach((ex, exIdx) => {
    refreshPrs(dayIdx, exIdx);
    const performedSets = [];
    for (let s = 1; s <= getSetCount(dayIdx, exIdx, ex.sets); s++) {
      const weightVal = parseFloat(localStorage.getItem(setKey(dayIdx, exIdx, s, 'w')) || '0');
      const repsVal = parseInt(localStorage.getItem(setKey(dayIdx, exIdx, s, 'r')) || '0', 10);
      const drops = getDrops(dayIdx, exIdx, s)
        .map(d => ({ weight: parseFloat(d.w) || 0, reps: parseInt(d.r, 10) || 0 }))
        .filter(d => d.reps > 0);
      if (repsVal > 0 || weightVal > 0 || drops.length > 0) {
        const setObj = { set: s, weight: weightVal, reps: repsVal, restSec: getSetRest(dayIdx, exIdx, s, ex) };
        const side = sideOf(dayIdx, exIdx, s, ex);
        if (side) setObj.side = side;
        if (drops.length) setObj.drops = drops;
        const pr = localStorage.getItem(setKey(dayIdx, exIdx, s, 'pr'));
        if (pr && localStorage.getItem(setKey(dayIdx, exIdx, s, 'done')) === 'true') setObj.pr = pr;
        performedSets.push(setObj);
      }
    }
    // A custom workout stays custom: its exercises never count toward a plan day or the rotation
    const effort = Number(localStorage.getItem(`active_d${dayIdx}_e${exIdx}_effort`)) || 0;
    const pain = localStorage.getItem(painKey(dayIdx, exIdx));
    if (performedSets.length) logged.push({ name: ex.name, day: isCustomDay(dayIdx) ? dayData.day : (ex.fromDay || dayData.day), sets: performedSets, ...(effort ? { effort } : {}), ...(pain !== null ? { pain: Number(pain) || 0 } : {}), ...(ladderLight(ex.name, getLastPerformance(ex.name, getHistory())) ? { light: true } : {}), ...(ex.home ? { home: true, fit: ex.fit || 'good', ...(ex.forName ? { for: ex.forName } : {}) } : {}) });
  });
  return logged;
}

// Save a day tab's sets into the session for the date they were started on. Returns that session, or null.
function saveDayToLog(dayIdx) {
  const loggedExercises = collectDaySets(dayIdx);
  if (!loggedExercises.length) return null;
  const home = homeOn(dayIdx);

  // Date the workout by when logging started, so late sessions and next-morning saves land on the right day.
  const nowMs = Date.now();
  const meta = readJSON(draftMetaKey(dayIdx), null);
  const startedAt = meta && meta.startedAt <= nowMs ? meta.startedAt : nowMs;
  const workoutDate = localDateStr(new Date(startedAt));
  // The clock's time since it was last added to today's workout (parts add up), when logged today. A clock left
  // running 5 hours was forgotten, so it adds nothing.
  let durationSec = 0;
  const clock = workoutClock(nowMs);
  if (clock && workoutDate === localDateStr(new Date(nowMs))) {
    const active = clockActiveMs(clock, nowMs);
    if (active < 5 * 3600e3) durationSec = Math.max(0, Math.round((active - (clock.creditedMs || 0)) / 1000));
    saveClock({ ...clock, creditedMs: active });
  }

  const history = getHistory();
  const wasQuick = !!readJSON(quickKey(dayIdx), null);
  let session = history.find(s => sessionDateStr(s) === workoutDate);
  // Part of a full workout already saved today: a short second part doesn't make it quick
  const alreadyFull = !!session && session.exercises.length > 0 && !session.quick;
  if (session) {
    loggedExercises.forEach(ex => {
      const target = session.exercises.find(e => e.name === ex.name);
      if (target) {
        const offset = Math.max(0, ...target.sets.map(s => s.set));
        ex.sets.forEach((s, i) => target.sets.push({ ...s, set: offset + i + 1 }));
        if (ex.effort) target.effort = ex.effort;
        if (ex.pain !== undefined) target.pain = Math.max(target.pain || 0, ex.pain);
      } else {
        session.exercises.push(ex);
      }
    });
    session.updatedAt = nowMs;
    if (durationSec) session.durationSec = (session.durationSec || 0) + durationSec;
  } else {
    session = {
      id: startedAt,
      dateStr: workoutDate,
      displayDate: new Date(startedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      day: dayAt(dayIdx).day,
      title: dayAt(dayIdx).title,
      exercises: loggedExercises,
      ...(durationSec ? { durationSec } : {})
    };
    history.unshift(session);
  }
  applySessionDays(session);
  markQuick(session, dayIdx, wasQuick && !alreadyFull);
  if (lightWeek()) session.light = true;
  // Done at home: what the gym day asked for, so its share can be worked out (and again after a correction)
  if (home) session.home = { ...(session.home || {}), [dayAt(dayIdx).day]: { eq: home.eq, ...(isCustomDay(dayIdx) ? {} : { plan: dayAt(dayIdx).exercises.map(ex => [ex.name, planUnits(lightSets(ex))]) }) } };
  saveHistory(history);
  clearDayDraft(dayIdx);
  return session;
}

function todaysSession() {
  const today = localDateStr(new Date());
  return getHistory().find(s => sessionDateStr(s) === today) || null;
}

// The days (plan days and the custom workout) with unsaved sets started today
function daysWithSetsToday() {
  const today = localDateStr(new Date());
  return [...programData.keys(), programData.length].filter(d => {
    const meta = readJSON(draftMetaKey(d), null);
    return dayHasDraft(d) && meta && localDateStr(new Date(meta.startedAt)) === today;
  });
}

// Finish: save today's sets from every day you trained (this tab first), stop the clock, show the summary.
// Unsaved sets from an earlier date (the "Save to Tue" banner) are saved on their own, to that date.
// opts: { effort, calories } from the Finish sheet, saved on the workout
function finishAndSaveWorkout(opts = {}) {
  const hadDraft = dayHasDraft(currentDayIdx);
  const meta = readJSON(draftMetaKey(currentDayIdx), null);
  const fromEarlier = hadDraft && (!meta || localDateStr(new Date(meta.startedAt)) !== localDateStr(new Date()));
  const days = fromEarlier ? [currentDayIdx] : [currentDayIdx, ...daysWithSetsToday().filter(d => d !== currentDayIdx)];
  let saved = null;
  days.forEach(d => { saved = saveDayToLog(d) || saved; });
  if (!hadDraft) localStorage.removeItem(draftMetaKey(currentDayIdx));
  // Cardio goes onto today's workout (or makes a cardio-only one), before the clock's time is credited to it
  if (!fromEarlier && getCardioDraft().length) saved = commitCardio(saved || todaysSession());
  const clockWas = workoutClock();
  if (!fromEarlier) {
    // Time since the last save still belongs to today's workout
    const today = todaysSession();
    if (clockWas && today) {
      const active = clockActiveMs(clockWas, Date.now());
      const extra = active < 5 * 3600e3 ? Math.max(0, Math.round((active - (clockWas.creditedMs || 0)) / 1000)) : 0;
      if (extra) {
        const history = getHistory();
        const s = history.find(h => h.id === today.id);
        s.durationSec = (s.durationSec || 0) + extra;
        saveHistory(history);
      }
    }
    saveClock(null);
    if (saved && sessionCardio(saved).length) {
      // A workout is at least as long as its cardio
      const history = getHistory();
      const s = history.find(h => h.id === saved.id);
      if (s && (s.durationSec || 0) < cardioMinutes(sessionCardio(s)) * 60) {
        s.durationSec = cardioMinutes(sessionCardio(s)) * 60;
        saveHistory(history);
      }
    }
  }
  const session = saved || todaysSession();
  if (!session) {
    if (clockWas) {
      renderWorkout();
      showToast('Workout ended. Nothing was logged, so nothing was saved.');
      return;
    }
    haptic('error');
    showToast('Log at least one set before saving', { type: 'error' });
    return;
  }
  if (hadDraft && !saved) clearDayDraft(currentDayIdx);
  let finished = session;
  if (opts.effort || opts.calories) {
    const history = getHistory();
    finished = history.find(h => h.id === session.id) || session;
    if (opts.effort) finished.effort = opts.effort;
    if (opts.calories) finished.calories = opts.calories;
    saveHistory(history);
  }
  haptic('success');
  stopRestTimer();
  openedDone.clear();
  initNav();
  renderWorkout();
  const previous = getHistory().find(s => s.day === finished.day && s.id < finished.id && !s.home === !finished.home) || null;
  showSummary({ session: finished, previous });
}

/* The Finish sheet: what's being saved, how hard it was (one tap, optional) and calories, then the summary */
let finishEffort = null;

function openFinishSheet() {
  const byDay = setsTodayByDay();
  const today = todaysSession();
  // Nothing new to save: with a workout running, ask before ending it (Finish is always on screen, so a mis-tap
  // must not end anything); otherwise say there's nothing to save
  const cardio = getCardioDraft();
  if (!byDay.length && !cardio.length && !(today && workoutClock())) {
    if (!workoutClock()) return finishAndSaveWorkout();
    return confirmSheet('End this workout?', 'Nothing is logged yet, so nothing will be saved.', 'End workout').then(yes => { if (yes) finishAndSaveWorkout(); });
  }
  let sets = today ? sessionStats(today).sets : 0;
  let volume = today ? sessionStats(today).volume : 0;
  byDay.forEach(({ d }) => collectDaySets(d).forEach(ex => ex.sets.forEach(s => { sets++; volume += setVolume(s); })));
  const minutes = Math.max(1, Math.round(sessionElapsedSec() / 60));
  finishEffort = today && today.effort || null;
  document.getElementById('finish-stats').innerHTML = `
    <span><b>${minutes}</b> min</span><span><b>${sets}</b> set${sets === 1 ? '' : 's'}</span>
    ${volume ? `<span><b>${fmtVolume(volume)}</b></span>` : ''}
    ${byDay.length ? `<span>${byDay.map(x => dayShortLabel(x.d)).join(' + ')}</span>` : ''}
    ${cardio.length ? `<span><b>${cardioMinutes(cardio)}</b> min cardio</span>` : ''}`;
  document.getElementById('finish-body').innerHTML = `
    <div class="fin-label" id="effort-label">How hard was today?</div>
    <div class="effort" role="group" aria-labelledby="effort-label" id="finish-effort">${effortButtonsHtml(finishEffort, 'pickFinishEffort')}</div>
    <div class="fin-label">Calories burned · optional</div>
    <label class="cal-field fin-cal"><input type="number" id="finish-cal" inputmode="numeric" min="0" max="${MAX_CALORIES}" placeholder="${usualCalories(minutes) ? `usual ~${usualCalories(minutes)}` : '—'}" value="${today && today.calories || ''}" aria-label="Calories burned, kcal"><span class="cal-unit">kcal, active, from your watch</span></label>
    <div class="fin-actions">
      <button class="btn btn-success btn-xl btn-block finish-btn" onclick="confirmFinish()">${icon('check', 3)}Finish workout</button>
      <button class="btn btn-ghost" onclick="closeSheet('finish-sheet')">Keep training</button>
      ${byDay.length || cardio.length ? '<button class="btn btn-error btn-soft" onclick="discardWorkout()">Throw this workout away</button>' : ''}
    </div>`;
  openSheet('finish-sheet');
}

function pickFinishEffort(value) {
  finishEffort = finishEffort === value ? null : value;
  haptic('light');
  document.getElementById('finish-effort').innerHTML = effortButtonsHtml(finishEffort, 'pickFinishEffort');
}

function confirmFinish() {
  const text = document.getElementById('finish-cal').value.trim();
  const kcal = Math.round(parseFloat(text));
  if (text && !(kcal > 0 && kcal <= MAX_CALORIES)) {
    haptic('error');
    showToast(`Enter calories between 1 and ${MAX_CALORIES}, or leave it empty`, { type: 'error' });
    return;
  }
  closeSheet('finish-sheet');
  finishAndSaveWorkout({ effort: finishEffort, calories: text ? kcal : null });
}

// A plan day counts as done this week once at least half of its exercises have been logged.
function daysDoneThisWeek() {
  const weekStart = startOfWeek(new Date()).getTime();
  const logged = {};
  getHistory().filter(s => s.id >= weekStart).forEach(s => s.exercises.forEach(e => {
    const d = e.day || sessionDayLabels(s)[0];
    const day = programData.find(x => x.day === d);
    if (day && day.exercises.some(x => x.name === e.name || x.name === e.for || (x.alt && x.alt.name === e.name))) (logged[d] = logged[d] || new Set()).add(e.name);
  }));
  const done = new Set();
  programData.forEach(d => {
    if (logged[d.day] && logged[d.day].size >= Math.min(QUICK_COUNT, Math.ceil(d.exercises.length / 2))) done.add(d.day);
  });
  // A free workout counted as a day; or part of the day done freely and the rest of it on the day itself
  const counted = countedThisWeek();
  counted.full.forEach(label => done.add(label));
  Object.entries(counted.part).forEach(([label, exs]) => {
    if (done.has(label) || !logged[label]) return;
    const own = getHistory().filter(s => s.id >= weekStart).flatMap(s => s.exercises.filter(e => e.day === label));
    if (dayCoverage(programData.findIndex(d => d.day === label), [...exs, ...own]).share >= FREE_MATCH) done.add(label);
  });
  return done;
}

/* Weekly schedule: a plan can pin its days to weekdays (Mon = 0 … Sun = 6); the others are rest days.
   Without a schedule the plan rotates through its days in order. */
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const DEFAULT_WEEKDAYS = { 1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };

function defaultSchedule(dayCount) {
  const schedule = Array(7).fill(null);
  (DEFAULT_WEEKDAYS[dayCount] || []).forEach((w, i) => { schedule[w] = i; });
  return schedule;
}

function weekdayIdx(date = new Date()) {
  return (date.getDay() + 6) % 7;
}

function getSchedule() {
  const plan = getCustomPlan();
  const s = plan && plan.schedule;
  return Array.isArray(s) && s.length === 7 && s.some(v => Number.isInteger(v) && v < programData.length) ? s : null;
}

function scheduledDay(w, schedule = getSchedule()) {
  const v = schedule ? schedule[w] : null;
  return Number.isInteger(v) && v < programData.length ? v : null;
}

function weekdaysFor(dayIdx, schedule = getSchedule()) {
  return schedule ? WEEKDAYS.filter((_, w) => scheduledDay(w, schedule) === dayIdx) : [];
}

function isRestDayToday() {
  const schedule = getSchedule();
  return !!schedule && scheduledDay(weekdayIdx(), schedule) === null;
}

// The next scheduled training weekday after today: { w, dayIdx }
function nextScheduled() {
  const schedule = getSchedule();
  if (!schedule) return null;
  for (let k = 1; k <= 7; k++) {
    const w = (weekdayIdx() + k) % 7;
    const d = scheduledDay(w, schedule);
    if (d !== null) return { w, dayIdx: d };
  }
  return null;
}

/* Free workout (js/free.js): a one-off day after the plan's days, built from scratch and saved to history
   without touching the plan */
const CUSTOM_DAY = { day: 'Custom', exercises: [], get title() { const k = freeKind(); return `Free workout${k ? `: ${FAMILY_NAME[k]}` : ''}`; } };

function isCustomDay(i = currentDayIdx) {
  return i === programData.length;
}

function dayAt(i) {
  return isCustomDay(i) ? CUSTOM_DAY : programData[i];
}

function startCustomWorkout() {
  selectDay(programData.length);
  if (!getAllExercisesForDay(programData.length).length) setTimeout(addCustomExercise, 150);
}

function upNextDayIdx() {
  const schedule = getSchedule();
  if (schedule) {
    // Today's planned day until today's workout is saved, then the next scheduled one
    const start = todaysSession() ? 1 : 0;
    for (let k = start; k < start + 7; k++) {
      const d = scheduledDay((weekdayIdx() + k) % 7, schedule);
      if (d !== null) return d;
    }
  }
  // A plan with its own week rule: core days first, a missed one comes back before anything repeats
  else if (weekRule().own) return nextDayByWeek();
  // Rotation: the day after the one most recently trained (a free workout moves it only when counted as a day)
  const idxOf = s => (s.counts && !s.counts.part && countedDay(s) >= 0 ? countedDay(s) : programData.findIndex(d => d.day === mainDayLabel(s)));
  const last = getHistory().find(s => idxOf(s) >= 0);
  return last ? (idxOf(last) + 1) % programData.length : 0;
}

function initNav() {
  const navContainer = document.getElementById('day-nav-tabs');
  const done = daysDoneThisWeek();
  const next = upNextDayIdx();
  const schedule = getSchedule();
  const today = scheduledDay(weekdayIdx(), schedule);
  const customIdx = programData.length;
  navContainer.innerHTML = programData.map((d, i) => {
    const wd = weekdaysFor(i, schedule);
    const doneSets = dayHasDraft(i) ? dayProgress(i).done : 0;
    const badge = doneSets ? `<span class="tab-badge" aria-label="${doneSets} sets logged">${doneSets}</span>`
      : dayHasDraft(i) ? '<span class="tab-dot" aria-label="unsaved sets"></span>'
      : i === today && !todaysSession() ? '<span class="tab-next">Today</span>'
      : i === next && !done.has(d.day) ? '<span class="tab-next">Next</span>' : '';
    return `
    <button class="tab-btn ${i === currentDayIdx ? 'active' : ''}" onclick="selectDay(${i})">
      ${done.has(d.day) ? `<span class="tab-check">${icon('check', 3)}</span>` : ''}
      <span>${wd.length ? wd.join('/') : `D${i + 1}`}</span><span class="tab-title">${escapeHtml(shortDayTitle(d.title))}</span>
      ${badge}
    </button>`;
  }).join('') + `
    <button class="tab-btn custom ${currentDayIdx === customIdx ? 'active' : ''}" onclick="selectDay(${customIdx})">
      ${dayHasDraft(customIdx) ? '<span class="tab-dot" aria-label="unsaved sets"></span>' : ''}<span>+ Free</span>
    </button>`;
}

// Scroll the day tabs sideways (only) so the selected one is fully visible
function scrollActiveTab() {
  const nav = document.getElementById('day-nav-tabs');
  const active = nav.querySelector('.tab-btn.active');
  if (!active) return;
  const left = active.offsetLeft - nav.offsetLeft - 16;
  const right = left + active.offsetWidth + 32;
  if (left < nav.scrollLeft) nav.scrollLeft = left;
  else if (right > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = right - nav.clientWidth;
}

function selectDay(idx) {
  currentDayIdx = idx;
  updateHeader();
  haptic('light');
  initNav();
  scrollActiveTab();
  renderWorkout();
}

// Open on the day with unsaved sets, otherwise the next one in the rotation.
function initialDayIdx() {
  for (let i = 0; i <= programData.length; i++) if (dayHasDraft(i)) return i;
  return upNextDayIdx();
}
