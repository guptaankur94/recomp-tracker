/* The Coach card (Progress tab): training advice worked out on this phone from your saved workouts and
   weigh-ins. Each tip is a plain rule with its reason and source, never a black box. Rules:
   stuck lifts → the next fix (js/trainer.js); weekly sets per muscle; program goals on track or behind; a jump in
   training load; and weight change against your goal, with a calorie nudge. Smart suggestions (habits.js)
   are listed below the tips. */
const COACH_KEY = 'recomp_coach';
const TIP_SNOOZE_DAYS = 14;
const SUGGESTION_SNOOZE_DAYS = 30;
const DAY_MS = 864e5;

const COACH_SOURCES = {
  deload: 'Bell et al. 2023, deloading consensus (Sports Medicine – Open)',
  volume: 'Schoenfeld, Ogborn & Krieger 2017, weekly sets meta-analysis (J Sports Sciences)',
  load: 'Foster 2001 (session effort × minutes); Gabbett 2016; but see Impellizzeri 2020: a hint, not a verdict',
  cut: 'Ruiz-Castellano et al. 2021, fat loss in resistance-trained athletes (Nutrients)'
};

function coachDismissed() {
  const c = readJSON(COACH_KEY, {});
  return c && c.dismissed && typeof c.dismissed === 'object' ? c.dismissed : {};
}

function dismissCoach(id, days) {
  const dismissed = coachDismissed();
  const now = Date.now();
  Object.keys(dismissed).forEach(k => { if (dismissed[k] < now) delete dismissed[k]; });
  dismissed[id] = now + days * DAY_MS;
  localStorage.setItem(COACH_KEY, JSON.stringify({ dismissed }));
}

// The muscle an exercise trains: from the library, else guessed from its name (plans from an AI or the
// original plan spell names their own way, e.g. "Incline DB Press"). Most specific words first.
const MUSCLE_WORDS = [
  [/leg curl|hamstring|romanian|\brdls?\b|good morning|nordic|stiff.?leg/i, 'Hamstrings'],
  [/calf|calves/i, 'Calves'],
  [/tricep|pushdown|push-down|skull|close.?grip|diamond|\bdips?\b|french press|overhead (?:\w+ )?ext/i, 'Triceps'],
  [/hip thrust|glute|bridge|kickback|abduct/i, 'Glutes'],
  [/wrist curl|reverse (?:\w+ )?curl|forearm|dead hang/i, 'Forearms'],
    [/curl|\b21s\b/i, 'Biceps'],
  [/lateral raise|rear delt|face pull|shoulder|overhead press|military|\bohp\b|arnold|upright row|delt|pike/i, 'Shoulders'],
  [/plank|crunch|\babs?\b|core|sit.?up|leg raise|knee raise|dead ?bug|pallof|wood ?chop|hollow|russian twist|farmer|carr(?:y|ies)|grip hold/i, 'Core'],
  [/squat|leg press|lunge|leg extension|quad|split|step.?up|hack/i, 'Legs'],
  [/row|pull.?up|chin.?up|pull.?down|\blats?\b|pullover|deadlift|back extension|shrug/i, 'Back'],
  [/bench|chest|fly|flye|pec|push.?up|press/i, 'Chest']
];

function exerciseMuscle(name) {
  name = homeBase(name);
  const lib = LIBRARY.get(name) || [...LIBRARY.values()].find(e => e.name.toLowerCase() === String(name).toLowerCase());
  if (lib) return lib.muscle;
  const hit = MUSCLE_WORDS.find(([re]) => re.test(name));
  return hit ? hit[1] : null;
}

function planNames() {
  return [...new Set(programData.flatMap(d => d.exercises.map(e => e.name)))];
}

// Best estimated 1RM (or reps, without weight) per session of one exercise, oldest first
function liftSeries(name, history) {
  // Lighter weeks and lighter goes are meant to be lower: they're not a trend
  const all = exerciseSessions(name, history);
  const normal = all.filter(r => !r.session.light && !r.ex.light);
  const rows = normal.length ? normal : all;
  const tare = tareOf(name);
  const weighted = tare > 0 || rows.some(r => r.ex.sets.some(s => s.weight > 0));
  return { weighted, points: rows.map(r => ({ t: r.session.id, v: weighted ? METRICS.e1rm.calc(withTare(r.ex.sets, tare)) : METRICS.reps.calc(r.ex.sets) })) };
}

/* 1. Stuck lifts are in js/trainer.js (stallTips): a ladder of fixes, one at a time */

