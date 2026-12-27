/* Apple Health, through one shortcut on the phone: sleep, steps, active calories and weight.
   A web app can't read Health, but Apple's Shortcuts app can. The shortcut (made once, from a description on iOS 27 or by
   hand) copies plain lines, one per reading, and the app sorts them out here: it does all the sums and reads any date
   format, so the shortcut stays simple. Only what the app uses is asked for.
   Steps and calories are kept as recomp_activity { days: { date: { s: steps, k: active kcal } } }. Calories are a rough
   guess of the watch's (typically 15–25% off), so they are shown and never change what you should eat. */
const ACTIVITY_KEY = 'recomp_activity';
const HEALTH_SYNC_KEY = 'recomp_health_sync'; // the last paste: { at, got: { z, s, k, w } } = days it held of each kind
const SHORTCUT_NAME = 'Recomp Health';

const SHORTCUT_TEXT = `Create a shortcut named "${SHORTCUT_NAME}". It reads my Apple Health data, turns it into plain text and copies the text to the clipboard.
1. Find health samples of type Sleep from the last 14 days, not grouped. For each sample add one line: Sleep; its value; its start date and time; its end date and time.
2. Find health samples of type Steps from the last 14 days, grouped by day. For each day add one line: Steps; its value; its start date.
3. Find health samples of type Active Energy (Active Calories) from the last 14 days in kcal, grouped by day. For each day add one line: Active calories; its value; its start date.
4. Find health samples of type Weight from the last 14 days, not grouped. For each sample add one line: Weight; its value; its unit; its start date.
Combine all the lines into one text, each on a new line, and copy it to the clipboard. Do not use an AI model in the shortcut, and do not send the data anywhere.`;

const shortcutUrl = () => `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}`;

function getActivity() {
  const a = readJSON(ACTIVITY_KEY, {});
  return { days: a && a.days && typeof a.days === 'object' && !Array.isArray(a.days) ? a.days : {} };
}

function saveActivity(a) {
  localStorage.setItem(ACTIVITY_KEY, JSON.stringify(a));
}

const getHealthSync = () => { const h = readJSON(HEALTH_SYNC_KEY, null); return h && h.at > 0 && h.got ? h : null; };

const healthUsed = () => !!getHealthSync() || watchUsed() || Object.keys(getActivity().days).length > 0;

// Whole days before today, over a number of days, skipping some first: { n, avg } of 's' or 'k'
function activityAverage(what, days = 7, skip = 0, a = getActivity()) {
  const today = localDateStr(new Date());
  const vals = Array.from({ length: days }, (_, i) => (a.days[shiftDate(today, -1 - skip - i)] || {})[what]).filter(v => v > 0);
  return { n: vals.length, avg: vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : 0 };
}

/* Reading the lines */
const HEALTH_KINDS = [['s', /\bsteps?\b|step count/i], ['k', /active (energy|calories)/i], ['w', /\bweight\b|body mass/i], ['z', /\bsleep\b/i]];
const HEALTH_DAY = /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\s[A-Z][a-z]{2,8}\.?,?\s\d{4}|[A-Z][a-z]{2,8}\.?\s\d{1,2},?\s\d{4}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})(?!\d)/i;

