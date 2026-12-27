/* The training week: how many days you aim for, how few still keep the week, which day comes next, and quick
   workouts for low-energy days.
   - A plan can carry week: { min }: aim for every day of the plan, and `min` days still keep the week. The first
     `min` days are the core (every muscle is in them); the last ones make it a full week. They're never called
     optional: the target on screen is always the full number.
   - Weeks kept are counted, never "days in a row": a broken streak on screen makes people less keen to go on, and
     a spare day in the week helps them carry on after a miss.
   - A quick workout is today's day cut to its 3 key exercises (about 30 minutes). It counts as turning up, at most
     twice a week, so it can't quietly become the plan. It always offers the next exercise, and the full day. */
const QUICK_COUNT = 3;
const QUICK_PER_WEEK = 2;
const QUICK_MS = 12 * 3600e3;

/* { target, min, own }: own = the plan says so itself (then the next day follows the core-first order) */
function weekRule() {
  const schedule = getSchedule();
  const target = Math.max(1, schedule ? schedule.filter((_, w) => scheduledDay(w, schedule) !== null).length : programData.length);
  const plan = getCustomPlan();
  const min = plan && plan.week ? parseInt(plan.week.min, 10) : NaN;
  const own = min >= 1 && min <= target;
  // Without a rule of its own, a week of 3 or more days has one day to spare
  return { target, min: own ? min : target >= 3 ? target - 1 : target, own };
}

function weekSessions(startMs, history = getHistory()) {
  const end = new Date(startMs);
  end.setDate(end.getDate() + 7);
  return history.filter(s => s.id >= startMs && s.id < end.getTime() && s.exercises.length);
}

// { full, quick, n }: n is what counts towards the week (quick ones up to QUICK_PER_WEEK)
function weekCount(startMs, history = getHistory()) {
  const list = weekSessions(startMs, history);
  const quick = list.filter(s => s.quick).length;
  const full = list.length - quick;
  return { full, quick, n: full + Math.min(QUICK_PER_WEEK, quick) };
}

// Weeks (this one once it's kept) with at least the minimum number of workouts
function weeksKept(history = getHistory()) {
  const { min } = weekRule();
  const starts = new Set(history.filter(s => s.exercises.length).map(s => startOfWeek(new Date(s.id)).getTime()));
  return [...starts].filter(t => weekCount(t, history).n >= min).length;
}

// Days left to train this week, today included until today's workout is saved
function trainingDaysLeft(now = new Date()) {
  const today = todaysSession();
  return 7 - weekdayIdx(now) - (today && today.exercises.length ? 1 : 0);
}

/* What the home card says about the week: plain numbers, the full week as the aim, never a telling-off */
function weekMessage(history = getHistory()) {
  const { target, min } = weekRule();
  const { n, quick } = weekCount(startOfWeek(new Date()).getTime(), history);
  const left = trainingDaysLeft();
  const back = welcomeBack(history);
  if (back) return back;
  const more = k => `${k} more workout${k === 1 ? '' : 's'}`;
  let title;
  let sub;
  if (n >= target) {
    title = 'Full week done';
    sub = target > min ? `All ${target}. That's the week that builds you.` : 'Every workout of your plan.';
  } else if (n >= min) {
    title = `Week kept. ${target - n === 1 ? 'One' : target - n} to go for the full ${target}`;
    sub = left >= target - n ? 'You\'re this close. Finish it.' : 'Rest up; the full week starts again on Monday.';
  } else if (left >= target - n) {
    title = `${target - n} workout${target - n === 1 ? '' : 's'} to go this week`;
    sub = min < target ? `Aim for ${target}. ${min} is the least that keeps the week.` : '';
  } else if (left >= min - n) {
    title = `${more(min - n)} keep${min - n === 1 ? 's' : ''} the week`;
    sub = `${left} day${left === 1 ? '' : 's'} left. A 30-minute one counts.`;
  } else {
    title = 'Every session still counts';
    sub = left ? 'One today makes next week easier to start.' : 'A new week starts on Monday.';
  }
  if (quick > QUICK_PER_WEEK && n < target) sub = `Quick workouts count twice a week, and you've done ${quick}. Make the next one full.`;
  return { title, sub };
}

