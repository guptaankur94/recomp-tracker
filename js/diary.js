/* The diary: one small picture per day that says both things at once: did I train, and did I eat enough protein?
   - The middle is the workout: a solid disc with a dumbbell = a full one, a half disc with a bolt = a light or quick
     one, an outlined disc with a runner = cardio only, nothing = no workout. Its colour is the kind: push, pull, legs.
   - The ring around it is protein: how far it closes is how much of the target you ate; green once it's enough.
     Dashes = nothing logged (never the same as eating nothing).
   - The small moon beside the date is sleep: full from 7 hours, thinner and yellow below. No moon = not logged.
   The same picture is used for the week on Home, the month in History and a day's details.
   Gaps are shown plainly, with the next thing to do beside them. No streaks: one missed day never wipes anything. */
const FAMILY = { Chest: 'push', Shoulders: 'push', Triceps: 'push', Back: 'pull', Biceps: 'pull', Forearms: 'pull', Legs: 'legs', Hamstrings: 'legs', Glutes: 'legs', Calves: 'legs' };
const FAMILY_NAME = { push: 'Push', pull: 'Pull', legs: 'Legs' };
const LIGHT_SETS = 8;
const LIGHT_SEC = 30 * 60;

/* The kind of a workout or plan day: where most of its sets go; on a tie, the first exercise decides */
function familyOf(exercises) {
  const n = {};
  let first = null;
  exercises.forEach(e => {
    const f = FAMILY[exerciseMuscle(e.name)];
    if (!f) return;
    first = first || f;
    n[f] = (n[f] || 0) + (Array.isArray(e.sets) ? e.sets.length : Number(e.sets) || 1);
  });
  const top = Math.max(0, ...Object.values(n));
  return n[first] === top ? first : Object.keys(n).find(f => n[f] === top) || 'push';
}

const planFamily = i => familyOf(dayAt(i).exercises || []);
const famClass = f => `fam-${f || 'push'}`;

// A light one: quick, a lighter week, only a few sets, or under half an hour
function isLightSession(s) {
  const { sets, durationSec } = sessionStats(s);
  return !!(s.quick || s.light || sets < LIGHT_SETS || (durationSec > 0 && durationSec < LIGHT_SEC));
}

/* Everything the pictures need, read once */
function diaryData() {
  const byDate = {};
  const history = getHistory();
  history.forEach(s => { const d = sessionDateStr(s); (byDate[d] = byDate[d] || []).push(s); });
  const food = getFood();
  const foodDates = Object.keys(food.days).filter(d => foodDay(d, food).items.length).sort();
  const lifted = history.filter(s => s.exercises.length).map(sessionDateStr).sort();
  return { history, byDate, food, sleep: getSleep(), t: foodTargets(), today: localDateStr(new Date()), firstFood: foodDates[0] || null, firstLift: lifted[0] || null };
}

/* { date, sessions, size: full|light|cardio|none, fam, sets, sec, prs, min, p, pct, logged, enough, part, asked } */
function dayFacts(date, data = diaryData()) {
  const sessions = data.byDate[date] || [];
  const lifts = sessions.filter(s => s.exercises.length);
  const sum = lifts.map(sessionStats).reduce((a, s) => ({ sets: a.sets + s.sets, sec: a.sec + s.durationSec, prs: a.prs + s.prs }), { sets: 0, sec: 0, prs: 0 });
  const min = sessions.reduce((n, s) => n + cardioMinutes(sessionCardio(s)), 0);
  const size = lifts.length ? (lifts.every(isLightSession) && sum.sets < 2 * LIGHT_SETS ? 'light' : 'full') : min ? 'cardio' : 'none';
  const day = foodDay(date, data.food);
  const p = foodTotals(day).p;
  const target = data.t.protein;
  const logged = day.items.length > 0;
  return {
    date, sessions, size, fam: lifts.length ? familyOf(lifts.flatMap(s => s.exercises)) : null, ...sum, min,
    day, p, logged, part: day.done === 'part', pct: target ? Math.min(100, p / target * 100) : 0,
    enough: logged && !!target && p >= (data.t.good || target),
    // Before the first food you ever logged there was nothing to log
    slept: sleptMin(date, data.sleep),
    asked: !!data.firstFood && date >= data.firstFood && date <= data.today,
    future: date > data.today, isToday: date === data.today
  };
}

