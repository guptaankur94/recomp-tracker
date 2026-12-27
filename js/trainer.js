/* The trainer: puts training, joint, recovery, turning up, food and progress together, and changes one thing at a time.
   When rules disagree, the higher one wins: 1 joint, 2 recovery, 3 turning up, 4 food, 5 progress.
   - Stuck lifts climb a ladder, one step at a time, three more sessions between steps: food first if protein is low,
     then longer rest, one more set, a lighter go, and the swap for six weeks.
   - Three or more stuck lifts, or lifts falling with bad sleep: a lighter week (half the sets, about 10% lighter).
   - Away for a while: the first session back is lighter, with nothing to catch up.
   - Every two weeks, a check-in: the facts, one verdict, one change with its reason, Accept or Not now, and undo.
   The thresholds are coaching judgement; the ideas behind them (lighter weeks, more sets, rest) have studies. */
const LADDER_KEY = 'recomp_ladder';
const LIGHT_KEY = 'recomp_light_week';
const CHECKIN_KEY = 'recomp_checkins';
const CHECKIN_DAYS = 14;
const STALL_SESSIONS = 3;

/* ---- Changing the plan, with a way back ---- */
function withUndo(keys, fn) {
  const before = keys.map(k => [k, localStorage.getItem(k)]);
  fn();
  loadActivePlan();
  return () => {
    before.forEach(([k, v]) => (v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)));
    loadActivePlan();
  };
}

function planSpots(name) {
  const out = [];
  programData.forEach((day, d) => day.exercises.forEach((ex, i) => { if (ex.name === name) out.push({ d, i, ex }); }));
  return out;
}

function changeInPlan(name, change) {
  planSpots(name).forEach(({ d, i }) => editPlanDay(d, exs => { exs[i] = { ...exs[i], ...change(exs[i]) }; }));
}

/* ---- Calories: one change at a time, then two weeks to see what it did ---- */
function setKcalTarget(kcal) {
  return withUndo([PROFILE_KEY, LADDER_KEY], () => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...(getProfile() || {}), kcalG: kcal }));
    noteLadder('#kcal', 'kcal');
  });
}

function changedWithin(name, days, now = Date.now()) {
  const l = getLadder()[name];
  return !!l && now - l.at < days * DAY_MS;
}

const kcalChangedLately = (now = Date.now()) => changedWithin('#kcal', 14, now);

// 150 less than now, or 0 when there's no target or it's already low
function trimmedKcal() {
  const t = nutritionTargets(getProfile() || {});
  return t && t.calories >= 1650 ? Math.round((t.calories - 150) / 50) * 50 : 0;
}

/* ---- Away for a while ---- */
// The longest gap between workouts since a session (to now), in days; gym: counting only workouts with gym exercises
function daysAway(sinceId, history = getHistory(), gym = false) {
  const times = [Date.now(), ...history.filter(s => s.id >= sinceId && s.exercises.some(e => !gym || !e.home)).map(s => s.id)].sort((a, b) => a - b);
  let most = 0;
  for (let i = 1; i < times.length; i++) most = Math.max(most, (times[i] - times[i - 1]) / DAY_MS);
  return most;
}

// 1 normally; about 10% lighter after more than a week off, 20% after more than two. Two weeks of only home training
// keep the muscle but not the feel for a heavy bar: 10% lighter, and up again as soon as it's easy
function backFactor(last) {
  if (!last) return { f: 1 };
  const days = Math.floor(daysAway(last.session.id));
  if (days >= 8) return { f: days >= 15 ? 0.8 : 0.9, days };
  const gym = Math.floor(daysAway(last.session.id, getHistory(), true));
  return gym >= 15 ? { f: 0.9, days: gym, gym: true } : { f: 1 };
}

function welcomeBack(history = getHistory()) {
  const last = history.find(s => s.exercises.length);
  if (!last || todaysSession()) return null;
  const days = Math.floor((new Date(new Date().setHours(0, 0, 0, 0)) - new Date(new Date(last.id).setHours(0, 0, 0, 0))) / DAY_MS);
  if (days < 5) return null;
  const lighter = days >= 15 ? ' Weights start about 20% lighter.' : days >= 8 ? ' Weights start about 10% lighter.' : '';
  return { title: 'Good to see you', sub: `Nothing to catch up. Just the next workout.${lighter}` };
}

/* ---- A lighter week ---- */
function lightWeek() {
  const w = readJSON(LIGHT_KEY, null);
  return w && /^\d{4}-\d{2}-\d{2}$/.test(w.until || '') && w.until >= localDateStr(new Date()) ? w : null;
}

// One in the last 5 weeks: another so soon would mostly be lost training
function hadLightWeek(now = Date.now()) {
  const w = readJSON(LIGHT_KEY, null);
  return !!w && now - bwDateMs(w.until) < 28 * DAY_MS;
}

// More than a week without training in the last 4 weeks: lower lifts are the break, not tiredness
function recentBreak(history = getHistory(), now = Date.now()) {
  const from = history.filter(s => s.exercises.length && now - s.id <= 35 * DAY_MS).pop();
  return !!from && (daysAway(from.id, history) >= 8 || daysAway(from.id, history, true) >= 15);
}

