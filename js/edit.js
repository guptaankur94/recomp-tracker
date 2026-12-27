/* Correcting a saved workout: weights, reps, drop sets, sets added or removed, a wrong exercise, the date and the
   length. It works on a copy, so Cancel leaves everything as it was, and Save is one step that ↶ takes back.
   Everything worked out from the log (next weights, charts, the calendar, the week) follows by itself. Records are
   judged again only where the correction changes the answer: older badges were given under earlier rules and stay. */
let editDraft = null; // { id, s: the copy, was: its first text, add: true while picking an exercise }

const editNum = v => { const n = parseFloat(String(v).trim().replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

function openSessionEdit(sessionId) {
  const s = getHistory().find(x => x.id === sessionId);
  if (!s) return;
  const copy = JSON.parse(JSON.stringify(s));
  // Where each set was, so untouched ones keep their badge
  copy.exercises.forEach(e => { e.was = e.name; e.sets.forEach((x, i) => { x.at = i; }); });
  editDraft = { id: sessionId, s: copy };
  editDraft.was = JSON.stringify(copy);
  renderSessionEdit();
  haptic('light');
  document.getElementById('edit-sheet').onSheetClose = editClosed;
  openSheet('edit-sheet');
}

// Cancelled, swiped away or tapped outside: nothing is saved, and nothing is lost by a slip either
function editClosed() {
  const left = editDraft;
  const changed = editChanged();
  editDraft = null;
  if (changed) showToast('Corrections dropped', { type: 'info', actionLabel: 'Bring back', onAction: () => { editDraft = left; renderSessionEdit(); openSheet('edit-sheet'); } });
}

function editRowHtml(x, e, i, j) {
  const n = x.side ? `${x.side}${e.sets.slice(0, i + 1).filter(y => y.side === x.side).length}` : i + 1;
  const field = (f, v, label, unit) => `<label class="edit-field"><input type="text" inputmode="decimal" autocomplete="off" value="${v}" id="ed_${j}_${i}_${f}" oninput="editSet(${j}, ${i}, '${f}', this)" onfocus="this.select()" aria-label="${escapeHtml(e.name)}, set ${n}, ${label}"><span>${unit}</span></label>`;
  return `
    <div class="edit-set">
      <span class="edit-n">${n}</span>
      ${field('weight', Number(x.weight) > 0 ? fmtKg(Number(x.weight)) : 0, 'weight in kg', 'kg')}
      ${field('reps', Number(x.reps) || 0, 'reps', 'reps')}
      <button class="btn btn-ghost btn-square icon-btn" onclick="editRemoveSet(${j}, ${i})" aria-label="Remove set ${n} of ${escapeHtml(e.name)}">${icon('x', 2.2)}</button>
    </div>
    ${(x.drops || []).map((d, k) => `
      <div class="edit-set drop">
        <span class="edit-n">↳</span>
        <label class="edit-field"><input type="text" inputmode="decimal" autocomplete="off" value="${Number(d.weight) > 0 ? fmtKg(Number(d.weight)) : 0}" oninput="editDrop(${j}, ${i}, ${k}, 'weight', this)" onfocus="this.select()" aria-label="Drop set ${k + 1} weight in kg"><span>kg</span></label>
        <label class="edit-field"><input type="text" inputmode="decimal" autocomplete="off" value="${Number(d.reps) || 0}" oninput="editDrop(${j}, ${i}, ${k}, 'reps', this)" onfocus="this.select()" aria-label="Drop set ${k + 1} reps"><span>reps</span></label>
        <button class="btn btn-ghost btn-square icon-btn" onclick="editRemoveDrop(${j}, ${i}, ${k})" aria-label="Remove drop set ${k + 1}">${icon('x', 2.2)}</button>
      </div>`).join('')}`;
}

function renderSessionEdit() {
  const { s } = editDraft;
  document.getElementById('edit-sub').textContent = sessionName(s);
  const at = new Date(s.id);
  document.getElementById('edit-body').innerHTML = `
    <div class="form-grid">
      <label>Date<input type="date" id="edit-date" value="${sessionDateStr(s)}" max="${localDateStr(new Date())}" onchange="editDraft.s.newDate = this.value"></label>
      <label>Length, min<input type="text" inputmode="numeric" id="edit-min" value="${s.newMin !== undefined ? escapeHtml(s.newMin) : s.durationSec ? Math.round(s.durationSec / 60) : ''}" placeholder="–" oninput="editDraft.s.newMin = this.value" onfocus="this.select()"></label>
    </div>
    ${s.exercises.map((e, j) => `
      <div class="edit-ex">
        <div class="edit-ex-head">
          <b>${escapeHtml(e.name)}</b>
          <button class="btn btn-ghost btn-square icon-btn" onclick="editExerciseMenu(${j})" aria-label="${escapeHtml(e.name)}: change or remove">${icon('more', 2)}</button>
        </div>
        ${e.sets.map((x, i) => editRowHtml(x, e, i, j)).join('')}
        <button class="free-more" onclick="editAddSet(${j})">+ Add set</button>
      </div>`).join('')}
    ${s.exercises.length ? '' : '<div class="section-meta">No exercises left. Add one, or delete the workout.</div>'}
    <button class="btn btn-secondary" onclick="editAddExercise()">+ Add exercise</button>`;
  if (s.newDate) document.getElementById('edit-date').value = s.newDate;
}

function editSet(j, i, f, input) {
  const v = editNum(input.value);
  input.classList.remove('invalid');
  editDraft.s.exercises[j].sets[i][f] = Number.isNaN(v) ? '' : v;
}

function editDrop(j, i, k, f, input) {
  const v = editNum(input.value);
  editDraft.s.exercises[j].sets[i].drops[k][f] = Number.isNaN(v) ? '' : v;
}

function editRemoveDrop(j, i, k) {
  const x = editDraft.s.exercises[j].sets[i];
  x.drops.splice(k, 1);
  if (!x.drops.length) delete x.drops;
  haptic('light');
  renderSessionEdit();
}

function editRemoveSet(j, i) {
  const e = editDraft.s.exercises[j];
  e.sets.splice(i, 1);
  if (!e.sets.length) editDraft.s.exercises.splice(j, 1);
  haptic('light');
  renderSessionEdit();
}

// A copy of the last set: usually the one that was forgotten
function editAddSet(j) {
  const e = editDraft.s.exercises[j];
  const { pr, drops, at, ...last } = e.sets[e.sets.length - 1];
  e.sets.push({ ...last });
  haptic('light');
  renderSessionEdit();
}

async function editExerciseMenu(j) {
  const e = editDraft.s.exercises[j];
  const pick = await actionSheet(e.name, '', [{ label: 'It was another exercise', value: 'swap' }, { label: 'Remove from this workout', value: 'remove', destructive: true }]);
  if (pick === 'remove') {
    editDraft.s.exercises.splice(j, 1);
    renderSessionEdit();
  } else if (pick === 'swap') editPick(ex => { e.name = e.home ? homeBase(ex.name) + HOME_SUFFIX : ex.name; });
}

function editAddExercise() {
  editPick(ex => {
    const last = getLastPerformance(ex.name, getHistory().filter(h => h.id !== editDraft.id));
    const from = last ? last.sets[0] : null;
    // Added to a workout done at home: a home exercise too
    const home = editDraft.s.home && editDraft.s.exercises.length && editDraft.s.exercises.every(x => x.home);
    editDraft.s.exercises.push({ name: home ? homeBase(ex.name) + HOME_SUFFIX : ex.name, ...(home ? { home: true, fit: 'good' } : {}), day: editDraft.s.exercises.length ? editDraft.s.exercises[0].day || editDraft.s.day : editDraft.s.day, sets: [{ set: 1, weight: from ? Number(from.weight) || 0 : 0, reps: from ? Number(from.reps) || 0 : 0, restSec: ex.rest || pref('defaultRest') }] });
  });
}

// The usual exercise list, without the ones already in this workout
function editPick(onPick) {
  openPicker(editDraft.s.exercises.map(e => ({ name: e.name })), ex => {
    onPick(ex);
    renderSessionEdit();
  });
}

function editChanged() {
  return !!editDraft && JSON.stringify(editDraft.s) !== editDraft.was;
}

/* What every set of an exercise would be, by today's rules: Map(set → record kind or null), oldest first */
function judgeExercise(name, history) {
  const out = new Map();
  const before = [];
  const assist = gearFor({ name }).assist;
  history.slice().sort((a, b) => a.id - b.id).forEach(s => s.exercises.filter(e => e.name === name).forEach(e => {
    const known = {};
    e.sets.forEach((x, i) => {
      const side = x.side || '';
      const peers = side ? before.filter(y => y.side === side) : before;
      if (known[side] === undefined) known[side] = !peers.length;
      const set = { ...(side ? { side } : {}), w: Number(x.weight) || 0, r: Number(x.reps) || 0, restBefore: i && !side ? Number(e.sets[i - 1].restSec) || 0 : 0 };
      out.set(x, known[side] ? null : judgeSet(set, peers, assist));
      if (set.r > 0) before.push(set);
    });
  }));
  return out;
}

/* Records after a correction: a set's badge changes only if the set itself changed, or the correction changes how
   today's rules judge it. after = the new history, before = the old one; a new date
   gives the workout a new id */
function rejudgeRecords(before, after, sessionId, newId) {
  const oldId = s => (s.id === newId ? sessionId : s.id);
  const names = new Set([before.find(s => s.id === sessionId), after.find(s => s.id === newId)].flatMap(s => s.exercises.map(e => e.name)));
  names.forEach(name => {
    const old = judgeExercise(name, before);
    const now = judgeExercise(name, after);
    after.forEach(s => {
      const was = before.find(x => x.id === oldId(s));
      s.exercises.filter(e => e.name === name).forEach(e => {
        const oldEx = was && was.exercises.find(x => x.name === (e.was || e.name));
        e.sets.forEach((x, i) => {
          const o = oldEx && oldEx.sets[s.id === newId ? x.at : i];
          const same = o && oldEx.name === e.name && Number(o.weight) === Number(x.weight) && Number(o.reps) === Number(x.reps);
          const kind = now.get(x) || null;
          if (same && (old.get(o) || null) === kind) return;
          if (kind) x.pr = kind;
          else delete x.pr;
        });
      });
    });
  });
}

async function saveSessionEdit() {
  if (!editChanged()) return closeSheet('edit-sheet');
  const { id, s } = editDraft;
  const stop = (message, el) => {
    haptic('error');
    if (el) { el.classList.add('invalid'); el.scrollIntoView({ block: 'center' }); }
    showToast(message, { type: 'error' });
  };
  if (!s.exercises.length && !sessionCardio(s).length) return stop('Nothing left in it. Use Delete on the workout instead');
  // Slips don't become records here either
  const odd = [];
  for (let j = 0; j < s.exercises.length; j++) {
    const e = s.exercises[j];
    for (let i = 0; i < e.sets.length; i++) {
      const x = e.sets[i];
      const el = f => document.getElementById(`ed_${j}_${i}_${f}`);
      if (x.weight === '') x.weight = 0;
      if (!(Number(x.reps) > 0) || !Number.isInteger(Number(x.reps))) return stop(`${e.name}, set ${i + 1}: how many reps?`, el('reps'));
      const orig = getHistory().find(h => h.id === id).exercises.find(o => o.name === e.name);
      const untouched = orig && orig.sets.some(o => Number(o.weight) === Number(x.weight));
      const problem = checkSetValues({ name: e.name, repTarget: /plank|hold|hang|carr(y|ies)|walk/i.test(e.name) ? '30 s' : '' }, Number(x.weight), Number(x.reps));
      if (problem && problem.field) return stop(problem.message, el(problem.field === 'w' ? 'weight' : 'reps'));
      if (problem && problem.confirm && !untouched) odd.push(`${e.name}: ${fmtKg(Number(x.weight))} kg`);
    }
  }
  const min = s.newMin === undefined ? null : String(s.newMin).trim();
  if (min && !(Number(min) > 0 && Number(min) <= 600)) return stop('Length: between 1 and 600 minutes', document.getElementById('edit-min'));
  const history = getHistory();
  const date = s.newDate && s.newDate !== sessionDateStr(s) ? s.newDate : null;
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > localDateStr(new Date()))) return stop('Pick a date up to today', document.getElementById('edit-date'));
  if (date && history.some(h => h.id !== id && sessionDateStr(h) === date)) return stop('There\'s already a workout on that day', document.getElementById('edit-date'));
  if (odd.length && !await confirmSheet('Is that right?', `Much heavier than you've ever lifted. ${odd.slice(0, 3).join(', ')}.`, 'Yes, save it')) return;
  if (!editDraft) return;

  const before = JSON.parse(JSON.stringify(history));
  const { newDate, newMin, ...next } = s;
  next.exercises.forEach(e => e.sets.forEach((x, i) => {
    x.weight = Number(x.weight) || 0;
    x.reps = Number(x.reps);
    if (!x.side) x.set = i + 1;
    if (x.drops) { x.drops = x.drops.map(d => ({ weight: Number(d.weight) || 0, reps: Number(d.reps) || 0 })).filter(d => d.reps > 0); if (!x.drops.length) delete x.drops; }
  }));
  if (min) next.durationSec = Number(min) === Math.round((next.durationSec || 0) / 60) ? next.durationSec : Number(min) * 60;
  else if (min === '') delete next.durationSec;
  const after = history.map(h => (h.id === id ? next : h));
  if (date) {
    // The same time of day on the right date
    const [y, m, d] = date.split('-').map(Number);
    const at = new Date(id);
    at.setFullYear(y, m - 1, d);
    next.dateStr = date;
    next.displayDate = at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    next.id = at.getTime();
    delete next.updatedAt;
  }
  rejudgeRecords(before, after, id, next.id);
  next.exercises.forEach(e => { delete e.was; e.sets.forEach(x => { delete x.at; }); });
  if (next.day === FREE_DAY) next.title = freeTitle(next.exercises);
  saveHistory(after.sort((a, b) => b.id - a.id));
  editDraft = null;
  closeSheet('edit-sheet');
  haptic('success');
  loadActivePlan();
  initNav();
  renderWorkout();
  renderDiarySpots();
  if (currentView === 'progress') renderProgress();
  if (openSheets.includes(document.getElementById('detail-modal'))) openSessionsModal([getHistory().find(h => h.id === next.id)]);
  showToast('Workout corrected', { actionLabel: 'Undo', onAction: undoLast });
}
