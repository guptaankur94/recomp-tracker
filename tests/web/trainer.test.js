// The trainer: stuck lifts climb a ladder, lighter weeks, coming back after a break, goals, and the check-in's order
const { serve, counter, openApp, launch, sideScroll } = require('./helpers');

const ex = (name, more = {}) => ({ name, sets: 3, reps: '8–12 reps', weight: '40 kg', rest: 120, warmup: 0, ...more });
const PLAN = {
  planName: 'T', week: { min: 3 }, program: { weeks: 12, startDate: '2026-11-02' }, milestones: [{ week: 4, weight: 70, waist: 88 }, { week: 8, weight: 69, waist: 87 }],
  days: [
    { title: 'A', exercises: [ex('Machine Chest Press', { step: 5, goal: { weight: 60, reps: 10 }, alt: ex('Dumbbell Bench Press') }), ex('Lat Pulldown', { step: 5 })] },
    { title: 'B', exercises: [ex('Leg Press'), ex('Seated Leg Curl')] },
    { title: 'C', exercises: [ex('T-Bar Row'), ex('Cable Curl')] },
    { title: 'D', exercises: [ex('Machine Shoulder Press'), ex('Triceps Pushdown')] }
  ]
};

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('trainer');
  const { page } = await openApp(browser, server.url, { time: '2026-11-30T18:00:00', profile: { name: 'T', sex: 'male', age: 30, heightCm: 175, weightKg: 71, goalType: 'recomp', proteinG: 150, kcalG: 2000 } });
  await page.evaluate(p => { setActivePlan(normalizePlan(p)); }, PLAN);
  const text = sel => page.textContent(sel);
  // lifts: { name: [[daysAgo, kg, reps], …] }, one session a day
  const seed = (lifts, extra = {}) => page.evaluate(({ lifts, extra }) => {
    const by = {};
    Object.entries(lifts).forEach(([name, rows]) => rows.forEach(([ago, weight, reps]) => { (by[ago] = by[ago] || []).push({ name, day: (programData.find(d => d.exercises.some(e => e.name === name)) || programData[0]).day, sets: [1, 2, 3].map(set => ({ set, weight, reps, restSec: 120 })) }); }));
    const hist = Object.entries(by).map(([ago, exercises]) => { const id = Date.now() - ago * 864e5; return { id, dateStr: localDateStr(new Date(id)), displayDate: '', day: exercises[0].day, title: 'x', exercises, ...((extra.at || {})[ago] || {}) }; }).sort((a, b) => b.id - a.id);
    localStorage.setItem('recomp_history', JSON.stringify(hist));
    localStorage.setItem('recomp_ladder', JSON.stringify(extra.ladder || {}));
    localStorage.setItem('recomp_food', JSON.stringify(extra.food || {}));
    localStorage.setItem('recomp_bodyweight', JSON.stringify((extra.bw || []).map(([ago, kg]) => ({ dateStr: localDateStr(new Date(Date.now() - ago * 864e5)), kg }))));
    localStorage.setItem('recomp_measurements', JSON.stringify((extra.waist || []).map(([ago, waist]) => ({ dateStr: localDateStr(new Date(Date.now() - ago * 864e5)), waist }))));
    ['recomp_light_week', 'recomp_checkins', 'recomp_coach', 'recomp_care'].forEach(k => localStorage.removeItem(k));
    if (extra.care) saveCare(extra.care);
    initNav(); renderWorkout();
  }, { lifts, extra });
  const flat = [[22, 50, 10], [15, 50, 9], [8, 50, 10], [1, 50, 9]];
  const good = [[22, 40, 8], [15, 40, 10], [8, 42.5, 9], [1, 45, 9]];
  const fed = (p = 1) => { const days = {}; for (let i = 1; i <= 10; i++) { const d = new Date(Date.UTC(2026, 10, 30 - i)).toISOString().slice(0, 10); days[d] = { done: 'all', items: [{ id: 'chicken', q: 400 * p, p: 31, k: 165, f: 3.6, c: 0, g: 1 }, { id: 'rice', q: 5, p: 4, k: 195, f: 0.4, c: 42 }] }; } return { days, own: [] }; };
  const tips = () => page.evaluate(() => coachTips().map(t => ({ id: t.id, title: t.title, body: t.body, label: t.action && t.action.label })));
  const run = id => page.evaluate(id => { window.undoIt = coachTips().find(t => t.id.startsWith(id)).action.run(); }, id);
  const undo = () => page.evaluate(() => { window.undoIt(); });
  const S = 'stall:Machine Chest Press';

  // 1. The ladder: rest, a set, a lighter go, the swap; three sessions between
  await seed({ 'Machine Chest Press': flat, 'Lat Pulldown': good });
  let t = (await tips()).filter(x => x.id.startsWith('stall'));
  ok(t.length === 1 && /Machine Chest Press is stuck\. Rest 2:30 instead of 2:00/.test(t[0].title), `1 first fix: rest (${t.map(x => x.title).join('; ')})`);
  await run(S);
  ok(await page.evaluate(() => programData[0].exercises[0].rest === 150 && getLadder()['Machine Chest Press'].step === 'rest'), '1 accepted: in the plan, and remembered');
  ok(!(await tips()).some(x => x.id.startsWith(S)), '1 then it waits for three more sessions');
  await undo();
  ok(await page.evaluate(() => programData[0].exercises[0].rest === 120 && !getLadder()['Machine Chest Press']), '1 undo puts both back');
  const ago = d => Date.UTC(2026, 10, 30 - d, 18);
  const step = async (s, re, msg) => { await seed({ 'Machine Chest Press': [[29, 50, 10], ...flat] }, { ladder: { 'Machine Chest Press': { step: s, at: ago(20) } } }); t = await tips(); const x = t.find(y => y.id.startsWith(S)); ok(x && re.test(x.title), `1 ${msg} (${x && x.title})`); };
  await step('rest', /One more set: 4 instead of 3/, 'second fix: a set more');
  await step('set', /Drop 10% once/, 'third fix: lighter once');
  await run(S);
  const lit = await page.evaluate(() => { const e = getAllExercisesForDay(0)[0]; return suggestFor(e, getLastPerformance(e.name, getHistory()), 0, 1); });
  ok(lit.w === 45 && /lighter once/.test(lit.why), `1 next go: ${lit.w} kg, and why`);
  await step('light', /Swap to Dumbbell Bench Press for 6 weeks/, 'fourth fix: the swap');
  await run(S);
  ok(await page.evaluate(() => getAllExercisesForDay(0)[0].name) === 'Dumbbell Bench Press', '1 swapped, its history kept');
  await undo();

  // 2. Food comes before the exercise
  await seed({ 'Machine Chest Press': flat }, { food: fed(0.5) });
  t = await tips();
  ok(t.some(x => /stuck, and protein is low/.test(x.title)) && !t.some(x => x.id.startsWith(S)), '2 low protein: fix food first');

  // 3. Three stuck at once: tired. A lighter week halves the sets, keeps the plan, and isn't built on afterwards
  await seed({ 'Machine Chest Press': flat, 'Lat Pulldown': flat, 'T-Bar Row': flat.map(([a, w, r]) => [a + 1, w, r]) });
  t = await tips();
  ok(t.some(x => /3 lifts are stuck\. Time for a lighter week/.test(x.title)), '3 three stuck: a lighter week, not three changes');
  await run('plateau:many');
  await page.evaluate(() => { selectDay(0); }); await page.waitForTimeout(200);
  ok(await page.evaluate(() => getAllExercisesForDay(0)[0].sets === 2 && programData[0].exercises[0].sets === 3) && /Lighter week/.test(await text('#workout-content')), '3 two sets instead of three; the plan still says three');
  let s = await page.evaluate(() => { const e = getAllExercisesForDay(0)[0]; return suggestFor(e, getLastPerformance(e.name, getHistory()), 0, 1); });
  ok(s.w === 45 && s.why === 'lighter week', `3 a bit less weight (${s.w} kg)`);
  await page.evaluate(() => { [1, 2].forEach(k => { localStorage.setItem(setKey(0, 0, k, 'w'), '45'); localStorage.setItem(setKey(0, 0, k, 'r'), '9'); localStorage.setItem(setKey(0, 0, k, 'done'), 'true'); }); touchDraft(); finishAndSaveWorkout({}); closeSummary(); });
  await page.clock.setSystemTime(new Date('2026-12-07T18:00:00')); await page.waitForTimeout(100);
  s = await page.evaluate(() => { const e = programData[0].exercises[0]; return { w: suggestFor(withSides(e), getLastPerformance(e.name, getHistory()), 0, 1).w, on: !!lightWeek(), light: getHistory()[0].light, trend: liftSeries(e.name, getHistory()).points.length }; });
  ok(!s.on && s.light && s.w === 50 && s.trend === 4, `3 afterwards: back to ${s.w} kg; the light one isn't part of the trend`);
  await page.clock.setSystemTime(new Date('2026-11-30T18:00:00'));

  // 4. Away
  await seed({ 'Machine Chest Press': [[20, 50, 10], [13, 50, 10]] });
  ok(/Good to see you/.test(await text('.hero-heading')) && /Nothing to catch up/.test(await text('.hero-sub')), '4 thirteen days away: a welcome, no backlog');
  s = await page.evaluate(() => { const e = getAllExercisesForDay(0)[0]; return suggestFor(e, getLastPerformance(e.name, getHistory()), 0, 1); });
  ok(s.w === 45 && /after 13 days off/.test(s.why), `4 the first session back is lighter (${s.w} kg, ${s.why})`);
  await seed({ 'Machine Chest Press': [[7, 50, 10]] });
  s = await page.evaluate(() => { const e = getAllExercisesForDay(0)[0]; return suggestFor(e, getLastPerformance(e.name, getHistory()), 0, 1); });
  ok(s.w === 50, '4 a normal week between sessions changes nothing');

  // 5. A goal reached early moves on, in steps the machine has
  await seed({ 'Machine Chest Press': [[1, 60, 10]] });
  t = (await tips()).find(x => x.id.startsWith('goal:'));
  ok(t && /Aim for 65 kg × 10/.test(t.label), `5 goal reached: ${t && t.label}`);

  // 6. The check-in, in order: joint, tired, turning up, food, weight, lift, nothing
  const all4 = { 'Machine Chest Press': good, 'Lat Pulldown': good, 'Leg Press': good.map(([a, w, r]) => [a + 1, w, r]), 'T-Bar Row': good.map(([a, w, r]) => [a + 2, w, r]), 'Machine Shoulder Press': good.map(([a, w, r]) => [a + 3, w, r]) };
  const bwDown = [[27, 71.6], [24, 71.5], [20, 71.3], [17, 71.2], [13, 71], [10, 70.9], [6, 70.7], [3, 70.6], [1, 70.5]];
  const bwFlat = bwDown.map(([a], i) => [a, i % 2 ? 71 : 71.1]);
  const base = { food: fed(), bw: bwDown, waist: [[28, 89.5], [2, 88.4]] };
  const advice = (sleep = 0) => page.evaluate(sleep => { const f = checkinFacts(); const a = checkinAdvice(f, sleep); return { key: a.key, title: a.title, verdict: checkinVerdict(f).key, label: a.action && a.action.label, f }; }, sleep);
  await seed(all4, base);
  let a = await advice();
  ok(a.key === 'none' && a.verdict === 'good', `6 all well: "${a.title}"`);
  ok(/aiming for 69 by week 8/.test(a.f.weight.note) && /Aiming for 87 by week 8/.test(a.f.waist.note), `6 measured against the plan's own targets (${a.f.weight.note})`);
  a = await advice(2);
  ok(a.key === 'sleep', '6 bad sleep comes before any training change');
  await seed(all4, { ...base, bw: bwFlat, waist: [[28, 89], [2, 89]] });
  a = await advice();
  ok(a.key === 'kcal' && /1,850 kcal/.test(a.label), `6 weight and waist both flat: ${a.title}`);
  await seed(all4, { ...base, bw: bwFlat, waist: [[28, 89.5], [2, 88]] });
  ok((await advice()).key === 'none', '6 weight flat but the waist falling: that\'s a recomp working, no cut');
  await seed(all4, { ...base, bw: bwDown.map(([d], i) => [d, 73 - i * 0.35]) });
  a = await advice();
  ok(a.key === 'kcal' && /2,200/.test(a.label), `6 losing too fast: ${a.title}`);
  await seed(all4, { ...base, food: fed(0.6), bw: bwFlat, waist: [[28, 89], [2, 89]] });
  ok((await advice()).key === 'protein', '6 low protein comes before calories');
  await seed(all4, { ...base, food: {} });
  ok((await advice()).key === 'log', '6 no food logged: asks for three days, doesn\'t guess');
  await seed({ 'Machine Chest Press': [[22, 40, 8], [15, 40, 9], [12, 42, 8], [1, 45, 8]] }, base);
  ok((await advice()).key === 'show', '6 workouts missed: gets you there first, leaves the plan alone');
  const falling = good.map(([d, w, r], i) => [d, i < 2 ? 50 : 42, r]);
  await seed(Object.fromEntries(Object.entries(all4).map(([n, rows]) => [n, rows.map(([d], i) => [d, falling[i][1], 9])])), base);
  ok((await advice()).key === 'light', '6 several lifts falling: a lighter week');
  await page.evaluate(() => localStorage.setItem('recomp_light_week', JSON.stringify({ from: '2026-11-10', until: '2026-11-16' })));
  ok((await advice()).key !== 'light', '6 but not a second one within weeks');
  await seed(all4, { ...base, care: { part: 'Knee', side: 'L', log: [{ date: '2026-11-20', after: '2026-11-19', v: 1 }, { date: '2026-11-27', after: '2026-11-26', v: 1 }] } });
  ok((await advice(2)).key === 'joint', '6 a sore joint wins over everything');
  await seed({ ...all4, 'Machine Chest Press': flat }, base);
  a = await advice();
  ok(a.key === 'stall' && /rest 2:30/.test(a.title), `6 only then the exercise: ${a.title}`);

  // 7. On screen: due every two weeks, sleep answered, accepted, undone
  await page.evaluate(() => { switchView('workout'); }); await page.waitForTimeout(400);
  ok(await page.isVisible('.checkin-card'), '7 Home offers it');
  await page.tap('.checkin-card'); await page.waitForTimeout(400);
  ok(!(await page.$('.ck-advice')), '7 the advice waits for the sleep question');
  await page.tap('#checkin-body .care-btns button:first-child'); await page.waitForTimeout(150);
  ok(/One thing to change/.test(await text('#checkin-body')) && await page.locator('#checkin-body .hero-start').count() === 1, '7 one change, one main button');
  ok(await page.textContent('#checkin-title') === 'On track', `7 a verdict in words: ${await text('#checkin-title')}`);
  await page.locator('#checkin-body .hero-start').scrollIntoViewIfNeeded(); await page.tap('#checkin-body .hero-start'); await page.waitForTimeout(500);
  ok(await page.evaluate(() => programData[0].exercises[0].rest) === 150 && !(await page.$('.checkin-card')), '7 accepted: plan changed, card gone for two weeks');
  await page.tap('#toast-action'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => programData[0].exercises[0].rest) === 120, '7 undo');
  await page.clock.setSystemTime(new Date('2026-12-14T18:00:00'));
  ok(await page.evaluate(() => checkinDue()), '7 due again after 14 days');
  await page.evaluate(() => switchView('progress')); await page.waitForTimeout(500);
  ok(/Nov 30: On track/.test(await text('.ck-line')), '7 Progress remembers the last one');
  const json = await page.evaluate(() => buildBackupJson());
  ok(await page.evaluate(j => { localStorage.removeItem('recomp_checkins'); restoreBackupText(j); return getCheckins().length === 1 && getCustomPlan().milestones.length === 2; }, json), '7 in the backup');
  ok(!/undefined|NaN|null/.test(await page.evaluate(() => document.body.innerText)), 'no stray undefined, NaN or null on screen');
  ok(await sideScroll(page) === 0, 'nothing pokes out sideways');
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})().catch(e => { console.log('Error', e.message); process.exit(1); });
