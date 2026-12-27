/* Looking after a joint: say which one (Settings, or the plan can bring it), and the app asks one question after the
   exercises that load it and one the next morning. The answers come before any "add weight":
   - fine: carry on. A bit sore: hold the weight, no extra set. Hurts or swollen: about 20% lighter next time, and
     the days that load it wait 2 days when another day can go first.
   The cut-offs are coaching judgement built on common rehab rules (settled by next morning = fine); swelling counts
   for more than the pain score. It never diagnoses: locking, giving way or not taking weight means a doctor.
   Kept on this phone only (recomp_care), and in your own backups. */
const CARE_KEY = 'recomp_care';
const CARE_PARTS = {
  Knee: ['Legs', 'Hamstrings', 'Glutes', 'Calves'],
  Hip: ['Legs', 'Hamstrings', 'Glutes'],
  Ankle: ['Legs', 'Calves'],
  'Lower back': ['Legs', 'Hamstrings', 'Glutes', 'Back'],
  Shoulder: ['Chest', 'Shoulders', 'Back', 'Triceps'],
  Elbow: ['Biceps', 'Triceps', 'Forearms', 'Back', 'Chest'],
  Wrist: ['Biceps', 'Triceps', 'Forearms', 'Chest', 'Shoulders']
};
const PAIN = ['Fine', 'A bit sore', 'Hurts'];
const RED_FLAGS = 'See a doctor soon if it locks, gives way, swells a lot or can\'t take your weight.';

function getCare() {
  const c = readJSON(CARE_KEY, null);
  return c && CARE_PARTS[c.part] ? { part: c.part, side: ['L', 'R'].includes(c.side) ? c.side : '', log: Array.isArray(c.log) ? c.log : [] } : null;
}

function saveCare(care) {
  if (care) localStorage.setItem(CARE_KEY, JSON.stringify({ ...care, log: care.log.slice(-60) }));
  else localStorage.removeItem(CARE_KEY);
}

// "left knee"
function careName(care = getCare()) {
  return care ? `${care.side ? `${sideName(care.side).toLowerCase()} ` : ''}${care.part.toLowerCase()}` : '';
}

function careLoads(ex, care = getCare()) {
  return !!care && CARE_PARTS[care.part].includes(exerciseMuscle(ex.name));
}

// Exercises that isolate the abs or upper body on a leg day don't count; a day loads the joint if 2+ exercises do
function careDay(dayIdx, care = getCare()) {
  return !!care && programData[dayIdx] && programData[dayIdx].exercises.filter(e => careLoads(e, care)).length >= 2;
}

/* What the last session and the morning after said about this exercise: 0 fine, 1 sore, 2 hurt */
function painLast(ex, last) {
  if (!last) return 0;
  let level = last.pain || 0;
  const care = getCare();
  if (care && careLoads(ex, care)) {
    const day = sessionDateStr(last.session);
    care.log.filter(l => l.after === day).forEach(l => { level = Math.max(level, l.v); });
  }
  return level;
}

/* The latest bad news: until when the joint should rest (ms), or 0 */
function careRestUntil(care = getCare()) {
  if (!care) return 0;
  const bad = care.log.filter(l => l.v === 2).map(l => bwDateMs(l.after || l.date));
  getHistory().slice(0, 10).forEach(s => { if (s.exercises.some(e => e.pain === 2 && careLoads(e, care))) bad.push(bwDateMs(sessionDateStr(s))); });
  if (!bad.length) return 0;
  const until = Math.max(...bad) + 3 * 864e5; // two clear days after the session, back on the third
  return until > Date.now() ? until : 0;
}

/* The morning after: asked once, the day after a session that loaded it */
function morningDue(care = getCare()) {
  if (!care) return null;
  const today = localDateStr(new Date());
  const yesterday = localDateStr(new Date(Date.now() - 864e5));
  const s = getHistory().find(x => sessionDateStr(x) === yesterday);
  if (!s || !s.exercises.some(e => careLoads(e, care)) || care.log.some(l => l.after === yesterday && l.date === today)) return null;
  return yesterday;
}

function morningCardHtml() {
  const care = getCare();
  if (!care) return '';
  const due = morningDue(care);
  if (due) {
    return `
      <div class="care-card" id="care-morning">
        <div class="care-title">How is your ${careName(care)} today?</div>
        <div class="care-btns" role="group" aria-label="${careName(care)} today">
          ${['Fine', 'A bit sore', 'Swollen'].map((l, v) => `<button onclick="logMorning(${v})">${l}</button>`).join('')}
        </div>
      </div>`;
  }
  const until = careRestUntil(care);
  if (!until) return '';
  const day = new Date(until).toLocaleDateString('en-US', { weekday: 'long' });
  return `
    <div class="care-card">
      <div class="care-title">Resting your ${careName(care)} until ${day}</div>
      <div class="care-text">Other days go first. When you're back, those weights start about 20% lighter. ${RED_FLAGS}</div>
    </div>`;
}