const DIARY_ICONS = {
  full: '<path d="M13.6 17v6M16 15v10M24 15v10M26.4 17v6M16 20h8"/>',
  light: '<path d="M21.2 13.6l-5.4 7.2h4l-.9 5.6 5.4-7.4h-4z"/>',
  cardio: '<path d="M12.8 21.4l3.2-.2 2.2-4.8 3.4 7.6 2-3.8h3.6"/>'
};

function dayGlyph(f, size = 36) {
  const ring = f.logged && f.pct > 0
    ? `<circle class="dg-track" cx="20" cy="20" r="17.4"/><circle class="dg-arc ${f.enough ? 'ok' : ''}" cx="20" cy="20" r="17.4" pathLength="100" stroke-dasharray="${Math.max(4, f.enough && f.pct > 97 ? 100 : f.pct).toFixed(1)} 100" transform="rotate(-90 20 20)"/>`
    : f.asked || f.isToday ? '<circle class="dg-unlogged" cx="20" cy="20" r="17.4" pathLength="100"/>' : '';
  const core = f.size === 'none' ? (f.future ? '' : '<circle class="dg-empty" cx="20" cy="20" r="2"/>')
    : `<circle class="dg-core" cx="20" cy="20" r="12.4"/>${f.size === 'light' ? '<path class="dg-half" d="M7.6 20a12.4 12.4 0 0 0 24.8 0z"/>' : ''}<g class="dg-ico">${DIARY_ICONS[f.size]}</g>`;
  return `<svg class="dg dg-${f.size} ${f.size === 'cardio' ? 'fam-cardio' : f.fam ? famClass(f.fam) : ''}" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">${ring}${core}</svg>`;
}

/* The day in words (also what VoiceOver reads) */
function dayWords(f, t) {
  const train = f.size === 'full' ? `full workout, ${f.sets} sets` : f.size === 'light' ? `light workout, ${f.sets} set${f.sets === 1 ? '' : 's'}` : f.size === 'cardio' ? `${f.min} minutes of cardio` : f.isToday ? 'no workout yet' : 'no workout';
  const food = f.logged ? `${Math.round(f.p)}${t.protein ? ` of ${t.protein}` : ''} grams of protein` : 'food not logged';
  return `${train}, ${food}${f.slept ? `, slept ${fmtSleep(f.slept)}` : ''}`;
}

/* The month in two numbers: workouts against the plan so far, and days with enough protein among the days logged.
   Workouts "by now" follow the plan's days a week from your first workout on; today counts only once it's done. */
function monthScore(year, month, data = diaryData()) {
  const pad = n => String(n).padStart(2, '0');
  const from = `${year}-${pad(month + 1)}-01`;
  const end = `${year}-${pad(month + 1)}-${pad(new Date(year, month + 1, 0).getDate())}`;
  const last = end < data.today ? end : data.today;
  const s = { workouts: 0, light: 0, due: 0, missed: 0, logged: 0, enough: 0, unlogged: 0, avg: 0, days: 0, nights: 0, rested: 0, sleep: 0 };
  let readable = 0;
  for (let d = from; d <= last; d = shiftDate(d, 1)) {
    const f = dayFacts(d, data);
    const trained = f.size === 'full' || f.size === 'light';
    if (f.slept) { s.nights++; s.sleep += f.slept; if (f.slept >= SLEEP_GOOD) s.rested++; }
    if (trained) s.workouts++;
    if (f.size === 'light') s.light++;
    if (data.firstLift && d >= data.firstLift && (!f.isToday || trained)) s.days++;
    if (f.logged) {
      s.logged++;
      if (f.enough) s.enough++;
      if (!f.part && !f.isToday) { s.avg += f.p; readable++; }
    } else if (f.asked && !f.isToday) s.unlogged++;
  }
  s.due = Math.round(s.days * Math.min(7, weekRule().target) / 7);
  s.missed = Math.max(0, s.due - s.workouts);
  s.sleep = s.nights ? s.sleep / s.nights : 0;
  s.avg = readable ? Math.round(s.avg / readable) : 0;
  return s;
}

