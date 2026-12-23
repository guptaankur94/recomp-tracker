// Free workouts: started from Home, exercises by what the week still needs, matched to a plan day at the end (only
// when asked), a partly covered day can be shortened, and the same sets never count for two days
const { serve, counter, openApp, launch, sideScroll } = require('./helpers');

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('free');
  const { page } = await openApp(browser, server.url, { time: '2026-12-16T18:00:00' }); // a Wednesday
  const text = s => page.locator(s).first().textContent();
  const E = (name, sets) => ({ name, sets, repTarget: '8–12 reps', weightTarget: 'Moderate', rest: 90, warmup: 0 });
  const day = (n, title, exercises) => ({ day: `Day ${n}`, title, exercises });
  await page.evaluate(plan => setActivePlan(normalizePlan(plan)), {
    planName: 'T', week: { min: 3 }, days: [
      day(1, 'Chest & Triceps', [E('Barbell Bench Press', 4), E('Cable Fly', 3), E('Triceps Pushdown', 3)]),
      day(2, 'Back & Biceps', [E('Lat Pulldown', 4), E('Seated Cable Row', 3), E('Barbell Curl', 3)]),
      day(3, 'Legs', [E('Leg Press', 4), E('Lying Leg Curl', 3), E('Standing Calf Raise', 3)]),
      day(4, 'Shoulders & Chest', [E('Dumbbell Lateral Raise', 4), E('Machine Shoulder Press', 3), E('Incline Dumbbell Press', 3)])]
  });
  await page.reload(); await page.waitForTimeout(500);
  const muscles = await page.evaluate(() => ['Machine Chest Press', 'Triceps Pushdown', 'Barbell Curl', 'Lying Leg Curl', 'Standing Calf Raise'].map(exerciseMuscle).join());
  ok(muscles === 'Chest,Triceps,Biceps,Hamstrings,Calves', `0 set-up: ${muscles}`);

  // Train freely: exercises [name, sets], all ticked, then save
  const train = list => page.evaluate(list => {
    const c = programData.length;
    if (currentDayIdx !== c) selectDay(c);
    localStorage.setItem(`custom_ex_d${c}`, JSON.stringify(list.map(([name, sets]) => ({ ...libExercise(name), name, sets, isCustom: true }))));
    if (!workoutClock()) startWorkout(); else renderWorkout();
    list.forEach(([, sets], i) => { for (let s = 1; s <= sets; s++) { localStorage.setItem(setKey(c, i, s, 'w'), '30'); localStorage.setItem(setKey(c, i, s, 'r'), '10'); localStorage.setItem(setKey(c, i, s, 'done'), 'true'); } });
    touchDraft(); renderWorkout();
  }, list);
  const finish = async () => { await page.evaluate(() => finishAndSaveWorkout()); await page.waitForTimeout(500); };
  const next = () => page.evaluate(() => programData[upNextDayIdx()].day);
  const wipe = async () => { await clean(); await page.waitForTimeout(450); };
  const clean = () => page.evaluate(() => { saveHistory([]); if (!document.getElementById('summary').hidden) closeSummary(); for (let d = 0; d <= programData.length; d++) clearDayDraft(d); localStorage.removeItem('recomp_clock'); });

  // 1. From Home: a direction, then what the week still needs
  await page.locator('.free-btn').scrollIntoViewIfNeeded(); await page.tap('.free-btn'); await page.waitForTimeout(400);
  ok(await page.locator('.free-kind').count() === 4 && /Chest 10 · Shoulders 7 · Triceps 3/.test(await text('.free-kind')), `1 push, pull, legs, anything, with the sets left: ${await text('.free-kind')}`);
  await page.tap('.free-kind >> nth=0'); await page.waitForTimeout(900);
  ok(await page.isVisible('#add-ex-sheet .sheet') && await page.evaluate(() => isCustomDay() && !!workoutClock()), '1 it starts, and the exercise list opens');
  const heads = await page.locator('#add-ex-list .choice-section').allTextContents();
  ok(heads.length === 3 && /^Chest10 sets left/.test(heads[0]) && !heads.join().includes('Back'), `1 only push muscles, the neediest first: ${heads.join(' | ')}`);
  ok(/Barbell Bench Press/.test(await text('#add-ex-list .choice-section ~ .choice')), '1 your own plan\'s exercises come before the library');
  ok(await sideScroll(page) === 0, '1 it fits');
  await page.tap('.free-more >> nth=0'); await page.waitForTimeout(150);
  ok(await page.locator('#add-ex-list .choice').count() > 6, '1 "All chest exercises" shows the rest');
  await page.evaluate(() => { addExMuscle = null; document.getElementById('add-ex-search').value = 'lat pull'; renderAddExerciseList(); });
  ok(/Lat Pulldown/.test(await text('#add-ex-list')), '1 search still finds anything');
  await page.evaluate(() => closeSheet('add-ex-sheet')); await page.waitForTimeout(350);
  ok(/Free workout: Push/.test(await text('.day-title')), '1 it has a name');

  // 2. Different chest exercises than the plan's: it still knows, asks once, and the plan moves on
  await train([['Machine Chest Press', 4], ['Dumbbell Fly', 2], ['Overhead Dumbbell Extension', 3]]);
  ok(/Covers 90% of Day 1 so far/.test(await text('.day-kicker')), `2 while training: ${await text('.day-kicker')}`);
  await finish();
  ok(/Free workout: Push/.test(await text('#summary-title')) && /90% of Day 1: Chest & Triceps/.test(await text('#free-ask')), `2 asks: ${(await text('#free-ask b'))}`);
  ok(await next() === 'Day 1' && /Next: Chest/.test(await text('#summary-week')), '2 nothing is decided before you answer');
  await page.tap('#free-ask .free-pick'); await page.waitForTimeout(150);
  ok(await next() === 'Day 2' && /Next: Back & Biceps/.test(await text('#summary-week')) && /Counted as Day 1/.test(await text('#free-ask')), '2 yes: Day 1 is done, Day 2 is next');
  ok(await page.evaluate(() => weekCount(startOfWeek(new Date()).getTime()).n) === 1, '2 one workout, counted once');
  await page.evaluate(() => closeSummary()); await page.waitForTimeout(400);
  ok(await page.locator('.tab-check').count() === 1 && !(await page.$('.free-credit')), '2 Day 1 has its tick, and no other day claims those sets');

  // 3. Changeable in History, and safe in a backup
  await page.evaluate(() => { switchView('history'); openSessionModal(getHistory()[0].id); }); await page.waitForTimeout(400);
  ok(/Counts as Day 1/.test(await text('.counts-row')) && !/Custom/.test(await text('#modal-title')), '3 the saved workout says what it counts as');
  await page.tap('.counts-row'); await page.waitForTimeout(400);
  await page.locator('#dialog-choices .choice', { hasText: 'No plan day' }).click(); await page.waitForTimeout(450);
  ok(await next() === 'Day 1' && /Not linked/.test(await text('.counts-row')), '3 changed back: Day 1 is open again');
  ok(await page.evaluate(() => { setCounts(getHistory()[0].id, 0); const j = buildBackupJson(); saveHistory([]); restoreBackupText(j); return getHistory()[0].counts.day; }) === 'Day 1', '3 kept in the backup');
  await page.evaluate(() => { closeModal(); switchView('workout'); }); await page.waitForTimeout(400);

  // 4. A bit of everything: no question
  await wipe();
  await train([['Machine Chest Press', 2], ['Lat Pulldown', 2], ['Leg Press', 2]]); await finish();
  ok(!(await page.$('#free-ask')) && (await text('#summary-title')) === 'Free workout', '4 a mix covers no day: nothing asked, plain name');

  // 4b. Two days fit: you choose
  await wipe();
  await page.evaluate(() => { programData[3].exercises = [{ ...programData[3].exercises[2], name: 'Incline Dumbbell Press', sets: 4 }, { ...programData[3].exercises[2], name: 'Rope Pushdown', sets: 3 }]; });
  await train([['Machine Chest Press', 4], ['Dumbbell Fly', 3], ['Triceps Pushdown', 3]]); await finish();
  ok(/Which day/.test(await text('#free-ask')) && await page.locator('#free-ask button').count() === 3, `4 two days fit: ${(await page.locator('#free-ask button').allTextContents()).join(' / ')}`);
  await page.locator('#free-ask button', { hasText: 'Day 4' }).click(); await page.waitForTimeout(150);
  ok(await page.evaluate(() => { const d = daysDoneThisWeek(); return d.has('Day 4') && !d.has('Day 1'); }), '4 only the one you pick is done');
  await wipe(); await page.reload(); await page.waitForTimeout(500);

  // 5. Part of a day: that day says so, and can skip what's done
  await wipe();
  await train([['Machine Chest Press', 4]]); await finish();
  ok(!(await page.$('#free-ask')), '5 40% of a day: no question');
  await page.evaluate(() => closeSummary()); await page.waitForTimeout(300);
  await page.clock.setSystemTime(new Date('2026-12-18T18:00:00')); await page.reload(); await page.waitForTimeout(500);
  await page.evaluate(() => selectDay(0)); await page.waitForTimeout(200);
  ok(/Partly done on Wednesday/.test(await text('.free-credit')) && /Chest 4 of 7 sets/.test(await text('.free-credit')), `5 two days later: ${(await text('.free-credit > span'))}`);
  await page.evaluate(() => selectDay(3)); await page.waitForTimeout(150);
  ok(!(await page.$('.free-credit')), '5 only on the day it fits best, not on the other chest day');
  await page.evaluate(() => { selectDay(0); startWorkout(); }); await page.waitForTimeout(200);
  await page.evaluate(() => shortenDay(0)); await page.waitForTimeout(200);
  ok(await page.locator('.ex-card.skipped').count() === 1 && /Bench/.test(await text('.ex-card.skipped')) && !(await page.$('.free-credit')), '5 bench press is skipped for today, a tap brings it back');
  // The two exercises left are enough to finish Day 1
  await page.evaluate(() => { [1, 2].forEach(i => { for (let s = 1; s <= 3; s++) { localStorage.setItem(setKey(0, i, s, 'w'), '20'); localStorage.setItem(setKey(0, i, s, 'r'), '12'); localStorage.setItem(setKey(0, i, s, 'done'), 'true'); } }); touchDraft(); });
  await finish();
  ok(await page.evaluate(() => daysDoneThisWeek().has('Day 1')) && await next() === 'Day 2', '5 freely on Wednesday, the rest on Friday: Day 1 is done');
  ok(await page.evaluate(() => getHistory().every(s => freeCredit(3) === null)), '5 and Wednesday\'s chest isn\'t offered to Day 4 as well');

  // 6. "Count as done" later, with undo; a new plan forgets the link
  await wipe();
  await train([['Lat Pulldown', 4], ['Seated Cable Row', 3], ['Hammer Curl', 2]]); await finish();
  await page.tap('#free-ask .btn-ghost'); await page.evaluate(() => closeSummary()); await page.waitForTimeout(400);
  await page.evaluate(() => selectDay(1)); await page.waitForTimeout(150);
  ok(/Count as done/.test(await text('.free-credit')), '6 "No" keeps the day open, and it can still be counted there');
  await page.evaluate(() => countCredit(1)); await page.waitForTimeout(150);
  ok(await page.evaluate(() => daysDoneThisWeek().has('Day 2')), '6 counted');
  await page.tap('#toast-action'); await page.waitForTimeout(200);
  ok(!(await page.evaluate(() => daysDoneThisWeek().has('Day 2'))), '6 undo');
  ok(await page.evaluate(() => { setCounts(getHistory()[0].id, 1); programData[1].title = 'Something else'; return countedDay(getHistory()[0]); }) === -1, '6 another plan with other days: the old link doesn\'t count there');
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})();
