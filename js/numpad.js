/* The number pad for logging sets, used instead of the iPhone keyboard: digits, ± a step (2.5 kg or 1 rep),
   Next (weight → reps) and ✓ Log set. It covers less of the screen than the keyboard, has the Next key the
   iPhone number pad lacks, and never makes the page jump as a keyboard slides in and out. The set's fields
   stay real inputs (inputmode="none"), so a hardware keyboard still types into them. */
let pad = null; // { id, exIdx, setNum, field, fresh }

// Reps by one; weight by this machine's own step
function padStep(field, exIdx) {
  const ex = getAllExercisesForDay(currentDayIdx)[exIdx];
  return field === 'w' ? (ex ? stepFor(ex) : 2.5) : 1;
}

// One step up or down from a value; at home a weight goes to the next dumbbell you own
function padNext(field, exIdx, base, dir) {
  const ex = field === 'w' && getAllExercisesForDay(currentDayIdx)[exIdx];
  if (ex && ex.home && ex.own.length) return homeStepTo(ex.own, base, dir);
  return Math.max(0, Math.round((base + dir * padStep(field, exIdx)) * 100) / 100);
}

function padTarget() {
  return pad ? document.getElementById(pad.id) : null;
}

function openPad(input) {
  if (!input) return;
  // A working set (…_s2_w) or a warm-up (…_wu0_w): the same pad, the same flow
  const m = input.id.match(/^active_d(\d+)_e(\d+)_(s|wu)(\d+)_(w|r)$/);
  if (!m) return;
  document.querySelectorAll('.pad-on').forEach(el => el.classList.remove('pad-on'));
  const warm = m[3] === 'wu';
  pad = { id: input.id, exIdx: Number(m[2]), setNum: warm ? null : Number(m[4]), wu: warm ? Number(m[4]) : null, field: m[5], fresh: true };
  input.classList.add('pad-on');
  if (document.activeElement !== input) input.focus({ preventScroll: true });
  const el = document.getElementById('numpad');
  renderPad();
  const wasHidden = el.hidden;
  el.hidden = false;
  document.body.classList.add('pad-open');
  if (wasHidden) {
    void el.offsetWidth;
    el.classList.add('open');
    haptic('light');
  }
  // Keep the set in view above the pad
  requestAnimationFrame(() => {
    // Look the field up again: if the screen was re-drawn meanwhile, the old one is detached (it would read as
    // sitting at the top and scroll the page for nothing)
    const live = pad && document.getElementById(pad.id);
    const block = live && live.isConnected ? live.closest('.set-block, .wu-r') : null;
    if (!block || !block.getBoundingClientRect().height) return;
    const padTop = window.innerHeight - el.getBoundingClientRect().height;
    const r = block.getBoundingClientRect();
    const bottom = block.getBoundingClientRect().bottom;
    const { top } = clearArea();
    let delta = 0;
    if (bottom > padTop - 12) delta = bottom - (padTop - 12);
    if (r.top - delta < top) delta = r.top - top;
    if (Math.abs(delta) >= 2) window.scrollBy({ top: delta, behavior: reduceMotion() ? 'instant' : 'smooth' });
  });
}

function closePad() {
  if (!pad) return;
  const input = padTarget();
  if (input) {
    input.classList.remove('pad-on');
    input.blur();
    if (input.value) pulse(input);
  }
  pad = null;
  const el = document.getElementById('numpad');
  el.classList.remove('open');
  roomBefore();
  document.body.classList.remove('pad-open');
  roomTrim();
  setTimeout(() => { if (!pad) el.hidden = true; }, reduceMotion() ? 0 : 220);
}

function renderPad() {
  const input = padTarget();
  if (!pad || !input) return;
  const ex = getAllExercisesForDay(currentDayIdx)[pad.exIdx];
  const isW = pad.field === 'w';
  const step = padStep(pad.field, pad.exIdx);
  const key = (label, action, cls = '', aria = label) => `<button class="pad-key ${cls}" data-act="${action}" aria-label="${aria}">${label}</button>`;
  document.getElementById('numpad').innerHTML = `
    <div class="pad-head">
      <span class="pad-label">${pad.wu !== null ? `Warm-up ${pad.wu + 1}` : setName(pad.exIdx, pad.setNum)} · <b>${isW ? 'Weight, kg' : 'Reps'}</b></span>
      <span class="pad-ex">${ex ? escapeHtml(ex.name) : ''}</span>
      <button class="pad-hide" data-act="hide" aria-label="Hide number pad">${icon('chevron', 2.4)}</button>
    </div>
    ${isW && ex && isBarbellExercise(ex) ? '<div class="pad-plates" id="pad-plates" aria-live="polite"></div>' : ''}
    <div class="pad-grid">
      ${key('1', '1')}${key('2', '2')}${key('3', '3')}${key(`−${fmtKg(step)}`, 'minus', 'pad-fn', `Minus ${fmtKg(step)}`)}
      ${key('4', '4')}${key('5', '5')}${key('6', '6')}${key(`+${fmtKg(step)}`, 'plus', 'pad-fn', `Plus ${fmtKg(step)}`)}
      ${key('7', '7')}${key('8', '8')}${key('9', '9')}${key('⌫', 'back', 'pad-fn', 'Delete')}
      ${isW ? key('.', 'dot', '', 'Decimal point') : key('', 'none', 'pad-blank', '')}${key('0', '0')}
      ${isW ? key('Next', 'next', 'pad-next', 'Next: reps') : pad.wu !== null ? key(`${icon('check', 3)}Log warm-up`, 'log', 'pad-log', `Log warm-up ${pad.wu + 1}`) : key(`${icon('check', 3)}Log set`, 'log', 'pad-log', `Log set ${pad.setNum}`)}
    </div>`;
  updatePlates();
}