/* 2. Weekly sets per muscle over the last 2 weeks, for muscles the plan trains (core aside) */
function weeklySetsByMuscle(history, now) {
  const counts = {};
  history.filter(s => now - s.id < 14 * DAY_MS).forEach(s => s.exercises.forEach(e => {
    const m = exerciseMuscle(e.name);
    if (m) counts[m] = (counts[m] || 0) + setUnits(e.sets) / 2;
  }));
  return counts;
}

// Sets a week the plan itself asks for, by muscle
function plannedSetsByMuscle() {
  const out = {};
  programData.forEach(d => d.exercises.forEach(e => {
    const m = exerciseMuscle(e.name);
    const p = sidePlan(e);
    if (m) out[m] = (out[m] || 0) + (p ? p.total / 2 : Number(e.sets) || 0);
  }));
  return out;
}

function volumeTips(history, now) {
  const program = getProgram();
  if (lightWeek() || (program && now - bwDateMs(program.startDate) < 14 * DAY_MS)) return [];
  const oldest = history.length ? history[history.length - 1].id : now;
  const recent = history.filter(s => now - s.id < 14 * DAY_MS);
  if (now - oldest < 14 * DAY_MS || recent.length < 3) return [];
  const trained = new Set(planNames().map(exerciseMuscle).filter(m => m && m !== 'Core'));
  const perWeek = weeklySetsByMuscle(history, now);
  // A plan can keep a muscle under 10 on purpose: then it's low only when you do much less than the plan asks. A
  // joint you look after is never pushed for more.
  const planned = plannedSetsByMuscle();
  const care = getCare();
  const low = [...trained].filter(m => !(care && CARE_PARTS[care.part].includes(m)))
    .map(m => ({ m, n: perWeek[m] || 0, plan: planned[m] || 0 })).filter(x => x.n < Math.min(10, x.plan * 0.7)).sort((a, b) => a.n - b.n);
  if (!low.length && [...trained].some(m => (perWeek[m] || 0) < 10)) return [];
  if (!low.length) {
    return [{
      id: 'volume:ok', tone: 'good',
      title: 'Every muscle gets 10+ sets a week',
      body: 'That\'s the range linked with the most growth in the research. Keep it there.',
      why: `Sets a week, last 2 weeks: ${[...trained].map(m => `${m} ${fmtNum(Math.round((perWeek[m] || 0) * 2) / 2)}`).join(', ')}.`,
      source: COACH_SOURCES.volume
    }];
  }
  const shown = low.slice(0, 3);
  return [{
    id: `volume:${shown.map(x => x.m).join('|')}`, tone: 'info',
    title: `Few sets for ${shown.map(x => x.m.toLowerCase()).join(', ')}`,
    body: 'You did well under what your plan asks for. The next day that trains them is the one not to skip.',
    why: `Sets a week, last 2 weeks: ${shown.map(x => `${x.m} ${fmtNum(Math.round(x.n * 2) / 2)} of ${fmtNum(x.plan)}`).join(', ')}.`,
    source: COACH_SOURCES.volume
  }];
}

/* 3. Program goals: the trend in est. 1RM since the program started, projected to its last day */
function slopePerDay(points) {
  const xs = points.map(p => p.t / DAY_MS);
  const ys = points.map(p => p.v);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  return den ? num / den : 0;
}

function forecastTips(history, now) {
  const program = getProgram();
  const status = programStatus(program, new Date(now));
  if (!status || status.ended || status.week < 2) return [];
  const [y, m, d] = program.startDate.split('-').map(Number);
  const start = new Date(y, m - 1, d).getTime();
  const end = new Date(`${status.endDate}T23:59:00`).getTime();
  const results = [];
  programData.forEach(day => day.exercises.forEach(ex => {
    const goal = exerciseGoal(ex);
    if (!goal || !goal.kg || results.some(r => r.name === ex.name)) return;
    const points = liftSeries(ex.name, history).points.filter(p => p.t >= start);
    if (points.length < 3) return;
    const target = estOneRepMax(goal.kg + tareOf(ex.name), goal.reps);
    const latest = points[points.length - 1].v;
    const projected = latest + slopePerDay(points) * Math.max(0, (end - points[points.length - 1].t) / DAY_MS);
    results.push({ name: ex.name, reached: latest >= target, onTrack: projected >= target, pct: Math.min(100, Math.round(projected / target * 100)) });
  }));
  if (!results.length) return [];
  const ok = results.filter(r => r.reached || r.onTrack);
  const behind = results.filter(r => !r.reached && !r.onTrack).sort((a, b) => a.pct - b.pct);
  return [{
    id: `forecast:${status.week}:${behind.map(r => r.name).join('|')}`, tone: behind.length ? 'info' : 'good',
    title: `Week ${status.week} of ${status.weeks}: on track for ${ok.length} of ${results.length} goal${results.length === 1 ? '' : 's'}`,
    body: behind.length
      ? 'For the ones behind, add a rep or a small step of weight whenever the last session felt easy.'
      : 'At your current pace you reach every goal you\'ve trained since the program started.',
    why: behind.length
      ? `At this pace by ${shortDate(end)}: ${behind.slice(0, 3).map(r => `${escapeHtml(r.name)} ~${r.pct}% of goal`).join(', ')}. From the trend in est. 1RM since week 1.`
      : `From the trend in est. 1RM since week 1 (${results.length} exercise${results.length === 1 ? '' : 's'} with 3+ sessions).`,
    source: ''
  }];
}