// Half the sets (rounded up) this week, on the plan's own exercises; the plan itself keeps its numbers
function lightSets(ex) {
  return lightWeek() ? { ...ex, sets: Math.max(1, Math.ceil(ex.sets / 2)), ...(ex.extra ? { extra: 0 } : {}) } : ex;
}

function startLightWeek() {
  const until = new Date();
  until.setDate(until.getDate() + 6);
  localStorage.setItem(LIGHT_KEY, JSON.stringify({ from: localDateStr(new Date()), until: localDateStr(until) }));
}

function endLightWeek() {
  if (programData.some((_, d) => dayHasDraft(d))) {
    haptic('error');
    return showToast('Finish today\'s workout first', { type: 'error' });
  }
  // Ended early: it still counts as had
  localStorage.setItem(LIGHT_KEY, JSON.stringify({ ...lightWeek(), until: shiftDate(localDateStr(new Date()), -1) }));
  haptic('light');
  initNav();
  renderWorkout();
  showToast('Back to full weeks');
}

function lightWeekHtml() {
  const w = lightWeek();
  if (!w) return '';
  const day = new Date(bwDateMs(w.until)).toLocaleDateString('en-US', { weekday: 'long' });
  return `
    <div class="quick-banner">
      <div><b>Lighter week</b><span>Half the sets, a bit less weight, until ${day}. Progress restarts from here.</span></div>
      <button class="btn btn-secondary btn-inline" onclick="endLightWeek()">End it</button>
    </div>`;
}

/* ---- Stuck lifts ---- */
function getLadder() {
  const l = readJSON(LADDER_KEY, {});
  return l && typeof l === 'object' && !Array.isArray(l) ? l : {};
}

function noteLadder(name, step) {
  const l = getLadder();
  l[name] = { step, at: Date.now() };
  localStorage.setItem(LADDER_KEY, JSON.stringify(l));
}

// No new best in the last 3 sessions, trained in the last 3 weeks, and 3 sessions given to the last change
function stalledLifts(history = getHistory(), now = Date.now()) {
  const ladder = getLadder();
  // A new program changes weights, reps and order: three sessions of it before anything counts as stuck
  const program = getProgram();
  const started = program ? bwDateMs(program.startDate) : 0;
  const out = [];
  planNames().forEach(name => {
    if (gearFor({ name }).assist) return;
    const { weighted, points } = liftSeries(name, history);
    if (points.length < STALL_SESSIONS + 1 || now - points[points.length - 1].t > 21 * DAY_MS) return;
    const recent = points.slice(-STALL_SESSIONS).map(p => p.v);
    const before = Math.max(...points.slice(0, -STALL_SESSIONS).map(p => p.v));
    if (Math.max(...recent) > before + 0.05) return;
    const l = ladder[name];
    const from = Math.max(l ? l.at : 0, started);
    const since = from ? points.filter(p => p.t >= from).length : STALL_SESSIONS;
    out.push({ name, before, recent, weighted, waiting: since < STALL_SESSIONS, falling: recent[2] < before * 0.95 });
  });
  return out;
}

/* The next step for a stuck lift: { step, title, body, label, apply() → undo } */
function ladderStep(stall) {
  const { name } = stall;
  const spots = planSpots(name);
  if (!spots.length) return null;
  const ex = spots[0].ex;
  const last = getLadder()[name];
  const steps = ['rest', 'set', 'light', 'swap'];
  for (let i = last ? steps.indexOf(last.step) + 1 : 0; i < steps.length; i++) {
    const step = steps[i];
    if (step === 'rest' && ex.rest < 180) {
      const to = Math.min(180, ex.rest + 30);
      return { step, title: `Rest ${fmtClock(to)} instead of ${fmtClock(ex.rest)}`, body: 'More rest means more reps on the next set, and those reps are what gets the weight moving again.', label: `Use ${fmtClock(to)}`, apply: () => changeInPlan(name, e => ({ rest: Math.min(180, e.rest + 30) })) };
    }
    if (step === 'set' && ex.sets < 4 && !ex.sides) {
      const spot = spots[0];
      return { step, title: `One more set: ${ex.sets + 1} instead of ${ex.sets}`, body: 'A little more work is the usual fix when rest and food are fine.', label: 'Add a set', apply: () => editPlanDay(spot.d, exs => { exs[spot.i] = { ...exs[spot.i], sets: exs[spot.i].sets + 1 }; }) };
    }
    if (step === 'light') return { step, title: 'Drop 10% once, then build back up', body: 'One lighter session clears fatigue, and you usually come back past the old number.', label: 'Go lighter once', apply: () => {} };
    if (step === 'swap' && ex.alt && ex.alt.name && localStorage.getItem(swapKey(spots[0].d, spots[0].i)) !== 'true') {
      return { step, title: `Swap to ${escapeHtml(ex.alt.name)} for 6 weeks`, body: 'A new angle gives the muscle a new challenge. Your numbers here are kept for when you come back.', label: 'Swap it', blocked: spots.some(s => dayHasDraft(s.d)) ? 'Finish today\'s sets first' : '', apply: () => spots.forEach(s => { if (s.ex.alt && s.ex.alt.name === ex.alt.name) localStorage.setItem(swapKey(s.d, s.i), 'true'); }) };
    }
  }
  return null;
}