// "8,123", "8.123", "512.3": the reading that makes sense for this kind
function healthNumber(text, lo, hi) {
  const m = text.match(/\d+(?:[.,'\s]\d{3})*(?:[.,]\d+)?/);
  if (!m) return null;
  const t = m[0].replace(/[\s']/g, '');
  const decimal = parseFloat(/[.,].*[.,]/.test(t) ? t.replace(/[.,](?=.*[.,])/g, '').replace(',', '.') : t.replace(',', '.'));
  const whole = /^\d{1,3}([.,]\d{3})+$/.test(t) ? parseInt(t.replace(/[.,]/g, ''), 10) : NaN;
  return [decimal, whole].find(v => v >= lo && v <= hi) ?? null;
}

/* The copied text → { nights, dates, stretches, days: { date: { s, k } }, weights: { date: kg } } */
function parseHealth(raw, now = Date.now()) {
  const lines = String(raw || '').slice(0, 400000).replace(/[\u202f\u00a0]/g, ' ').split(/\r?\n/);
  const rows = [];
  const rest = [];
  let section = null;
  lines.forEach(line => {
    const named = HEALTH_KINDS.find(([, re]) => re.test(line));
    const at = line.match(HEALTH_DAY);
    // A heading ("Steps:") names the lines below it
    if (named && !at && !/\d/.test(line)) section = named[0];
    const kind = named ? named[0] : section;
    if (kind && kind !== 'z') { if (at) rows.push({ kind, line, at }); } else rest.push(line);
  });
  const read = dayFirst => rows.map(r => {
    SLEEP_DATE.lastIndex = 0;
    const m = SLEEP_DATE.exec(r.line);
    SLEEP_DATE.lastIndex = 0;
    const ms = sleepDateMs(m || SLEEP_DATE.exec(`${r.at[0]} 12:00`) || [], dayFirst);
    SLEEP_DATE.lastIndex = 0;
    return ms > now - 60 * DAY_MS && ms <= now + DAY_MS / 2 ? { ...r, ms, date: localDateStr(new Date(ms)) } : null;
  }).filter(r => r && r.date <= localDateStr(new Date(now)));
  const byDay = read(true);
  const byMonth = read(false);
  const good = byMonth.length > byDay.length ? byMonth : byDay;
  const days = {};
  const weights = {};
  const known = getBodyweight().pop();
  good.sort((a, b) => a.ms - b.ms).forEach(({ kind, line, date }) => {
    // What's left without the dates and times is the number and its unit
    const text = line.replace(new RegExp(SLEEP_DATE.source, 'gi'), ' ; ').replace(new RegExp(HEALTH_DAY.source, 'gi'), ' ; ');
    if (kind === 'w') {
      let kg = healthNumber(text, 20, 660);
      if (kg === null) return;
      const near = v => known && Math.abs(v - known.kg) <= known.kg * 0.1;
      if (/\blbs?\b|pound/i.test(text) || (!/\bkg\b|kilo/i.test(text) && !near(kg) && near(kg * 0.45359))) kg *= 0.45359;
      kg = Math.round(kg * 10) / 10;
      // The day's first weighing: mornings compare best
      if (kg <= 300 && !weights[date]) weights[date] = kg;
      return;
    }
    let v = kind === 's' ? healthNumber(text, 1, 150000) : healthNumber(text, 5, 40000);
    if (v === null) return;
    if (kind === 's' && /\d[.,]\d{3}(?!\d)/.test(text) && v < 1000) v = Math.round(v * 1000);
    if (kind === 'k' && /\bkj\b/i.test(text)) v /= 4.184;
    const d = days[date] = days[date] || {};
    d[kind] = (d[kind] || 0) + v;
  });
  Object.values(days).forEach(d => { ['s', 'k'].forEach(x => { if (d[x]) d[x] = Math.round(d[x]); }); });
  return { ...parseSleep(rest.join('\n'), now), days, weights };
}

/* Into the app, as one step that can be undone. What you typed yourself always stays */
function importHealth(raw) {
  const got = parseHealth(raw);
  const list = Object.keys(got.nights).sort();
  const dayList = Object.keys(got.days).sort();
  const weighed = Object.keys(got.weights).sort();
  if (!list.length && !dayList.length && !weighed.length) {
    haptic('error');
    showToast(!got.dates ? 'Nothing from Health in what was copied. Run the shortcut first' : 'Dates found, but no whole night, steps or weight. Each line needs its name and value first', { type: 'error', duration: 5000 });
    return false;
  }
  const today = localDateStr(new Date());
  const sleep = getSleep();
  let nights = 0;
  let kept = 0;
  list.forEach((d, i) => {
    const old = sleep.nights[d];
    const m = got.nights[d];
    // The oldest night can be cut off where the two weeks begin: never on its word alone
    if (i === 0 && (daysSince(d) >= 13 || (old && old.w > m))) return;
    if (old && old.hand) {
      if (old.w !== m) { old.w = m; nights++; }
      if (old.m !== m) kept++;
      return;
    }
    if (old && old.m === m && old.w === m) return;
    sleep.nights[d] = { m, w: m };
    nights++;
  });
  const activity = getActivity();
  const moved = { s: 0, k: 0 };
  dayList.forEach(d => {
    const old = activity.days[d] || {};
    ['s', 'k'].forEach(x => {
      const v = got.days[d][x];
      // (the same at the edge: half a day is not that day's steps)
      if (!v || v === old[x] || (daysSince(d) >= 13 && !(v > old[x]))) return;
      activity.days[d] = { ...(activity.days[d] || {}), [x]: v };
      moved[x]++;
    });
  });
  // Weights fill empty days. A jump of over 10% is a slip or somebody else on the scale
  const bw = getBodyweight();
  const have = new Set(bw.map(e => e.dateStr));
  const last = bw[bw.length - 1];
  const fresh = weighed.filter(d => !have.has(d));
  const fits = fresh.filter(d => !last || Math.abs(got.weights[d] - last.kg) <= last.kg * 0.1);
  const odd = fresh.length - fits.length;
  const s = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const parts = [nights && s(nights, 'night'), moved.s && `${s(moved.s, 'day')} of steps`, moved.k && !moved.s && `${s(moved.k, 'day')} of calories`, fits.length && s(fits.length, 'weight')].filter(Boolean);
  const count = x => dayList.filter(d => got.days[d][x]).length;
  const sync = JSON.stringify({ at: Date.now(), got: { z: list.length, s: count('s'), k: count('k'), w: weighed.length } });
  // Nothing new still says "updated now", but isn't a change to undo
  if (!parts.length) localStorage.setItem(HEALTH_SYNC_KEY, sync);
  undoStep(() => {
    if (parts.length) localStorage.setItem(HEALTH_SYNC_KEY, sync);
    if (nights) saveSleep(sleep);
    if (moved.s || moved.k) saveActivity(activity);
    if (fits.length) saveBodyweight([...bw, ...fits.map(d => ({ dateStr: d, kg: got.weights[d] }))]);
    const note = [list.length ? (got.nights[today] ? `Last night: ${fmtSleep(got.nights[today])}` : 'Last night isn\'t in Health yet') : '', kept ? `Kept ${kept} you typed` : '', odd ? `Left out ${s(odd, 'odd weight')}` : ''].filter(Boolean);
    showToast([parts.length ? `From Health: ${parts.join(', ')}` : 'Nothing new', ...note].join('. '), parts.length ? { actionLabel: 'Undo', onAction: undoLast, duration: 7000 } : { type: 'info' });
  });
  haptic('success');
  renderSleepSpots();
  if (currentView === 'progress') renderProgress();
  if (currentView === 'settings') renderSettings();
  // The answer to "did it work?": what came in, right there
  openHealthSheet();
  return true;
}

async function pasteHealth() {
  let text = '';
  try {
    text = await navigator.clipboard.readText();
  } catch (e) {
    showToast('Couldn\'t paste. Tap Paste again, then the bubble', { type: 'error' });
    return;
  }
  importHealth(text);
}

/* What has come in: one line a kind, with the last two weeks as dots */
function healthStatusHtml() {
  const sync = getHealthSync();
  const today = localDateStr(new Date());
  const days = Array.from({ length: 14 }, (_, i) => shiftDate(today, i - 13));
  const sleep = getSleep().nights;
  const act = getActivity().days;
  const bw = Object.fromEntries(getBodyweight().map(e => [e.dateStr, e.kg]));
  const n = v => v.toLocaleString('en-US');
  const kinds = [
    ['z', 'Sleep', d => sleep[d] && sleep[d].m, v => fmtSleep(v), 'Last night'],
    ['s', 'Steps', d => act[d] && act[d].s, v => `${n(v)} steps`, 'Today so far'],
    ['k', 'Active calories', d => act[d] && act[d].k, v => `about ${n(v)} kcal`, 'Today so far'],
    ['w', 'Weight', d => bw[d], v => `${fmtNum(v)} kg`, 'Today']
  ].map(([k, label, at, words, now]) => {
    const have = days.filter(d => at(d));
    // Steps and calories: yesterday is the last whole day, and the one to compare with Health
    const d = (k === 's' || k === 'k') && have.length > 1 && have[have.length - 1] === today ? have[have.length - 2] : have[have.length - 1];
    const when = !d ? '' : d === today ? now : d === shiftDate(today, -1) ? 'Yesterday' : new Date(bwDateMs(d)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    const ok = sync ? sync.got[k] > 0 : have.length > 0;
    const none = k === 'w' ? 'None in Health. That\'s fine: log it here' : 'Nothing came in';
    return { k, label, ok, days: days.map(x => !!at(x)), n: have.length, text: ok && d ? `${when}: ${words(at(d))}` : ok ? 'Came in' : none };
  });
  const missing = kinds.filter(x => !x.ok && x.k !== 'w');
  const whole = missing.length ? `${missing.map(x => x.label).join(' and ')} didn't come in` : 'Everything you use is coming in';
  const at = sync ? undoWhen(sync.at) : '';
  return `
    <div class="hs-head ${missing.length ? 'part' : ''}" role="status">
      <span class="hs-mark" aria-hidden="true">${missing.length ? '!' : icon('check', 3)}</span>
      <div><b>${sync ? `Updated ${at}` : 'Your data is in'}</b><span>${whole}</span></div>
    </div>
    <div class="hs-rows">${kinds.map(x => `
      <div class="hs-row ${x.ok ? 'ok' : x.k === 'w' ? '' : 'gap'}" id="hs-${x.k}">
        <div class="hs-line"><b>${x.label}</b><span class="hs-n">${x.n} of 14 days</span></div>
        <div class="hs-text">${x.text}</div>
        <div class="hs-dots" aria-hidden="true">${x.days.map(on => `<i class="${on ? 'on' : ''}"></i>`).join('')}</div>
      </div>`).join('')}
    </div>
    ${missing.length ? '<div class="section-meta">To let it through: iPhone Settings → Privacy &amp; Security → Health → Shortcuts, switch it on, then get and paste again.</div>' : ''}
    ${kinds[1].ok ? '<div class="section-meta">To be sure, compare that day\'s steps with your Health app. Close is right. About double: see "If something is off" below.</div>' : ''}
    <div class="sleep-watch hs-again"><a class="btn tonal" href="${shortcutUrl()}">1. Get from Watch</a><button class="btn tonal" onclick="pasteHealth()">2. Paste</button></div>`;
}

function openHealthSheet() {
  renderHealthSheet();
  openSheet('watch-sheet');
  document.querySelector('#watch-sheet .sheet').scrollTop = 0;
}

/* Set-up, once */
async function copyShortcutText() {
  try {
    await navigator.clipboard.writeText(SHORTCUT_TEXT);
    haptic('success');
    showToast('Description copied. Now open Shortcuts');
  } catch (e) {
    document.getElementById('shortcut-text').select();
    showToast('Hold the text and tap Copy', { type: 'info' });
  }
}

function openWatchSetup() {
  haptic('light');
  openHealthSheet();
}

function renderHealthSheet() {
  const step = (n, title, text, extra = '') => `<li class="ws-step"><span class="ws-n">${n}</span><div><b>${title}</b><span>${text}</span>${extra}</div></li>`;
  const line = (type, how, what) => `<li><b>${type}</b>: ${how}. In the Text: ${what}.</li>`;
  document.getElementById('watch-body').innerHTML = `
    ${healthUsed() ? `${healthStatusHtml()}<details class="ws-hand" id="ws-again"><summary>Set-up steps</summary>` : ''}
    <div class="section-meta lead">Shortcuts is an Apple app already on your iPhone. A shortcut is a small list of steps it does for you. This one reads your sleep, steps, active calories and weight from Health and copies them, so you can paste them here.</div>
    <ol class="ws-steps">
      ${step(1, 'Copy the description', 'It tells your iPhone what to build.', '<button class="btn btn-primary" onclick="copyShortcutText()">Copy the description</button>')}
      ${step(2, 'Open Shortcuts and paste it', 'A box asks what the shortcut should do. Hold it, tap Paste, and send. No box? Your iPhone builds shortcuts by hand: see below.', '<a class="btn tonal" href="shortcuts://create-shortcut">Open Shortcuts</a>')}
      ${step(3, 'Check the name', `It must be exactly <b>${SHORTCUT_NAME}</b>. If not, tap the name and rename it.`)}
      ${step(4, 'Switch on one iPhone setting', 'iPhone Settings → Apps → Shortcuts → Advanced → <b>Allow Sharing Large Amounts of Data</b>. Two weeks is a few hundred readings, and iPhone blocks that at first.')}
      ${step(5, 'Tap ▶ and allow Health', 'Turn on Sleep, Steps, Active Energy and Weight. You see this once.')}
      ${step(6, 'Come back here and paste', 'Tap Paste, then the small Paste bubble your iPhone shows.', '<button class="btn tonal" onclick="pasteHealth()">Paste</button>')}
    </ol>
    ${healthUsed() ? '</details>' : ''}
    <details class="ws-hand"><summary>Build it by hand instead</summary>
      <div class="section-meta">Do this once for each kind of data:</div>
      <ol class="ws-list">
        <li>Add <b>Find Health Samples</b> and choose the Type. Add Filter: <b>Start Date</b> is in the last <b>14 days</b>.</li>
        <li>Add <b>Repeat with Each</b>, and inside it a <b>Text</b> with one line. Tap each Repeat Item in it to choose Value, Start Date or End Date.</li>
        <li>After End Repeat, add <b>Combine Text</b> (New Lines).</li>
      </ol>
      <ul class="ws-list">
        ${line('Sleep', 'Group By: None', 'Sleep; Value; Start Date; End Date')}
        ${line('Steps', 'Group By: Day', 'Steps; Value; Start Date')}
        ${line('Active Energy', 'Group By: Day', 'Active calories; Value; Start Date')}
        ${line('Weight', 'Group By: None', 'Weight; Value; Unit; Start Date')}
      </ul>
      <div class="section-meta">Last, one <b>Text</b> with all the Combined Texts, each on its own line, then <b>Copy to Clipboard</b>. Sleep alone is a fine start.</div>
    </details>
    <details class="ws-hand"><summary>If something is off</summary>
      <ul class="ws-list">
        <li><b>Steps about double?</b> iPhone and Watch both count. In the shortcut's Steps search, add a filter: <b>Source</b> is your Apple Watch.</li>
        <li><b>"Trying to share Health items, which is not allowed"?</b> That's the setting in step 4.</li>
        <li><b>Something missing?</b> Open Shortcuts, tap ⋯ on ${SHORTCUT_NAME}, then the ⓘ, and check that Health may be read.</li>
        <li><b>Wrong lines?</b> In Shortcuts, describe the change, for example "put each reading on its own line".</li>
      </ul>
      <label class="gear-field">Paste button does nothing? Hold here and paste<textarea id="watch-paste" rows="2" oninput="importHealth(this.value)" autocomplete="off"></textarea></label>
      <label class="gear-field">The description<textarea id="shortcut-text" rows="6" readonly>${escapeHtml(SHORTCUT_TEXT)}</textarea></label>
    </details>
    <div class="section-meta">Each paste brings two weeks, so once a week is enough. What you typed yourself stays. Everything stays on this phone.</div>`;
}

/* Progress: how much you move outside the gym */
function renderActivityProgress() {
  const card = document.getElementById('activity-card');
  if (!card) return;
  const a = getActivity();
  card.hidden = !Object.keys(a.days).length;
  if (card.hidden) return;
  const today = localDateStr(new Date());
  const now = activityAverage('s', 7, 0, a);
  const before = activityAverage('s', 7, 7, a);
  const kcal = activityAverage('k', 7, 0, a);
  const n = v => Math.round(v).toLocaleString('en-US');
  const diff = now.n >= 4 && before.n >= 4 ? Math.round((now.avg - before.avg) / 100) * 100 : null;
  const days = Array.from({ length: 14 }, (_, i) => shiftDate(today, i - 13));
  const top = Math.max(1, ...days.map(d => (a.days[d] || {}).s || 0));
  document.getElementById('activity-body').innerHTML = `
    <div class="stat-tiles">
      <div class="stat-tile"><div class="stat-tile-val">${now.n ? n(now.avg) : '–'}</div><div class="stat-tile-lbl">Steps, 7-day</div></div>
      <div class="stat-tile"><div class="stat-tile-val">${diff === null ? '–' : `${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${n(Math.abs(diff))}`}</div><div class="stat-tile-lbl">vs week before</div></div>
      <div class="stat-tile"><div class="stat-tile-val">${kcal.n ? n(kcal.avg) : '–'}</div><div class="stat-tile-lbl">Active kcal</div></div>
    </div>
    <div class="food-chart" role="group" aria-label="Steps a day, last 14 days">
      ${days.map(d => {
        const s = (a.days[d] || {}).s || 0;
        return `<button class="food-col ${s ? '' : 'none'}" onclick="openDay('${d}')" aria-label="${new Date(bwDateMs(d)).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}: ${s ? `${n(s)} steps` : 'no steps'}"><span style="height:${s ? Math.max(4, s / top * 100) : 0}%"></span><em>${new Date(bwDateMs(d)).toLocaleDateString('en-US', { weekday: 'narrow' })}</em></button>`;
      }).join('')}
    </div>
    <div class="section-meta">Calories burned are the Watch's guess, often 15 to 25% off. Your food target doesn't change with them.</div>`;
}

// A day's line, only when there is something to show
function dayActivityHtml(date, a = getActivity()) {
  const d = a.days[date];
  if (!d) return '';
  const parts = [d.s ? `${d.s.toLocaleString('en-US')} steps` : '', d.k ? `about ${d.k.toLocaleString('en-US')} active kcal` : ''].filter(Boolean);
  return parts.length ? `<div class="day-block day-moved"><span class="day-block-head"><b>Moving</b></span><span class="day-block-meta">${parts.join(' · ')}</span></div>` : '';
}

// From a backup: days missing here
function restoreActivity(data) {
  if (!data || !data.days || typeof data.days !== 'object') return false;
  const a = getActivity();
  let added = 0;
  Object.entries(data.days).forEach(([d, v]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || a.days[d] || !v) return;
    const day = {};
    if (Number(v.s) > 0) day.s = Math.round(Number(v.s));
    if (Number(v.k) > 0) day.k = Math.round(Number(v.k));
    if (day.s || day.k) { a.days[d] = day; added++; }
  });
  if (added) saveActivity(a);
  return added > 0;
}
