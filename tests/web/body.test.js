// Body data that does something (waist against weight, a flat arm, photos in the check-in), and what's due to be logged
const { serve, counter, openApp, launch, sideScroll } = require('./helpers');

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('body');
  const { page } = await openApp(browser, server.url, { time: '2026-12-16T18:00:00', profile: { name: 'Test', sex: 'male', birthDate: '1995-01-01', age: '30', heightCm: '180', weightKg: '80', goalType: 'gain', goalKg: '84' } });
  const text = s => page.locator(s).first().textContent();
  const D = 864e5;
  // weights: [days ago, kg]; tape: [days ago, { waist, arm }]
  const body = (weights, tape) => page.evaluate(({ weights, tape }) => {
    const day = k => shiftDate(localDateStr(new Date()), -k);
    saveBodyweight(weights.map(([k, kg]) => ({ dateStr: day(k), kg })).sort((a, b) => a.dateStr.localeCompare(b.dateStr)));
    saveMeasurements(tape.map(([k, m]) => ({ dateStr: day(k), ...m })));
  }, { weights, tape });
  const steady = [28, 25, 21, 18, 14, 11, 7, 4, 1].map(k => [k, 80]);
  const clear = () => page.evaluate(() => ['recomp_ladder', 'recomp_checkins', 'recomp_coach', 'recomp_light_week'].forEach(k => localStorage.removeItem(k)));
  // Eight weeks of the same workouts: lifts neither up nor down, protein fine
  await page.evaluate(() => {
    const T = Date.now(); const hist = [];
    for (let w = 0; w < 9; w++) [0, 1, 2, 3, 4].forEach(d => {
      const day = programData[d % programData.length]; const id = T - (w * 7 + d + 1) * 864e5;
      hist.push({ id, dateStr: localDateStr(new Date(id)), day: day.day, title: day.title, durationSec: 3600, exercises: day.exercises.map(e => ({ name: e.name, sets: [1, 2, 3].map(n => ({ set: n, weight: 40, reps: 10 })) })) });
    });
    saveHistory(hist.sort((a, b) => b.id - a.id));
    const days = {}; for (let k = 1; k <= 14; k++) days[shiftDate(localDateStr(new Date()), -k)] = { items: [{ id: 'chicken', q: 520, p: 31, k: 165, f: 3.6, c: 0, g: 1 }], done: 'all' };
    saveFood({ days, own: [] });
  });

  // 1. Waist against weight while gaining on purpose
  await body([[28, 80], [26, 80], [2, 81], [0, 81]], [[28, { waist: 84 }], [1, { waist: 85 }]]);
  ok(await page.evaluate(() => waistExcess().cm) === 0 && !(await page.evaluate(() => bodyTips(Date.now()).length)), '1 +1 cm with +1 kg: the weight explains it, nothing said');
  await body([[28, 80], [26, 80], [2, 81], [0, 81]], [[28, { waist: 84 }], [1, { waist: 87 }]]);
  let tip = await page.evaluate(() => { const t = bodyTips(Date.now())[0]; return t && { title: t.title, why: t.why, label: t.action && t.action.label, now: nutritionTargets(getProfile()).calories }; });
  ok(tip && /faster than your weight explains/.test(tip.title) && /\+3 cm/.test(tip.why) && /About 1 cm/.test(tip.why), `1 +3 cm with +1 kg: it says so and why (${tip && tip.why})`);
  await page.evaluate(() => { window.undoIt = bodyTips(Date.now())[0].action.run(); });
  const cut = tip.now - await page.evaluate(() => nutritionTargets(getProfile()).calories);
  ok(cut >= 125 && cut <= 175, `1 one tap: ${cut} kcal less`);
  ok(await page.evaluate(() => bodyTips(Date.now()).length + weightTips(Date.now()).length) === 0, '1 then no second calorie change for two weeks');
  await page.evaluate(() => window.undoIt());
  ok(await page.evaluate(() => nutritionTargets(getProfile()).calories) === tip.now && await page.evaluate(() => bodyTips(Date.now()).length) === 1, '1 undo puts it back');
  await body([[28, 80], [0, 81]], [[10, { waist: 84 }], [1, { waist: 87 }]]);
  ok(await page.evaluate(() => waistExcess()) === null, '1 readings under two weeks apart say nothing yet');

  // 2. The check-in uses it, and your own eyes tip a close call
  const advice = (look = null) => page.evaluate(look => { const f = checkinFacts(); const a = checkinAdvice(f, 0, getHistory(), Date.now(), look); return { key: a.key, title: a.title, why: a.why, waist: f.waist, size: f.size }; }, look);
  await body([[28, 80], [21, 80.2], [14, 80.5], [7, 80.8], [1, 81]], [[28, { waist: 84 }], [1, { waist: 87 }]]);
  let a = await advice();
  ok(a.key === 'kcal' && /Trim 150/.test(a.title) && a.waist.state === 'off' && /2 cm more than your weight explains/.test(a.waist.note), `2 check-in: ${a.title} · ${a.waist.note}`);
  await body([[28, 80], [21, 80.2], [14, 80.5], [7, 80.8], [1, 81]], [[28, { waist: 84 }], [1, { waist: 86 }]]);
  ok((await advice()).key !== 'kcal' && (await advice('softer')).key === 'kcal' && (await advice('leaner')).key !== 'kcal', '2 one extra cm: only with "softer" in the photos');

  // 3. A flat arm: 8 weeks, three readings, lifts not climbing → one more set for the muscle that gets the least
  const gaining = [[28, 80], [21, 80.1], [14, 80.2], [7, 80.3], [1, 80.4]];
  await page.evaluate(() => { window.stalledLifts = () => []; }); // the stuck-lift ladder comes first; here it's done
  await body(gaining, [[42, { arm: 34 }], [21, { arm: 34 }], [1, { arm: 34 }]]);
  ok((await advice()).key === 'none', '3 six weeks flat: too early for a tape to tell');
  await body(gaining, [[60, { arm: 34 }], [30, { arm: 34.1 }], [1, { arm: 34 }]]);
  a = await advice();
  ok(a.key === 'grow' && /One more set of/.test(a.title) && a.size.state === 'off' && /Protein is fine/.test(a.why), `3 eight weeks flat: ${a.title}`);
  const grown = await page.evaluate(() => { const x = checkinAdvice(checkinFacts(), 0); const g = growthStall(); const before = programData[g.d].exercises[g.i].sets; const m = exerciseMuscle(g.ex.name); const undo = x.action.run(); const after = programData[g.d].exercises[g.i].sets; const again = growthStall(); undo(); return { m, before, after, again: !!again && again.key === 'arm', back: programData[g.d].exercises[g.i].sets }; });
  ok(/Biceps|Triceps/.test(grown.m) && grown.after === grown.before + 1 && !grown.again && grown.back === grown.before, `3 one set more for ${grown.m}, not again for 6 weeks, undo works`);
  await body(gaining, [[60, { arm: 34 }], [30, { arm: 34.4 }], [1, { arm: 34.9 }]]);
  a = await advice();
  ok(a.key === 'none' && a.size.state === 'good', '3 a growing arm changes nothing');
  await body(gaining, [[60, { arm: 34 }], [30, { arm: 34 }], [1, { arm: 34 }]]);
  await page.evaluate(() => { const h = getHistory(); h.forEach(s => { if (Date.now() - s.id < 14 * 864e5) s.exercises.forEach(e => e.sets.forEach(x => { x.weight = 45; })); }); saveHistory(h); });
  ok((await advice()).key === 'none', '3 flat arm but its lifts are climbing: wait');

  // 4. Then and now in the check-in
  await page.evaluate(async () => {
    const blob = await new Promise(r => { const c = document.createElement('canvas'); c.width = 60; c.height = 90; c.getContext('2d').fillRect(0, 0, 60, 90); c.toBlob(r, 'image/jpeg'); });
    const day = k => shiftDate(localDateStr(new Date()), -k);
    for (const [k, pose] of [[50, 'front'], [40, 'side'], [2, 'front']]) await idbRequest((await photoStore('readwrite')).add({ dateStr: day(k), pose, blob }));
  });
  await page.evaluate(() => openCheckin()); await page.waitForTimeout(600);
  ok(await page.locator('.ck-photos img').count() === 2 && await page.locator('.ck-photos figcaption').allTextContents().then(t => /Then · Oct 27/.test(t[0]) && /Now · Dec 14/.test(t[1])), '4 the oldest and newest of the same view, side by side');
  ok(!(await page.$('.ck-advice')), '4 looking alone gives no advice');
  await page.tap('#checkin-body [aria-labelledby="look-label"] button >> nth=0'); await page.waitForTimeout(150);
  await page.tap('#checkin-body [aria-labelledby="sleep-label"] button >> nth=0'); await page.waitForTimeout(150);
  ok(/Photos/.test(await text('.ck-rows')) && /Leaner/.test(await text('.ck-rows')) && await page.isVisible('.ck-advice'), '4 the answer is one of the facts');
  await page.evaluate(() => acceptCheckin(true)); await page.waitForTimeout(500);
  ok(await page.evaluate(() => getCheckins().pop().look) === 'leaner', '4 and remembered');

  // 5. What's due, on Home
  await clear();
  const due = () => page.evaluate(() => dueLogs().map(x => x.id).join());
  await page.evaluate(() => noteLastPhoto());
  await body([[1, 80]], [[3, { waist: 84 }]]);
  ok(await due() === '', `5 all logged: nothing due (${await due()})`);
  await body([[3, 80]], [[14, { waist: 84 }]]);
  await page.evaluate(() => { const f = getFood(); delete f.days[shiftDate(localDateStr(new Date()), -1)]; saveFood(f); localStorage.setItem('recomp_last_photo', shiftDate(localDateStr(new Date()), -30)); updateStats(); });
  ok(await due() === 'weight,food,tape,photo' && await page.locator('.due-row').count() === 3, `5 due: ${await due()}, three at a time`);
  await page.locator('#due-card').scrollIntoViewIfNeeded();
  await page.tap('.due-row >> nth=0'); await page.waitForTimeout(400);
  await page.fill('#dialog-input', '18'); await page.tap('#dialog-confirm-btn'); await page.waitForTimeout(400);
  ok(await page.evaluate(() => getBodyweight().length) === 1, '5 an impossible weight is refused');
  await page.evaluate(() => { quickWeigh(); }); await page.waitForTimeout(300);
  await page.fill('#dialog-input', '90'); await page.tap('#dialog-confirm-btn'); await page.waitForTimeout(500);
  ok(/10 kg more/.test(await text('#dialog-message')), '5 a big jump asks first');
  await page.tap('#dialog-cancel-btn'); await page.waitForTimeout(400);
  await page.evaluate(() => { quickWeigh(); }); await page.waitForTimeout(300);
  await page.fill('#dialog-input', '80,4'); await page.tap('#dialog-confirm-btn'); await page.waitForTimeout(500);
  ok(await page.evaluate(() => getBodyweight().pop().kg) === 80.4 && !/weight/.test(await due()), '5 80,4 logged from Home, and it leaves the list');
  await page.evaluate(() => openFoodSheet(shiftDate(localDateStr(new Date()), -1))); await page.waitForTimeout(350);
  await page.evaluate(() => { addFood('whey'); closeSheet('food-sheet'); }); await page.waitForTimeout(400);
  ok(!/food/.test(await due()) && await page.locator('.due-row').count() === 2, '5 so does yesterday\'s food');
  await page.tap('.due-later'); await page.waitForTimeout(200);
  ok(await page.isHidden('#due-card'), '5 Later hides it');
  await page.clock.setSystemTime(new Date('2026-12-17T07:00:00')); await page.evaluate(() => updateStats());
  ok(await page.isVisible('#due-card'), '5 and it is back the next morning');
  await page.evaluate(() => startWorkout()); await page.waitForTimeout(300);
  ok(!(await page.$('.due-row')), '5 never during a workout');
  await page.evaluate(() => { localStorage.removeItem('active_clock'); });

  // 6. Settings: each one on or off, and the calendar file
  await page.evaluate(() => { switchView('settings'); openReminders(); }); await page.waitForTimeout(500);
  ok(await page.locator('#remind-body [role="switch"]').count() === 4 && await sideScroll(page) === 0, '6 four switches');
  await page.tap('#remind-body [role="switch"] >> nth=2'); await page.waitForTimeout(150);
  ok(!/tape/.test(await due()), '6 off means never listed');
  const ics = await page.evaluate(() => { setReminderTime('am', '06:30'); return remindersIcs(new Date(2026, 11, 17, 12)); });
  const events = ics.split('BEGIN:VEVENT').slice(1);
  ok(events.length === 3 && events.every(e => /BEGIN:VALARM[\s\S]*TRIGGER:PT0M[\s\S]*END:VALARM/.test(e)) && ics.split('\r\n').every(l => l.length <= 75), '6 the calendar file: one repeating event with an alert for each that is on');
  ok(/DTSTART:20261221T063000[\s\S]*BYDAY=MO,TH/.test(events[1]) && /DTSTART:20261218T210000[\s\S]*FREQ=DAILY/.test(events[0]) && /DTSTART:20261220T063500[\s\S]*INTERVAL=4;BYDAY=SU/.test(events[2]), '6 at your times, starting on the right days');
  ok(!/Test|80|84/.test(ics.replace(/\d{8}T\d{6}Z?/g, '')), '6 nothing personal in it');
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})();
