/* No gym today: any plan day, or a body part, trained at home with bodyweight or the dumbbells you own.
   - The plan is never touched. A day's home version swaps each exercise for a home one that trains the same muscle
     (the list below, chosen by movement), for today only: active_d{n}_home { at, eq, ex: [names] }.
   - Home exercises are logged under their own name, "Push-ups (home)", with { home, for, fit }. They count for the
     week, the plan day, recovery and sets per muscle, but never for gym weights, gym records, starting weights or
     stuck lifts: 25 curls with 10 kg say nothing about the bar.
   - The percentage is the share of the day's planned sets, weighed by how close to failure each set went and how well
     the swap fits. Light weights build about as much muscle as heavy ones only when sets end near failure; stopped
     early, about a third. Nobody has measured "home against gym", so it's rounded, called an estimate, and never
     above 90%: the gym day stays the 100%.
   - Left out of every automatic swap: jumps, pistols, sissy squats, Nordic curls and bench dips (hard on knees or
     shoulders), and rows on a door or table as the first choice for a back exercise when a loaded bag will do.
   Kept as recomp_home { eq, db: [kg], pair: 1|2, away: date, pick: { "exercise|eq": home exercise } }. */
const HOME_KEY = 'recomp_home';
const HOME_SUFFIX = ' (home)';
const HOME_MS = 12 * 3600e3;
const HOME_CAP = 0.9;
const HOME_PART = 0.5;
const HOME_PER_WEEK = 2;
const homeKey = d => `active_d${d}_home`;
const homeBase = name => String(name).replace(HOME_SUFFIX, '');
// On screen while you train the banner says "at home" already, so the names stay short
const exLabel = ex => (ex.home ? homeBase(ex.name) : ex.name);

/* What each home exercise needs: r = reps; one = one limb at a time; w: 'db' (needs dumbbells) or 'bag' (a loaded
   bag); load = can take a dumbbell or bag once the reps are high; two = uses two dumbbells; heavy = from this many kg
   it's a full swap; next = the harder version */
const HOME_EX = {
  'Push-ups': { r: [8, 25], load: 1, next: 'Decline Push-ups' },
  'Knee Push-ups': { r: [8, 25], next: 'Push-ups' },
  'Incline Push-ups': { r: [8, 25], next: 'Push-ups' },
  'Decline Push-ups': { r: [6, 20], next: 'Archer Push-ups' },
  'Archer Push-ups': { r: [5, 15], one: 'side' },
  'Diamond Push-ups': { r: [6, 20] },
  'Pike Push-ups': { r: [6, 15] },
  'Sliding Towel Fly': { r: [6, 15] },
  'Dumbbell Fly': { r: [12, 25], w: 'db', two: 1 },
  'Dumbbell Floor Press': { r: [15, 30], w: 'db', two: 1 },
  'Standing Dumbbell Shoulder Press': { r: [10, 25], w: 'db', two: 1, next: 'Pike Push-ups' },
  'Dumbbell Lateral Raise': { r: [12, 25], w: 'db', two: 1, small: 1 },
  'Dumbbell Front Raise': { r: [12, 25], w: 'db', two: 1, small: 1 },
  'Rear Delt Dumbbell Fly': { r: [12, 25], w: 'db', two: 1, small: 1 },
  'Water-Bottle Lateral Raise': { r: [15, 30] },
  'Prone T-Raise': { r: [12, 25] },
  'Backpack Row': { r: [8, 20], one: 'arm', w: 'bag', start: 10, heavy: 15 },
  'Single-Arm Dumbbell Row': { r: [12, 25], one: 'arm', w: 'db' },
  'Dumbbell Pullover': { r: [12, 25], w: 'db' },
  'Inverted Row': { r: [6, 15] },
  'Towel Door Row': { r: [10, 25] },
  'Dumbbell Curl': { r: [10, 25], w: 'db', two: 1 },
  'Incline Dumbbell Curl': { r: [10, 20], w: 'db', two: 1 },
  'Concentration Curl': { r: [10, 20], one: 'arm', w: 'db' },
  'Hammer Curl': { r: [10, 25], w: 'db', two: 1 },
  'Reverse Dumbbell Curl': { r: [12, 25], w: 'db', two: 1, small: 1 },
  'Zottman Curl': { r: [10, 20], w: 'db', two: 1, small: 1 },
  'Backpack Curl': { r: [10, 25], w: 'bag', start: 6 },
  'Towel Curl': { r: [10, 20], one: 'arm' },
  'Bodyweight Triceps Extension': { r: [8, 20] },
  'Overhead Dumbbell Extension': { r: [10, 25], w: 'db' },
  'Dumbbell Skull Crusher': { r: [10, 25], w: 'db', two: 1 },
  'Dumbbell Kickback': { r: [12, 25], w: 'db', two: 1, small: 1 },
  'Split Squat': { r: [8, 20], one: 'leg', load: 1, next: 'Bulgarian Split Squat' },
  'Bulgarian Split Squat': { r: [8, 20], one: 'leg', load: 1 },
  'Bodyweight Squat': { r: [15, 30], next: 'Split Squat' },
  'Goblet Squat': { r: [15, 30], w: 'db', next: 'Split Squat' },
  'Step-ups': { r: [10, 20], one: 'leg', load: 1 },
  'Bag Leg Extension': { r: [10, 25], one: 'leg', w: 'bag', start: 3 },
  'Straight-Leg Raise': { r: [12, 25], one: 'leg' },
  'Wall Sit': { hold: '30–45s hold' },
  'Single-Leg Romanian Deadlift': { r: [10, 20], one: 'leg', load: 1 },
  'Sliding Leg Curl': { r: [6, 15] },
  'Glute Bridge': { r: [15, 30], next: 'Single-Leg Hip Thrust' },
  'Single-Leg Hip Thrust': { r: [10, 25], one: 'leg', load: 1 },
  'Single-Leg Glute Bridge': { r: [10, 25], one: 'leg', next: 'Single-Leg Hip Thrust' },
  'Single-Leg Calf Raise': { r: [10, 30], one: 'leg' },
  'Single-Leg Dumbbell Calf Raise': { r: [10, 25], one: 'leg', w: 'db' },
  'Dumbbell Shrug': { r: [15, 30], w: 'db', two: 1 },
  'Reverse Crunch': { r: [10, 25] },
  'Bicycle Crunch': { r: [12, 25], one: 'side' },
  'Dead Bug': { r: [8, 15], one: 'side' },
  'Plank': { hold: '30–60s hold' },
  'Side Plank': { hold: '20–45s hold' },
  'Hollow Body Hold': { hold: '20–40s hold' }
};