function logMorning(v) {
  const care = getCare();
  const after = morningDue(care);
  if (!after) return;
  care.log.push({ date: localDateStr(new Date()), after, v });
  saveCare(care);
  haptic(v === 2 ? 'error' : 'success');
  if (!dayHasDraft(currentDayIdx)) currentDayIdx = upNextDayIdx();
  initNav();
  renderWorkout();
  showToast(['Good. Next time you can progress.', 'Noted. Next time the weight holds, no extra set.', 'Noted. It rests 2 days, then starts lighter.'][v], { duration: 4000 });
}

/* The question on the "how hard was it" sheet. "Fine" is already picked, so it costs no tap when all is well. */
const painKey = (d, i) => `active_d${d}_e${i}_pain`;
let painPick = 0;

function painRowHtml(ex, exIdx) {
  const care = getCare();
  if (!careLoads(ex, care)) return '';
  painPick = Number(localStorage.getItem(painKey(currentDayIdx, exIdx))) || 0;
  return `
    <div class="fin-label" id="pain-label">Your ${careName(care)}</div>
    <div class="care-btns" id="pain-row" role="group" aria-labelledby="pain-label">${painButtons()}</div>
    <div class="care-text" id="pain-note" ${painPick ? '' : 'hidden'}>${painNote()}</div>
    <div class="fin-label">Effort</div>`;
}

function painButtons() {
  return PAIN.map((l, v) => `<button aria-pressed="${v === painPick}" onclick="pickPain(${v})">${l}</button>`).join('');
}

function painNote() {
  return painPick === 2 ? `Next time starts lighter, after 2 days' rest. ${RED_FLAGS}` : painPick === 1 ? 'Next time the weight holds.' : '';
}

function pickPain(v) {
  painPick = v;
  haptic('light');
  document.getElementById('pain-row').innerHTML = painButtons();
  const note = document.getElementById('pain-note');
  note.hidden = !v;
  note.textContent = painNote();
}

function savePainPick(exIdx) {
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  if (!document.getElementById('pain-row') || !ex || !careLoads(ex)) return;
  localStorage.setItem(painKey(currentDayIdx, exIdx), String(painPick));
}

/* "This hurts" (⋯ on any exercise): lighter, swap or skip, for today. Noted, so next time starts lighter. */
const easeKey = (d, i) => `active_d${d}_e${i}_ease`;

async function openHurts(exIdx) {
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  if (!ex) return;
  const started = exerciseTicks(currentDayIdx, exIdx, ex).sets > 0;
  const choice = await actionSheet('Something hurts?',
    `Working muscle is meant to burn. A sharp pain, or pain in a joint, is a reason to change something now. ${RED_FLAGS}`, [
      { label: 'Go about 20% lighter', value: 'ease' },
      ...(ex.otherName && !started ? [{ label: `Swap to ${ex.otherName}`, value: 'swap' }] : []),
      { label: started ? 'Stop this exercise here' : 'Skip it today', value: 'stop' }
    ]);
  if (!choice) return;
  localStorage.setItem(painKey(currentDayIdx, exIdx), '2');
  if (choice === 'ease') {
    localStorage.setItem(easeKey(currentDayIdx, exIdx), 'true');
    haptic('success');
    renderWorkout();
    showToast('Suggestions are 20% lighter for today. Shorten the movement too if that helps.', { duration: 4000 });
  }
  if (choice === 'swap') { localStorage.removeItem(painKey(currentDayIdx, exIdx)); toggleSwap(exIdx); showToast(`Swapped to ${ex.otherName}`); }
  if (choice === 'stop') stopExercise(exIdx);
}

// Stop here: the sets not done are dropped from today (never the plan), and the exercise is closed
function stopExercise(exIdx) {
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  const { sets } = exerciseTicks(currentDayIdx, exIdx, ex);
  if (!sets) {
    localStorage.removeItem(painKey(currentDayIdx, exIdx));
    return skipToday(exIdx);
  }
  pinSides(currentDayIdx, exIdx, ex);
  for (let s = getSetCount(currentDayIdx, exIdx, ex.sets); s >= 1; s--) {
    if (localStorage.getItem(setKey(currentDayIdx, exIdx, s, 'done')) !== 'true') removeSet(exIdx, s);
  }
  localStorage.setItem(closedKey(currentDayIdx, exIdx), 'true');
  touchDraft();
  haptic('success');
  anchorOn(`ex-card-${exIdx}`);
  renderWorkout();
  showToast(`${ex.name} stopped at ${sets} set${sets === 1 ? '' : 's'}`);
}