/* The plan day a saved workout was, or -1. Days are numbered in every plan, so the number alone isn't enough: after a
   change of plan an old "Day 4" may be something else. It has to share an exercise with the day too. */
function sessionPlanDay(s) {
  const i = programData.findIndex(d => d.day === mainDayLabel(s));
  if (i < 0) return -1;
  const names = new Set(programData[i].exercises.flatMap(e => [e.name, e.alt && e.alt.name]));
  return s.exercises.some(e => names.has(e.name) || (e.for && names.has(e.for))) ? i : -1;
}

/* The next day when the plan has its own week rule: core days not done this week, the one trained longest ago
   first (so a missed day comes back before anything repeats), then the days that make it a full week. */
function nextDayByWeek(history = getHistory()) {
  const { min } = weekRule();
  const labels = programData.map(d => d.day);
  const last = {};
  history.forEach(s => {
    if (!s.exercises.length) return;
    [sessionPlanDay(s), s.counts && !s.counts.part ? countedDay(s) : -1].forEach(i => { if (i >= 0 && !last[labels[i]]) last[labels[i]] = s.id; });
  });
  const monday = startOfWeek(new Date()).getTime();
  const doneThisWeek = i => (last[labels[i]] || 0) >= monday;
  const longestAgo = (a, b) => (last[labels[a]] || 0) - (last[labels[b]] || 0) || a - b;
  let all = labels.map((_, i) => i);
  // A joint that's resting: the days that load it wait, if another day can go
  if (careRestUntil()) {
    const calm = all.filter(i => !careDay(i));
    if (calm.some(i => !doneThisWeek(i))) all = calm;
  }
  const core = all.filter(i => i < min && !doneThisWeek(i)).sort(longestAgo);
  if (core.length) return core[0];
  const rest = all.filter(i => i >= min && !doneThisWeek(i));
  if (rest.length) return rest[0];
  return all.filter(i => i < min).sort(longestAgo)[0] || 0;
}

/* Quick workouts */
const quickKey = d => `active_d${d}_quick`;

// { at, picks: [exercise positions] } while today's day is a quick one, else null
function quickOn(dayIdx = currentDayIdx) {
  const q = readJSON(quickKey(dayIdx), null);
  return q && Array.isArray(q.picks) && Date.now() - q.at < QUICK_MS ? q : null;
}

function saveQuick(dayIdx, picks, cap = (quickOn(dayIdx) || {}).cap) {
  const q = quickOn(dayIdx);
  localStorage.setItem(quickKey(dayIdx), JSON.stringify({ at: q ? q.at : Date.now(), picks, ...(cap ? { cap } : {}) }));
}

// Sets per exercise in a quick workout: all of them if they fit in about half an hour at your pace, else two
function quickCap(dayIdx, picks) {
  return dayMinutes({ exercises: picks.map(i => dayAt(dayIdx).exercises[i]) }) > 32 ? 2 : 0;
}

function capSets(ex, cap) {
  return cap && ex.sets > cap ? { ...ex, sets: cap, ...(ex.extra ? { extra: 0 } : {}) } : ex;
}

// A plan exercise left out of today's quick workout (extras you add yourself always show)
function quickHides(dayIdx, exIdx) {
  if (isCustomDay(dayIdx) || exIdx >= dayAt(dayIdx).exercises.length) return false;
  const q = quickOn(dayIdx);
  return !!q && !q.picks.includes(exIdx);
}

/* The 3 that matter most: the plan's own choice (key: true), else the first exercise, then heavy lifts for other
   muscles, then other muscles, then plan order */