function runLadder(stall, fix) {
  const keys = [PLAN_KEY, LADDER_KEY, ...planSpots(stall.name).map(s => swapKey(s.d, s.i))];
  return withUndo(keys, () => { fix.apply(); noteLadder(stall.name, fix.step); });
}

// Just told to go lighter once on this lift, and it hasn't been trained since
function ladderLight(name, last) {
  const l = getLadder()[name];
  return !!l && l.step === 'light' && !!last && !getHistory().some(s => s.id > l.at && s.exercises.some(e => e.name === name));
}

// Swapped for 6 weeks: offer the way back
function swapBackTips(now) {
  const ladder = getLadder();
  return Object.entries(ladder).filter(([, l]) => l.step === 'swap' && now - l.at > 42 * DAY_MS).map(([name]) => {
    const spots = planSpots(name).filter(s => localStorage.getItem(swapKey(s.d, s.i)) === 'true');
    if (!spots.length) return null;
    return {
      id: `swapback:${name}`, tone: 'info', title: `Back to ${escapeHtml(name)}?`,
      body: 'Six weeks on the swap is up. Start a step below your old best and beat it.', why: 'You swapped it when it was stuck.', source: '',
      action: { label: 'Swap back', blocked: spots.some(s => dayHasDraft(s.d)) ? 'Finish today\'s sets first' : '', run: () => withUndo([LADDER_KEY, ...spots.map(s => swapKey(s.d, s.i))], () => { spots.forEach(s => localStorage.removeItem(swapKey(s.d, s.i))); const l = getLadder(); delete l[name]; localStorage.setItem(LADDER_KEY, JSON.stringify(l)); }) }
    };
  }).filter(Boolean);
}

const lowProtein = () => { const a = foodAverage(7); const t = foodTargets(); return a.n >= 3 && t.good > 0 && a.p < t.good ? { avg: Math.round(a.p), n: a.n, good: t.good } : null; };

function stallTips(history, now) {
  if (lightWeek()) return [];
  const stalled = stalledLifts(history, now).filter(s => !s.waiting);
  if (!stalled.length) return [];
  const num = (v, s) => `${fmtNum(Math.round(v * 10) / 10)}${s.weighted ? ' kg' : ' reps'}`;
  if (stalled.length >= 3 && !hadLightWeek(now) && !recentBreak(history, now)) {
    return [{
      id: `plateau:many:${stalled.map(s => s.name).join('|')}`, tone: 'warn',
      title: `${stalled.length} lifts are stuck. Time for a lighter week`,
      body: 'Several at once means tired, not weak. Half the sets and a little less weight for 7 days, then push on.',
      why: `No new best in 3 sessions: ${stalled.map(s => escapeHtml(s.name)).join(', ')}.`, source: COACH_SOURCES.deload,
      action: { label: 'Start a lighter week', blocked: programData.some((_, d) => dayHasDraft(d)) ? 'Finish today\'s workout first' : '', run: () => withUndo([LIGHT_KEY, LADDER_KEY], () => { startLightWeek(); stalled.forEach(s => noteLadder(s.name, (getLadder()[s.name] || {}).step || '')); }) }
    }];
  }
  const food = lowProtein();
  // One lift at a time: the one furthest under its best; the next one's turn comes after
  const worst = [...stalled].sort((a, b) => Math.max(...a.recent) / a.before - Math.max(...b.recent) / b.before)[0];
  return [worst].map(s => {
    const why = `Best ${s.weighted ? 'est. 1RM ' : ''}${num(s.before, s)}; last 3 sessions ${s.recent.map(v => num(v, s)).join(', ')}.`;
    if (food) return { id: `stall:food:${s.name}`, tone: 'info', title: `${escapeHtml(s.name)} is stuck, and protein is low`, body: `Fix food before the exercise. Get your average to ${food.good} g or more for two weeks.`, why: `${why} Protein averages ${food.avg} g over ${food.n} logged days.`, source: '' };
    const fix = ladderStep(s);
    if (!fix) return { id: `plateau:${s.name}:${Math.round(s.before)}`, tone: 'info', title: `${escapeHtml(s.name)} is stuck`, body: 'You\'ve tried the usual steps. Swap it in the plan for something you enjoy more.', why, source: '' };
    return { id: `stall:${s.name}:${fix.step}`, tone: 'warn', title: `${escapeHtml(s.name)} is stuck. ${fix.title}`, body: fix.body, why, source: fix.step === 'light' ? COACH_SOURCES.deload : fix.step === 'set' ? COACH_SOURCES.volume : '', action: { label: fix.label, blocked: fix.blocked || '', run: () => runLadder(s, fix) } };
  });
}