/* 4. Training load: effort (0–10) × minutes this week against the 4 weeks before */
function loadTips(history, now) {
  const load = (from, to) => history.filter(s => s.id >= from && s.id < to && s.effort > 0 && s.durationSec > 0)
    .reduce((sum, s) => sum + s.effort * s.durationSec / 60, 0);
  const thisWeek = load(now - 7 * DAY_MS, now + 1);
  const weeks = [1, 2, 3, 4].map(k => load(now - (k + 1) * 7 * DAY_MS, now - k * 7 * DAY_MS)).filter(v => v > 0);
  if (!thisWeek || weeks.length < 3) return [];
  const usual = weeks.reduce((a, b) => a + b, 0) / weeks.length;
  const ratio = thisWeek / usual;
  if (ratio < 1.5) return [];
  return [{
    id: `load:${localDateStr(startOfWeek(new Date(now)))}`, tone: 'warn',
    title: `This week's load is ${fmtNum(Math.round(ratio * 10) / 10)}× your usual`,
    body: 'A sudden jump brings more fatigue. Keep the next session easier, or sleep and eat well before it.',
    why: `Effort × minutes: ${Math.round(thisWeek)} in the last 7 days, against ${Math.round(usual)} a week on average before.`,
    source: COACH_SOURCES.load
  }];
}

/* 5. Weight change against the goal: kg a week as % of bodyweight, with a calorie nudge */
const WEIGHT_PACE = {
  lose: { lo: -1.0, hi: -0.5, label: 'lose 0.5–1% of your weight a week, the pace that best keeps muscle', source: COACH_SOURCES.cut },
  recomp: { lo: -0.5, hi: 0.1, label: 'hold your weight steady or lose slowly (up to 0.5% a week)', source: '' },
  gain: { lo: 0.1, hi: 0.5, label: 'gain slowly, up to about 0.5% of your weight a week, to limit fat gain', source: '' }
};