function quickPicks(dayIdx) {
  const exs = dayAt(dayIdx).exercises;
  const keyed = exs.map((e, i) => (e.key ? i : -1)).filter(i => i >= 0);
  const picks = keyed.slice(0, QUICK_COUNT);
  const muscles = new Set(picks.map(i => exerciseMuscle(exs[i].name)));
  const take = test => exs.forEach((e, i) => {
    if (picks.length >= QUICK_COUNT || picks.includes(i) || !test(e, exerciseMuscle(e.name))) return;
    picks.push(i);
    muscles.add(exerciseMuscle(e.name));
  });
  if (!picks.length && exs.length) { picks.push(0); muscles.add(exerciseMuscle(exs[0].name)); }
  take((e, m) => COMPOUND_RE.test(e.name) && !muscles.has(m));
  take((e, m) => !muscles.has(m));
  take(() => true);
  return picks.sort((a, b) => a - b);
}

function quickMinutes(dayIdx, picks) {
  const cap = quickCap(dayIdx, picks);
  return Math.min(35, dayMinutes({ exercises: picks.map(i => capSets(dayAt(dayIdx).exercises[i], cap)) }));
}

// Exercises already started today stay in, whatever the picks are
function startedToday(dayIdx) {
  return dayAt(dayIdx).exercises.map((ex, i) => i).filter(i => exerciseTicks(dayIdx, i, getAllExercisesForDay(dayIdx)[i]).sets > 0);
}

function openQuickSheet() {
  const d = isCustomDay() ? upNextDayIdx() : currentDayIdx;
  const picks = quickPicks(d);
  const exs = dayAt(d).exercises;
  const { quick } = weekCount(startOfWeek(new Date()).getTime());
  const lastWasQuick = (getHistory().find(s => s.exercises.length) || {}).quick;
  const note = quick >= QUICK_PER_WEEK
    ? `You've already had ${quick} quick ones this week. This one still does you good, but only ${QUICK_PER_WEEK} count towards your week.`
    : lastWasQuick ? 'Your last one was quick too. Start with these, then see if you have one more in you.' : '';
  document.getElementById('quick-body').innerHTML = `
    <p class="quick-lead">Low energy is fine. Do the first one, then decide about the next.</p>
    <ol class="quick-list">${picks.map(i => `<li><b>${escapeHtml(exs[i].name)}</b><span>${escapeHtml(setsText(capSets(exs[i], quickCap(d, picks))))}</span></li>`).join('')}</ol>
    ${note ? `<p class="quick-note">${note}</p>` : ''}
    <div class="sheet-actions">
      <button class="btn btn-primary btn-xl btn-block hero-start" onclick="startQuick(${d})">Start ${quickMinutes(d, picks)}-minute workout</button>
      <button class="btn btn-secondary" onclick="closeSheet('quick-sheet'); startFull(${d})">I'll do the full one (${dayMinutes(dayAt(d))} min)</button>
    </div>`;
  document.getElementById('quick-title').textContent = `Quick: ${dayAt(d).title}`;
  haptic('light');
  openSheet('quick-sheet');
}

function startQuick(d) {
  closeSheet('quick-sheet');
  // (nothing already logged today is cut)
  const started = startedToday(d);
  saveQuick(d, [...new Set([...quickPicks(d), ...started])].sort((a, b) => a - b), started.length ? 0 : quickCap(d, quickPicks(d)));
  currentDayIdx = d;
  initNav();
  scrollActiveTab();
  if (workoutClock()) renderWorkout();
  else startWorkout();
}

function startFull(d) {
  localStorage.removeItem(quickKey(d));
  currentDayIdx = d;
  initNav();
  scrollActiveTab();
  if (workoutClock()) renderWorkout();
  else startWorkout();
}

// The rest of the day comes back; nothing logged is lost
function endQuick() {
  localStorage.removeItem(quickKey(currentDayIdx));
  haptic('success');
  anchorOn('quick-more');
  renderWorkout();
  showToast('Full workout. Strong choice.');
}

function quickLeftOut(dayIdx = currentDayIdx) {
  const q = quickOn(dayIdx);
  return q ? dayAt(dayIdx).exercises.map((_, i) => i).filter(i => !q.picks.includes(i)) : [];
}