function monthScoreHtml(year, month, data) {
  const s = monthScore(year, month, data);
  const t = data.t;
  const pct = (a, b) => (b ? Math.min(100, a / b * 100) : 0);
  const days = n => `${n} day${n === 1 ? '' : 's'}`;
  return `
    <div class="score fam-push">
      <div class="score-head">Workouts</div>
      <div class="score-num"><b>${s.workouts}</b>${s.due ? `<span>of ${s.due}</span>` : ''}</div>
      <div class="score-bar"><i style="width:${pct(s.workouts, s.due || s.workouts)}%"></i></div>
      <div class="score-foot">${s.missed ? `<b class="gap">${s.missed} missed</b>` : s.workouts ? '<b class="ok">On plan</b>' : 'None yet'}${s.light ? `<span>${s.light} light</span>` : ''}</div>
    </div>
    <div class="score fam-food">
      <div class="score-head">Protein</div>
      <div class="score-num"><b>${s.enough}</b>${s.logged ? `<span>of ${s.logged}</span>` : '<span>days</span>'}</div>
      <div class="score-bar"><i style="width:${pct(s.enough, s.logged)}%"></i></div>
      <div class="score-foot">${s.logged > s.enough ? `<b class="gap">${days(s.logged - s.enough)} short</b>` : s.logged ? '<b class="ok">Every day</b>' : 'Not logged'}${s.avg && t.protein ? `<span>avg ${s.avg} g</span>` : s.unlogged ? `<span>${s.unlogged} blank</span>` : ''}</div>
    </div>
    <div class="score fam-sleep">
      <div class="score-head">Sleep</div>
      <div class="score-num"><b>${s.nights ? sleepHours(s.sleep) : '–'}</b><span>h</span></div>
      <div class="score-bar"><i style="width:${pct(s.rested, s.nights)}%"></i></div>
      <div class="score-foot">${s.nights > s.rested ? `<b class="gap">${s.nights - s.rested} under 7 h</b>` : s.nights ? '<b class="ok">All 7 h +</b>' : 'Not logged'}${s.nights ? `<span>${s.nights} night${s.nights === 1 ? '' : 's'}</span>` : ''}</div>
    </div>`;
}

/* Under the calendar, this month only: today, and the one thing that would help it most */
function diaryTodayHtml(data) {
  const f = dayFacts(data.today, data);
  const { target, min } = weekRule();
  const { n } = weekCount(startOfWeek(new Date()).getTime(), data.history);
  const trained = f.size === 'full' || f.size === 'light';
  const left = data.t.protein ? Math.max(0, Math.round(data.t.protein - f.p)) : 0;
  const line = !trained && n < target ? (n < min ? `${min - n} more keep${min - n === 1 ? 's' : ''} this week, ${target - n} make it full.` : `Week kept. ${target - n} to go for the full ${target}.`)
    : left ? `${left} g of protein to go today.` : 'Trained and fed. That\'s how it\'s built.';
  return `
    <button class="diary-today" onclick="openDay('${data.today}')" aria-label="Today: ${dayWords(f, data.t)}. ${line} Open">
      ${dayGlyph(f, 44)}
      <span class="diary-today-text"><b>Today</b><span>${line}</span></span>
      ${icon('chevron', 2.4)}
    </button>`;
}

function diaryKeyHtml(data) {
  const g = over => dayGlyph({ size: 'none', future: true, ...over }, 24);
  const item = (glyph, text) => `<span class="key-item">${glyph}${text}</span>`;
  const enough = data.t.good || data.t.protein;
  return `
    <div class="key-row">${item(g({ size: 'full', fam: 'push' }), 'Full')}${item(g({ size: 'light', fam: 'push' }), 'Light')}${item(g({ size: 'cardio' }), 'Cardio')}${Object.keys(FAMILY_NAME).map(f => item(`<i class="${famClass(f)}"></i>`, FAMILY_NAME[f])).join('')}</div>
    <div class="key-row">${item(g({ logged: true, enough: true, pct: 100 }), enough ? `${enough} g or more` : 'Enough protein')}${item(g({ logged: true, pct: 45 }), 'Less')}${item(g({ asked: true }), 'Not logged')}</div>
    <div class="key-row">${item(moonSvg(SLEEP_GOOD, 18), 'Slept 7 h or more')}${item(moonSvg(350, 18), 'Less')}</div>`;
}