/* ---- Goals reached early ---- */
function goalTips(history) {
  const out = [];
  const seen = new Set();
  programData.forEach((day, d) => day.exercises.forEach((ex, i) => {
    if (!ex.goal || seen.has(ex.name) || localStorage.getItem(swapKey(d, i)) === 'true') return;
    seen.add(ex.name);
    const goal = exerciseGoal(ex);
    const last = getLastPerformance(ex.name, history);
    const p = goalProgress(goal, last);
    if (!p || !p.reached) return;
    const next = goal.kg ? { weight: Math.max(goal.kg, toStep(goal.kg * 1.08, ex), goal.kg + stepFor(ex)), reps: goal.reps } : { reps: goal.reps + Math.max(2, Math.round(goal.reps * 0.2)) };
    const label = goalLabel(exerciseGoal({ ...ex, goal: next }));
    out.push({
      id: `goal:${ex.name}:${goalLabel(goal)}`, tone: 'good', title: `Goal reached: ${escapeHtml(ex.name)}, ${goalLabel(goal)}`,
      body: `That was the target for the end. Next one: ${label}?`, why: `Last time: ${p.best.weight > 0 ? `${fmtKg(p.best.weight)} kg × ` : ''}${p.best.reps}.`, source: '',
      action: { label: `Aim for ${label}`, run: () => withUndo([PLAN_KEY], () => changeInPlan(ex.name, () => ({ goal: next }))) }
    });
  }));
  return out.slice(0, 1);
}

/* ---- The two-week check-in ---- */
function getCheckins() {
  const list = readJSON(CHECKIN_KEY, []);
  return Array.isArray(list) ? list.filter(c => c && /^\d{4}-\d{2}-\d{2}$/.test(c.date)) : [];
}

function checkinDue(history = getHistory(), now = Date.now()) {
  const trained = history.filter(s => s.exercises.length);
  if (trained.length < 4) return false;
  const last = getCheckins().pop();
  const program = getProgram();
  const start = last ? bwDateMs(last.date) : Math.max(trained[trained.length - 1].id, program ? bwDateMs(program.startDate) : 0);
  return now - start >= CHECKIN_DAYS * DAY_MS && now - trained[0].id < 21 * DAY_MS;
}

/* The plan's own body targets for the program: milestones [{ week, weight, waist, arm }] */
function milestoneNow(now = new Date()) {
  const plan = getCustomPlan();
  const status = programStatus(getProgram(), now);
  if (!plan || !Array.isArray(plan.milestones) || !status) return null;
  return plan.milestones.find(m => m.week >= status.week) || plan.milestones[plan.milestones.length - 1] || null;
}

/* How lifts moved: the best of the last 2 weeks against the best of the 4 weeks before */
function liftMoves(names, history, now) {
  let up = 0; let down = 0; let all = 0;
  names.forEach(name => {
    const { points } = liftSeries(name, history);
    const a = points.filter(p => now - p.t <= 14 * DAY_MS).map(p => p.v);
    const b = points.filter(p => now - p.t > 14 * DAY_MS && now - p.t <= 42 * DAY_MS).map(p => p.v);
    const base = b.length ? Math.max(...b) : a.length >= 2 ? a[0] : null;
    if (!a.length || !base) return;
    all++;
    const ch = Math.max(...(b.length ? a : a.slice(1))) / base - 1;
    if (ch > 0.005) up++;
    else if (ch < -0.05) down++;
  });
  return { up, down, all };
}

/* Arm or chest flat for 8 weeks while its lifts aren't climbing either: one more set for the muscle that gets the
   least, at most once every 6 weeks. { size, d, i, ex } or null. */
function growthStall(history = getHistory(), now = Date.now()) {
  const planned = plannedSetsByMuscle();
  for (const key of Object.keys(SIZE_MUSCLES)) {
    const size = sizeTrend(key, now);
    if (!size || !size.flat || changedWithin(`#grow:${key}`, 42, now)) continue;
    const muscles = SIZE_MUSCLES[key].filter(m => planned[m] > 0 && planned[m] < 20).sort((a, b) => planned[a] - planned[b]);
    const moves = liftMoves(planNames().filter(n => SIZE_MUSCLES[key].includes(exerciseMuscle(n))), history, now);
    if (moves.all && moves.up >= moves.all / 2) continue;
    for (const m of muscles) {
      for (let d = 0; d < programData.length; d++) {
        const i = programData[d].exercises.findIndex(e => exerciseMuscle(e.name) === m && Number(e.sets) < 4 && !e.sides && !careLoads(e));
        if (i >= 0) return { size, d, i, ex: programData[d].exercises[i], key };
      }
    }
  }
  return null;
}