function weightTips(now) {
  const profile = getProfile();
  const entries = getBodyweight();
  const rate = weeklyRate(entries);
  // A calorie change gets two weeks to show before the next one
  if (!profile || rate == null || kcalChangedLately(now)) return [];
  const last = entries[entries.length - 1];
  if (now - bwDateMs(last.dateStr) > 14 * DAY_MS) return [];
  const goalType = GOAL_TYPES[profile.goalType] ? profile.goalType : 'recomp';
  const pace = WEIGHT_PACE[goalType];
  const trend = movingAverage(entries).pop().y;
  const pct = rate / trend * 100;
  if (pct >= pace.lo && pct <= pace.hi) {
    return [{
      id: `weight:ok:${goalType}`, tone: 'good',
      title: 'Your weight is moving at the right pace',
      body: `For ${GOAL_TYPES[goalType].label.toLowerCase()} the aim is to ${pace.label}.`,
      why: `${rate > 0 ? '+' : rate < 0 ? '−' : ''}${fmtNum(Math.abs(Math.round(rate * 100) / 100))} kg a week (${fmtNum(Math.abs(Math.round(pct * 100) / 100))}%) over the last 4 weeks.`,
      source: pace.source
    }];
  }
  // About 7700 kcal per kg, spread over the week, towards the middle of the range
  const mid = (pace.lo + pace.hi) / 2 * trend / 100;
  const raw = (mid - rate) * 7700 / 7;
  const kcal = Math.sign(raw) * Math.min(400, Math.max(100, Math.round(Math.abs(raw) / 50) * 50));
  const t = nutritionTargets(profile);
  const low = pct < pace.lo;
  const title = {
    lose: low ? 'Losing faster than your goal pace' : 'Losing slower than your goal pace',
    recomp: low ? 'Losing faster than a recomp needs' : 'Gaining weight on a recomp',
    gain: low ? 'Gaining slower than your goal pace' : 'Gaining faster than your goal pace'
  }[goalType];
  // Too fast a loss risks muscle; too fast a gain adds fat
  const warn = goalType === 'gain' ? !low : low;
  return [{
    id: `weight:${kcal}:${localDateStr(startOfWeek(new Date(now)))}`, tone: warn ? 'warn' : 'info',
    title,
    body: `Try about ${kcal > 0 ? `${kcal} kcal more` : `${-kcal} kcal less`} a day${t ? ` (around ${(t.calories + kcal).toLocaleString('en-US')} instead of ${t.calories.toLocaleString('en-US')})` : ''}, then check again in 2 weeks. The aim is to ${pace.label}.`,
    why: `${rate > 0 ? '+' : '−'}${fmtNum(Math.abs(Math.round(rate * 100) / 100))} kg a week (${fmtNum(Math.abs(Math.round(pct * 100) / 100))}% of ${fmtNum(Math.round(trend * 10) / 10)} kg) over the last 4 weeks of weigh-ins.`,
    source: pace.source,
    ...(t && t.calories + kcal >= 1500 ? { action: { label: `Use ${(t.calories + kcal).toLocaleString('en-US')} kcal`, run: () => setKcalTarget(t.calories + kcal) } } : {})
  }];
}

function coachTips(history = getHistory(), now = Date.now()) {
  const dismissed = coachDismissed();
  const tips = [...quickTips(history), ...homeTips(history), ...stallTips(history, now), ...swapBackTips(now), ...goalTips(history), ...loadTips(history, now), ...forecastTips(history, now), ...weightTips(now), ...bodyTips(now), ...cardioTips(history, now), ...volumeTips(history, now)];
  return tips.filter(t => !(dismissed[t.id] > now));
}

function coachSuggestions(history = getHistory(), now = Date.now()) {
  const dismissed = coachDismissed();
  return habitSuggestions(history).filter(s => !(dismissed[s.id] > now));
}

// Tips worth a look on the Workout tab (not the "all good" ones)
function coachAlertCount() {
  return coachTips().filter(t => t.tone !== 'good').length + coachSuggestions().length;
}

/* The card */
function coachItemHtml(item, i, kind) {
  const actions = kind === 'suggestion'
    ? `${item.blocked ? `<span class="cc-blocked">${item.blocked}</span>` : `<button class="btn btn-primary cc-act" onclick="acceptSuggestion(${i})">${item.actionLabel}</button>`}
       <button class="btn btn-ghost cc-later" onclick="snoozeCoach('${kind}', ${i})">Not now</button>`
    : `${item.action ? (item.action.blocked ? `<span class="cc-blocked">${item.action.blocked}</span>` : `<button class="btn btn-primary cc-act" onclick="acceptTip(${i})">${item.action.label}</button>`) : ''}<button class="btn btn-ghost cc-later" onclick="snoozeCoach('${kind}', ${i})">${item.action ? 'Not now' : item.tone === 'good' ? 'Hide' : 'Got it'}</button>`;
  return `
    <div class="cc-item ${item.tone || 'habit'}">
      <div class="cc-title">${item.title}</div>
      ${item.body ? `<div class="cc-body">${item.body}</div>` : ''}
      <div class="cc-why"><b>Why:</b> ${item.why}</div>
      ${item.source ? `<div class="cc-src">${item.source}</div>` : ''}
      <div class="cc-actions">${actions}</div>
    </div>`;
}

let coachShown = { tips: [], suggestions: [] };

let coachExpanded = false;

