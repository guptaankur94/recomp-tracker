/* Free workouts: train what you feel like (alone or with a friend), and the plan still knows what it replaced.
   - Before: pick push, pull, legs or anything; the muscles your plan still needs this week come first.
   - After: if it covered most of a plan day that isn't done, the summary asks once whether to count it as that day.
     Muscle by muscle, in sets: a chest machine stands in for the bench press. Never decided without you, and
     changeable later on the workout in History.
   - In between: when it covered part of a day, that day says so and can be shortened by what's done.
   It's saved like any workout under the day "Custom" (older ones too), with counts: { day, title, part? }. */
const FREE_DAY = 'Custom';
const FREE_MATCH = 0.6; // our judgement, so it asks
const freeKindKey = () => `active_d${programData.length}_kind`;

function freeKind() {
  const k = localStorage.getItem(freeKindKey());
  return FAMILY_NAME[k] ? k : null;
}

const freeExercises = s => s.exercises.filter(e => (e.day || s.day) === FREE_DAY);

// "Free workout: Push" when most sets go one way, else just "Free workout"
function freeTitle(exercises) {
  const n = {};
  let all = 0;
  exercises.forEach(e => { const k = setUnits(e.sets); const f = FAMILY[exerciseMuscle(e.name)]; all += k; if (f) n[f] = (n[f] || 0) + k; });
  const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  const what = exercises.length && exercises.every(e => e.home) ? 'Home workout' : 'Free workout';
  return top && n[top] >= all * 0.6 ? `${what}: ${FAMILY_NAME[top]}` : what;
}

// How a saved workout is called on screen
function sessionName(s) {
  return s.day === FREE_DAY ? s.title : `${String(s.day).replace(FREE_DAY, 'Free')} · ${s.title}`;
}

/* ---- What this week still needs ---- */
function weekSetsDone(history = getHistory()) {
  const monday = startOfWeek(new Date()).getTime();
  const done = {};
  history.filter(s => s.id >= monday).forEach(s => s.exercises.forEach(e => { const m = exerciseMuscle(e.name); if (m) done[m] = (done[m] || 0) + setUnits(e.sets); }));
  return done;
}

/* [{ m, left, pct, need }] for the muscles of a kind, the ones needing it most first; a tired muscle moves down */
function musclesNeeding(kind = null) {
  const plan = plannedSetsByMuscle();
  const done = weekSetsDone();
  const fatigue = muscleFatigue();
  // What's already in today's free workout counts as on its way
  getAllExercisesForDay(programData.length).forEach(e => { const m = exerciseMuscle(e.name); if (m) done[m] = (done[m] || 0) + (Number(e.sets) || 0); });
  return MUSCLES.filter(m => (kind ? FAMILY[m] === kind : true)).map(m => {
    const left = Math.max(0, Math.round((plan[m] || 0) - (done[m] || 0)));
    const pct = recoveryPct(fatigue[m]);
    return { m, left, pct, need: pct < 50 ? left / 2 : left };
  }).sort((a, b) => b.need - a.need);
}

const needText = x => `${x.left ? `${x.left} set${x.left === 1 ? '' : 's'} left this week` : 'done for this week'}${x.pct < 50 ? ' · still tired' : ''}`;

function openFreeSheet() {
  const c = programData.length;
  // Already on one: straight back to it
  if (dayHasDraft(c)) {
    selectDay(c);
    if (!workoutClock()) startWorkout();
    return;
  }
  const row = (kind, title, sub) => `
    <button class="free-kind ${kind ? famClass(kind) : 'fam-body'}" onclick="startFree(${kind ? `'${kind}'` : 'null'})">
      <span class="ico-tile">${icon('dumbbell', 2.4)}</span>
      <span class="due-text"><b>${title}</b><span>${sub}</span></span>${icon('chevron', 2.4)}
    </button>`;
  const left = kind => { const l = musclesNeeding(kind).filter(x => x.left); return l.length ? `Left this week: ${l.slice(0, 3).map(x => `${x.m} ${x.left}`).join(' · ')}` : 'Done for this week. More is up to you'; };
  const kinds = Object.keys(FAMILY_NAME).filter(k => planMuscles().some(m => FAMILY[m] === k) || !planMuscles().length);
  const top = musclesNeeding().filter(x => x.left).slice(0, 3).map(x => x.m);
  document.getElementById('free-body').innerHTML = `
    ${kinds.map(k => row(k, FAMILY_NAME[k], left(k))).join('')}
    ${row(null, 'Anything', top.length ? `Most needed: ${top.join(', ')}` : 'Whatever you feel like')}`;
  haptic('light');
  openSheet('free-sheet');
}