/* The facts, each { key, label, value, state: good | ok | off | none, note } */
function checkinFacts(history = getHistory(), now = Date.now()) {
  const profile = getProfile() || {};
  const goalType = GOAL_TYPES[profile.goalType] ? profile.goalType : 'recomp';
  const m = milestoneNow(new Date(now));
  const facts = {};
  // Weight: the trend, not the number
  const bw = getBodyweight();
  const fresh = bw.length && now - bwDateMs(bw[bw.length - 1].dateStr) <= 10 * DAY_MS;
  const rate = fresh ? weeklyRate(bw) : null;
  if (rate == null) facts.weight = { label: 'Weight', value: 'Not enough weigh-ins', state: 'none', note: 'Two or three mornings a week show the trend.' };
  else {
    const kg = movingAverage(bw).pop().y;
    const pct = rate / kg * 100;
    const pace = goalType === 'recomp' ? { lo: -0.7, hi: 0.15 } : WEIGHT_PACE[goalType];
    facts.weight = { label: 'Weight', value: `${rate > 0.02 ? '+' : rate < -0.02 ? '−' : '±'}${fmtNum(Math.abs(Math.round(rate * 100) / 100))} kg a week`, state: pct >= pace.lo && pct <= pace.hi ? 'good' : 'off', rate, pct, kg, note: `Average ${fmtNum(kg)} kg${m && m.weight ? `, aiming for ${fmtNum(m.weight)} by week ${m.week}` : ''}` };
  }
  // Waist
  const w = measureChange('waist');
  const lastWaist = measureSeries('waist').pop();
  if (!lastWaist || now - lastWaist.x > 21 * DAY_MS) facts.waist = { label: 'Waist', value: 'Measure today', state: 'none', note: 'At the navel, breath out.', action: 'openMeasureSheet()' };
  else {
    const extra = waistExcess(now);
    const tooMuch = !!extra && extra.cm >= WAIST_EXTRA;
    facts.waist = { label: 'Waist', extra: extra ? extra.cm : null, value: `${fmtNum(lastWaist.y)} cm${w ? ` (${w.delta > 0 ? '+' : w.delta < 0 ? '−' : '±'}${fmtNum(Math.abs(w.delta))})` : ''}`, state: !w ? 'ok' : goalType === 'gain' ? (tooMuch ? 'off' : 'ok') : w.delta < 0 ? 'good' : w.delta >= 1 ? 'off' : 'ok', delta: w ? w.delta : null, note: goalType === 'gain' && tooMuch ? `${fmtNum(extra.cm)} cm more than your weight explains` : m && m.waist ? `Aiming for ${fmtNum(m.waist)} by week ${m.week}` : '' };
  }
  // Arm and chest: only a long, flat line says anything
  const sizes = Object.keys(SIZE_MUSCLES).map(k => sizeTrend(k, now)).filter(Boolean);
  if (sizes.length) {
    const label = sizes.map(x => x.label).join(' and ').toLowerCase();
    facts.size = { label: label.charAt(0).toUpperCase() + label.slice(1), value: `${sizes.map(x => fmtNum(x.y)).join(' · ')} cm`, state: sizes.some(x => x.flat) ? 'off' : sizes.some(x => x.change >= x.y * 0.01) ? 'good' : 'ok', note: sizes.some(x => x.days >= 14) ? sizes.filter(x => x.days >= 14).map(x => `${sizes.length > 1 ? `${x.label} ` : ''}${signed(x.change)}`).join(', ') + ` in ${Math.round(Math.max(...sizes.map(x => x.days)) / 7)} weeks` : 'Measure again in two weeks' };
  }
  // Lifts: each one's best of the last 2 weeks against its best of the 4 weeks before
  const { up, down, all } = liftMoves(planNames(), history, now);
  facts.lifts = all ? { label: 'Lifts going up', value: `${up} of ${all}`, state: up >= all / 2 ? 'good' : recentBreak(history, now) ? 'ok' : down >= 3 || up < all / 4 ? 'off' : 'ok', up, down, all, note: down ? (recentBreak(history, now) ? 'Coming back after the break' : `${down} lower than before`) : '' } : { label: 'Lifts', value: 'Too early to say', state: 'none', note: '' };
  // Turning up: the last two full weeks (or this one, early on)
  const { target, min } = weekRule();
  const monday = startOfWeek(new Date(now)).getTime();
  const weeks = [1, 2].map(k => { const d = new Date(monday); d.setDate(d.getDate() - 7 * k); return weekCount(d.getTime(), history); }).filter(c => c.full + c.quick > 0 || history.some(s => s.id < monday - 14 * DAY_MS));
  const kept = weeks.filter(c => c.n >= min).length;
  facts.weeks = { label: 'Workouts', value: weeks.length ? weeks.map(c => `${c.full + c.quick}`).reverse().join(' and ') + ` a week` : 'Week 1', state: !weeks.length ? 'ok' : kept === weeks.length ? 'good' : kept ? 'ok' : 'off', kept, of: weeks.length, note: `Aim ${target}, ${min} keeps it` };
  // Food
  const a = foodAverage(14);
  const t = foodTargets();
  facts.food = a.n < 4 ? { label: 'Protein', value: a.n ? `Only ${a.n} day${a.n === 1 ? '' : 's'} logged` : 'Not logged', state: 'none', n: a.n, note: 'Four logged days in two weeks are enough to read.' } : { label: 'Protein', value: `${Math.round(a.p)} g a day`, state: a.p >= t.good ? 'good' : a.p >= t.floor ? 'ok' : 'off', n: a.n, avg: a.p, note: `${a.n} days logged, target ${t.protein} g` };
  // Steps, when they come in: how much you move, never a pass or fail
  const st = activityAverage('s', 14);
  if (st.n >= 7) facts.steps = { label: 'Steps', value: `${(Math.round(st.avg / 100) * 100).toLocaleString('en-US')} a day`, state: 'none', avg: st.avg, note: '' };
  // Joint
  const care = getCare();
  if (care) {
    const bad = care.log.filter(l => l.v > 0 && now - bwDateMs(l.date) <= 14 * DAY_MS).length
      + history.filter(s => now - s.id <= 14 * DAY_MS && s.exercises.some(e => e.pain > 0 && careLoads(e, care))).length;
    const n = careName(care);
    facts.joint = { label: n.charAt(0).toUpperCase() + n.slice(1), value: bad ? `Sore ${bad} time${bad === 1 ? '' : 's'}` : 'Calm', state: bad >= 2 ? 'off' : bad ? 'ok' : 'good', bad, note: '' };
  }
  return facts;
}

