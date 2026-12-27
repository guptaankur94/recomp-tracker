/* Sleep: the third piece beside training and protein, as hours a night. A night belongs to the day you wake up.
   One tap on Home, or straight from an Apple Watch: a web app can't read Apple Health, but a shortcut on the phone can.
   It copies the sleep samples (value, start, end) and the app does the sums here. The clipboard, because a link opened
   by a shortcut lands in Safari, whose storage is separate from the home-screen app's.
   Kept as recomp_sleep { nights: { date: { m: minutes, hand?: 1, w?: the watch's minutes } } }. No scores, no streaks:
   chasing a perfect number makes some people sleep worse. A blank night is "not logged", never 0. */
const SLEEP_KEY = 'recomp_sleep';
const SLEEP_GOOD = 420;
const SLEEP_MIN = 60;
const SLEEP_MAX = 16 * 60;
const SHORTCUT_NAME = 'Recomp Sleep';

function getSleep() {
  const s = readJSON(SLEEP_KEY, {});
  return { nights: s && s.nights && typeof s.nights === 'object' && !Array.isArray(s.nights) ? s.nights : {} };
}

function saveSleep(sleep) {
  localStorage.setItem(SLEEP_KEY, JSON.stringify(sleep));
}

// Minutes slept, or null when not logged
function sleptMin(date, sleep = getSleep()) {
  const n = sleep.nights[date];
  return n && n.m > 0 ? n.m : null;
}

const watchUsed = (sleep = getSleep()) => Object.values(sleep.nights).some(n => n && n.w);