function startFree(kind) {
  closeSheet('free-sheet');
  if (kind) localStorage.setItem(freeKindKey(), kind);
  else localStorage.removeItem(freeKindKey());
  currentDayIdx = programData.length;
  initNav();
  scrollActiveTab();
  if (workoutClock()) renderWorkout();
  else startWorkout();
  if (!getAllExercisesForDay(currentDayIdx).length) setTimeout(addCustomExercise, 250);
}

/* The Add Exercise list in a free workout: by muscle, the neediest first, your own exercises before the library.
   Four each, then one tap for the rest. row() draws and registers a pick. */
function freeListHtml(row, matches) {
  const own = new Map();
  programData.forEach(d => d.exercises.forEach(ex => { if (!own.has(ex.name)) own.set(ex.name, { ex, fromDay: d.day }); }));
  const logged = [...new Set(getHistory().slice(0, 40).flatMap(s => s.exercises.map(e => e.name)))];
  return musclesNeeding(freeKind()).filter(x => freeKind() || x.left || !planMuscles().length).map(x => {
    const plan = [...own.values()].filter(o => exerciseMuscle(o.ex.name) === x.m && matches(o.ex.name));
    const known = logged.filter(n => !own.has(n) && exerciseMuscle(n) === x.m && matches(n));
    const lib = [...LIBRARY.values()].filter(e => e.muscle === x.m && !own.has(e.name) && !known.includes(e.name) && matches(e.name));
    const rows = [
      ...plan.map(o => () => row({ template: o.ex, fromDay: o.fromDay }, o.ex.name, `${planExerciseSub(o.ex)}`)),
      ...known.map(n => () => row({ template: LIBRARY.get(n) ? libExercise(n) : { name: n } }, n, 'You\'ve done this before')),
      ...lib.map(e => () => row({ template: libExercise(e.name) }, e.name, `${e.equipment} · ${repLabel(e.reps)} · rest ${fmtClock(e.rest)}`))
    ];
    if (!rows.length) return '';
    return `<div class="choice-section ${famClass(FAMILY[x.m])}"><i class="free-dot"></i>${x.m}<span class="choice-note">${needText(x)}</span></div>
      ${rows.slice(0, 4).map(f => f()).join('')}
      ${rows.length > 4 ? `<button class="free-more" onclick="filterAddMuscle('${x.m}')">All ${x.m.toLowerCase()} exercises ${icon('chevron', 2.4)}</button>` : ''}`;
  }).join('');
}

/* ---- Matching it to the plan ---- */
const planUnits = ex => { const p = sidePlan(ex); return p ? p.total / 2 : Number(ex.sets) || 0; };
const matchKey = name => exerciseMuscle(name) || String(name).toLowerCase();

/* How much of a plan day these exercises cover: { share, muscles: [{ m, done, plan }] } */
function dayCoverage(dayIdx, exercises) {
  const plan = {};
  const done = {};
  programData[dayIdx].exercises.forEach(e => { const k = matchKey(e.name); plan[k] = (plan[k] || 0) + planUnits(e); });
  exercises.forEach(e => { const k = matchKey(e.for || e.name); done[k] = (done[k] || 0) + gymUnits(e); });
  const muscles = Object.keys(plan).map(m => ({ m, done: Math.min(plan[m], done[m] || 0), plan: plan[m] }));
  const total = muscles.reduce((n, x) => n + x.plan, 0);
  return { share: total ? muscles.reduce((n, x) => n + x.done, 0) / total : 0, muscles };
}

// The open plan days by how well these cover them, best first: [{ d, share, muscles }]
function fittingDays(exercises) {
  const done = daysDoneThisWeek();
  return programData.map((day, d) => ({ d, day })).filter(x => !done.has(x.day.day))
    .map(x => ({ d: x.d, ...dayCoverage(x.d, exercises) }))
    .sort((a, b) => b.share - a.share || a.d - b.d);
}

const bestDay = exercises => fittingDays(exercises)[0] || null;

// The plan day a workout was counted as (whole or in part), or -1. A changed plan with other days doesn't match
function countedDay(s) {
  return s.counts ? programData.findIndex(d => d.day === s.counts.day && d.title === s.counts.title) : -1;
}

const dayName = d => `${programData[d].day}: ${programData[d].title}`;

