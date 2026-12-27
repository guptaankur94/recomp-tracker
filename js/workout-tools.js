/* Tools for the workout in progress: supersets, exercise notes, plate maths, and today's own order (do an
   exercise later, or skip it today) without changing the plan. */

/* Supersets: two plan exercises done back to back, set for set, resting after the pair. Stored on the plan
   (superset: true on the first of the two), so the pairing comes back every time you do that day. */
function supersetPartner(dayIdx, exIdx) {
  if (isCustomDay(dayIdx)) return null;
  const exs = dayAt(dayIdx).exercises;
  if (exIdx >= exs.length || quickHides(dayIdx, exIdx)) return null;
  // Pairs only: a first member pairs with the next one, unless it's itself the second of a pair
  const isFirst = i => i >= 0 && i < exs.length - 1 && exs[i].superset && !exs[i].sides && !exs[i + 1].sides && !(i > 0 && isFirst(i - 1));
  // (a partner left out of today's quick workout: no pair today)
  if (isFirst(exIdx)) return quickHides(dayIdx, exIdx + 1) ? null : { partner: exIdx + 1, role: 1 };
  if (isFirst(exIdx - 1)) return quickHides(dayIdx, exIdx - 1) ? null : { partner: exIdx - 1, role: 2 };
  return null;
}

// "A", "B"… for each pair on the day, in plan order
function supersetLetter(dayIdx, exIdx) {
  let n = 0;
  for (let i = 0; i < dayAt(dayIdx).exercises.length; i++) {
    const p = supersetPartner(dayIdx, i);
    if (p && p.role === 1) {
      if (i === exIdx || i + 1 === exIdx) return String.fromCharCode(65 + n);
      n++;
    }
  }
  return '';
}

function toggleSuperset(exIdx) {
  const pair = supersetPartner(currentDayIdx, exIdx);
  const first = pair ? Math.min(exIdx, pair.partner) : exIdx;
  const exs = dayAt(currentDayIdx).exercises;
  if (!pair && (first >= exs.length - 1 || supersetPartner(currentDayIdx, first + 1))) {
    haptic('error');
    showToast('Supersets pair an exercise with the next one in the plan', { type: 'error' });
    return;
  }
  editPlanDay(currentDayIdx, list => { list[first] = { ...list[first], superset: !pair }; });
  haptic('success');
  renderWorkout();
  showToast(pair ? 'Superset removed' : `Superset: ${exs[first].name} + ${exs[first + 1].name}. Rest comes after both.`);
}

/* Exercise notes: one per exercise name ("seat 4", "cable on notch 6"), shown on the card every time */
const NOTES_KEY = 'recomp_notes';

function getNotes() {
  const n = readJSON(NOTES_KEY, {});
  return n && typeof n === 'object' && !Array.isArray(n) ? n : {};
}

function exerciseNote(name) {
  const n = getNotes()[name];
  return typeof n === 'string' ? n : '';
}

async function editNote(exIdx) {
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  if (!ex) return;
  const current = exerciseNote(ex.name);
  const text = await openDialog({
    title: `Note · ${ex.name}`,
    message: 'Shown on this exercise every time, on any day. E.g. seat height, grip, cable notch. Leave empty to remove.',
    input: { placeholder: 'e.g. Seat 4, handles at notch 6', value: current, allowEmpty: true },
    confirmLabel: 'Save note'
  });
  if (text === null || text === undefined) return;
  const notes = getNotes();
  const clean = String(text).trim().slice(0, 200);
  if (clean) notes[ex.name] = clean;
  else delete notes[ex.name];
  localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  haptic('success');
  renderWorkout();
}

/* Plate maths for a barbell: what goes on each side */
const BAR_KG = 20;
const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];

function isBarbellExercise(ex) {
  const lib = LIBRARY.get(ex.name);
  return !/\bEZ\b/i.test(ex.name) && ((lib && lib.equipment === 'Barbell') || /\bbarbell\b/i.test(ex.name));
}

function platesPerSide(kg) {
  if (!(kg > 0)) return null;
  if (kg < BAR_KG) return { text: `Lighter than the ${BAR_KG} kg bar` };
  if (kg === BAR_KG) return { text: 'Just the bar' };
  let left = Math.round((kg - BAR_KG) / 2 * 1000) / 1000;
  const used = [];
  PLATES_KG.forEach(p => { while (left >= p - 1e-9) { used.push(p); left = Math.round((left - p) * 1000) / 1000; } });
  // Exact to the gram (plates come in 1.25 kg; the usual one-decimal rounding would say 1.3)
  const kgText = n => String(Math.round(n * 1000) / 1000);
  return { text: `Each side: ${used.map(kgText).join(' + ')}${left > 0 ? ` (${kgText(left)} kg short)` : ''}` };
}