/* This week on Home: the same pictures, Monday to Sunday */
function weekStripHtml(data = diaryData()) {
  const start = localDateStr(startOfWeek(new Date()));
  return `<div class="week-days">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, i) => {
    const d = shiftDate(start, i);
    const f = dayFacts(d, data);
    const name = new Date(bwDateMs(d)).toLocaleDateString('en-US', { weekday: 'long' });
    return `<button class="week-day ${f.isToday ? 'today' : ''} ${f.future ? 'future' : ''}" ${f.future ? 'disabled' : `onclick="openDay('${d}')"`} aria-label="${name}${f.future ? '' : `: ${dayWords(f, data.t)}`}"><span class="day-no">${l}${f.slept ? moonSvg(f.slept, 13) : ''}</span>${dayGlyph(f, 38)}</button>`;
  }).join('')}</div>`;
}

/* One day: what you did, what you ate, and what it adds up to */
let diaryDate = localDateStr(new Date());

function openDay(date) {
  diaryDate = date;
  renderDaySheet();
  haptic('light');
  openSheet('day-sheet');
}

function shiftDay(n) {
  const to = shiftDate(diaryDate, n);
  if (to > localDateStr(new Date())) return;
  diaryDate = to;
  haptic('light');
  renderDaySheet();
}

// The three together, in one plain line. Sleep that isn't logged isn't mentioned
function dayVerdict(f, t) {
  const v = dayWorkFood(f, t);
  if (!f.slept) return v;
  const built = f.enough && (f.size === 'full' || f.size === 'light');
  if (f.slept >= SLEEP_GOOD) return built ? 'Slept, trained and fed. That\'s how it\'s built.' : v;
  return built ? `Trained and ate enough, but slept ${fmtSleep(f.slept)}. The building happens at night.` : `${v} And ${fmtSleep(f.slept)} of sleep, short of 7.`;
}

function dayWorkFood(f, t) {
  const trained = f.size === 'full' || f.size === 'light';
  const gap = t.protein ? Math.round((t.good || t.protein) - f.p) : 0;
  if (f.isToday && !trained && !f.logged) return 'Nothing yet. One workout or one good meal starts it.';
  if (trained && f.enough) return f.size === 'light' ? 'Low energy, and you still trained and ate enough.' : 'Trained and fed. That\'s how it\'s built.';
  if (trained && f.logged) return `Trained, but ${gap} g short of enough protein. Muscle needs both.`;
  if (trained) return f.size === 'light' ? 'A light one still counts. No food logged, so the other half is unknown.' : 'Proper workout. No food logged, so the other half is unknown.';
  if (f.enough) return 'No lifting, but you fed the muscle you have.';
  if (f.logged) return `No lifting, and ${gap} g short of enough protein.`;
  return 'No lifting, no food logged.';
}

function daySessionHtml(s) {
  const st = sessionStats(s);
  const meta = [s.home ? 'At home' : '', s.quick ? 'Quick' : '', st.durationSec ? fmtDuration(st.durationSec) : '', st.sets ? `${st.sets} sets` : '', st.volume ? fmtVolume(st.volume) : '', effortLabel(s.effort)].filter(Boolean).join(' · ');
  const best = e => e.sets.reduce((a, b) => (Number(b.weight) > Number(a.weight) || (Number(b.weight) === Number(a.weight) && Number(b.reps) > Number(a.reps)) ? b : a));
  return `
    <button class="day-block ${s.exercises.length ? famClass(familyOf(s.exercises)) : 'fam-cardio'}" onclick="openSessionModal(${s.id})" aria-label="${escapeHtml(s.title || 'Cardio')}. Open every set">
      <span class="day-block-head"><b>${escapeHtml(s.exercises.length ? s.title : 'Cardio')}</b>${icon('chevron', 2.4)}</span>
      <span class="day-block-meta">${meta}</span>
      ${s.exercises.map(e => `<span class="day-line"><span>${escapeHtml(e.name)}</span><span>${e.sets.length} × <b>${fmtSetLine(best(e))}</b>${e.sets.some(x => x.pr) ? ' <i class="pr-badge">PR</i>' : ''}</span></span>`).join('')}
      ${sessionCardio(s).map(c => `<span class="day-line">${cardioLine(c)}</span>`).join('')}
    </button>`;
}