function setCounts(sessionId, dayIdx, part = false) {
  const history = getHistory();
  const s = history.find(x => x.id === sessionId);
  if (!s) return;
  if (dayIdx < 0) delete s.counts;
  else s.counts = { day: programData[dayIdx].day, title: programData[dayIdx].title, ...(part ? { part: true } : {}) };
  saveHistory(history);
}

/* Free workouts of this week that stand in for plan days: { full: Set(day labels), part: { label: [exercises] } } */
function countedThisWeek(history = getHistory()) {
  const monday = startOfWeek(new Date()).getTime();
  const out = { full: new Set(), part: {} };
  history.filter(s => s.id >= monday && s.counts).forEach(s => {
    const d = countedDay(s);
    if (d < 0) return;
    const label = programData[d].day;
    if (s.counts.part) out.part[label] = [...(out.part[label] || []), ...freeExercises(s)];
    else out.full.add(label);
  });
  return out;
}

/* The question on the summary */
function freeQuestionHtml(session) {
  const free = freeExercises(session);
  if (!free.length || session.counts) return '';
  // Plan days overlap, so more than one can fit: then you choose
  const fits = fittingDays(free).filter(x => x.share >= FREE_MATCH).slice(0, 3);
  if (!fits.length) return '';
  const pct = x => `${Math.round(x.share * 100)}%`;
  const one = fits.length === 1;
  return `
    <div class="free-ask" id="free-ask">
      <b>${one ? `This covered ${pct(fits[0])} of ${escapeHtml(dayName(fits[0].d))}` : 'Which day did this stand in for?'}</b>
      <span>${one ? 'Count it as that day, and your plan moves on to the next one.' : 'It covered most of more than one. Your plan moves on past the one you pick.'}</span>
      ${fits.map(x => `<button class="btn tonal free-pick" onclick="answerFree(${session.id}, ${x.d})">${one ? 'Yes, count it' : `<span>${escapeHtml(dayName(x.d))}</span><b>${pct(x)}</b>`}</button>`).join('')}
      <button class="btn btn-ghost" onclick="answerFree(${session.id}, -1)">${one ? 'No, keep that day open' : 'None of them'}</button>
    </div>`;
}

function answerFree(sessionId, dayIdx) {
  if (dayIdx >= 0) setCounts(sessionId, dayIdx);
  haptic('success');
  const s = getHistory().find(x => x.id === sessionId);
  const ask = document.getElementById('free-ask');
  if (ask) ask.outerHTML = dayIdx >= 0 ? `<div class="free-ask done" id="free-ask"><b>${icon('check', 3)}Counted as ${escapeHtml(dayName(dayIdx))}</b></div>` : '';
  if (s) document.getElementById('summary-week').innerHTML = weekSummaryHtml(s);
}

/* In a saved free workout: what it counts as, and a way to change it */
function countsRowHtml(session) {
  if (!freeExercises(session).length) return '';
  const d = countedDay(session);
  return `
    <button class="counts-row" onclick="changeCounts(${session.id})">
      <span class="due-text"><b>${d >= 0 ? `Counts ${session.counts.part ? 'towards' : 'as'} ${escapeHtml(dayName(d))}` : 'Not linked to a plan day'}</b><span>Its sets always count for the week</span></span>
      <span class="due-do">Change</span>
    </button>`;
}

async function changeCounts(sessionId) {
  const s = getHistory().find(x => x.id === sessionId);
  if (!s) return;
  const now = countedDay(s);
  const free = freeExercises(s);
  const pick = await actionSheet('Count it as', 'The plan day this workout stood in for',
    [...programData.map((p, d) => ({ label: `${dayName(d)} (${Math.round(dayCoverage(d, free).share * 100)}%)`, value: d, selected: d === now && !s.counts.part })), { label: 'No plan day', value: -1, selected: now < 0 }]);
  if (pick === null || pick === undefined) return;
  setCounts(sessionId, pick);
  haptic('success');
  initNav();
  openSessionModal(sessionId);
  const body = document.getElementById('modal-body');
  if (openSheets.includes(document.getElementById('detail-modal'))) body.innerHTML = sessionDetailHtml(getHistory().find(x => x.id === sessionId));
  renderDiarySpots();
  showToast(pick < 0 ? 'Not linked to a plan day' : `Counted as ${programData[pick].day}`);
}

/* ---- Part of a day already done ---- */
/* { sessions, share, muscles, covered: [exercise positions fully covered] } for a plan day, or null. Only the day
   they fit best gets the credit, so the same sets are never taken off two days. */