/* The swaps, by movement: the first is the default. ~ in front: trains it only in part (angle, stretch or load) */
const HOME_SWAPS = {
  press: { body: ['Push-ups', 'Decline Push-ups', 'Archer Push-ups', 'Incline Push-ups', 'Knee Push-ups'], db: ['Push-ups', 'Decline Push-ups', '~Dumbbell Floor Press', 'Incline Push-ups', 'Knee Push-ups'] },
  incline: { body: ['Decline Push-ups', 'Push-ups', '~Pike Push-ups', 'Incline Push-ups'], db: ['Decline Push-ups', 'Push-ups', '~Dumbbell Floor Press', 'Incline Push-ups'] },
  fly: { body: ['~Sliding Towel Fly', '~Push-ups'], db: ['Dumbbell Fly', '~Sliding Towel Fly'] },
  lowfly: { body: ['~Sliding Towel Fly', '~Decline Push-ups'], db: ['~Dumbbell Fly', '~Dumbbell Front Raise', '~Decline Push-ups'] },
  shoulder: { body: ['Pike Push-ups'], db: ['Standing Dumbbell Shoulder Press', 'Pike Push-ups'] },
  lateral: { body: ['~Water-Bottle Lateral Raise'], db: ['Dumbbell Lateral Raise'] },
  front: { body: ['Pike Push-ups'], db: ['Dumbbell Front Raise', 'Pike Push-ups'] },
  rear: { body: ['~Prone T-Raise'], db: ['Rear Delt Dumbbell Fly', '~Prone T-Raise'] },
  row: { body: ['~Backpack Row', 'Inverted Row', '~Towel Door Row'], db: ['~Backpack Row', '~Single-Arm Dumbbell Row', 'Inverted Row', '~Towel Door Row'] },
  pulldown: { body: ['~Backpack Row', '~Towel Door Row', '~Inverted Row'], db: ['~Single-Arm Dumbbell Row', '~Backpack Row', '~Towel Door Row', '~Inverted Row'] },
  shrug: { body: ['~Backpack Row', '~Prone T-Raise'], db: ['~Dumbbell Shrug', '~Backpack Row'] },
  curl: { body: ['~Backpack Curl', '~Towel Curl'], db: ['Dumbbell Curl', 'Concentration Curl', 'Hammer Curl'] },
  inclinecurl: { body: ['~Backpack Curl', '~Towel Curl'], db: ['Incline Dumbbell Curl', 'Concentration Curl', 'Dumbbell Curl'] },
  hammer: { body: ['~Towel Curl', '~Backpack Curl'], db: ['Hammer Curl', 'Zottman Curl'] },
  reversecurl: { body: ['~Towel Curl', '~Backpack Curl'], db: ['Reverse Dumbbell Curl', 'Zottman Curl', 'Hammer Curl'] },
  overhead: { body: ['Bodyweight Triceps Extension', 'Diamond Push-ups'], db: ['Overhead Dumbbell Extension', 'Bodyweight Triceps Extension', 'Dumbbell Skull Crusher'] },
  pushdown: { body: ['Diamond Push-ups', 'Bodyweight Triceps Extension'], db: ['Diamond Push-ups', 'Dumbbell Skull Crusher', 'Dumbbell Kickback', 'Bodyweight Triceps Extension'] },
  squat: { body: ['Split Squat', 'Bulgarian Split Squat', '~Bodyweight Squat', '~Wall Sit'], db: ['Split Squat', 'Bulgarian Split Squat', '~Goblet Squat', '~Wall Sit'] },
  legext: { body: ['~Bag Leg Extension', '~Straight-Leg Raise', '~Wall Sit', 'Split Squat'], db: ['~Bag Leg Extension', '~Straight-Leg Raise', '~Wall Sit', 'Split Squat'] },
  stepup: { body: ['Step-ups', 'Split Squat'], db: ['Step-ups', 'Split Squat'] },
  hinge: { body: ['~Single-Leg Romanian Deadlift', '~Sliding Leg Curl', '~Glute Bridge'], db: ['~Single-Leg Romanian Deadlift', '~Sliding Leg Curl', '~Glute Bridge'] },
  legcurl: { body: ['Sliding Leg Curl', '~Glute Bridge', '~Single-Leg Glute Bridge'], db: ['Sliding Leg Curl', '~Glute Bridge', '~Single-Leg Glute Bridge'] },
  bridge: { body: ['Single-Leg Hip Thrust', 'Single-Leg Glute Bridge', '~Glute Bridge'], db: ['Single-Leg Hip Thrust', 'Single-Leg Glute Bridge', '~Glute Bridge'] },
  calf: { body: ['Single-Leg Calf Raise'], db: ['Single-Leg Dumbbell Calf Raise', 'Single-Leg Calf Raise'] },
  core: { body: ['Reverse Crunch', 'Dead Bug', 'Bicycle Crunch', 'Plank', 'Side Plank', 'Hollow Body Hold'], db: ['Reverse Crunch', 'Dead Bug', 'Bicycle Crunch', 'Plank', 'Side Plank', 'Hollow Body Hold'] }
};