function renderDaySheet() {
  const data = diaryData();
  const f = dayFacts(diaryDate, data);
  const t = data.t;
  const at = new Date(bwDateMs(diaryDate));
  const tot = foodTotals(f.day);
  document.getElementById('day-title').textContent = f.isToday ? 'Today' : at.toLocaleDateString('en-US', { weekday: 'long' });
  document.getElementById('day-sub').textContent = at.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  document.getElementById('day-next').disabled = f.isToday;
  const train = f.size === 'full' ? 'Full workout' : f.size === 'light' ? 'Light workout' : f.size === 'cardio' ? 'Cardio only' : 'No workout';
  document.getElementById('day-body').innerHTML = `
    <div class="day-top">
      ${dayGlyph(f, 92)}
      <div class="day-top-text">
        <div class="day-top-line ${f.size === 'cardio' ? 'fam-cardio' : f.fam ? famClass(f.fam) : ''}"><b>${train}</b>${f.fam ? `<span class="tag">${FAMILY_NAME[f.fam]}</span>` : ''}</div>
        <div class="day-top-line"><b>${f.logged ? `${Math.round(f.p)} g protein` : 'Food not logged'}</b>${f.logged && t.protein ? `<span class="tag ${f.enough ? 'fam-food' : 'fam-gap'}">${Math.round(f.p / t.protein * 100)}%</span>` : ''}</div>
        <div class="day-top-line"><b>${f.slept ? `Slept ${fmtSleep(f.slept)}` : 'Sleep not logged'}</b>${f.slept ? moonSvg(f.slept, 18) : ''}</div>
      </div>
    </div>
    <div class="day-verdict">${dayVerdict(f, t)}</div>
    ${f.sessions.map(daySessionHtml).join('')}
    ${f.isToday && f.size === 'none' ? '<button class="btn btn-primary btn-xl btn-block" onclick="closeSheet(\'day-sheet\'); switchView(\'workout\')">Go to today\'s workout</button>' : ''}
    <button class="day-block ${f.enough ? 'fam-food' : 'fam-gap'}" onclick="openFoodSheet('${diaryDate}')" aria-label="Food: ${dayWords(f, t).split(', ').pop()}. ${f.logged ? 'Change' : 'Add'}">
      <span class="day-block-head"><b>Food</b><span class="day-act">${f.logged ? 'Change' : 'Add food'}${icon('chevron', 2.4)}</span></span>
      ${f.logged ? `
        <span class="score-bar"><i style="width:${f.pct}%"></i></span>
        <span class="day-block-meta">${Math.round(tot.p)}${t.protein ? ` of ${t.protein}` : ''} g protein · ${kcalLine(tot, t)}</span>
        ${f.day.items.map(i => { const x = foodById(i.id, data.food) || { name: i.id, unit: '' }; return `<span class="day-line"><span>${escapeHtml(foodLabel(x))} <em>${escapeHtml(amountText(x, i.q))}</em></span><b>${itemProtein(i)} g</b></span>`; }).join('')}`
      : `<span class="day-block-meta">${f.isToday ? 'Nothing logged yet.' : 'Remember what you had? Add it, even roughly.'}</span>`}
    </button>
    <button class="day-block ${f.slept && f.slept < SLEEP_GOOD ? 'fam-gap' : 'fam-sleep'}" onclick="openSleep('${diaryDate}')" aria-label="Sleep: ${f.slept ? `${fmtSleep(f.slept)}. Change` : 'not logged. Add'}">
      <span class="day-block-head"><b>Sleep</b><span class="day-act">${f.slept ? 'Change' : 'Add sleep'}${icon('chevron', 2.4)}</span></span>
      <span class="day-block-meta">${f.slept ? `${fmtSleep(f.slept)}${data.sleep.nights[diaryDate].hand ? '' : ', from your Watch'}` : 'The night before this day.'}</span>
    </button>
    ${daySuppHtml(diaryDate)}
    ${dayActivityHtml(diaryDate)}`;
}

// After a workout or food changes, whatever shows the diary is drawn again
function renderDiarySpots() {
  if (currentView === 'history') renderCalendarAndHistory();
  if (openSheets.includes(document.getElementById('day-sheet'))) renderDaySheet();
  const strip = document.querySelector('#hero .week-days');
  if (strip) strip.outerHTML = weekStripHtml();
}