/* One change, by priority. sleep: 0 good, 1 so-so, 2 bad (from the logged nights when
   there are at least 7 in two weeks, and yours to change). look: what you saw in the photos (leaner, same, softer) */
function checkinAdvice(facts, sleep, history = getHistory(), now = Date.now(), look = null) {
  const f = facts;
  const t = foodTargets();
  const slept = sleepLately(14, now);
  if (f.joint && f.joint.bad >= 2) {
    return { key: 'joint', title: `Give your ${careName()} two calm weeks`, body: 'Hold the weights that load it, shorten the movement, and skip the extra set. If it isn\'t clearly better by the next check-in, see a physio.', why: `It was sore or hurt ${f.joint.bad} times in two weeks.` };
  }
  const tired = (f.lifts.down >= 3 || (sleep === 2 && f.lifts.state === 'off')) && !recentBreak(history, now);
  if (tired && !lightWeek() && !hadLightWeek(now)) {
    return { key: 'light', title: 'Take one lighter week', body: 'Half the sets and a little less weight for 7 days. Then push again.', why: `${f.lifts.down} lifts are lower than before${sleep === 2 ? ', and you\'ve slept badly' : ''}. That's tiredness, not lost muscle.`, action: { label: 'Start a lighter week', blocked: programData.some((_, d) => dayHasDraft(d)) ? 'Finish today\'s workout first' : '', run: () => withUndo([LIGHT_KEY], startLightWeek) } };
  }
  if (sleep === 2) return { key: 'sleep', title: 'Sleep is the change this time', body: 'Pick a time to put the phone away and keep it for two weeks. Nothing in the plan does as much for fat loss and strength.', why: slept.n >= 7 && slept.state === 2 ? `You averaged ${fmtSleep(slept.avg)} over ${slept.n} nights. Enough starts at 7 hours.` : 'You said you\'ve slept badly.' };
  if (f.weeks.state === 'off' && f.weeks.of) {
    const next = programData[upNextDayIdx()];
    return { key: 'show', title: 'Just get the next one in', body: `Decide now when: "After work on …, I go straight to the gym." ${escapeHtml(next.title)} is next, and 30 minutes counts.`, why: `Neither of the last ${f.weeks.of === 2 ? 'two weeks' : 'weeks'} reached ${weekRule().min} workouts. The plan is fine; it only works when it happens.` };
  }
  if (f.food.state === 'none') return { key: 'log', title: 'Log food on 3 days a week', body: 'Only protein matters. The tiles on the Workout tab take a few seconds.', why: `${f.food.value}. Without it, nobody can tell whether food or training needs the change.` };
  if (f.food.avg < t.good) {
    const gap = Math.round(t.good - f.food.avg);
    const idea = gapIdea(gap);
    return { key: 'protein', title: `${gap} g more protein a day`, body: `${idea ? `${idea.charAt(0).toUpperCase()}${idea.slice(1)}. ` : ''}Same on days off.`, why: `You average ${Math.round(f.food.avg)} g. Most of the benefit starts at ${t.good} g.` };
  }
  // Weight and waist together: the scale alone never decides on a recomp
  const targets = nutritionTargets(getProfile() || {});
  if (targets && f.weight.state !== 'none' && !kcalChangedLately(now)) {
    const goalType = (getProfile() || {}).goalType || 'recomp';
    const setKcal = (kcal, title, why) => ({
      key: 'kcal', title, why, body: `${kcal > targets.calories ? 'Add it from rice, roti or fruit around training.' : 'Take it from oil, rice or snacks, never from protein.'} New target: ${kcal.toLocaleString('en-US')} kcal.${kcal < targets.calories && f.steps ? ` Rather eat the same? About 3,000 more steps a day does much the same (you do ${f.steps.value.replace(' a day', '')} now).` : ''}`,
      action: { label: `Use ${kcal.toLocaleString('en-US')} kcal`, run: () => setKcalTarget(kcal) }
    });
    const round = n => Math.round(n / 50) * 50;
    if (goalType !== 'gain' && f.weight.pct < (goalType === 'lose' ? -1 : -0.7)) return setKcal(round(targets.calories + 200), 'Eat a little more: 200 kcal', `You're losing ${fmtNum(Math.abs(Math.round(f.weight.rate * 100) / 100))} kg a week. That fast costs muscle.`);
    // Gaining: the waist may follow the weight, not run ahead of it. Your own eyes count as half the proof
    const extra = f.waist.extra;
    if (goalType === 'gain' && extra != null && trimmedKcal() && (extra >= WAIST_EXTRA || (look === 'softer' && extra >= 0.5))) return setKcal(trimmedKcal(), 'Trim 150 kcal a day', `Your waist grew ${fmtNum(extra)} cm more than your weight explains${look === 'softer' ? ', and you look softer in the photos' : ''}.`);
    const waistFalling = f.waist.delta != null && f.waist.delta <= -0.5;
    const span = getBodyweight().length ? now - bwDateMs(getBodyweight()[0].dateStr) : 0;
    if (goalType !== 'gain' && f.weight.rate > -0.1 && !waistFalling && look !== 'leaner' && span >= 21 * DAY_MS && f.waist.state !== 'none' && targets.calories >= 1650) return setKcal(round(targets.calories - 150), 'Trim 150 kcal a day', `Weight ${f.weight.value}, waist ${f.waist.value}. Neither is moving down.`);
    if (goalType === 'gain' && f.weight.pct < 0.1) return setKcal(round(targets.calories + 150), 'Eat 150 kcal more', 'Your weight isn\'t going up.');
  }
  const stall = stalledLifts(history, now).find(s => !s.waiting);
  if (stall) {
    const fix = ladderStep(stall);
    if (fix) return { key: 'stall', title: `${escapeHtml(stall.name)}: ${fix.title.charAt(0).toLowerCase()}${fix.title.slice(1)}`, body: fix.body, why: 'No new best in 3 sessions, while food and turning up are fine.', action: { label: fix.label, blocked: fix.blocked || '', run: () => runLadder(stall, fix) } };
  }
  const grow = growthStall(history, now);
  if (grow) {
    const { size, d, i, ex } = grow;
    return { key: 'grow', title: `One more set of ${escapeHtml(ex.name)}: ${Number(ex.sets) + 1} instead of ${ex.sets}`, body: 'A little more work for the muscle that gets the least. Give it 6 weeks before you judge it.', why: `${size.label} ${fmtNum(size.y)} cm: no real change in ${Math.round(size.days / 7)} weeks, and its lifts aren't climbing. Protein is fine, so it's the training.`,
      action: { label: 'Add a set', run: () => withUndo([PLAN_KEY, LADDER_KEY], () => { editPlanDay(d, exs => { exs[i] = { ...exs[i], sets: Number(exs[i].sets) + 1 }; }); noteLadder(`#grow:${grow.key}`, 'set'); }) } };
  }
  return { key: 'none', title: 'Change nothing', body: 'It\'s working. The next two weeks are the same again, a little heavier.', why: 'No signal is off.' };
}

