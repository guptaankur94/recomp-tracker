// One leg at a time (left and right logged separately) and looking after a joint
const { serve, counter, openApp, logSet, launch, completeExercise, sideScroll } = require('./helpers');

const ex = (name, more = {}) => ({ name, sets: 3, reps: '10–12 reps', weight: '2 reps in reserve', rest: 90, warmup: 0, ...more });
const PLAN = {
  planName: 'Sides', week: { min: 3 }, care: { part: 'Knee', side: 'L' },
  days: [
    { title: 'Legs', exercises: [ex('Single-Leg Leg Extension', { sides: 'left', extra: 1, step: 5 }), ex('Seated Leg Curl', { alt: ex('Lying Leg Curl') }), ex('Machine Crunch')] },
    { title: 'Push', exercises: [ex('Machine Chest Press'), ex('Triceps Pushdown')] },
    { title: 'Pull', exercises: [ex('Lat Pulldown'), ex('Cable Curl')] },
    { title: 'More legs', exercises: [ex('Leg Press'), ex('Leg Extension')] }
  ]
};
const N = 'Single-Leg Leg Extension';

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('sides');
  const { page } = await openApp(browser, server.url, { time: '2026-12-02T18:00:00', profile: { name: 'T', sex: 'male', age: 30, heightCm: 175, weightKg: 70 } });
  await page.evaluate(p => { localStorage.setItem('recomp_gear', JSON.stringify({ [p.days[0].exercises[0].name]: { step: 5 } })); setActivePlan(normalizePlan(p)); selectDay(0); }, PLAN);
  await page.waitForTimeout(300);
  const text = sel => page.textContent(sel);
  const names = () => page.evaluate(() => { const n = getSetCount(0, 0, getAllExercisesForDay(0)[0].sets); return Array.from({ length: n }, (_, i) => setName(0, i + 1)).join(','); });
  // Sessions of the first exercise: [date, left sets, right sets, more]
  const seed = list => page.evaluate(({ list, N }) => {
    localStorage.setItem('recomp_history', JSON.stringify(list.map(([date, L, R, more = {}]) => ({
      id: new Date(`${date}T18:00:00`).getTime(), dateStr: date, displayDate: '', day: 'Day 1', title: 'Legs',
      exercises: [{ name: N, day: 'Day 1', ...more, sets: [...L.map(x => ['L', ...x]), ...R.map(x => ['R', ...x])].map(([side, weight, reps], i) => ({ set: i + 1, side, weight, reps, restSec: 90 })) }]
    })).sort((a, b) => b.id - a.id)));
    clearDayDraft(0); renderWorkout();
  }, { list, N });

  // 1. The plan
  ok(await page.evaluate(() => { const p = getCustomPlan(); return !p.care && getCare().part === 'Knee' && getCare().side === 'L' && !/care|Knee/.test(planToJson()); }), '1 the joint comes with the plan but is kept apart from it (never in a copied plan)');
  ok(await page.evaluate(() => { const p = normalizePlan(JSON.parse(planToJson())); return p.days[0].exercises[0].sides === 'L' && p.days[0].exercises[0].extra === 1; }), '1 one side at a time survives copy and import');
  ok(await names() === 'Left 1,Right 1,Left 2,Right 2', `1 first weeks: same sets each side, left first (${await names()})`);
  ok(/2 each side × 10–12 reps/.test(await text('#ex-card-0')), '1 the card says 2 each side');

  ok(await page.evaluate(() => { const e = getAllExercisesForDay(3)[0]; const a = suggestSet(e, null); const b = suggestFor(e, null, 0, 1, 3); return b.w < a.w * 0.8 && /careful start for your left knee/.test(b.rec.why); }), '1 a first try that loads the joint starts lighter still');

  // 2. Logging: each side follows itself
  await page.evaluate(() => startWorkout()); await page.waitForTimeout(200);
  await logSet(page, 0, 1, 20, 12);
  ok(await page.evaluate(() => getSetRest(0, 0, 1, getAllExercisesForDay(0)[0]) === 30 && getSetRest(0, 0, 2, getAllExercisesForDay(0)[0]) === 90), '2 a breather between sides, the full rest after both');
  await logSet(page, 0, 2, 30, 12);
  const hint = await text('#ex-card-0 .set-hint');
  ok(/Same as your last one: 20 kg × 12/.test(hint), `2 left 2 follows left 1, not the right (${hint.trim()})`);
  await page.evaluate(() => completeSet(0, 3)); await page.waitForTimeout(200);
  ok(await page.evaluate(() => localStorage.getItem(setKey(0, 0, 3, 'w'))) === '20', '2 ✓ logs it');
  // Delete right 1: the others keep their side
  await page.evaluate(() => deleteSetWithUndo(0, 2)); await page.waitForTimeout(200);
  ok(await names() === 'Left 1,Left 2,Right 1', `2 a deleted row: the rest keep their side (${await names()})`);
  await page.tap('#toast-action'); await page.waitForTimeout(300);
  ok(await names() === 'Left 1,Right 1,Left 2,Right 2', '2 undo puts it back');
  await page.evaluate(() => addSet(0)); await page.waitForTimeout(200);
  ok(await names() === 'Left 1,Right 1,Left 2,Right 2,Left 3', '2 one more set goes to the weaker side');
  await page.evaluate(() => removeSet(0, 5));
  await logSet(page, 0, 4, 30, 11);

  // 3. The knee question sits on the effort sheet; "Fine" costs no tap
  await page.evaluate(() => { askCompleteExercise(0); confirmCompleteExercise(); }); await page.waitForTimeout(400);
  ok(/Your left knee/.test(await text('#complete-body')) && await page.getAttribute('#pain-row button:first-child', 'aria-pressed') === 'true', '3 asked about the left knee, Fine already picked');
  await page.evaluate(() => rateExercise(8)); await page.waitForTimeout(900);
  await logSet(page, 2, 1, 20, 12);
  await page.evaluate(() => { askCompleteExercise(2); confirmCompleteExercise(); }); await page.waitForTimeout(300);
  ok(!(await page.$('#pain-row')), '3 not asked after an ab exercise');
  await page.evaluate(() => { completing = null; closeSheet('complete-sheet'); finishAndSaveWorkout({}); }); await page.waitForTimeout(300);
  const saved = await page.evaluate(() => getHistory()[0].exercises[0]);
  ok(saved.sets.map(s => s.side + s.weight).join() === 'L20,R30,L20,R30' && saved.pain === 0, '3 saved with sides and the answer');
  ok(await page.evaluate(() => setUnits(getHistory()[0].exercises[0].sets)) === 2, '3 a left and a right count as one set');
  ok(await page.evaluate(() => liftSeries(getHistory()[0].exercises[0].name, getHistory()).points[0].v < 30), '3 trends follow the weaker side');
  await page.evaluate(() => { closeSummary(); openSessionModal(getHistory()[0].id); }); await page.waitForTimeout(400);
  ok(/L1.*R1.*L2.*R2/s.test(await text('#modal-body')), '3 History shows L1, R1, L2, R2');
  await page.evaluate(() => closeModal()); await page.waitForTimeout(400);

  // 4. The morning after
  await page.clock.setSystemTime(new Date('2026-12-03T08:00:00'));
  await page.evaluate(() => { selectDay(1); }); await page.waitForTimeout(200);
  ok(/How is your left knee today/.test(await text('#care-morning')), '4 asked the next morning');
  await page.tap('#care-morning button:nth-child(3)'); await page.waitForTimeout(300);
  ok(/Resting your left knee until Saturday/.test(await text('.care-card')), `4 swollen: rests two days (${(await text('.care-card .care-title')).trim()})`);
  ok(await page.evaluate(() => { const d = upNextDayIdx(); return d === 1 || d === 2; }), '4 leg days wait, another day goes first');
  const next = await page.evaluate(N => { const e = getAllExercisesForDay(0)[0]; return [1, 2].map(s => suggestFor(e, getLastPerformance(N, getHistory()), 0, s).w); }, N);
  ok(next.join() === '15,25', `4 next time about 20% lighter on each side, in 5 kg steps (${next.join(' / ')})`);
  await page.clock.setSystemTime(new Date('2026-12-05T08:00:00'));
  ok(await page.evaluate(() => careRestUntil()) === 0, '4 after that, legs are back');

  // 5. Sore holds the weight, even at the top of the range; fine moves up
  await page.evaluate(() => { saveCare({ part: 'Knee', side: 'L', log: [] }); });
  await seed([['2026-12-01', [[20, 12], [20, 12]], [[30, 12], [30, 12]], { pain: 1 }]]);
  let s = await page.evaluate(N => suggestFor(getAllExercisesForDay(0)[0], getLastPerformance(N, getHistory()), 0, 1), N);
  ok(s.w === 20 && /held/.test(s.why), '5 sore last time: the weight holds');
  await page.evaluate(() => { selectDay(0); }); await page.waitForTimeout(200);
  ok(/held: it was sore/.test(await text('#ex-card-0 .set-hint')) && !(await page.$('#ex-card-0 .chip.tip')), '5 the card says why, and doesn\'t push');
  await seed([['2026-12-01', [[50, 12], [50, 12]], [[60, 12], [60, 12]], { pain: 0 }]]);
  s = await page.evaluate(N => [1, 2].map(k => suggestFor(getAllExercisesForDay(0)[0], getLastPerformance(N, getHistory()), 0, k).w), N);
  ok(s.join() === '55,65', `5 fine: each side goes up on its own (${s.join(' / ')})`);

  // 6. The extra set for the weaker side, and the gap
  await seed([['2026-11-19', [[20, 10]], [[30, 10]]], ['2026-11-26', [[20, 12]], [[30, 12]]]]);
  ok(await names() === 'Left 1,Right 1,Left 2,Right 2,Left 3', '6 two calm sessions: an extra left set');
  ok(/It takes 3 sessions to trust/.test(await text('#ex-card-0 .side-panel')), '6 two sessions: the gap isn\'t trusted yet');
  await seed([['2026-11-12', [[20, 10]], [[30, 10]]], ['2026-11-19', [[20, 12]], [[30, 10]]], ['2026-11-26', [[25, 10]], [[30, 12]]]]);
  const panel = await text('#ex-card-0 .side-panel');
  ok(/Left: 25 kg × 10/.test(panel) && /25% since Nov 12/.test(panel) && /\d+% of the right \(last 3 sessions\)\. Aim for 90%/.test(panel), `6 own progress first, then the gap (${panel.replace(/\s+/g, ' ').trim()})`);
  await seed([['2026-11-12', [[28, 10]], [[30, 10]]], ['2026-11-19', [[30, 10]], [[30, 10]]], ['2026-11-26', [[30, 10]], [[30, 10]]]]);
  ok(/gap is closed/.test(await text('#ex-card-0 .side-panel')) && await names() === 'Left 1,Right 1,Left 2,Right 2', '6 within 10%: closed, no more extra set');
  await seed([['2026-11-19', [[20, 10]], [[30, 10]]], ['2026-11-26', [[20, 12]], [[30, 12]], { pain: 1 }]]);
  ok(await names() === 'Left 1,Right 1,Left 2,Right 2', '6 sore last time: no extra set');

  // An empty sled isn't 0 kg: the gap and trend count the machine's own weight
  await page.evaluate(N => localStorage.setItem('recomp_gear', JSON.stringify({ [N]: { step: 5, tare: 64 } })), N);
  await seed([['2026-11-12', [[0, 10]], [[10, 10]]], ['2026-11-19', [[0, 12]], [[10, 10]]], ['2026-11-26', [[5, 10]], [[10, 10]]]]);
  ok(await page.evaluate(N => { const g = sideGap(N); const t = liftSeries(N, getHistory()).points; return g.ratio > 0.85 && g.ratio < 1 && t.every(p => p.v > 80); }, N), '6 an empty sled counts as what it weighs');
  await page.evaluate(N => localStorage.setItem('recomp_gear', JSON.stringify({ [N]: { step: 5 } })), N);

  // 7. Records are judged per side
  await seed([['2026-11-19', [[20, 10]], [[30, 10]]]]);
  await page.evaluate(() => selectDay(0));
  await logSet(page, 0, 1, 25, 10);
  await logSet(page, 0, 2, 30, 10);
  ok(await page.evaluate(() => localStorage.getItem(setKey(0, 0, 1, 'pr')) === 'weight' && !localStorage.getItem(setKey(0, 0, 2, 'pr'))), '7 left 25 kg is a record though the right does 30');

  // 8. "This hurts"
  await page.evaluate(() => { openExerciseMenu(0); }); await page.waitForTimeout(350);
  await page.click('#dialog-sheet >> text=This hurts…'); await page.waitForTimeout(500);
  ok(/doctor/.test(await text('#dialog-message')), '8 says when to see a doctor');
  await page.click('#dialog-sheet >> text=Stop this exercise here'); await page.waitForTimeout(400);
  ok(await page.evaluate(() => isClosed(0, 0) && getSetCount(0, 0, 4) === 2 && localStorage.getItem(painKey(0, 0)) === '2'), '8 stopped at what was done, and noted');
  ok(await page.evaluate(() => getCustomPlan().days[0].exercises[0].sets === 3), '8 the plan is unchanged');

  // 9. Turning it on for another exercise from the menu
  await page.evaluate(() => { clearDayDraft(0); renderWorkout(); openExerciseMenu(1); }); await page.waitForTimeout(350);
  await page.click('#dialog-sheet >> text=One side at a time'); await page.waitForTimeout(500);
  await page.click('#dialog-sheet >> text=Right'); await page.waitForTimeout(400);
  ok(await page.evaluate(() => setName(1, 1) === 'Right 1' && getAllExercisesForDay(0)[1].sets === 4), '9 any exercise can be logged one side at a time');
  const backup = await page.evaluate(() => JSON.parse(buildBackupJson()).care);
  ok(backup.part === 'Knee', '9 the joint check is in your own backup');
  await page.evaluate(() => { focusExercise(1); });
  ok(await sideScroll(page) === 0, 'nothing pokes out sideways');
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})().catch(e => { console.log('Error', e.message); process.exit(1); });
