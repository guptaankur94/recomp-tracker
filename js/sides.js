/* One leg (or arm) at a time. An exercise with sides: 'L' or 'R' is logged as separate rows for each side, that
   (weaker) side first, each with its own weight, reps, last time and records.
   - ex.sets is the sets for the leading side; extra: 1 means the other side does one fewer. The extra set waits for
     two calm sessions, and drops away once the sides are within 10% of each other.
   - Rows go left 1, right 1, left 2, right 2, then the extra left. A short breather between the sides of a pair (the
     other one rests meanwhile), the full rest after the pair.
   - A row's side comes from its place, unless it was set by hand (active_d_e_s_side); history keeps it as set.side.
   - A pair counts as one set in weekly totals. Trends and stalls follow the weaker side. */
const SIDE_REST = 30;
const GAP_GOAL = 0.9;
const sideName = s => (s === 'L' ? 'Left' : 'Right');
const otherSide = s => (s === 'L' ? 'R' : 'L');

let sideCache = { sig: '', map: {} };

// Is the leading side's extra set on? After 2 sessions, if the joint was calm last time and the gap is still open
function extraSideOn(name) {
  const raw = localStorage.getItem(HISTORY_KEY) || '';
  const sig = `${raw.length}|${raw.slice(0, 120)}|${raw.slice(-120)}`;
  if (sideCache.sig !== sig) sideCache = { sig, map: {} };
  if (sideCache.map[name] === undefined) {
    const list = getHistory().map(s => s.exercises.find(e => e.name === name && e.sets.some(x => x.side))).filter(Boolean);
    const gap = sideGap(name);
    sideCache.map[name] = list.length >= 2 && !(list[0].pain > 0) && !(gap && gap.n >= 3 && gap.ratio >= GAP_GOAL);
  }
  return sideCache.map[name];
}

// { lead, nLead, nOther, total } for an exercise done one side at a time, else null
function sidePlan(ex) {
  if (!ex || !['L', 'R'].includes(ex.sides)) return null;
  const sets = ex.perSide || ex.sets;
  const nOther = Math.max(1, sets - (ex.extra > 0 ? ex.extra : 0));
  const nLead = ex.extra > 0 && !extraSideOn(ex.name) ? nOther : sets;
  return { lead: ex.sides, nLead, nOther, total: nLead + nOther };
}

// The exercise as logged: sets = all rows, perSide = the plan's sets for the leading side
function withSides(ex) {
  const p = sidePlan(ex);
  return p ? { ...ex, perSide: ex.sets, sets: p.total } : ex;
}

function sideOf(dayIdx, exIdx, s, ex) {
  const p = sidePlan(ex);
  if (!p) return null;
  const own = localStorage.getItem(setKey(dayIdx, exIdx, s, 'side'));
  if (own === 'L' || own === 'R') return own;
  return s <= p.nOther * 2 && s % 2 === 0 ? otherSide(p.lead) : p.lead;
}

// This row's number among its own side (left 2 = 2)
function sideOrdinal(dayIdx, exIdx, s, ex) {
  const side = sideOf(dayIdx, exIdx, s, ex);
  let n = 0;
  for (let i = 1; i <= s; i++) if (sideOf(dayIdx, exIdx, i, ex) === side) n++;
  return n;
}

// "Set 2", or "Left 2" when the sides are logged separately
function setName(exIdx, s, ex = getAllExercisesForDay(currentDayIdx)[exIdx]) {
  const side = sideOf(currentDayIdx, exIdx, s, ex);
  return side ? `${sideName(side)} ${sideOrdinal(currentDayIdx, exIdx, s, ex)}` : `Set ${s}`;
}

function setShort(exIdx, s, ex) {
  const side = sideOf(currentDayIdx, exIdx, s, ex);
  return side ? `${side}${sideOrdinal(currentDayIdx, exIdx, s, ex)}` : String(s);
}