function checkinVerdict(facts) {
  const list = Object.values(facts);
  const known = list.filter(f => f.state !== 'none');
  const off = known.filter(f => f.state === 'off').length;
  if (known.length < 3) return { key: 'early', label: 'Early days' };
  return off === 0 ? { key: 'good', label: 'On track' } : off === 1 ? { key: 'near', label: 'Nearly there' } : { key: 'off', label: 'Time to adjust' };
}

let checkin = null; // { facts, sleep, advice, look, photos: { then, now } | { now } | {} }

function checkinCardHtml() {
  if (!checkinDue()) return '';
  return `
    <button class="checkin-card" onclick="openCheckin()">
      <span><b>Your two-week check-in</b><i>What changed, and one thing to do next</i></span>${icon('chevron', 2.4)}
    </button>`;
}

function openCheckin() {
  checkin = { facts: checkinFacts(), sleep: null, advice: null, look: null, photos: null };
  const slept = sleepLately();
  if (slept.n >= 7) checkin.sleep = slept.state;
  haptic('light');
  weighCheckin();
  openSheet('checkin-sheet');
  checkinPhotos();
}

function pickSleep(v) {
  checkin.sleep = v;
  haptic('light');
  weighCheckin();
}

// What you see in the photos: one more signal, never the only one
const LOOKS = { leaner: 'good', same: 'ok', softer: 'off' };

function pickLook(v) {
  checkin.look = v;
  haptic('light');
  weighCheckin();
}

function weighCheckin() {
  const { sleep, look } = checkin;
  checkin.facts = checkinFacts();
  if (look) checkin.facts.photos = { label: 'Photos', value: look.charAt(0).toUpperCase() + look.slice(1), state: LOOKS[look], note: 'What you saw' };
  checkin.advice = sleep === null ? null : checkinAdvice(checkin.facts, sleep, getHistory(), Date.now(), look);
  renderCheckin();
}

/* Then and now: the newest photo (up to 3 weeks old) beside the oldest of the same view, at least 2 weeks before it */
let checkinUrls = [];

async function checkinPhotos() {
  if (!checkin || !openSheets.includes(document.getElementById('checkin-sheet'))) return;
  const photos = await listPhotos();
  if (!checkin) return;
  checkinUrls.forEach(u => URL.revokeObjectURL(u));
  checkinUrls = [];
  const shot = p => { const url = URL.createObjectURL(p.blob); checkinUrls.push(url); return { url, date: shortDate(bwDateMs(p.dateStr)), pose: p.pose }; };
  const fresh = photos.filter(p => Date.now() - bwDateMs(p.dateStr) <= 21 * DAY_MS);
  const before = n => photos.filter(p => p.pose === n.pose && bwDateMs(n.dateStr) - bwDateMs(p.dateStr) >= 14 * DAY_MS).pop();
  const now = fresh.find(before) || fresh[0];
  const then = now && before(now);
  checkin.photos = now ? { now: shot(now), ...(then ? { then: shot(then) } : {}) } : {};
  renderCheckin();
}