// "Add one": the next exercise of the day joins the quick workout
function addQuickNext() {
  const next = quickLeftOut()[0];
  if (next === undefined) return;
  const q = quickOn();
  saveQuick(currentDayIdx, [...q.picks, next].sort((a, b) => a - b));
  if (loggingNow() === null) focusChoice[currentDayIdx] = next;
  haptic('light');
  anchorOn('quick-more');
  renderWorkout();
  showToast(`${dayAt(currentDayIdx).exercises[next].name} added`);
}

/* On a quick day: what you're doing at the top, and what's left at the end, one tap away */
function quickBannerHtml() {
  const q = quickOn();
  if (!q || isCustomDay()) return '';
  return `
    <div class="quick-banner">
      <div><b>Quick workout</b><span>${q.picks.length} key exercise${q.picks.length === 1 ? '' : 's'}</span></div>
      ${quickLeftOut().length ? '<button class="btn btn-secondary btn-inline" onclick="endQuick()">Do the full one</button>' : ''}
    </div>`;
}

function quickMoreHtml(exs) {
  const left = quickLeftOut();
  if (!quickOn() || isCustomDay() || !left.length) return '<div id="quick-more"></div>';
  const allDone = quickOn().picks.every(i => exerciseAllDone(currentDayIdx, i, exs[i]));
  return `
    <div class="quick-more ${allDone ? 'done' : ''}" id="quick-more">
      <div class="quick-more-title">${allDone ? 'That\'s your quick workout done' : 'Feeling better than you thought?'}</div>
      <div class="quick-more-text">${allDone ? 'You turned up on a hard day. Finish here, or add one more while you\'re warm.' : `Still in the full workout: ${left.map(i => escapeHtml(exs[i].name)).join(', ')}.`}</div>
      <button class="btn btn-secondary" onclick="addQuickNext()">+ Add ${escapeHtml(exs[left[0]].name)}</button>
    </div>`;
}

/* Saved as quick when most of the day was left out. Adding more later the same day can make it a full one. */
function markQuick(session, dayIdx, wasQuick) {
  if (isCustomDay(dayIdx)) return;
  const names = new Set(session.exercises.map(e => e.name));
  const plan = dayAt(dayIdx).exercises;
  const done = plan.filter(e => names.has(e.name) || (e.alt && names.has(e.alt.name))).length;
  if (done >= Math.ceil(plan.length * 0.75)) delete session.quick;
  else if (wasQuick) session.quick = true;
}

/* The line on the summary: what this workout did for the week, and what's next */
function weekSummaryHtml(session) {
  if (!session.exercises.length || sessionDateStr(session) !== localDateStr(new Date())) return '';
  const { target, min } = weekRule();
  const { n } = weekCount(startOfWeek(new Date()).getTime());
  const next = programData[upNextDayIdx()];
  const state = n >= target ? `Full week: ${target} of ${target}.` : n >= min ? `${n} of ${target}. Week kept.` : `${n} of ${target} this week.`;
  return `
    <div class="week-line">
      <b>${session.quick ? 'You turned up when you didn\'t feel like it. That\'s the hard part.' : state}</b>
      <span>${session.quick ? `${state} ` : ''}Next: ${escapeHtml(next.title)}${session.quick ? ', the full version' : session.home && !homeAway() ? ', at the gym if you can' : ''}.</span>
    </div>`;
}

/* Coach: quick workouts becoming the usual ones */
function quickTips(history) {
  const recent = history.filter(s => s.exercises.length).slice(0, 5);
  const quick = recent.filter(s => s.quick).length;
  if (recent.length < 4 || quick < 3) return [];
  return [{
    id: `quick:${recent[0].id}`, tone: 'warn',
    title: 'Quick is becoming your normal',
    body: 'Turning up is the hard part, and you\'re doing it. Growth comes from the full days, though. Make the next one full, on the day and time that\'s easiest for you.',
    why: `${quick} of your last ${recent.length} workouts were quick ones. They hold strength well, but they leave out about half your sets.`,
    source: ''
  }];
}
