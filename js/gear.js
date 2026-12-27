/* Your machines: what each exercise's equipment is really like, by exercise name.
   - step:   the smallest jump you can make (one pin on a 5 kg stack, the next dumbbell, your smallest plates).
             Suggestions, the number pad, drops and warm-ups all move in it.
   - tare:   what the machine itself weighs. You log the plates only; this is shown, and starting weights allow for it.
   - assist: the weight helps you (assisted pull-ups and dips), so getting stronger means less of it.
   - Seat, pulley and pad positions are the exercise's note (recomp_notes), edited on the same sheet.
   The plan can carry step, tare and assist; what you set on the phone wins. */
const GEAR_KEY = 'recomp_gear';
const STEP_CHOICES = [1, 2, 2.5, 5, 7.5, 10];

function getGear() {
  const g = readJSON(GEAR_KEY, {});
  return g && typeof g === 'object' && !Array.isArray(g) ? g : {};
}

function cleanGear(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  const step = parseFloat(raw.step);
  const tare = parseFloat(raw.tare);
  if (step >= 0.25 && step <= 50) out.step = Math.round(step * 100) / 100;
  if (tare > 0 && tare <= 300) out.tare = Math.round(tare * 10) / 10;
  else if (tare === 0) out.tare = 0;
  if (raw.assist === true) out.assist = true;
  else if (raw.assist === false) out.assist = false;
  return out;
}

// { step (null = not set), tare, assist }
function gearFor(ex) {
  const g = { ...cleanGear(ex), ...cleanGear(getGear()[ex.name]) };
  return { step: g.step || null, tare: g.tare || 0, assist: g.assist ?? /\bassisted\b/i.test(ex.name) };
}

// What the machine itself adds, by exercise name (yours, else the plan's): trends and left–right compare what was moved
function tareOf(name) {
  const own = cleanGear(getGear()[name]).tare;
  if (own !== undefined) return own;
  for (const d of programData) {
    for (const e of d.exercises) {
      if (e.name === name) return e.tare || 0;
      if (e.alt && e.alt.name === name) return e.alt.tare || 0;
    }
  }
  return 0;
}

const withTare = (sets, tare) => (tare ? sets.map(s => ({ ...s, weight: (Number(s.weight) || 0) + tare })) : sets);

function stepFor(ex) {
  return ex.home ? 1 : gearFor(ex).step || 2.5;
}

// To the nearest weight you can load, never below one step
function toStep(kg, ex) {
  const step = stepFor(ex);
  return Math.max(step, Math.round(kg / step) * step);
}

// Weights to two decimals ("11.25"), unlike fmtNum's one
function fmtKg(n) {
  return String(Math.round(n * 100) / 100);
}

// "Log plates only · the machine adds 64 kg"
function gearLine(ex) {
  const g = gearFor(ex);
  return [g.tare ? `Log plates only, the machine adds ${fmtKg(g.tare)} kg` : '', g.assist ? 'Weight is help: less is stronger' : ''].filter(Boolean).join(' · ');
}

/* Is there a machine to set up, with nothing saved for it yet? Then the card offers it. */
function gearUnset(ex) {
  const lib = LIBRARY.get(ex.name);
  const machine = lib ? ['Machine', 'Cable'].includes(lib.equipment) || /smith/i.test(ex.name) : /machine|cable|smith|pulldown|pec deck/i.test(ex.name);
  return machine && !exerciseNote(ex.name) && !getGear()[ex.name];
}

let gearEditing = null; // the exercise

function openGearSheet(exIdx) {
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  if (!ex) return;
  gearEditing = ex;
  const g = gearFor(ex);
  document.getElementById('gear-sub').textContent = ex.name;
  document.getElementById('gear-note').value = exerciseNote(ex.name);
  document.getElementById('gear-tare').value = g.tare ? String(g.tare) : '';
  document.getElementById('gear-assist').checked = g.assist;
  renderGearSteps(stepFor(ex));
  haptic('light');
  openSheet('gear-sheet');
}

function renderGearSteps(step) {
  const own = STEP_CHOICES.includes(step) ? '' : String(step);
  document.getElementById('gear-steps').innerHTML = STEP_CHOICES.map(s =>
    `<button class="btn btn-secondary chip ${s === step ? 'on' : ''}" aria-pressed="${s === step}" data-step="${s}" onclick="pickGearStep(${s})">${s} kg</button>`).join('');
  document.getElementById('gear-step-own').value = own;
}

function pickGearStep(step) {
  haptic('light');
  renderGearSteps(step);
}

function saveGearSheet() {
  if (!gearEditing) return;
  const name = gearEditing.name;
  const ownEl = document.getElementById('gear-step-own');
  const tareEl = document.getElementById('gear-tare');
  const own = ownEl.value.trim().replace(',', '.');
  const tareText = tareEl.value.trim().replace(',', '.');
  if (own && !(parseFloat(own) >= 0.25 && parseFloat(own) <= 50)) return fieldError(ownEl, 'Between 0.25 and 50 kg.');
  if (tareText && !(parseFloat(tareText) >= 0 && parseFloat(tareText) <= 300)) return fieldError(tareEl, 'Between 0 and 300 kg.');
  const on = document.querySelector('#gear-steps .chip.on');
  const gear = getGear();
  gear[name] = cleanGear({ step: own || (on && on.dataset.step) || 2.5, tare: tareText || 0, assist: document.getElementById('gear-assist').checked });
  localStorage.setItem(GEAR_KEY, JSON.stringify(gear));
  const notes = getNotes();
  const note = document.getElementById('gear-note').value.trim().slice(0, 200);
  if (note) notes[name] = note;
  else delete notes[name];
  localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  gearEditing = null;
  closeSheet('gear-sheet');
  haptic('success');
  renderWorkout();
  showToast(`Saved for ${name}, every time`);
}