function freeCredit(dayIdx) {
  if (isCustomDay(dayIdx)) return null;
  const monday = startOfWeek(new Date()).getTime();
  const sessions = getHistory().filter(s => s.id >= monday && !s.counts && freeExercises(s).length);
  const exs = sessions.flatMap(freeExercises);
  if (!exs.length) return null;
  const best = bestDay(exs);
  if (!best || best.d !== dayIdx || best.share < 0.15) return null;
  const pool = {};
  exs.forEach(e => { const k = matchKey(e.name); pool[k] = (pool[k] || 0) + gymUnits(e); });
  const names = new Set(exs.map(e => e.name));
  const plan = programData[dayIdx].exercises;
  const covered = [];
  // The very same exercises first, then others for the same muscle in plan order
  [...plan.keys()].sort((a, b) => names.has(plan[b].name) - names.has(plan[a].name) || a - b).forEach(i => {
    const k = matchKey(plan[i].name);
    if (planUnits(plan[i]) > 0 && (pool[k] || 0) >= planUnits(plan[i])) { pool[k] -= planUnits(plan[i]); covered.push(i); }
  });
  return { sessions, share: best.share, muscles: best.muscles.filter(x => x.done > 0), covered };
}

function freeCreditHtml(dayIdx) {
  const c = freeCredit(dayIdx);
  if (!c) return '';
  const today = localDateStr(new Date());
  const when = c.sessions.map(s => (sessionDateStr(s) === today ? 'earlier today' : `on ${new Date(s.id).toLocaleDateString('en-US', { weekday: 'long' })}`)).filter((x, i, a) => a.indexOf(x) === i).reverse().join(' and ');
  const n = x => fmtNum(x);
  return `
    <div class="free-credit" id="free-credit">
      <b>Partly done ${when}</b>
      <span>${c.muscles.map(x => `${escapeHtml(x.m)} ${n(x.done)} of ${n(x.plan)} sets`).join(' · ')}</span>
      <div class="free-credit-do">
        ${c.covered.length && c.covered.length < programData[dayIdx].exercises.length ? `<button class="btn tonal" onclick="shortenDay(${dayIdx})">Skip what's done</button>` : ''}
        ${c.share >= FREE_MATCH ? `<button class="btn tonal" onclick="countCredit(${dayIdx})">Count as done</button>` : ''}
      </div>
    </div>`;
}

function redrawDay() {
  initNav();
  renderWorkout();
}

// The covered exercises become today's skipped rows (a tap brings one back); the free workout now belongs to this day
function shortenDay(dayIdx) {
  const c = freeCredit(dayIdx);
  if (!c) return;
  const todo = c.covered.filter(i => !exerciseTicks(dayIdx, i, getAllExercisesForDay(dayIdx)[i]).sets);
  const undo = withUndo([HISTORY_KEY, ...todo.map(i => skipKey(dayIdx, i))], () => {
    c.sessions.forEach(s => setCounts(s.id, dayIdx, true));
    todo.forEach(i => localStorage.setItem(skipKey(dayIdx, i), localDateStr(new Date())));
  });
  haptic('success');
  redrawDay();
  showToast(`${todo.length} exercise${todo.length === 1 ? '' : 's'} skipped for today`, { actionLabel: 'Undo', onAction: () => { undo(); redrawDay(); } });
}

function countCredit(dayIdx) {
  const c = freeCredit(dayIdx);
  if (!c) return;
  const undo = withUndo([HISTORY_KEY], () => c.sessions.forEach(s => setCounts(s.id, dayIdx)));
  haptic('success');
  if (!workoutClock()) currentDayIdx = upNextDayIdx();
  redrawDay();
  showToast(`${programData[dayIdx].day} counted as done`, { actionLabel: 'Undo', onAction: () => { undo(); currentDayIdx = dayIdx; redrawDay(); } });
}

/* While you train: how much of a plan day it covers so far */
function freeKicker() {
  const c = programData.length;
  const exs = getAllExercisesForDay(c).map((ex, i) => ({ name: ex.name, sets: Array(exerciseTicks(c, i, ex).sets).fill({}) })).filter(e => e.sets.length);
  const best = exs.length ? bestDay(exs) : null;
  return best && best.share >= 0.2 ? `Covers ${Math.round(best.share * 100)}% of ${escapeHtml(programData[best.d].day)} so far` : 'Counts towards your week';
}