// Names are spelled every way ("Seated 60° Incline DB Overhead Ext"), so the movement is read from the words. In order
const HOME_WORDS = [
  [/nordic|(leg|hamstrings?|lying|seated|standing single-leg) curl|glute-ham/i, 'legcurl'],
  [/romanian|\brdls?\b|deadlift|good morning|swing|pull-?through|stiff.?leg|back extension|rack pull/i, 'hinge'],
  [/hip thrust|bridge|glute|abduct|frog/i, 'bridge'],
  [/calf|calves|tibialis/i, 'calf'],
  [/leg extension|quad ext/i, 'legext'],
  [/step.?up/i, 'stepup'],
  [/squat|leg press|lunge|hack|wall sit|adduct/i, 'squat'],
  [/shrug/i, 'shrug'],
  [/overhead (\w+ )*ext|triceps? ext|skull|french|\bjm\b/i, 'overhead'],
  [/push-?down|diamond|close.?grip (\w+ )*(bench|press)|(cable|dumbbell|db) kickback|\bdips?\b/i, 'pushdown'],
  [/rear delt|reverse (pec|fly|machine fly)|face pull|y-raise/i, 'rear'],
  [/lateral raise|side raise|upright row/i, 'lateral'],
  [/front raise/i, 'front'],
  [/shoulder press|overhead press|military|\bohp\b|arnold|push press|pike|handstand|landmine/i, 'shoulder'],
  [/low.to.high/i, 'lowfly'],
  [/\bfly\b|\bflyes?\b|pec deck|crossover/i, 'fly'],
  [/pull.?down|pull.?ups?|chin.?ups?|pullover|\blats?\b/i, 'pulldown'],
  [/\brows?\b/i, 'row'],
  [/reverse (\w+[- ])*curl|wrist|zottman/i, 'reversecurl'],
  [/hammer/i, 'hammer'],
  [/(incline|spider|bayesian).*curl/i, 'inclinecurl'],
  [/curl|\b21s\b/i, 'curl'],
  [/incline.*(press|bench)|(press|bench).*incline/i, 'incline'],
  [/bench|chest|push.?up|press/i, 'press']
];
const HOME_BY_MUSCLE = { Chest: ['press', 'incline', 'fly'], Back: ['row', 'pulldown', 'rear'], Shoulders: ['shoulder', 'lateral', 'rear'], Biceps: ['curl', 'hammer', 'inclinecurl'], Triceps: ['overhead', 'pushdown'], Forearms: ['reversecurl', 'hammer'], Legs: ['squat', 'stepup', 'legext'], Hamstrings: ['legcurl', 'hinge'], Glutes: ['bridge', 'squat'], Calves: ['calf'], Core: ['core', 'core', 'core'] };

function homeMove(name) {
  const m = exerciseMuscle(name);
  if (m === 'Core') return 'core';
  const hit = HOME_WORDS.find(([re]) => re.test(homeBase(name)));
  return hit ? hit[1] : m ? HOME_BY_MUSCLE[m][0] : 'core';
}

/* ---- What you have ---- */
function getHome() {
  const h = readJSON(HOME_KEY, {});
  const o = h && typeof h === 'object' && !Array.isArray(h) ? h : {};
  return {
    eq: o.eq === 'db' || o.eq === 'body' ? o.eq : null,
    db: (Array.isArray(o.db) ? o.db : []).map(Number).filter(w => w > 0 && w <= 60).sort((a, b) => a - b),
    pair: o.pair === 1 ? 1 : 2,
    away: /^\d{4}-\d{2}-\d{2}$/.test(o.away || '') ? o.away : '',
    pick: o.pick && typeof o.pick === 'object' && !Array.isArray(o.pick) ? o.pick : {}
  };
}

function saveHome(change) {
  const next = JSON.stringify({ ...getHome(), ...change });
  if (next !== localStorage.getItem(HOME_KEY)) localStorage.setItem(HOME_KEY, next);
}

const homeAway = () => { const { away } = getHome(); return away >= localDateStr(new Date()) ? away : ''; };
const dbText = db => `${db.map(fmtNum).join(' · ')} kg`;

/* ---- Today at home ---- */
// { at, eq, ex: [names] } while this day is a home one, else null. Sets logged at home stay home, however late you finish
function homeOn(dayIdx = currentDayIdx) {
  const h = readJSON(homeKey(dayIdx), null);
  if (!h || !h.at) return null;
  if (Date.now() - h.at < HOME_MS) return h;
  const meta = readJSON(draftMetaKey(dayIdx), null);
  return meta && meta.startedAt >= h.at && meta.startedAt - h.at < HOME_MS && dayHasDraft(dayIdx) ? h : null;
}