function fmtSleep(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

// Hours with one decimal, rounded down: 6 h 58 is not yet 7
const sleepHours = min => (Math.floor(min / 6) / 10).toFixed(1);

/* The nights up to today, over a number of days: { n, avg, state: 0 enough, 1 a little short, 2 short } */
function sleepLately(days = 14, now = Date.now()) {
  const sleep = getSleep();
  const today = localDateStr(new Date(now));
  const got = Array.from({ length: days }, (_, i) => sleptMin(shiftDate(today, -i), sleep)).filter(Boolean);
  const avg = got.length ? got.reduce((a, b) => a + b, 0) / got.length : 0;
  return { n: got.length, avg, state: avg >= SLEEP_GOOD ? 0 : avg >= 360 ? 1 : 2 };
}

/* The moon: full from 7 hours, thinner with every hour less, down to a sliver at 4 */
function moonSvg(min, size = 14) {
  const f = Math.max(0.12, Math.min(1, (min / 60 - 4) / 3));
  const lit = min >= SLEEP_GOOD ? '<circle class="moon-lit" cx="7" cy="7" r="6"/>'
    : `<path class="moon-lit" d="M7 1a6 6 0 0 1 0 12a${(Math.abs(1 - 2 * f) * 6).toFixed(2)} 6 0 0 ${f < 0.5 ? 0 : 1} 0-12z"/>`;
  return `<svg class="moon ${min >= SLEEP_GOOD ? '' : 'short'}" width="${size}" height="${size}" viewBox="0 0 14 14" aria-hidden="true"><circle class="moon-dark" cx="7" cy="7" r="6"/>${lit}</svg>`;
}

/* Logging by hand. What you type wins over the watch, whose number stays beside it */
function setSleep(date, min) {
  const sleep = getSleep();
  const old = sleep.nights[date];
  const m = Math.max(SLEEP_MIN, Math.min(SLEEP_MAX, Math.round(min)));
  sleep.nights[date] = { m, hand: 1, ...(old && old.w ? { w: old.w } : {}) };
  saveSleep(sleep);
  haptic('success');
  showToast(`Slept ${fmtSleep(m)}`, { actionLabel: 'Undo', onAction: undoLast });
  renderSleepSpots();
}

const stepSleep = (date, by) => setSleep(date, (sleptMin(date) || SLEEP_GOOD) + by);

function useWatchSleep(date) {
  const sleep = getSleep();
  const n = sleep.nights[date];
  if (!n || !n.w) return;
  sleep.nights[date] = { m: n.w, w: n.w };
  saveSleep(sleep);
  haptic('success');
  showToast(`Slept ${fmtSleep(n.w)}, from your Watch`, { actionLabel: 'Undo', onAction: undoLast });
  renderSleepSpots();
}

function clearSleep(date) {
  const sleep = getSleep();
  delete sleep.nights[date];
  saveSleep(sleep);
  haptic('light');
  showToast('Night cleared', { actionLabel: 'Undo', onAction: undoLast });
  renderSleepSpots();
}

function sleepPicksHtml(date) {
  const now = sleptMin(date);
  const picks = [['≤4', 240, 0, 300], ['5', 300, 300, 360], ['6', 360, 360, 420], ['7', 420, 420, 480], ['8+', 480, 480, Infinity]];
  return `<div class="sleep-picks" role="group" aria-label="Hours of sleep">${picks.map(([label, m, from, to]) => `
    <button aria-pressed="${!!now && now >= from && now < to}" onclick="setSleep('${date}', ${m})" aria-label="${label === '≤4' ? '4 or less' : label === '8+' ? '8 or more' : label} hours">${moonSvg(m, 22)}<b>${label}</b></button>`).join('')}</div>`;
}

function watchButtonsHtml(sleep = getSleep()) {
  if (!watchUsed(sleep)) return `<button class="btn tonal sleep-setup" onclick="openWatchSetup()">Fill it in from my Apple Watch</button>`;
  return `<div class="sleep-watch"><a class="btn tonal" href="${shortcutUrl()}">1. Get from Watch</a><button class="btn tonal" onclick="pasteSleep()">2. Paste</button></div>`;
}

const shortcutUrl = () => `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}`;

/* Home: one tap in the morning, then one line for the rest of the day */
function sleepCardHtml() {
  const r = getReminders();
  const today = localDateStr(new Date());
  const min = sleptMin(today);
  if (r.off.sleep || !getHistory().length || (!min && (r.later >= Date.now() || new Date().getHours() < 4))) return '<div id="sleep-card" hidden></div>';
  if (min) {
    const week = sleepLately(7);
    return `
    <button class="card sleep-card sleep-line" id="sleep-card" onclick="openSleep('${today}')" aria-label="Slept ${fmtSleep(min)}. Change">
      ${moonSvg(min, 26)}
      <span class="due-text"><b>Slept ${fmtSleep(min)}</b><span>${week.n > 1 ? `7 days: ${fmtSleep(week.avg)} on average` : min >= SLEEP_GOOD ? 'Enough to build on' : 'Enough starts at 7 h'}</span></span>
      <span class="due-do">Change</span>
    </button>`;
  }
  return `
    <section class="card sleep-card" id="sleep-card" aria-label="Sleep">
      <div class="home-line"><h2 class="section-title">How long did you sleep?</h2><span class="muted">hours</span></div>
      ${sleepPicksHtml(today)}
      ${watchButtonsHtml()}
    </section>`;
}

function renderSleepSpots() {
  const card = document.getElementById('sleep-card');
  if (card) card.outerHTML = sleepCardHtml();
  if (openSheets.includes(document.getElementById('sleep-sheet'))) renderSleepSheet();
  renderDiarySpots();
}

/* One night */
let sleepDate = '';

function openSleep(date) {
  sleepDate = date;
  renderSleepSheet();
  haptic('light');
  openSheet('sleep-sheet');
}

function renderSleepSheet() {
  const sleep = getSleep();
  const n = sleep.nights[sleepDate];
  const min = sleptMin(sleepDate, sleep);
  const at = new Date(bwDateMs(sleepDate));
  document.getElementById('sleep-sub').textContent = `The night to ${at.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}`;
  document.getElementById('sleep-body').innerHTML = `
    ${sleepPicksHtml(sleepDate)}
    <div class="sleep-fine">
      <span>By 15 minutes</span>
      <div class="food-step">
        <button onclick="stepSleep('${sleepDate}', -15)" aria-label="15 minutes less" ${min ? '' : 'disabled'}>${icon('minus', 2.4)}</button>
        <span class="sleep-val" aria-live="polite">${min ? fmtSleep(min) : '–'}</span>
        <button onclick="stepSleep('${sleepDate}', 15)" aria-label="15 minutes more" ${min ? '' : 'disabled'}>${icon('plus', 2.4)}</button>
      </div>
    </div>
    ${n && n.hand && n.w && n.w !== n.m ? `<button class="btn btn-secondary btn-block sleep-use" onclick="useWatchSleep('${sleepDate}')">Use the Watch's ${fmtSleep(n.w)}</button>` : ''}
    ${watchButtonsHtml(sleep)}
    <div class="sheet-actions">
      <button class="btn btn-primary" onclick="closeSheet('sleep-sheet')">Done</button>
      ${watchUsed(sleep) ? '<button class="btn btn-ghost" onclick="openWatchSetup()">Watch set-up</button>' : ''}
      ${min ? `<button class="btn btn-ghost" onclick="clearSleep('${sleepDate}')">Clear this night</button>` : ''}
    </div>`;
}

/* From the watch: set-up once */
function openWatchSetup() {
  const step = (n, title, text) => `<li class="ws-step"><span class="ws-n">${n}</span><div><b>${title}</b><span>${text}</span></div></li>`;
  document.getElementById('watch-body').innerHTML = `
    <div class="section-meta lead">Health doesn't let web apps in, but a shortcut on your iPhone can hand over the hours. You make it once, in about five minutes.</div>
    <a class="btn btn-primary btn-block" href="shortcuts://create-shortcut">Open a new shortcut</a>
    <ol class="ws-steps">
      ${step(1, 'Name it', `Tap the name at the top, then Rename: <b>${SHORTCUT_NAME}</b>. Exactly that, so the app can start it.`)}
      ${step(2, 'Add "Find Health Samples"', 'Type: <b>Sleep</b>. Then Add Filter: <b>Start Date</b> is in the last <b>14 days</b>. If you see Group By, leave it on None.')}
      ${step(3, 'Add "Repeat with Each"', 'It takes the Health Samples by itself.')}
      ${step(4, 'Add "Text", inside the repeat', 'If it lands below End Repeat, drag it up. Put <b>Repeat Item</b> in it three times, each on its own line. Tap the first and choose <b>Value</b>, the second <b>Start Date</b>, the third <b>End Date</b>.')}
      ${step(5, 'Add "Combine Text", after End Repeat', 'It joins the Repeat Results with New Lines.')}
      ${step(6, 'Add "Copy to Clipboard"', 'It copies the Combined Text. Tap ▶ to try it, and allow it to read Sleep.')}
      ${step(7, 'Come back and paste', 'Tap Paste below, then the small Paste bubble your iPhone shows.')}
    </ol>
    <button class="btn btn-primary btn-block" onclick="pasteSleep()">Paste</button>
    <label class="gear-field">Nothing happens? Hold here and paste<textarea id="watch-paste" rows="2" oninput="importSleep(this.value)" autocomplete="off"></textarea></label>
    <div class="section-meta">After that it's two taps in the morning: Get from Watch, then Paste. It brings two weeks each time, so a missed morning fills itself in. Only the phone sees it: nothing is uploaded.</div>`;
  haptic('light');
  openSheet('watch-sheet');
}

async function pasteSleep() {
  let text = '';
  try {
    text = await navigator.clipboard.readText();
  } catch (e) {
    showToast('Couldn\'t paste. Tap Paste again, then the bubble', { type: 'error' });
    return;
  }
  importSleep(text);
}

/* Dates as Shortcuts writes them: ISO, "27 Dec 2026 at 11:42 PM", "Dec 27, 2026 at 23:42", "27/12/2026, 23:42" */
const SLEEP_TIME = '(\\d{1,2})[:.](\\d{2})(?:[:.]\\d{2})?(?:\\s?([AP])\\.?M\\b\\.?)?';
const SLEEP_DATE = new RegExp([
  '(\\d{4}-\\d{2}-\\d{2}[T ]\\d{2}:\\d{2}(?::\\d{2}(?:\\.\\d+)?)?\\s?(?:Z|[+-]\\d{2}:?\\d{2})?)',
  `(\\d{1,2})\\s([A-Z][a-z]{2,8})\\.?,?\\s(\\d{4})(?:,|\\sat)?\\s${SLEEP_TIME}`,
  `([A-Z][a-z]{2,8})\\.?\\s(\\d{1,2}),?\\s(\\d{4})(?:,|\\sat)?\\s${SLEEP_TIME}`,
  `(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{2,4})(?:,|\\sat)?\\s${SLEEP_TIME}`
].join('|'), 'gi');
const SLEEP_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function sleepDateMs(m, dayFirst) {
  if (m[1]) return Date.parse(m[1].replace(/^(\S{10}) /, '$1T').replace(/\s/g, '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  const at = (y, mon, d, h, min, ap) => {
    let hour = Number(h);
    if (ap) hour = hour % 12 + (/p/i.test(ap) ? 12 : 0);
    const year = Number(y) < 100 ? 2000 + Number(y) : Number(y);
    return mon < 0 || mon > 11 || d > 31 || hour > 23 ? NaN : new Date(year, mon, Number(d), hour, Number(min)).getTime();
  };
  const month = name => SLEEP_MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  if (m[2]) return at(m[4], month(m[3]), m[2], m[5], m[6], m[7]);
  if (m[8]) return at(m[10], month(m[8]), m[9], m[11], m[12], m[13]);
  const [d, mon] = dayFirst ? [m[14], m[15]] : [m[15], m[14]];
  return at(m[16], mon - 1, d, m[17], m[18], m[19]);
}

const SLEEP_ASLEEP = /core|deep|\brem\b|asleep|unspecified/i;
const SLEEP_OTHER = /awake|in ?bed/i;

/* The copied text → { nights: { date: minutes }, stretches }. Overlaps (watch and phone, or two apps) count once */
function parseSleep(raw, now = Date.now()) {
  const text = String(raw || '').slice(0, 400000).replace(/[\u202f\u00a0]/g, ' ');
  const found = [...text.matchAll(SLEEP_DATE)];
  const read = dayFirst => {
    const spans = [];
    let from = 0;
    for (let i = 0; i + 1 < found.length; i += 2) {
      const label = text.slice(from, found[i].index);
      from = found[i + 1].index + found[i + 1][0].length;
      if (SLEEP_OTHER.test(label) || !SLEEP_ASLEEP.test(label)) continue;
      const a = sleepDateMs(found[i], dayFirst);
      const b = sleepDateMs(found[i + 1], dayFirst);
      if (b > a && b - a <= SLEEP_MAX * 60000 && b <= now + 600000 && a > now - 60 * DAY_MS) spans.push([a, b]);
    }
    return spans.sort((x, y) => x[0] - y[0]);
  };
  // 3/12: March or December? Whichever way more of the nights are recent ones
  const byDay = read(true);
  const byMonth = found.some(m => m[14]) ? read(false) : [];
  const spans = byMonth.length > byDay.length ? byMonth : byDay;
  const nights = {};
  let end = 0;
  spans.forEach(([a, b]) => {
    const start = Math.max(a, end);
    if (b <= start) return;
    end = b;
    // From 6 in the evening on, sleep belongs to the next day
    const wake = new Date(b);
    const date = wake.getHours() >= 18 ? shiftDate(localDateStr(wake), 1) : localDateStr(wake);
    nights[date] = (nights[date] || 0) + (b - start) / 60000;
  });
  Object.keys(nights).forEach(d => {
    nights[d] = Math.round(nights[d]);
    if (nights[d] < SLEEP_MIN || nights[d] > SLEEP_MAX) delete nights[d];
  });
  return { nights, dates: found.length, stretches: spans.length };
}

function importSleep(raw) {
  const { nights, dates, stretches } = parseSleep(raw);
  const list = Object.keys(nights).sort();
  if (!list.length) {
    haptic('error');
    showToast(!dates ? 'No sleep in what was copied. Run the shortcut first' : !stretches ? 'Dates found, but no sleep from the Watch. Check step 4: Value comes first' : 'Only short stretches of sleep in there, no whole night', { type: 'error', duration: 5000 });
    return false;
  }
  const today = localDateStr(new Date());
  const sleep = getSleep();
  let changed = 0;
  let kept = 0;
  list.forEach((d, i) => {
    const old = sleep.nights[d];
    const m = nights[d];
    // The oldest night can be cut off where the two weeks begin: never on its word alone
    if (i === 0 && (daysSince(d) >= 13 || (old && old.w > m))) return;
    if (old && old.hand) {
      if (old.w !== m) { old.w = m; changed++; }
      if (old.m !== m) kept++;
      return;
    }
    if (old && old.m === m && old.w === m) return;
    sleep.nights[d] = { m, w: m };
    changed++;
  });
  const last = nights[today];
  undoStep(() => {
    if (changed) saveSleep(sleep);
    const line = last ? `Last night: ${fmtSleep(last)}` : 'Last night isn\'t in Health yet';
    const more = changed ? `${changed} night${changed === 1 ? '' : 's'} from your Watch. ${line}` : `Nothing new. ${line}`;
    showToast(kept ? `${more}. Kept ${kept} you typed` : more, changed ? { actionLabel: 'Undo', onAction: undoLast } : { type: 'info' });
  });
  haptic('success');
  closeSheet('watch-sheet');
  renderSleepSpots();
  return true;
}

// From a backup: nights missing here
function restoreSleep(data) {
  if (!data || !data.nights || typeof data.nights !== 'object') return false;
  const sleep = getSleep();
  const fine = v => Number(v) >= SLEEP_MIN && Number(v) <= SLEEP_MAX;
  let added = 0;
  Object.entries(data.nights).forEach(([d, n]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || sleep.nights[d] || !n || !fine(n.m)) return;
    sleep.nights[d] = { m: Number(n.m), ...(n.hand ? { hand: 1 } : {}), ...(fine(n.w) ? { w: Number(n.w) } : {}) };
    added++;
  });
  if (added) saveSleep(sleep);
  return added > 0;
}