function renderCoach() {
  const box = document.getElementById('coach-list');
  if (!box) return;
  const history = getHistory();
  coachShown = { tips: coachTips(history), suggestions: coachSuggestions(history) };
  const { tips, suggestions } = coachShown;
  // The one that matters most first (warnings, then advice, then good news); the rest behind "Show more"
  const rank = { warn: 0, info: 1, good: 2 };
  const order = tips.map((t, i) => i).sort((a, b) => (rank[tips[a].tone] ?? 1) - (rank[tips[b].tone] ?? 1) || a - b);
  const shown = coachExpanded ? order : order.slice(0, 1);
  const more = order.length - shown.length + (shown.length ? suggestions.length : 0);
  box.innerHTML = `
    ${checkinLineHtml()}
    ${shown.map(i => coachItemHtml(tips[i], i, 'tip')).join('')}
    ${suggestions.length && (coachExpanded || !shown.length) ? `<div class="cc-group">From your habits</div>${suggestions.map((s, i) => coachItemHtml(s, i, 'suggestion')).join('')}` : ''}
    ${!tips.length && !suggestions.length ? `<div class="cc-empty">${history.length < 5
      ? 'Tips appear after about two weeks of workouts and a few weigh-ins.'
      : 'Nothing to change right now. Keep logging.'}</div>` : ''}
    ${coachExpanded ? forecastCheckHtml(history) : ''}
    ${more > 0 || coachExpanded ? `<button class="btn btn-ghost cc-more" onclick="coachExpanded = !coachExpanded; renderCoach()" aria-expanded="${coachExpanded}">${coachExpanded ? 'Show fewer' : `Show ${more} more tip${more === 1 ? '' : 's'}`}</button>` : ''}
    <button class="btn btn-secondary cc-ask" onclick="askAiCoach()">${ROW_ICONS.ai}Ask an AI coach about your training</button>
    <div class="cc-ask-hint">Copies your recent training and the tips above, ready to paste into Claude or ChatGPT.</div>`;
}

/* Checking the coach against your own history: at each past session, forecast each lift 3–5 weeks ahead from
   the 6 weeks before (the same straight-line trend the program forecast uses), then compare with what you
   actually lifted. "No change" (your last result) is the baseline a forecast has to beat. */
function forecastBacktest(history = getHistory()) {
  const errs = [];
  const naive = [];
  planNames().forEach(name => {
    const { weighted, points } = liftSeries(name, history);
    if (!weighted) return;
    points.forEach((p, k) => {
      const past = points.slice(0, k + 1).filter(q => p.t - q.t <= 42 * DAY_MS);
      if (past.length < 3) return;
      const later = points.find(q => q.t - p.t >= 21 * DAY_MS && q.t - p.t <= 35 * DAY_MS);
      if (!later || !(later.v > 0) || !(p.v > 0)) return;
      const predicted = p.v + slopePerDay(past) * (later.t - p.t) / DAY_MS;
      errs.push(Math.abs(predicted - later.v) / later.v);
      naive.push(Math.abs(p.v - later.v) / later.v);
    });
  });
  if (errs.length < 5) return null;
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length * 100;
  return { n: errs.length, error: mean(errs), naive: mean(naive) };
}

function forecastCheckHtml(history) {
  const r = forecastBacktest(history);
  if (!r) return '';
  const better = r.error < r.naive;
  return `<div class="cc-check"><b>Forecast check:</b> on your own history, 4-week strength forecasts were off by ${fmtNum(Math.round(r.error * 10) / 10)}% on average (${r.n} checks), against ${fmtNum(Math.round(r.naive * 10) / 10)}% for assuming no change. ${better ? 'The trend forecast is the better guide for you.' : 'For you, assuming no change has been as good, so read the forecast loosely.'}</div>`;
}

/* Ask an AI coach: everything a chatbot needs, as text you paste in. Free and works today; nothing is sent
   anywhere by the app. */
