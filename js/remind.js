/* What to log next. The trainer is only as good as what it knows, so Home lists what is due or missing, one tap to log
   each: at most three, the ones that matter most first, gone once logged, and "Later" hides them until tomorrow.
   An iPhone web app can't ring by itself while it's closed (that needs a server), so Settings → Reminders also makes
   a calendar file with alerts. Kept as recomp_reminders { off: { id: true }, later: ms, am, pm }. */
const REMIND_KEY = 'recomp_reminders';
const LAST_PHOTO_KEY = 'recomp_last_photo';

const REMINDERS = [
  { id: 'food', title: 'Protein', every: 'Every day', why: 'Decides whether food or training needs the change' },
  { id: 'sleep', title: 'Sleep', every: 'Every morning', why: 'Short nights cost muscle and strength' },
  { id: 'weight', title: 'Weight', every: 'Every 3 days', days: 3, why: 'Two or three mornings a week show the trend' },
  { id: 'tape', title: 'Waist, arm and chest', every: 'Every 2 weeks', days: 14, why: 'Fat or muscle: the scale can\'t tell, the tape can' },
  { id: 'photo', title: 'Progress photo', every: 'Every 4 weeks', days: 28, why: 'Then and now, side by side in your check-in' }
];

function getReminders() {
  const r = readJSON(REMIND_KEY, {});
  const time = (v, d) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : d);
  return { off: r && r.off && typeof r.off === 'object' ? r.off : {}, later: r && r.later > 0 ? r.later : 0, am: time(r && r.am, '07:00'), pm: time(r && r.pm, '21:00') };
}

function saveReminders(change) {
  localStorage.setItem(REMIND_KEY, JSON.stringify({ ...getReminders(), ...change }));
}

const daysSince = dateStr => Math.round((bwDateMs(localDateStr(new Date())) - bwDateMs(dateStr)) / DAY_MS);
const agoWords = n => (n === 1 ? 'yesterday' : `${n} days ago`);

/* Everything due now, most useful first: [{ id, title, sub, label, run }] */
function dueLogs() {
  const { off } = getReminders();
  const today = localDateStr(new Date());
  const out = [];
  const bw = getBodyweight().pop();
  const weighed = bw ? daysSince(bw.dateStr) : null;
  if (!off.weight && (weighed === null || weighed >= 3)) out.push({ id: 'weight', title: 'Weight', sub: weighed === null ? 'No weigh-in yet' : `Last weighed ${agoWords(weighed)}`, label: 'Log', run: 'quickWeigh()' });
  if (!off.food) {
    const food = getFood();
    const logged = d => foodDay(d, food).items.length > 0;
    const dates = Object.keys(food.days).filter(d => d < today && logged(d)).sort();
    const last = dates[dates.length - 1];
    const missed = last ? daysSince(last) - 1 : 0;
    const yesterday = shiftDate(today, -1);
    // Today (and a first time) has the protein card just below; here it's yesterday's gap, or having stopped
    if (last && missed >= 1) out.push({ id: 'food', title: missed === 1 ? 'Yesterday\'s food' : `Food: ${missed} days missing`, sub: missed === 1 ? 'Still blank. Roughly is fine' : `Last logged ${agoWords(missed + 1)}. Start with yesterday`, label: 'Add', run: `openFoodSheet('${yesterday}')` });
  }
  // The shortcut looks back two weeks: after ten days, before a gap opens
  const sync = getHealthSync();
  const synced = sync ? daysSince(localDateStr(new Date(sync.at))) : 0;
  if (!off.sleep && synced >= 10) out.push({ id: 'sleep', title: 'Sleep and steps from Health', sub: `Last updated ${agoWords(synced)}`, label: 'Update', run: 'openWatchSetup()' });
  const tape = getMeasurements().pop();
  const taped = tape ? daysSince(tape.dateStr) : null;
  if (!off.tape && (taped === null || taped >= 14)) out.push({ id: 'tape', title: 'Waist, arm and chest', sub: taped === null ? 'Not measured yet' : `Last measured ${agoWords(taped)}`, label: 'Measure', run: 'openMeasureSheet()' });
  const photo = localStorage.getItem(LAST_PHOTO_KEY);
  const shot = photo ? daysSince(photo) : null;
  if (!off.photo && (shot === null || shot >= 28)) out.push({ id: 'photo', title: 'Progress photo', sub: shot === null ? 'None yet. The first one is your "before"' : `Last one ${agoWords(shot)}`, label: 'Add', run: 'pickPhoto()' });
  return out;
}