/* Today's order: "do later" moves an exercise (with its superset partner) to the end, "skip today" sets it
   aside. Both are dated, so they only ever apply to today, and never change the plan. */
const todayOrderKey = d => `active_d${d}_order`;
const skipKey = (d, i) => `active_d${d}_e${i}_skip`;

function exerciseOrder(dayIdx, count) {
  const saved = readJSON(todayOrderKey(dayIdx), null);
  const list = saved && saved.date === localDateStr(new Date()) && Array.isArray(saved.order) ? saved.order : [];
  const order = [...new Set(list.filter(i => Number.isInteger(i) && i >= 0 && i < count))];
  for (let i = 0; i < count; i++) if (!order.includes(i)) order.push(i);
  return order;
}

function isSkipped(dayIdx, exIdx) {
  return localStorage.getItem(skipKey(dayIdx, exIdx)) === localDateStr(new Date()) || quickHides(dayIdx, exIdx);
}

function doLater(exIdx) {
  const count = getAllExercisesForDay(currentDayIdx).length;
  const pair = supersetPartner(currentDayIdx, exIdx);
  const moving = pair ? [Math.min(exIdx, pair.partner), Math.max(exIdx, pair.partner)] : [exIdx];
  const order = exerciseOrder(currentDayIdx, count).filter(i => !moving.includes(i)).concat(moving);
  localStorage.setItem(todayOrderKey(currentDayIdx), JSON.stringify({ date: localDateStr(new Date()), order }));
  delete focusChoice[currentDayIdx];
  haptic('light');
  renderWorkout();
  showToast('Moved to the end, for today only', { actionLabel: 'Undo', onAction: () => { localStorage.removeItem(todayOrderKey(currentDayIdx)); renderWorkout(); } });
}

function skipToday(exIdx) {
  localStorage.setItem(skipKey(currentDayIdx, exIdx), localDateStr(new Date()));
  if (focusChoice[currentDayIdx] === exIdx) delete focusChoice[currentDayIdx];
  haptic('light');
  initNav();
  renderWorkout();
  showToast('Skipped for today', { actionLabel: 'Undo', onAction: () => unskip(exIdx) });
}

function unskip(exIdx) {
  localStorage.removeItem(skipKey(currentDayIdx, exIdx));
  haptic('light');
  renderWorkout();
}

/* Moving exercises today (e.g. an added chest exercise up next to the plan's chest work). A superset pair moves
   as one block. Today only, like "do later": the plan keeps its order. */
function todayBlocks() {
  const count = getAllExercisesForDay(currentDayIdx).length;
  const used = new Set();
  const blocks = [];
  exerciseOrder(currentDayIdx, count).forEach(i => {
    if (used.has(i) || quickHides(currentDayIdx, i)) return;
    const pair = supersetPartner(currentDayIdx, i);
    const block = pair && !used.has(pair.partner) ? [Math.min(i, pair.partner), Math.max(i, pair.partner)] : [i];
    block.forEach(b => used.add(b));
    blocks.push(block);
  });
  return blocks;
}

function saveTodayBlocks(blocks) {
  localStorage.setItem(todayOrderKey(currentDayIdx), JSON.stringify({ date: localDateStr(new Date()), order: blocks.flat() }));
}

const blockName = block => block.map(i => getAllExercisesForDay(currentDayIdx)[i].name).join(' + ');

// Move the block holding exIdx so it lands at position `to` (in blocks)
function moveExerciseTo(exIdx, to) {
  const blocks = todayBlocks();
  const from = blocks.findIndex(b => b.includes(exIdx));
  if (from === -1 || to === from) return;
  const [block] = blocks.splice(from, 1);
  blocks.splice(Math.max(0, Math.min(blocks.length, to)), 0, block);
  saveTodayBlocks(blocks);
  haptic('light');
  anchorOn(`ex-card-${exIdx}`);
  renderWorkout();
}

async function pickMoveTarget(exIdx) {
  const blocks = todayBlocks();
  const from = blocks.findIndex(b => b.includes(exIdx));
  const others = blocks.map((b, k) => ({ b, k })).filter(x => x.k !== from);
  const choices = [
    ...(from > 0 ? [{ label: 'To the top', value: 'top' }] : []),
    ...others.filter(x => x.k !== from - 1).map(x => ({ label: `After ${blockName(x.b)}`, value: `after:${x.k}` }))
  ];
  if (!choices.length) return;
  const pick = await actionSheet(`Move ${blockName(blocks[from])}`, 'For today; your plan keeps its order.', choices);
  if (!pick) return;
  if (pick === 'top') moveExerciseTo(exIdx, 0);
  else {
    const k = Number(pick.split(':')[1]);
    moveExerciseTo(exIdx, k < from ? k + 1 : k);
  }
  showToast(`${blockName(blocks[from])} moved`, { actionLabel: 'Undo', onAction: () => { saveTodayBlocks(blocks); renderWorkout(); } });
}