/* Settings: pick the joint, or stop */
async function openCareSheet() {
  const care = getCare();
  const part = await actionSheet('Look after a joint', 'An old injury or a joint that complains. The app asks how it feels after exercises that load it and the next morning, and holds the weight when it\'s sore. Stays on this phone.',
    [...Object.keys(CARE_PARTS).map(p => ({ label: p, value: p, selected: !!care && care.part === p })), ...(care ? [{ label: 'Stop asking', value: 'off', destructive: true }] : [])]);
  if (!part) return;
  if (part === 'off') saveCare(null);
  else {
    const side = part === 'Lower back' ? 'none' : await actionSheet(`Which ${part.toLowerCase()}?`, '', [{ label: 'Left', value: 'L' }, { label: 'Right', value: 'R' }, { label: 'Both', value: 'none' }]);
    if (!side) return;
    saveCare({ part, side: side === 'none' ? '' : side, log: care && care.part === part ? care.log : [] });
  }
  haptic('success');
  renderSettings();
  showToast(part === 'off' ? 'Joint check is off' : `Looking after your ${careName()}`);
}

function careSettingSub() {
  const care = getCare();
  if (!care) return 'Asks how it feels, and holds the weight when it\'s sore';
  const recent = care.log.slice(-4).map(l => ['fine', 'sore', 'swollen'][l.v]);
  return `Your ${careName(care)}${recent.length ? ` · mornings after: ${recent.join(', ')}` : ''}`;
}

/* ---- What to aim for in a set ----
   One place for every suggestion on screen: last time (this side's), today's own set before it, the machine's steps,
   and then the joint, which can only make it lighter. */
function lastFor(ex, last, exIdx, s, dayIdx = currentDayIdx) {
  const side = sideOf(dayIdx, exIdx, s, ex);
  if (!side) return lastSetFor(last, s);
  if (!last) return null;
  const mine = last.sets.filter(x => x.side === side);
  const set = mine[Math.min(sideOrdinal(dayIdx, exIdx, s, ex), mine.length) - 1];
  return set ? { ...set, ...(last.effort ? { effort: last.effort } : {}), all: mine } : null;
}

function suggestFor(ex, last, exIdx, s, dayIdx = currentDayIdx) {
  const side = sideOf(dayIdx, exIdx, s, ex);
  const prev = lastFor(ex, last, exIdx, s, dayIdx);
  let sug = null;
  if (!prev) {
    // First time: follow what you just did today, not the estimate again
    for (let i = s - 1; i >= 1 && !sug; i--) {
      const key = f => localStorage.getItem(setKey(dayIdx, exIdx, i, f));
      if (key('done') !== 'true' || sideOf(dayIdx, exIdx, i, ex) !== side) continue;
      sug = { w: parseFloat(key('w')) || 0, r: parseInt(key('r'), 10) || 0, today: true };
    }
  }
  if (!sug) sug = suggestSet(ex, prev, side);
  if (!sug || sug.today) return sug;
  if (ex.home) return homeCare(ex, sug, prev, last, exIdx, dayIdx);
  // A first try that loads the joint you look after: about 30% under the estimate. Going up is quick; flaring it isn't.
  if (sug.rec && !sug.rec.empty && !sug.rec.own && !sug.rec.planned && careLoads(ex)) {
    const w = toStep(sug.w * 0.7, ex);
    const rec = { ...sug.rec, w, why: `a careful start for your ${careName()}` };
    return { w, r: sug.r, rec };
  }
  // Back after a break, or a lighter week or a lighter go to get a stuck lift moving
  const back = prev ? backFactor(last) : { f: 1 };
  const factor = Math.min(back.f, prev && (lightWeek() || ladderLight(ex.name, last)) ? 0.9 : 1);
  if (factor < 1 && prev.weight > 0 && !gearFor(ex).assist) {
    const step = stepFor(ex);
    const from = Math.min(sug.w, prev.weight);
    sug = { w: Math.max(0, Math.min(from - (from > step ? step : 0), Math.round(from * factor / step) * step)), r: Math.min(sug.r, prev.reps), why: back.f === factor && back.f < 1 ? `lighter after ${back.days} days ${back.gym ? 'away from the gym' : 'off'}` : lightWeek() ? 'lighter week' : 'lighter once, then build' };
  }
  const pain = painLast(ex, last);
  const assist = gearFor(ex).assist;
  if (prev && pain === 1 && !assist) sug = { w: Math.min(sug.w, prev.weight), r: Math.min(sug.r, prev.reps), why: 'held: it was sore last time' };
  const eased = localStorage.getItem(easeKey(dayIdx, exIdx)) === 'true';
  if (((prev && pain === 2) || eased) && !assist) {
    const from = prev ? Math.min(prev.weight, sug.w) : sug.w;
    const step = stepFor(ex);
    sug = { w: from > 0 ? Math.max(0, Math.min(from - step, Math.round(from * 0.8 / step) * step)) : from, r: sug.r, why: eased ? 'lighter today' : 'lighter: it hurt last time', ...(sug.rec ? { eased: true } : {}) };
  }
  return sug;
}