// Straight on to the other side after this row?
function sidePairNext(dayIdx, exIdx, s, ex) {
  const p = sidePlan(ex);
  if (!p || s >= getSetCount(dayIdx, exIdx, ex.sets)) return false;
  const side = sideOf(dayIdx, exIdx, s, ex);
  return side === p.lead && sideOf(dayIdx, exIdx, s + 1, ex) === otherSide(side) && sideOrdinal(dayIdx, exIdx, s, ex) === sideOrdinal(dayIdx, exIdx, s + 1, ex);
}

// Before rows shift (a set deleted), each row's side is written down so it moves with it
function pinSides(dayIdx, exIdx, ex) {
  if (!sidePlan(ex)) return;
  const n = getSetCount(dayIdx, exIdx, ex.sets);
  const sides = [];
  for (let s = 1; s <= n; s++) sides.push(sideOf(dayIdx, exIdx, s, ex));
  sides.forEach((v, i) => localStorage.setItem(setKey(dayIdx, exIdx, i + 1, 'side'), v));
}

// "3 left + 2 right × 10–12 reps", "2 each side × …", "3 × 8–10 reps"
function setsText(ex) {
  const p = sidePlan(ex);
  if (!p) return `${ex.sets} × ${ex.repTarget}`;
  const n = p.nLead === p.nOther ? `${p.nLead} each side` : `${p.nLead} ${sideName(p.lead).toLowerCase()} + ${p.nOther} ${sideName(otherSide(p.lead)).toLowerCase()}`;
  return `${n} × ${String(ex.repTarget).replace(/\s*\/\s*(leg|arm|side)\b/i, '')}`;
}

/* In history */
const isSided = sets => (sets || []).some(s => s.side);

function sideBest(sets, side) {
  return Math.max(0, ...sets.filter(s => s.side === side).map(s => estOneRepMax(Number(s.weight), Number(s.reps))));
}

// The sets that tell the story: the weaker side's when they're logged separately, else all of them
function trackedSets(sets) {
  if (!isSided(sets)) return sets;
  const l = sets.filter(s => s.side === 'L');
  const r = sets.filter(s => s.side === 'R');
  if (!l.length || !r.length) return l.length ? l : r;
  return sideBest(sets, 'L') <= sideBest(sets, 'R') ? l : r;
}

// Sets for weekly totals: a left and a right make one
function setUnits(sets) {
  return (sets || []).reduce((n, s) => n + (s.side ? 0.5 : 1), 0);
}

/* { ratio, n, sessions, weak }: the weaker side against the stronger one (estimated 1RM), averaged over the last 4
   sessions with both sides. One session is far too noisy to go by. */
function sideGap(name, history = getHistory()) {
  const rows = [];
  const tare = tareOf(name);
  for (const s of history) {
    const e = s.exercises.find(x => x.name === name && isSided(x.sets));
    if (!e) continue;
    const sets = withTare(e.sets, tare);
    const l = sideBest(sets, 'L');
    const r = sideBest(sets, 'R');
    // Bodyweight moves (step-ups): compare the reps
    const reps = side => Math.max(0, ...sets.filter(x => x.side === side).map(x => Number(x.reps) || 0));
    if (l > 0 && r > 0) rows.push({ l, r });
    else if (sets.every(x => !(Number(x.weight) > 0)) && reps('L') && reps('R')) rows.push({ l: reps('L'), r: reps('R') });
    if (rows.length === 4) break;
  }
  if (!rows.length) return null;
  const mean = k => rows.reduce((n, x) => n + x[k], 0) / rows.length;
  const l = mean('l');
  const r = mean('r');
  return { ratio: Math.min(l, r) / Math.max(l, r), n: rows.length, weak: l <= r ? 'L' : 'R' };
}