/* The swaps offered for an exercise: [{ name, fit }], your own earlier choice first */
function homeOptions(gymName, eq) {
  const list = (HOME_SWAPS[homeMove(gymName)] || HOME_SWAPS.core)[eq].map(s => ({ name: s.replace('~', ''), fit: s[0] === '~' ? 'part' : 'good' }));
  const mine = getHome().pick[`${gymName}|${eq}`];
  const i = list.findIndex(o => o.name === mine);
  return i > 0 ? [list[i], ...list.slice(0, i), ...list.slice(i + 1)] : list;
}

// One home exercise for each of the day's, never the same one twice when there's a choice
function homeNames(exercises, eq) {
  const used = new Set();
  return exercises.map(ex => {
    const opts = homeOptions(ex.name, eq);
    const more = (HOME_BY_MUSCLE[exerciseMuscle(ex.name)] || []).flatMap(p => HOME_SWAPS[p][eq].map(s => ({ name: s.replace('~', '') })));
    const pick = opts.find(o => !used.has(o.name)) || more.find(o => !used.has(o.name)) || opts[0];
    used.add(pick.name);
    return pick.name;
  });
}

function homeFit(gymName, name, eq) {
  const o = homeOptions(gymName, eq).find(x => x.name === name);
  return o ? o.fit : 'part';
}

/* The exercise as you do it at home. from: the plan's exercise (its sets, and the sides when it's one limb) */
function homeExercise(name, eq, from = null) {
  const d = HOME_EX[name] || {};
  const lib = LIBRARY.get(name);
  const { db, pair } = getHome();
  const own = eq === 'db' ? db : [];
  const split = !!(from && ['L', 'R'].includes(from.sides) && d.one);
  const reps = d.hold || (d.r ? `${d.r[0]}–${d.r[1]}${d.one && !split ? ` / ${d.one}` : ' reps'}` : repLabel(lib ? lib.reps : '10–20'));
  const target = d.w === 'db' ? (own.length ? `${own.map(fmtNum).join(' or ')} kg` : 'Dumbbell') : d.w === 'bag' ? 'Loaded bag' : 'Bodyweight';
  const cue = [lib ? lib.cue : '', d.two && pair === 1 && eq === 'db' ? 'Only one dumbbell: one arm at a time.' : '', 'Stop with 0–2 good reps left: at home that is what makes it count.'].filter(Boolean).join('. ').replace(/\.\./g, '.');
  return {
    name: name + HOME_SUFFIX, sets: from ? from.sets : 3, repTarget: reps, weightTarget: target, rest: Math.min(90, lib ? lib.rest : 60), warmup: 0, cue,
    home: true, eq, own: d.w === 'db' || (d.load && eq === 'db') ? own : [],
    ...(from ? { forName: from.name, fit: homeFit(from.name, name, eq), ...(split ? { sides: from.sides, ...(from.extra ? { extra: from.extra } : {}) } : {}) } : { fit: 'good' })
  };
}

// The plan exercise's home version while the day is a home one; anything added by hand counts as home too
function homeSwap(ex, exIdx, h) {
  if (ex.home) return ex;
  if (exIdx === null) return { ...ex, name: ex.name + HOME_SUFFIX, home: true, eq: h.eq, own: isBodyweightExercise(ex) ? [] : getHome().db, fit: 'good', alt: null, goal: null };
  return homeExercise((h.ex || [])[exIdx] || homeNames(dayAt(currentDayIdx).exercises, h.eq)[exIdx], h.eq, ex);
}

/* ---- What to aim for: more reps, then the next dumbbell, then a harder version ---- */
// The owned weight above or below (one step past the ends, for a borrowed one)
function homeStepTo(own, base, dir) {
  const next = dir > 0 ? own.find(w => w > base + 0.01) : [...own].reverse().find(w => w < base - 0.01);
  return next !== undefined ? next : dir > 0 ? Math.max(base + 1, own[0]) : 0;
}

function homeSuggest(ex, lastSet) {
  const d = HOME_EX[homeBase(ex.name)] || {};
  const [lo, hi] = repRange(ex) || [10, 20];
  if (d.hold) return lastSet ? { w: 0, r: lastSet.reps < 60 ? lastSet.reps + 5 : lastSet.reps } : null;
  if (!lastSet) {
    if (d.w === 'bag') return { w: d.start, r: lo + 2, rec: { w: d.start, r: lo + 2, why: '1 litre of water is 1 kg; weigh the bag once' } };
    if (!ex.own.length) return null;
    const st = strengthOf(ex.name);
    const ref = st && strengthRefs()[st.ref];
    const e1 = ref ? ref.v * st.ratio : 0;
    // The heaviest you own that still gives the low end of the reps; without an estimate, light for small muscles
    const reps = w => Math.floor((e1 / w - 1) * 30) - 2;
    const w = e1 ? [...ex.own].reverse().find(x => reps(x) >= lo) || ex.own[0] : d.small ? ex.own[0] : ex.own[ex.own.length - 1];
    if (!d.w) return null; // optional weight: bodyweight first
    const r = e1 ? Math.max(lo, Math.min(hi, reps(w))) : lo + 2;
    return { w, r, rec: { w, r, per: d.two ? 'hand' : null, why: 'then as many as you can do well' } };
  }
  const w = Number(lastSet.weight) || 0;
  const all = lastSet.all || [];
  const top = lastSet.reps >= hi && !all.some(s => Number(s.weight) === w && Number(s.reps) < lo);
  if (top) {
    const up = d.w === 'bag' ? w + 2 : (ex.own || []).find(x => x > w);
    if (up) return { w: up, r: lo, why: 'the next weight up' };
    return { w, r: hi, harder: true, why: d.next ? `ready for ${d.next}: ⋯, then Change exercise` : 'lower for 3 seconds and pause at the bottom' };
  }
  const easy = lastSet.effort && lastSet.effort <= 6;
  return { w, r: Math.min(hi, lastSet.reps + (easy ? 4 : 1)), why: easy ? 'felt easy last time' : 'one more than last time' };
}