function aiCoachPrompt(history = getHistory(), now = Date.now()) {
  const profile = getProfile() || {};
  const lines = [];
  lines.push('You are an evidence-based strength and nutrition coach. Here is my training data from my workout app. Please review it and tell me: what is going well, the 3 most useful changes for the next 4 weeks, and anything worrying. Explain your reasoning and say how confident you are. No medical advice; tell me to see a professional for pain or injury.');
  lines.push('');
  const goal = GOAL_TYPES[profile.goalType] ? GOAL_TYPES[profile.goalType].label : 'Body recomposition';
  lines.push(`Goal: ${goal}${profile.goalKg ? `, target weight ${profile.goalKg} kg` : ''}.${profile.sex ? ` ${profile.sex}` : ''}${profileAge(profile) ? `, ${profileAge(profile)} years` : ''}${profile.heightCm ? `, ${profile.heightCm} cm` : ''}.`);
  const status = programStatus(getProgram(), new Date(now));
  lines.push(`Plan: ${getPlanName()}, ${programData.length} days${status ? `; week ${status.week} of a ${status.weeks}-week program` : ''}.`);
  programData.forEach(d => lines.push(`- ${d.day} ${d.title}: ${d.exercises.map(e => `${e.name} ${setsText(e)}`).join('; ')}`));
  lines.push('');
  const recent = history.filter(s => now - s.id < 56 * DAY_MS);
  lines.push(`Last 8 weeks: ${recent.length} workouts.`);
  recent.slice().reverse().forEach(s => {
    const extra = [s.durationSec ? `${Math.round(s.durationSec / 60)} min` : '', s.effort ? `effort ${s.effort}/10` : '', s.calories ? `${s.calories} kcal` : ''].filter(Boolean).join(', ');
    const cardio = sessionCardio(s).map(c => `cardio ${c.when} lifting: ${cardioType(c.type).label} ${c.min} min${c.km ? ` ${c.km} km` : ''}, ${c.intensity}${c.hr ? `, ${c.hr} bpm` : ''}`);
    lines.push(`${sessionDateStr(s)} ${s.title || s.day}${extra ? ` (${extra})` : ''}: ${[...s.exercises.map(e => `${e.name} ${e.sets.map(x => `${x.side || ''}${x.weight > 0 ? `${x.weight}kg` : 'BW'}×${x.reps}`).join(', ')}`), ...cardio].join(' | ')}`);
  });
  const bw = getBodyweight().filter(e => now - bwDateMs(e.dateStr) < 56 * DAY_MS);
  if (bw.length) {
    lines.push('');
    lines.push(`Weigh-ins (kg): ${bw.map(e => `${e.dateStr} ${e.kg}`).join(', ')}.`);
    const rate = weeklyRate(getBodyweight());
    if (rate != null) lines.push(`Trend: ${rate > 0 ? '+' : ''}${Math.round(rate * 100) / 100} kg a week.`);
  }
  const body = getMeasurements().filter(m => now - bwDateMs(m.dateStr) < 56 * DAY_MS);
  if (body.length) lines.push(`Measurements: ${body.map(m => `${m.dateStr} ${MEASURES.filter(x => m[x.key]).map(x => `${x.label.toLowerCase()} ${m[x.key]} ${x.unit}`).join(', ')}`).join('; ')}.`);
  const t = profile.sex ? nutritionTargets(profile) : null;
  if (t) lines.push(`Current targets: ${t.calories} kcal, ${t.protein} g protein a day.`);
  const eaten = foodAverage(7);
  if (eaten.n) lines.push(`Eaten, 7-day average (${eaten.n} days logged): ${Math.round(eaten.p)} g protein, ${Math.round(eaten.k)} kcal, ${Math.round(eaten.f)} g fat.`);
  const tips = coachTips(history, now);
  if (tips.length) {
    lines.push('');
    lines.push('My app\'s own rule-based coach says:');
    tips.forEach(tip => lines.push(`- ${tip.title.replace(/<[^>]+>/g, '')}. ${tip.why.replace(/<[^>]+>/g, '')}`));
  }
  return lines.join('\n').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
}

function askAiCoach() {
  copyText(aiCoachPrompt(), 'Copied. Paste it into Claude or ChatGPT and ask anything about your training.', 'Ask an AI coach');
}

function snoozeCoach(kind, i) {
  const item = kind === 'tip' ? coachShown.tips[i] : coachShown.suggestions[i];
  if (!item) return;
  dismissCoach(item.id, kind === 'tip' ? TIP_SNOOZE_DAYS : SUGGESTION_SNOOZE_DAYS);
  haptic('light');
  renderCoach();
  updateStats();
}

function acceptTip(i) {
  const tip = coachShown.tips[i];
  if (!tip || !tip.action || tip.action.blocked) return;
  const undo = tip.action.run();
  const refresh = () => {
    initNav();
    renderWorkout();
    renderCoach();
    if (typeof renderPlanSummary === 'function') renderPlanSummary();
  };
  haptic('success');
  refresh();
  showToast('Done', { actionLabel: 'Undo', onAction: () => { undo(); refresh(); showToast('Change undone'); } });
}

function acceptSuggestion(i) {
  const s = coachShown.suggestions[i];
  if (!s || s.blocked) return;
  const undo = s.apply();
  const refresh = () => {
    renderCoach();
    renderWorkout();
    if (typeof renderPlanSummary === 'function') renderPlanSummary();
  };
  haptic('success');
  refresh();
  showToast('Plan updated', { actionLabel: 'Undo', onAction: () => { undo(); refresh(); showToast('Change undone'); } });
}