/* On the card: the leading side's own progress first (that's the win), the gap second */
function sidePanelHtml(ex, history = getHistory()) {
  const p = sidePlan(ex);
  if (!p) return '';
  const name = sideName(p.lead);
  const mine = history.map(s => { const e = s.exercises.find(x => x.name === ex.name && isSided(x.sets)); return e && { id: s.id, sets: e.sets.filter(x => x.side === p.lead) }; }).filter(x => x && x.sets.length);
  const top = sets => sets.reduce((a, b) => (Number(b.weight) > Number(a.weight) || (Number(b.weight) === Number(a.weight) && b.reps > a.reps) ? b : a));
  const gap = sideGap(ex.name, history);
  if (!mine.length) {
    return `<div class="side-panel"><div class="side-title">${name} side first, each with its own weight</div><div class="side-sub">Stop with 1–3 good reps left. Log both sides and the gap shows here.</div></div>`;
  }
  const now = top(mine[0].sets);
  const first = top(mine[mine.length - 1].sets);
  const tare = tareOf(ex.name);
  const e1 = s => estOneRepMax(Number(s.weight) + tare, s.reps);
  const pct = gap ? Math.round(gap.ratio * 100) : 0;
  const up = e1(first) > 0 ? Math.round((e1(now) / e1(first) - 1) * 100) : 0;
  const closed = gap && gap.n >= 3 && gap.ratio >= GAP_GOAL;
  const text = !gap ? 'Log both sides to see the gap.'
    : gap.n < 3 ? `About ${pct}% of the other side so far. It takes 3 sessions to trust.`
    : closed ? `${pct}% of the other side. The gap is closed: same sets on both now.`
    : gap.weak === p.lead ? `${pct}% of the ${sideName(otherSide(p.lead)).toLowerCase()} (last ${gap.n} sessions). Aim for 90%.`
    : `Ahead of the ${sideName(otherSide(p.lead)).toLowerCase()} now.`;
  return `
    <div class="side-panel">
      <div class="side-title">${name}: ${Number(now.weight) > 0 ? `${fmtKg(Number(now.weight))} kg × ` : tare ? 'empty × ' : ''}${now.reps}${mine.length > 1 && up > 0 ? `<span class="side-up">${icon('arrowUp', 2.6)}${up}% since ${shortDate(mine[mine.length - 1].id)}</span>` : ''}</div>
      ${gap && gap.n >= 3 ? `<div class="side-track" role="img" aria-label="${pct}%, aim for 90%"><i style="width:${Math.min(100, pct)}%"></i><b></b></div>` : ''}
      <div class="side-sub">${text}</div>
    </div>`;
}

/* Turning it on or off for a plan exercise (⋯ menu) */
async function toggleSides(exIdx) {
  const exs = dayAt(currentDayIdx).exercises;
  const ex = exs[exIdx];
  if (!ex) return;
  if (exerciseTicks(currentDayIdx, exIdx, getAllExercisesForDay(currentDayIdx)[exIdx]).sets) {
    haptic('error');
    return showToast('Finish today\'s sets first, then change how they\'re logged', { type: 'error' });
  }
  let sides = null;
  if (!ex.sides) {
    sides = await actionSheet('Which side is weaker?', 'It goes first while you\'re fresh, and gets one extra set after two calm sessions. Each side keeps its own weight.',
      [{ label: 'Left', value: 'L' }, { label: 'Right', value: 'R' }, { label: 'About the same', value: 'same' }]);
    if (!sides) return;
  }
  removeKeysMatching(new RegExp(`^(active_)?d${currentDayIdx}_e${exIdx}_(setcount|s\\d+_)`));
  editPlanDay(currentDayIdx, list => {
    const next = { ...list[exIdx] };
    delete next.sides;
    delete next.extra;
    if (sides) {
      next.sides = sides === 'same' ? 'L' : sides;
      if (sides !== 'same') next.extra = 1;
      delete next.superset;
    }
    list[exIdx] = next;
  });
  haptic('success');
  renderWorkout();
  showToast(sides ? 'Left and right are logged separately now' : 'Both sides together again');
}