const DUE_ICONS = {
  sleep: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z"/>',
  weight: '<path d="M5 5h14v14H5zM9 10a3.6 3.6 0 0 1 6 0l-3 2z"/>',
  food: '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-3 1-4 5-3 9h3"/>',
  tape: '<path d="M3 9h18v7H3zM7 9v3M11 9v4M15 9v3M19 9v4"/>',
  photo: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.4"/>'
};

// New here, or hidden until tomorrow: nothing
function dueCardHtml() {
  const list = getHistory().length && getReminders().later < Date.now() ? dueLogs().slice(0, 3) : [];
  if (!list.length) return '<div id="due-card" hidden></div>';
  return `
    <section class="card due-card" id="due-card" aria-label="To log">
      <div class="home-line"><h2 class="section-title">To log</h2><button class="due-later" onclick="snoozeDue()">Later</button></div>
      ${list.map(x => `
        <button class="due-row" onclick="${x.run}" aria-label="${escapeHtml(x.title)}. ${escapeHtml(x.sub)}. ${x.label}">
          <span class="due-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DUE_ICONS[x.id]}</svg></span>
          <span class="due-text"><b>${escapeHtml(x.title)}</b><span>${escapeHtml(x.sub)}</span></span>
          <span class="due-do">${x.label}</span>
        </button>`).join('')}
    </section>`;
}

function renderDueCard() {
  const card = document.getElementById('due-card');
  if (card) card.outerHTML = dueCardHtml();
  const sleep = document.getElementById('sleep-card');
  if (sleep) sleep.outerHTML = sleepCardHtml();
}

// Hidden until 4 in the morning
function snoozeDue() {
  const before = localStorage.getItem(REMIND_KEY);
  const t = new Date();
  if (t.getHours() >= 4) t.setDate(t.getDate() + 1);
  t.setHours(4, 0, 0, 0);
  saveReminders({ later: t.getTime() });
  haptic('light');
  renderDueCard();
  showToast('Hidden until tomorrow', { actionLabel: 'Undo', onAction: () => { if (before === null) localStorage.removeItem(REMIND_KEY); else localStorage.setItem(REMIND_KEY, before); renderDueCard(); } });
}

/* Today's weight without leaving Home. A big jump asks first: a slip would bend the trend for weeks */
async function quickWeigh() {
  const last = getBodyweight().pop();
  const text = await openDialog({ title: 'Your weight today', message: 'In kg. Mornings, before eating, compare best.', input: { placeholder: last ? fmtNum(last.kg) : 'kg', decimal: true }, confirmLabel: 'Save' });
  if (text === null || text === undefined) return;
  const kg = Math.round(parseFloat(String(text).trim().replace(',', '.')) * 10) / 10;
  if (!(kg >= 20 && kg <= 300)) {
    haptic('error');
    showToast('Enter a weight between 20 and 300 kg', { type: 'error' });
    return;
  }
  if (last && Math.abs(kg - last.kg) > last.kg * 0.05 && !await confirmSheet(`${fmtNum(kg)} kg?`, `That's ${fmtNum(Math.abs(kg - last.kg))} kg ${kg > last.kg ? 'more' : 'less'} than last time (${fmtNum(last.kg)} kg).`, 'Yes, save it')) return;
  const before = getBodyweight();
  const today = localDateStr(new Date());
  saveBodyweight([...before.filter(e => e.dateStr !== today), { dateStr: today, kg }]);
  const refresh = () => { updateStats(); if (currentView === 'progress') renderProgress(); };
  haptic('success');
  refresh();
  showToast(`${fmtNum(kg)} kg logged`, { actionLabel: 'Undo', onAction: () => { saveBodyweight(before); refresh(); } });
}

// Photos live in their own database: the date of the newest is noted, so Home knows without opening it
async function noteLastPhoto() {
  const newest = (await listPhotos())[0];
  const had = localStorage.getItem(LAST_PHOTO_KEY);
  if (newest && newest.dateStr !== had) localStorage.setItem(LAST_PHOTO_KEY, newest.dateStr);
  else if (!newest && had) localStorage.removeItem(LAST_PHOTO_KEY);
  else return;
  renderDueCard();
}

/* Settings → Reminders */
function openReminders() {
  renderReminders();
  openSheet('remind-sheet');
}

