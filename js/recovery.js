/* Muscle recovery: a rough, explainable estimate of how fresh each muscle is, from your saved workouts.
   Each session leaves fatigue on the muscles it trained (sets, weighted by how hard it felt) that halves
   every 24 hours, so a hard 8-set session is ~50% recovered after a day, ~75% after two and ~90% after
   three, in line with the usual 48–72 hours. A guide, not a measurement: how you feel wins. */
const RECOVERY_HALF_LIFE_H = 24;
const RECOVERY_FULL_SETS = 8;

function muscleFatigue(history = getHistory(), now = Date.now()) {
  const out = {};
  history.filter(s => now - s.id < 7 * DAY_MS && s.id <= now).forEach(s => {
    // Effort 10 counts a set in full, effort 5 as 0.8; unknown effort as 0.85
    const weight = s.effort > 0 ? 0.6 + 0.04 * s.effort : 0.85;
    const hours = (now - (s.updatedAt || s.id)) / 3600e3;
    s.exercises.forEach(e => {
      const muscle = exerciseMuscle(e.name);
      if (!muscle) return;
      const m = out[muscle] || (out[muscle] = { left: 0, lastAt: 0, sets: 0 });
      m.left += setUnits(e.sets) * weight * 2 ** (-Math.max(0, hours) / RECOVERY_HALF_LIFE_H);
      if (s.id > m.lastAt) { m.lastAt = s.id; m.sets = 0; }
      if (s.id === m.lastAt) m.sets += setUnits(e.sets);
    });
    // Leg-heavy cardio: some fatigue, counted in sets
    Object.entries(cardioFatigue(s)).forEach(([muscle, sets]) => {
      const m = out[muscle] || (out[muscle] = { left: 0, lastAt: 0, sets: 0 });
      m.left += sets * weight * 2 ** (-Math.max(0, hours) / RECOVERY_HALF_LIFE_H);
      if (s.id > m.lastAt) { m.lastAt = s.id; m.sets = 0; }
    });
  });
  return out;
}

function recoveryPct(f) {
  return f ? Math.max(0, Math.min(100, Math.round(100 * (1 - f.left / RECOVERY_FULL_SETS)))) : 100;
}

function recoveryState(pct) {
  return pct >= 85 ? { key: 'ready', label: 'Ready' } : pct >= 50 ? { key: 'mid', label: 'Recovering' } : { key: 'low', label: 'Tired' };
}

function agoLabel(ms, now = Date.now()) {
  const h = Math.round((now - ms) / 3600e3);
  if (h < 1) return 'just now';
  if (h < 36) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

function dayMuscles(dayIdx) {
  const muscles = getAllExercisesForDay(dayIdx).map(e => exerciseMuscle(e.name)).filter(Boolean);
  return [...new Set(muscles)];
}

function planMuscles() {
  return MUSCLES.filter(m => programData.some(d => d.exercises.some(e => exerciseMuscle(e.name) === m)));
}

/* Progress tab, one row per muscle the plan trains: sets in the last 7 days against the plan (the bar), and how
   rested it is (the word) */
function renderRecovery() {
  const box = document.getElementById('recovery-list');
  if (!box) return;
  const fatigue = muscleFatigue();
  const plan = plannedSetsByMuscle();
  const done = {};
  getHistory().filter(s => Date.now() - s.id < 7 * DAY_MS).forEach(s => s.exercises.forEach(e => { const m = exerciseMuscle(e.name); if (m) done[m] = (done[m] || 0) + setUnits(e.sets); }));
  const rows = planMuscles().map(m => ({ m, f: fatigue[m], pct: recoveryPct(fatigue[m]), sets: Math.round(done[m] || 0), aim: Math.round(plan[m] || 0) }));
  document.getElementById('recovery-card').hidden = !rows.length;
  box.innerHTML = rows.map(({ m, f, pct, sets, aim }) => {
    const st = recoveryState(pct);
    return `
      <div class="rec-row ${st.key} ${famClass(FAMILY[m])}">
        <span class="rec-name">${m}</span>
        <span class="rec-bar" role="img" aria-label="${m}: ${sets} of ${aim} sets"><span style="width:${aim ? Math.min(100, sets / aim * 100) : 0}%"></span></span>
        <span class="rec-pct"><b>${sets}</b> of ${aim}</span>
        ${f && f.lastAt ? `<span class="rec-sub">${st.label}${st.key === 'ready' ? '' : ` ${pct}%`} · ${agoLabel(f.lastAt)}</span>` : ''}
      </div>`;
  }).join('');
}

/* Workout tab: a line under the day's title when a muscle it trains isn't fresh yet */
function dayRecoveryHtml(dayIdx) {
  if (workoutClock()) return '';
  const fatigue = muscleFatigue();
  const tired = dayMuscles(dayIdx).map(m => ({ m, f: fatigue[m], pct: recoveryPct(fatigue[m]) })).filter(x => x.pct < 85).sort((a, b) => a.pct - b.pct);
  if (!tired.length) return '';
  const low = tired[0].pct < 50;
  return `
    <button class="day-recovery ${low ? 'low' : ''}" onclick="switchView('progress')" aria-label="Muscle recovery. Open Progress">
      <span class="day-recovery-title">${low ? `${tired[0].m} is still tired` : 'Still recovering'}</span>
      <span class="day-recovery-sub">${tired.slice(0, 3).map(x => `${x.m} ${x.pct}%`).join(' · ')}${low ? ` · trained ${agoLabel(tired[0].f.lastAt)}. Go lighter, or do another day first.` : ''}</span>
    </button>`;
}