// The joint comes first at home too: hold when sore, lighter and fewer when it hurt
function homeCare(ex, sug, prev, last, exIdx, dayIdx) {
  const pain = prev ? painLast(ex, last) : 0;
  const eased = localStorage.getItem(easeKey(dayIdx, exIdx)) === 'true';
  if (pain === 2 || eased) {
    const from = prev ? Math.min(Number(prev.weight) || 0, sug.w) : sug.w;
    return { w: from > 0 ? (ex.own && ex.own.length ? homeStepTo(ex.own, from, -1) : Math.round(from * 0.8)) : 0, r: (repRange(ex) || [8])[0], why: eased ? 'lighter today' : 'lighter: it hurt last time' };
  }
  if (pain === 1) return { w: Math.min(sug.w, Number(prev.weight) || 0), r: Math.min(sug.r, prev.reps), why: 'held: it was sore last time' };
  return sug;
}

/* ---- How much of the gym day it was ---- */
// A home exercise's sets, in sets of the gym exercise it stood in for. Effort not given counts as moderate
function homeCredit(e, sessionEffort = 0) {
  const d = HOME_EX[homeBase(e.name)] || {};
  const felt = e.effort || (sessionEffort >= 7 ? 9 : sessionEffort >= 5 ? 8 : sessionEffort > 0 ? 6 : 8);
  return (e.sets || []).reduce((n, s) => {
    const long = !d.hold && Number(s.reps) > 35;
    const c = felt >= 9 ? (long ? 0.5 : 0.9) : felt >= 8 ? (long ? 0.35 : 0.75) : long ? 0.2 : 0.5;
    const part = e.fit === 'part' && !(d.heavy && Number(s.weight) >= d.heavy);
    return n + (s.side ? 0.5 : 1) * c * (part ? HOME_PART : 1);
  }, 0);
}

// Sets as the plan counts them: a gym set is one, a home set what it was worth
const gymUnits = e => (e.home ? homeCredit(e) : setUnits(e.sets));

/* { share, done, of, muscles: [{ m, share }] } of a saved home workout for one plan day, or null */
function homeShare(session, label = Object.keys(session.home || {})[0]) {
  const h = (session.home || {})[label];
  if (!h || !Array.isArray(h.plan) || !h.plan.length) return null;
  const key = n => exerciseMuscle(n) || 'Other';
  const plan = {};
  const got = {};
  h.plan.forEach(([n, sets]) => { plan[key(n)] = (plan[key(n)] || 0) + sets; });
  let done = 0;
  session.exercises.filter(e => (e.day || label) === label).forEach(e => {
    const m = key(e.for || e.name);
    done += setUnits(e.sets);
    got[m] = (got[m] || 0) + (e.home ? homeCredit(e, session.effort) : setUnits(e.sets));
  });
  const of = Object.values(plan).reduce((a, b) => a + b, 0);
  const muscles = Object.keys(plan).map(m => ({ m, share: Math.min(HOME_CAP, (got[m] || 0) / plan[m]), plan: plan[m] }));
  return { share: muscles.reduce((n, x) => n + x.share * x.plan, 0) / of, done, of, muscles };
}

const roundShare = x => Math.round(x * 20 + 1e-9) * 5;

// Before you start: what it comes to with every set done and hard
function homeForecast(exercises, names, eq) {
  let sum = 0;
  let of = 0;
  exercises.forEach((ex, i) => { const n = planUnits(ex); of += n; sum += n * HOME_CAP * (homeFit(ex.name, names[i], eq) === 'part' ? HOME_PART : 1); });
  return of ? sum / of : 0;
}