function toggleReminder(id) {
  const { off } = getReminders();
  if (off[id]) delete off[id];
  else off[id] = true;
  saveReminders({ off });
  haptic('light');
  renderReminders();
  renderDueCard();
  if (currentView === 'settings') renderSettings();
}

function setReminderTime(which, value) {
  if (/^\d\d:\d\d$/.test(value)) saveReminders({ [which]: value });
}

function remindersSub() {
  const { off } = getReminders();
  const on = REMINDERS.filter(r => !off[r.id]);
  return on.length === REMINDERS.length ? 'Protein, sleep, weight, tape and photos' : on.length ? on.map(r => r.title).join(', ') : 'Off';
}

function renderReminders() {
  const { off, am, pm } = getReminders();
  document.getElementById('remind-body').innerHTML = `
    <div class="group">
      ${REMINDERS.map(r => switchRow({ iconName: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DUE_ICONS[r.id]}</svg>`, color: 'none', title: r.title, sub: `${r.every}. ${r.why}`, on: !off[r.id], onclick: `toggleReminder('${r.id}')` })).join('')}
    </div>
    <div class="group-label">When the app is closed</div>
    <div class="section-meta lead">Your iPhone's calendar can alert you. This makes a file with the reminders switched on above.</div>
    <div class="form-grid">
      <label>Morning: sleep, weight, tape<input type="time" value="${am}" onchange="setReminderTime('am', this.value)"></label>
      <label>Evening: protein<input type="time" value="${pm}" onchange="setReminderTime('pm', this.value)"></label>
    </div>
    <button class="btn btn-primary" onclick="exportReminders()" ${REMINDERS.every(r => off[r.id]) ? 'disabled' : ''}>Make the calendar file</button>
    <div class="section-meta">On iPhone: choose <b>Save to Files</b>, open the file there, then <b>Add All</b>. If you change the times later, delete the old events first.</div>`;
}

/* The calendar file: repeating events in the phone's own time, each with an alert. Nothing personal in it */
function remindersIcs(from = new Date()) {
  const { off, am, pm } = getReminders();
  const pad = n => String(n).padStart(2, '0');
  const at = (d, time) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${time.replace(':', '')}00`;
  // The first day from tomorrow on that falls on one of these weekdays (0 = Sunday)
  const next = days => { const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1); while (!days.includes(d.getDay())) d.setDate(d.getDate() + 1); return d; };
  const plus = (time, min) => { const [h, m] = time.split(':').map(Number); const t = Math.min(h * 60 + m + min, 1439); return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };
  const events = [
    { id: 'food', title: 'Log today\'s protein', start: next([0, 1, 2, 3, 4, 5, 6]), time: pm, rule: 'FREQ=DAILY' },
    { id: 'weight', title: 'Weigh in', start: next([1, 4]), time: am, rule: 'FREQ=WEEKLY;BYDAY=MO,TH' },
    { id: 'tape', title: 'Measure waist, arm and chest', start: next([0]), time: am, rule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=SU' },
    { id: 'photo', title: 'Take a progress photo', start: next([0]), time: plus(am, 5), rule: 'FREQ=WEEKLY;INTERVAL=4;BYDAY=SU' },
    // The watch brings two weeks at a time: once a week is enough
    healthUsed() ? { id: 'sleep', title: 'Bring in sleep and steps from Health', start: next([0]), time: am, rule: 'FREQ=WEEKLY;BYDAY=SU' } : { id: 'sleep', title: 'Log last night\'s sleep', start: next([0, 1, 2, 3, 4, 5, 6]), time: am, rule: 'FREQ=DAILY' }
  ].filter(e => !off[e.id]);
  const stamp = `${from.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Recomp//Reminders//EN', 'CALSCALE:GREGORIAN',
    ...events.flatMap(e => ['BEGIN:VEVENT', `UID:recomp-${e.id}@recomp.app`, `DTSTAMP:${stamp}`, `DTSTART:${at(e.start, e.time)}`, 'DURATION:PT5M', `RRULE:${e.rule}`, `SUMMARY:${e.title}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${e.title}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT']),
    'END:VCALENDAR', ''].join('\r\n');
}

async function exportReminders() {
  const file = new File([remindersIcs()], 'recomp-reminders.ics', { type: 'text/calendar' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      showToast('Now open the file and tap Add All', { type: 'info' });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  showToast('Calendar file saved. Open it to add the reminders');
}
