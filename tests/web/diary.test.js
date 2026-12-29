// The diary: one picture a day for workout and protein, the month's gaps in numbers, and a day's details.
const { serve, counter, openApp, launch, sideScroll } = require('./helpers');

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('diary');
  const { page } = await openApp(browser, server.url, { time: '2026-12-16T18:00:00', profile: { name: 'Test', sex: 'male', age: '30', heightCm: '180', weightKg: '80', proteinG: 160 } });
  const text = s => page.locator(s).first().textContent();
  // Wednesday 16 December. Workouts: 1 full (15 sets), 3 quick, 7 full (legs), 10 a few sets, 12 cardio only. Food from the 8th
  await page.evaluate(() => {
    const at = d => new Date(2026, 11, d, 18).getTime();
    const lift = (name, n) => ({ name, sets: Array.from({ length: n }, (_, i) => ({ set: i + 1, weight: 40, reps: 10 })) });
    const s = (d, exercises, extra = {}) => ({ id: at(d), dateStr: `2026-12-${String(d).padStart(2, '0')}`, day: 'Day 1', title: `Workout ${d}`, durationSec: 3600, exercises, ...extra });
    saveHistory([
      s(12, [], { cardio: [{ type: 'run', min: 25, intensity: 'moderate', when: 'after' }] }),
      s(10, [lift('Lat Pulldown', 4)]), s(7, [lift('Leg Press', 9), lift('Barbell Bench Press', 3)]),
      s(3, [lift('Barbell Bench Press', 9)], { quick: true }), s(1, [lift('Barbell Bench Press', 10), lift('Barbell Row', 5)])]);
    const eat = (g, done) => ({ items: [{ id: 'chicken', q: g, p: 31, k: 165, f: 3.6, c: 0, g: 1 }], done });
    saveFood({ days: { '2026-12-08': eat(520, 'all'), '2026-12-09': eat(430, 'all'), '2026-12-10': eat(200, 'all'), '2026-12-14': eat(100, 'part') }, own: [] });
  });
  await page.reload(); await page.waitForTimeout(600);

  // 1. The facts of a day
  const facts = await page.evaluate(() => { const d = diaryData(); return Object.fromEntries([1, 2, 3, 7, 8, 10, 12, 14, 15].map(n => { const f = dayFacts(`2026-12-${String(n).padStart(2, '0')}`, d); return [n, [f.size, f.fam, f.logged, f.enough, f.asked]]; })); });
  ok(facts[1][0] === 'full' && facts[1][1] === 'push', `1 a normal workout is full, coloured by most of its sets (${facts[1]})`);
  ok(facts[3][0] === 'light' && facts[10][0] === 'light' && facts[10][1] === 'pull', `1 quick, or only a few sets: light (${facts[3]} / ${facts[10]})`);
  ok(facts[7][1] === 'legs' && facts[12][0] === 'cardio' && facts[2][0] === 'none', '1 legs, cardio only, and no workout');
  ok(facts[8][3] && facts[9 - 1][2] && !facts[10][3] && !facts[1][4] && facts[15][4] && !facts[15][2], '1 enough, too little, and not logged are three different things; before the first food nothing was asked');

  // 2. The month in numbers: workouts due on the plan's days a week, today not counted against you yet
  const score = await page.evaluate(() => { const r = weekRule().target; return { ...monthScore(2026, 11), r }; });
  ok(score.workouts === 4 && score.due === Math.round(15 * score.r / 7) && score.missed === score.due - 4, `2 workouts ${score.workouts} of ${score.due}, ${score.missed} missed`);
  ok(score.logged === 4 && score.enough === 2 && score.unlogged === 4, `2 protein: enough on ${score.enough} of ${score.logged} logged, ${score.unlogged} not logged`);
  await page.evaluate(() => switchView('history')); await page.waitForTimeout(500);
  ok(new RegExp(`${score.missed} missed`).test(await text('#month-score')) && /2 days short/.test(await text('#month-score')), '2 both gaps are on screen in words');
  ok(!/streak|fail/i.test(await text('#view-history')), '2 no streaks, no "failed"');

  // 3. The calendar: pictures, week totals, only past days open, no month ahead
  ok(await page.locator('#calendar-grid .dg-full').count() === 2 && await page.locator('#calendar-grid .dg-light').count() === 2 && await page.locator('#calendar-grid .dg-cardio').count() === 1, '3 each kind of day has its own picture');
  ok(await page.locator('#calendar-grid .dg-arc.ok').count() === 2 && await page.locator('#calendar-grid .dg-arc:not(.ok)').count() === 2, '3 the ring: green when enough, yellow when not');
  ok(await page.locator('#calendar-grid button.cal-date:not(.other)').count() === 16 && await page.isDisabled('#cal-next'), '3 days to come and months to come do not open');
  ok(/2\/|2\s*\/\s*\d/.test(await text('#calendar-grid .cal-week')), `3 the week's count beside it (${await text('#calendar-grid .cal-week')})`);
  ok(/full workout, 15 sets, food not logged/.test(await page.getAttribute('#calendar-grid button.cal-date:not(.other) >> nth=0', 'aria-label')), '3 VoiceOver hears the same');
  ok(await sideScroll(page) === 0, '3 it fits');
  ok(await page.evaluate(() => [...document.querySelectorAll('#calendar-grid .dg-none .dg-track')].every(t => getComputedStyle(t).strokeDasharray === 'none') && document.querySelectorAll('#calendar-grid .dg-none .dg-track').length > 0), '3 food but no workout: a plain ring, not the "not logged" dashes');

  // 3b. Whole weeks: the days of the months around it too, with their pictures, but not in the month's numbers
  const cells = await page.evaluate(() => [...document.querySelectorAll('#calendar-grid .cal-date')].map(c => c.querySelector('span').textContent.trim()));
  ok(cells.length === 35 && cells[0] === 'Nov 30' && cells[1] === '1' && cells.slice(-4).join() === '31,Jan 1,2,3', `3b December: from ${cells[0]} to ${cells.slice(-1)}, no holes`);
  await page.click('[aria-label="Previous month"]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => { const o = [...document.querySelectorAll('#calendar-grid .cal-date.other')]; return o.map(c => c.querySelector('span').textContent.trim()).join() === 'Oct 26,27,28,29,30,31,Dec 1,2,3,4,5,6' && !!o[6].querySelector('.dg-full') && !!o[8].querySelector('.dg-light'); }), '3b November ends with December\'s first days and their workouts');
  ok(await page.evaluate(() => monthScore(2026, 10).workouts) === 0 && /^0/.test((await text('#month-score .score-num')).trim()), '3b they don\'t count for November');
  await page.click('#calendar-grid button.other >> nth=6'); await page.waitForTimeout(450);
  ok(/December 1/.test(await text('#day-sub')), '3b and open like any day');
  await page.evaluate(() => closeSheet('day-sheet')); await page.waitForTimeout(400);
  ok(await sideScroll(page) === 0, '3b it fits');
  await page.click('#cal-next'); await page.waitForTimeout(300);

  // 4. A day: workout and food together; food can be added there, and everything follows
  await page.tap('#calendar-grid button.cal-date:not(.other) >> nth=9'); await page.waitForTimeout(450);
  ok(/Light workout/.test(await text('#day-body')) && /62 g protein/.test(await text('#day-body')) && /short of enough protein/.test(await text('.day-verdict')), '4 the 10th: a light workout and too little protein, in words');
  await page.tap('#day-body .day-block.fam-gap'); await page.waitForTimeout(450);
  await page.evaluate(() => addFood('whey', 3)); await page.waitForTimeout(300);
  await page.evaluate(() => closeSheet('food-sheet')); await page.waitForTimeout(400);
  ok(/Low energy, and you still trained and ate enough/.test(await text('.day-verdict')) && await page.locator('#calendar-grid .dg-arc.ok').count() === 3, '4 food added for that day: the day and the calendar change at once');
  await page.tap('[aria-label="Day before"]'); await page.waitForTimeout(200);
  ok(/December 9/.test(await text('#day-sub')) && /No lifting, but you fed/.test(await text('.day-verdict')), '4 the arrows step through days');
  await page.evaluate(() => { diaryDate = '2026-12-16'; renderDaySheet(); });
  ok(await page.isDisabled('#day-next') && /Go to today's workout/.test(await text('#day-body')), '4 today: no day after, and the way to the workout');
  await page.evaluate(() => openDay('2026-12-07')); await page.waitForTimeout(100);
  await page.tap('#day-body .day-block >> nth=0'); await page.waitForTimeout(450);
  ok(await page.isVisible('#detail-modal .sheet') && /Leg Press/.test(await text('#modal-body')), '4 the workout opens with every set');
  await page.evaluate(() => { closeModal(); closeSheet('day-sheet'); }); await page.waitForTimeout(400);

  // 5. Home shows this week with the same pictures, and follows food logged there
  await page.evaluate(() => switchView('workout')); await page.waitForTimeout(500);
  ok(await page.locator('.week-day').count() === 7 && await page.locator('.week-day:disabled').count() === 4, '5 Home: seven days, the ones to come are quiet');
  await page.tap('#food-card .food-tile >> nth=0'); await page.waitForTimeout(300);
  ok(await page.locator('.week-day.today .dg-arc').count() === 1, '5 logging food draws today\'s ring at once');
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})();