/* On the summary and in the saved workout */
function homeCardHtml(session) {
  if (!session.home) return '';
  return Object.keys(session.home).map(label => {
    const s = homeShare(session, label);
    if (!s) {
      // Body parts, no plan day behind them: the sets and what they're worth, no percentage of anything
      const exs = session.exercises.filter(e => e.home && (e.day || label) === label);
      const sets = exs.reduce((n, e) => n + setUnits(e.sets), 0);
      const worth = Math.max(1, Math.round(exs.reduce((n, e) => n + homeCredit(e, session.effort), 0)));
      const what = [...new Set(exs.map(e => exerciseMuscle(e.name)).filter(Boolean))].slice(0, 3).join(', ');
      return sets ? `<div class="athome-card"><b>${fmtNum(sets)} set${sets === 1 ? '' : 's'} done at home</b><span>Worth about ${worth} at the gym for ${escapeHtml(what)}. Skipping would have been 0.</span></div>` : '';
    }
    const pct = roundShare(s.share);
    const sets = `${fmtNum(s.done)} of ${fmtNum(s.of)} sets`;
    const weak = s.muscles.filter(x => x.share > 0 && x.share < 0.5).sort((a, b) => a.share - b.share)[0];
    const lift = weak && weak.m === 'Back' ? ' A bag of 15 kg or more for rows lifts Back a lot.' : '';
    if (pct < 25) return `<div class="athome-card"><b>${sets} done at home</b><span>Short, and it still keeps the habit. Skipping would have been 0.</span></div>`;
    return `
      <div class="athome-card">
        <div class="home-pct">~${pct}%</div>
        <b>of the gym day's muscle work, done at home</b>
        <span>${sets}. Skipping would have been 0.${lift}</span>
        <div class="home-bars">${s.muscles.filter(x => x.share > 0).map(x => `
          <div class="home-bar ${famClass(FAMILY[x.m])}"><span>${escapeHtml(x.m)}</span><span class="score-bar"><i style="width:${Math.round(x.share * 100)}%"></i></span><b>~${roundShare(x.share)}%</b></div>`).join('')}
        </div>
        <span>An estimate from your sets, reps and effort, not a measurement. Likely enough to keep your muscle for a few weeks; heavy strength waits for the gym.</span>
      </div>`;
  }).join('');
}

// No machines to wait for, so not your gym pace: about 45 seconds a set and its rest, a little more one limb at a time
function homeMinutes(exercises) {
  const sec = exercises.reduce((n, ex) => n + planUnits(ex) * (ex.rest + 45 + (/\/ (arm|leg|side)/.test(ex.repTarget) || ex.sides ? 40 : 0)), 0);
  return Math.max(10, Math.round(sec / 300) * 5);
}

/* ---- The sheet ---- */
let homeSheet = null; // { d, eq, view: 'day' | 'part' | 'away', parts: [] }

function openHomeSheet(d = isCustomDay() ? upNextDayIdx() : currentDayIdx) {
  const h = getHome();
  homeSheet = { d, eq: h.eq === 'db' && h.db.length ? 'db' : h.eq === 'body' ? 'body' : h.db.length ? 'db' : 'body', view: 'day', parts: [] };
  renderHomeSheet();
  haptic('light');
  openSheet('home-sheet');
}

function homeView(view) {
  homeSheet.view = view;
  haptic('light');
  renderHomeSheet();
  document.querySelector('#home-sheet .sheet').scrollTop = 0;
}

const homeDaysThisWeek = () => weekSessions(startOfWeek(new Date()).getTime()).filter(s => s.home).length;

function homeSegHtml() {
  const { db } = getHome();
  const btn = (eq, label) => `<button aria-pressed="${homeSheet.eq === eq}" onclick="pickHomeEq('${eq}')">${label}</button>`;
  return `<div class="home-seg" role="group" aria-label="What you have">${btn('body', 'Bodyweight')}${btn('db', db.length ? `Dumbbells<small>${dbText(db)}</small>` : 'Dumbbells')}</div>
    ${homeSheet.eq === 'db' && db.length ? '<button class="home-link" onclick="askDumbbells()">Change my dumbbells</button>' : ''}`;
}