function checkinPhotosHtml() {
  const { photos, look } = checkin;
  if (!photos) return '';
  const fig = (p, label) => `<figure><img src="${p.url}" alt="${label}: ${p.pose} photo, ${p.date}"><figcaption>${label} · ${p.date}</figcaption></figure>`;
  if (!photos.now) return `<div class="ck-photo-ask"><span>No photo from the last three weeks.</span><button class="btn btn-secondary btn-inline" onclick="pickPhoto()">Add one</button></div>`;
  if (!photos.then) return '<div class="ck-photo-ask"><span>Photo saved. The next check-in shows it beside a new one.</span></div>';
  return `
    <div class="fin-label" id="look-label">Then and now: how do you look?</div>
    <div class="photo-pair two ck-photos">${fig(photos.then, 'Then')}${fig(photos.now, 'Now')}</div>
    <div class="care-btns" role="group" aria-labelledby="look-label">${Object.keys(LOOKS).map(l => `<button aria-pressed="${look === l}" onclick="pickLook('${l}')">${l.charAt(0).toUpperCase()}${l.slice(1)}</button>`).join('')}</div>`;
}

function renderCheckin() {
  const { facts, sleep, advice } = checkin;
  const verdict = checkinVerdict(facts);
  const slept = sleepLately();
  const status = programStatus(getProgram());
  document.getElementById('checkin-title').textContent = advice ? verdict.label : 'Your check-in';
  document.getElementById('checkin-title').className = `sheet-title ck-${advice ? verdict.key : ''}`;
  document.getElementById('checkin-sub').textContent = status && !status.ended ? `Week ${status.week} of ${status.weeks}` : 'The last two weeks';
  document.getElementById('checkin-body').innerHTML = `
    <div class="ck-rows">${Object.values(facts).map(f => `
      <div class="ck-row">
        <span class="ck-dot ${f.state}" aria-hidden="true">${f.state === 'good' ? icon('check', 3.2) : f.state === 'off' ? '!' : ''}</span>
        <span class="ck-label">${f.label}${f.note ? `<i>${f.note}</i>` : ''}</span>
        ${f.action ? `<button class="ck-do" onclick="closeSheet('checkin-sheet'); ${f.action}">${f.value}</button>` : `<b>${f.value}</b>`}
      </div>`).join('')}
    </div>
    ${checkinPhotosHtml()}
    <div class="fin-label" id="sleep-label">How have you slept?${slept.n >= 7 ? ` <span class="muted">${fmtSleep(slept.avg)} a night, ${slept.n} nights</span>` : ''}</div>
    <div class="care-btns" role="group" aria-labelledby="sleep-label">${['Well', 'So-so', 'Badly'].map((l, v) => `<button aria-pressed="${sleep === v}" onclick="pickSleep(${v})">${l}</button>`).join('')}</div>
    ${advice ? `
      <div class="ck-advice">
        <div class="ck-kicker">${advice.key === 'none' ? 'Your next two weeks' : 'One thing to change'}</div>
        <div class="ck-title">${advice.title}</div>
        <div class="ck-text">${advice.body}</div>
        <div class="ck-text"><b>Why:</b> ${advice.why}</div>
      </div>
      <div class="sheet-actions">
        ${advice.action && advice.action.blocked ? `<div class="cc-blocked">${advice.action.blocked}</div>` : `<button class="btn btn-primary btn-xl btn-block hero-start" onclick="acceptCheckin(true)">${advice.action ? advice.action.label : advice.key === 'none' ? 'Keep going' : 'I\'ll do that'}</button>`}
        ${advice.key === 'none' ? '' : '<button class="btn btn-ghost" onclick="acceptCheckin(false)">Not now</button>'}
      </div>` : ''}`;
}

function acceptCheckin(yes) {
  const { advice, sleep, facts, look } = checkin;
  const undo = yes && advice.action ? advice.action.run() : null;
  const list = [...getCheckins(), { date: localDateStr(new Date()), verdict: checkinVerdict(facts).key, sleep, ...(look ? { look } : {}), change: advice.key, title: advice.title.replace(/<[^>]+>/g, ''), accepted: !!yes }];
  localStorage.setItem(CHECKIN_KEY, JSON.stringify(list.slice(-60)));
  closeSheet('checkin-sheet');
  haptic('success');
  const refresh = () => { initNav(); renderWorkout(); if (currentView === 'progress') renderProgress(); };
  refresh();
  showToast(!yes ? 'Fine. Next check-in in two weeks.' : advice.action ? 'Done. Next check-in in two weeks.' : 'Good. Next check-in in two weeks.', undo ? { actionLabel: 'Undo', onAction: () => { undo(); refresh(); showToast('Change undone'); } } : {});
}

// Coach card on Progress: the last check-in, and a way to do one now
function checkinLineHtml() {
  const last = getCheckins().pop();
  const names = { good: 'On track', near: 'Nearly there', off: 'Time to adjust', early: 'Early days' };
  const enough = getHistory().filter(s => s.exercises.length).length >= 4;
  if (!last && !enough) return '';
  return `<div class="ck-line"><span>${last ? `<b>${shortDate(bwDateMs(last.date))}: ${names[last.verdict] || ''}</b>${escapeHtml(last.title)}${last.accepted ? '' : ' (not now)'}` : '<b>Check-in</b>Everything together, one change'}</span><button class="btn btn-secondary btn-inline" onclick="openCheckin()">Check in now</button></div>`;
}