// Barbell: the plates for each side, for what's typed (or the hint)
function updatePlates() {
  const el = document.getElementById('pad-plates');
  const input = padTarget();
  if (!el || !input) return;
  const kg = parseFloat(input.value) || parseFloat(input.placeholder) || 0;
  const plates = platesPerSide(kg);
  el.innerHTML = plates ? `<b>${Math.round(kg * 1000) / 1000} kg</b> · ${plates.text}` : `Bar ${BAR_KG} kg · type a weight to see the plates`;
}

/* The − / + controls. In a set they move the field without re-drawing anything: from what's typed, else the hint.
   Tapping the number itself still opens the number pad for a big change. */
const stepBase = input => parseFloat(String(input.value).replace(',', '.')) || parseFloat(input.placeholder) || 0;

function stepSet(id, dir) {
  const input = document.getElementById(id);
  const m = id.match(/^active_d\d+_e(\d+)_s\d+_(w|r)$/);
  if (!input || !m) return;
  closePad();
  input.value = String(padNext(m[2], Number(m[1]), stepBase(input), dir));
  saveVal(id, input.value);
  haptic('light');
}

// The same in the edit and drop sheets
function stepField(id, dir) {
  const input = document.getElementById(id);
  const exIdx = setEditing ? setEditing.exIdx : dropFor ? dropFor.exIdx : null;
  input.value = String(padNext(id.endsWith('-w') && exIdx !== null ? 'w' : 'r', exIdx, stepBase(input), dir));
  haptic('light');
}

function setPadValue(value) {
  const input = padTarget();
  if (!input) return;
  input.value = value;
  saveVal(input.id, value);
  pad.fresh = false;
  updatePlates();
}

function padPress(act) {
  const input = padTarget();
  if (!pad || !input) return closePad();
  const isW = pad.field === 'w';
  const v = pad.fresh ? '' : input.value;
  if (/^\d$/.test(act)) {
    // The first key replaces what was there (like selecting the field); then it types on
    const next = v === '0' ? act : v + act;
    if (next.replace('.', '').length <= (isW ? 5 : 4)) setPadValue(next);
  } else if (act === 'dot') {
    if (isW && !v.includes('.')) setPadValue(v ? `${v}.` : '0.');
  } else if (act === 'back') {
    setPadValue(input.value.slice(0, -1));
  } else if (act === 'minus' || act === 'plus') {
    // From what's typed, else the hint shown in the field
    const base = parseFloat(input.value) || parseFloat(input.placeholder) || 0;
    const n = padNext(pad.field, pad.exIdx, base, act === 'plus' ? 1 : -1);
    setPadValue(String(n));
  } else if (act === 'next') {
    const reps = document.getElementById(pad.wu !== null ? `active_d${currentDayIdx}_e${pad.exIdx}_wu${pad.wu}_r` : setKey(currentDayIdx, pad.exIdx, pad.setNum, 'r'));
    if (reps) openPad(reps);
    else closePad();
  } else if (act === 'log') {
    const { exIdx, setNum, wu } = pad;
    closePad();
    if (wu !== null) toggleWarmup(exIdx, wu);
    else completeSet(exIdx, setNum);
    return;
  } else if (act === 'hide') {
    closePad();
    return;
  }
  haptic('light');
}

// Hardware keyboard: Enter works like Next / Log set
function padKeydown(e) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const m = e.target.id.match(/_(w|r)$/); // works for sets and warm-ups alike
  if (!pad || pad.id !== e.target.id) openPad(e.target);
  padPress(m && m[1] === 'w' ? 'next' : 'log');
}

(() => {
  const el = document.getElementById('numpad');
  // Keys act on pointerdown and keep focus in the field (no blur, no flicker)
  el.addEventListener('pointerdown', e => {
    const btn = e.target.closest('[data-act]');
    e.preventDefault();
    if (btn && btn.dataset.act !== 'none') padPress(btn.dataset.act);
  });
  el.addEventListener('click', e => e.preventDefault());
  // A tap anywhere else closes the pad (a tap on another set's field moves it there instead)
  document.addEventListener('pointerdown', e => {
    if (!pad || el.contains(e.target)) return;
    if (e.target.closest && e.target.closest('[data-pad]')) return;
    closePad();
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pad) closePad(); });
})();

// After the workout is re-drawn, the pad follows its field, or closes if the field is gone
function syncPad() {
  if (!pad) return;
  const input = padTarget();
  if (!input || document.getElementById('view-workout').hidden) return closePad();
  input.classList.add('pad-on');
}