function renderHomeSheet() {
  const { d, eq, view, parts } = homeSheet;
  const title = document.getElementById('home-title');
  const body = document.getElementById('home-body');
  if (view === 'part') {
    title.textContent = 'What do you want to train?';
    const muscles = MUSCLES.filter(m => m !== 'Forearms');
    body.innerHTML = `
      <div class="group-label">A day of your plan</div>
      <div class="home-days">${programData.map((x, i) => `<button onclick="pickHomeDay(${i})">${escapeHtml(x.title)}${icon('chevron', 2.4)}</button>`).join('')}</div>
      <div class="group-label">Or up to 3 body parts</div>
      <div class="home-parts">${muscles.map(m => `<button class="${famClass(FAMILY[m])}" aria-pressed="${parts.includes(m)}" onclick="toggleHomePart('${m}')">${m}</button>`).join('')}</div>
      ${homeSegHtml()}
      <div class="sheet-actions">
        <button class="btn btn-primary btn-xl btn-block" onclick="startHomePart()" ${parts.length ? '' : 'disabled'}>${parts.length ? `Start ${escapeHtml(parts.join(', ').toLowerCase())}` : 'Pick a body part'}</button>
        <button class="btn btn-ghost" onclick="homeView('day')">Back</button>
      </div>`;
    return;
  }
  if (view === 'away') {
    title.textContent = 'Away from the gym';
    const tomorrow = shiftDate(localDateStr(new Date()), 1);
    const now = homeAway();
    body.innerHTML = `
      <p class="quick-lead">Until this day, the Workout tab starts every workout at home. Your plan and gym weights wait for you.</p>
      <label class="gear-field">Last day away<input type="date" id="home-away" min="${tomorrow}" value="${now || shiftDate(tomorrow, 6)}"></label>
      <div class="sheet-actions">
        <button class="btn btn-primary btn-xl btn-block" onclick="saveAway()">Save</button>
        ${now ? '<button class="btn btn-secondary" onclick="saveAway(true)">I\'m back at the gym</button>' : ''}
        <button class="btn btn-ghost" onclick="homeView('day')">Back</button>
      </div>`;
    return;
  }
  const plan = dayAt(d);
  const exs = plan.exercises.map(lightSets);
  const names = homeNames(plan.exercises, eq);
  const blocked = dayHasDraft(d) && !homeOn(d);
  const n = homeDaysThisWeek();
  const minutes = homeMinutes(exs.map((ex, i) => homeExercise(names[i], eq, ex)));
  const pct = roundShare(homeForecast(exs, names, eq));
  title.textContent = `${plan.title} at home`;
  body.innerHTML = `
    <div class="muted">Same muscles as the gym day · about ${minutes} min</div>
    ${homeSegHtml()}
    <div class="home-swaps">${exs.map((ex, i) => {
      const part = homeFit(ex.name, names[i], eq) === 'part';
      return `
      <button onclick="changeHomeSwap(${i})" aria-label="${escapeHtml(names[i])}, for ${escapeHtml(ex.name)}. ${part ? 'Part' : 'Good'} swap. Change">
        <span class="due-text"><b>${escapeHtml(names[i])}</b><span>for ${escapeHtml(ex.name)}</span></span>
        <span class="tag ${part ? 'fam-gap' : 'fam-food'}">${part ? 'Part' : 'Good swap'}</span>
      </button>`; }).join('')}
    </div>
    <div class="home-guess"><b>~${pct}%</b><span>of the gym day's muscle work if every set is hard. Skipping gives 0.</span></div>
    ${n >= HOME_PER_WEEK && !homeAway() ? `<p class="quick-note">You've trained at home ${n} times this week. If you can, make the next one a gym day.</p>` : ''}
    ${blocked ? '<p class="quick-note">You\'ve already logged gym sets on this day. Finish or clear them first.</p>' : ''}
    <div class="sheet-actions">
      <button class="btn btn-primary btn-xl btn-block" onclick="startHome(${d})" ${blocked ? 'disabled' : ''}>Start at home</button>
      ${homeAway() ? `<button class="btn btn-secondary" onclick="closeSheet('home-sheet'); startGym(${d})">I'm at a gym: normal workout</button>` : ''}
    </div>
    <div class="home-links">
      <button class="home-link" onclick="homeView('part')">Another body part</button>
      <button class="home-link" onclick="homeView('away')">${homeAway() ? `Away until ${shortDate(bwDateMs(homeAway()))}` : 'Away until…'}</button>
    </div>`;
}

function pickHomeEq(eq) {
  haptic('light');
  if (eq === 'db' && !getHome().db.length) return askDumbbells();
  homeSheet.eq = eq;
  saveHome({ eq });
  renderHomeSheet();
}

// Asked once: which ones, and one or two of each
async function askDumbbells() {
  const { db } = getHome();
  const text = await openDialog({ title: 'Which dumbbells do you have?', message: 'In kg, with a space between them.', input: { placeholder: 'e.g. 7 10', value: db.join(' ') }, confirmLabel: 'Next' });
  if (text === null || text === undefined) return;
  const list = [...new Set((String(text).replace(/(\d),(\d)(?!\d)/g, '$1.$2').match(/\d+(\.\d+)?/g) || []).map(Number))];
  if (!list.length || list.some(w => !(w >= 0.5 && w <= 60))) {
    haptic('error');
    return showToast('Enter weights between 0.5 and 60 kg, like 7 10', { type: 'error' });
  }
  const pair = await actionSheet('How many of each?', 'With one, some exercises go one arm at a time.', [{ label: 'Two of each', value: 2 }, { label: 'One of each', value: 1 }]);
  if (!pair) return;
  saveHome({ db: list.sort((a, b) => a - b), pair, eq: 'db' });
  if (homeSheet) homeSheet.eq = 'db';
  haptic('success');
  if (openSheets.includes(document.getElementById('home-sheet'))) renderHomeSheet();
  showToast(`Dumbbells saved: ${dbText(list)}`);
}

async function askHomeOption(gymName, eq, current) {
  return actionSheet(gymName, 'What you do at home instead. Remembered for next time.',
    homeOptions(gymName, eq).map(o => ({ label: `${o.name}${o.fit === 'part' ? ' (part)' : ''}`, value: o.name, selected: o.name === current })));
}

async function changeHomeSwap(i) {
  const { d, eq } = homeSheet;
  const gym = dayAt(d).exercises[i].name;
  const pick = await askHomeOption(gym, eq, homeNames(dayAt(d).exercises, eq)[i]);
  if (!pick) return;
  saveHome({ pick: { ...getHome().pick, [`${gym}|${eq}`]: pick } });
  haptic('light');
  renderHomeSheet();
}

function pickHomeDay(i) {
  homeSheet.d = i;
  homeView('day');
}

function toggleHomePart(m) {
  const { parts } = homeSheet;
  haptic('light');
  if (parts.includes(m)) homeSheet.parts = parts.filter(x => x !== m);
  else if (parts.length < 3) parts.push(m);
  else return showToast('Three is plenty for one session', { type: 'info' });
  renderHomeSheet();
}

function goToWorkout(d) {
  currentDayIdx = d;
  initNav();
  scrollActiveTab();
  if (workoutClock()) renderWorkout();
  else startWorkout();
  window.scrollTo(0, 0);
}

function startHome(d, eq = homeSheet.eq) {
  if (dayHasDraft(d) && !homeOn(d)) return;
  closeSheet('home-sheet');
  saveHome({ eq });
  if (!dayHasDraft(d)) {
    localStorage.removeItem(quickKey(d));
    localStorage.setItem(homeKey(d), JSON.stringify({ at: Date.now(), eq, ex: homeNames(dayAt(d).exercises, eq) }));
  }
  goToWorkout(d);
}

// Body parts: a free workout, filled in; two or three exercises each
function startHomePart() {
  const { parts, eq } = homeSheet;
  const c = programData.length;
  if (!parts.length) return;
  if (dayHasDraft(c)) {
    haptic('error');
    return showToast('Finish or clear your free workout first', { type: 'error' });
  }
  const used = new Set();
  const list = parts.flatMap(m => HOME_BY_MUSCLE[m].slice(0, parts.length > 1 ? 2 : 3).map(p => {
    const o = HOME_SWAPS[p][eq].map(s => ({ name: s.replace('~', ''), fit: s[0] === '~' ? 'part' : 'good' })).find(x => !used.has(x.name));
    if (!o) return null;
    used.add(o.name);
    return { ...homeExercise(o.name, eq), fit: o.fit };
  }).filter(Boolean));
  closeSheet('home-sheet');
  saveHome({ eq });
  localStorage.removeItem(freeKindKey());
  localStorage.setItem(homeKey(c), JSON.stringify({ at: Date.now(), eq }));
  localStorage.setItem(`custom_ex_d${c}`, JSON.stringify(list));
  goToWorkout(c);
}

// The normal Start: at the gym, whatever was picked earlier today (sets already logged at home stay home)
function startGym(d = currentDayIdx) {
  if (homeOn(d) && !dayHasDraft(d)) localStorage.removeItem(homeKey(d));
  goToWorkout(d);
}

function startAway() {
  const { eq, db } = getHome();
  const d = isCustomDay() ? upNextDayIdx() : currentDayIdx;
  if (!eq || (eq === 'db' && !db.length) || (dayHasDraft(d) && !homeOn(d))) return openHomeSheet(d);
  startHome(d, eq);
}

function saveAway(back = false) {
  const date = back ? '' : document.getElementById('home-away').value;
  if (!back && !(date > localDateStr(new Date()))) {
    haptic('error');
    return showToast('Pick a day after today', { type: 'error' });
  }
  saveHome({ away: date });
  haptic('success');
  closeSheet('home-sheet');
  updateStats();
  showToast(back ? 'Welcome back. Gym workouts again.' : `Training at home until ${shortDate(bwDateMs(date))}`, { actionLabel: 'Undo', onAction: undoLast });
}

/* ---- While you train ---- */
function homeBannerHtml() {
  const h = homeOn();
  if (!h) return '';
  const { db } = getHome();
  return `
    <div class="quick-banner home-banner">
      <div><b>At home</b><span>${h.eq === 'db' && db.length ? `Dumbbells ${dbText(db)}` : 'Bodyweight'}. Push each set to 0–2 reps left.</span></div>
      ${isCustomDay() || dayHasDraft(currentDayIdx) ? '' : '<button class="btn btn-secondary btn-inline" onclick="endHome()">Gym version</button>'}
    </div>`;
}

function endHome() {
  if (dayHasDraft(currentDayIdx)) return;
  localStorage.removeItem(homeKey(currentDayIdx));
  haptic('light');
  renderWorkout();
  showToast('Back to the gym version');
}

// ⋯ → Change exercise
async function changeHomeExercise(exIdx) {
  const d = currentDayIdx;
  const h = homeOn(d);
  const ex = getAllExercisesForDay(d)[exIdx];
  if (!h || !ex || !ex.forName) return;
  if (exerciseTicks(d, exIdx, ex).sets) {
    haptic('error');
    return showToast('Untick its sets first, or change it next time', { type: 'error' });
  }
  const pick = await askHomeOption(ex.forName, h.eq, homeBase(ex.name));
  if (!pick || pick === homeBase(ex.name)) return;
  if (getAllExercisesForDay(d).some((e, i) => i !== exIdx && homeBase(e.name) === pick)) {
    haptic('error');
    return showToast(`${pick} is already in today's workout`, { type: 'error' });
  }
  removeKeysMatching(new RegExp(`^active_d${d}_e${exIdx}_s\\d+_(w|r)$`));
  const names = h.ex.slice();
  names[exIdx] = pick;
  localStorage.setItem(homeKey(d), JSON.stringify({ ...h, ex: names }));
  saveHome({ pick: { ...getHome().pick, [`${ex.forName}|${h.eq}`]: pick } });
  haptic('success');
  renderWorkout();
  showToast(`${pick} instead`, { actionLabel: 'Undo', onAction: undoLast });
}

/* Coach: home becoming the usual place, when you're not away */
function homeTips(history) {
  const recent = history.filter(s => s.exercises.length).slice(0, 5);
  const n = recent.filter(s => s.home).length;
  if (homeAway() || recent.length < 4 || n < 3) return [];
  return [{
    id: `home:${recent[0].id}`, tone: 'warn', title: 'Home is becoming your normal',
    body: 'Training at home keeps what you built. Building more, and heavy strength most of all, needs the gym. Make the next one a gym day.',
    why: `${n} of your last ${recent.length} workouts were at home.`, source: ''
  }];
}

// From a backup: only when nothing is set here
function restoreHome(data) {
  if (!data || typeof data !== 'object' || localStorage.getItem(HOME_KEY)) return false;
  const clean = { eq: data.eq, db: data.db, pair: data.pair, pick: data.pick };
  localStorage.setItem(HOME_KEY, JSON.stringify(clean));
  const h = getHome();
  localStorage.setItem(HOME_KEY, JSON.stringify({ ...h, away: '' }));
  return !!(h.db.length || Object.keys(h.pick).length);
}