/* The whole day's order at once: a sheet with ↑ / ↓ on each exercise */
function openReorderSheet() {
  renderReorderSheet();
  openSheet('reorder-sheet');
}

function renderReorderSheet() {
  const blocks = todayBlocks();
  const exs = getAllExercisesForDay(currentDayIdx);
  const state = i => {
    const count = getSetCount(currentDayIdx, i, exs[i].sets);
    let done = 0;
    for (let s = 1; s <= count; s++) if (localStorage.getItem(setKey(currentDayIdx, i, s, 'done')) === 'true') done++;
    return isClosed(currentDayIdx, i) && done === count ? 'done' : now.has(i) ? 'now' : done ? 'progress' : 'new';
  };
  const now = loggingNowSet();
  document.getElementById('reorder-list').innerHTML = blocks.map((b, k) => `
    <div class="ro-row ro-${state(b[0])}">
      <span class="ro-num">${k + 1}</span>
      <span class="ro-name">${escapeHtml(blockName(b))}${b[0] >= dayAt(currentDayIdx).exercises.length ? '<span class="ex-tag">Added</span>' : ''}${b.length > 1 ? '<span class="ex-tag">Superset</span>' : ''}</span>
      <button class="ro-btn" onclick="reorderStep(${k}, -1)" ${k === 0 ? 'disabled' : ''} aria-label="Move ${escapeHtml(blockName(b))} up">${icon('chevronUp', 2.4)}</button>
      <button class="ro-btn" onclick="reorderStep(${k}, 1)" ${k === blocks.length - 1 ? 'disabled' : ''} aria-label="Move ${escapeHtml(blockName(b))} down">${icon('chevronDown', 2.4)}</button>
    </div>`).join('');
}

function reorderStep(k, dir) {
  const blocks = todayBlocks();
  const to = k + dir;
  if (to < 0 || to >= blocks.length) return;
  [blocks[k], blocks[to]] = [blocks[to], blocks[k]];
  saveTodayBlocks(blocks);
  haptic('light');
  renderReorderSheet();
  renderWorkout();
}

function resetTodayOrder() {
  localStorage.removeItem(todayOrderKey(currentDayIdx));
  haptic('light');
  renderReorderSheet();
  renderWorkout();
}

/* The exercise menu (⋯ in the card's header) */
async function openExerciseMenu(exIdx) {
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  if (!ex) return;
  const pair = supersetPartner(currentDayIdx, exIdx);
  const exs = dayAt(currentDayIdx).exercises;
  const canPair = !ex.isCustom && !ex.sides && !(exs[exIdx + 1] || {}).sides && !isCustomDay() && exIdx < exs.length - 1 && !supersetPartner(currentDayIdx, exIdx + 1);
  const choices = [
    { label: exerciseNote(ex.name) ? 'Edit note' : 'Add a note', value: 'note' },
    ...(pair ? [{ label: 'Remove superset', value: 'superset' }] : canPair ? [{ label: `Superset with ${exs[exIdx + 1].name}`, value: 'superset' }] : []),
    ...(ex.home ? (ex.forName ? [{ label: 'Change exercise', value: 'home' }] : []) : [{ label: 'Machine settings (seat, steps)', value: 'gear' }]),
    ...(!ex.isCustom && !isCustomDay() && !pair && !ex.swapped && !ex.home ? [{ label: exs[exIdx].sides ? 'Log both sides together' : 'One side at a time', value: 'sides' }] : []),
    { label: 'Move…', value: 'move' },
    { label: 'Do it later today', value: 'later' },
    { label: 'Skip today', value: 'skip' },
    { label: 'Edit warm-up', value: 'warmup' },
    { label: 'This hurts…', value: 'hurts', destructive: true }
  ];
  const choice = await actionSheet(exLabel(ex), 'Changes here are for today, except notes, machine settings and supersets, which stay.', choices);
  if (choice === 'note') editNote(exIdx);
  if (choice === 'superset') toggleSuperset(exIdx);
  if (choice === 'home') changeHomeExercise(exIdx);
  if (choice === 'gear') openGearSheet(exIdx);
  if (choice === 'sides') toggleSides(exIdx);
  if (choice === 'hurts') openHurts(exIdx);
  if (choice === 'move') pickMoveTarget(exIdx);
  if (choice === 'later') doLater(exIdx);
  if (choice === 'skip') skipToday(exIdx);
  if (choice === 'warmup') openWarmupEditor(exIdx);
}
