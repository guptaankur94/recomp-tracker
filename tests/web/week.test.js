// The training week (aim for every day, a minimum that keeps it), the next day, quick workouts, machine settings
const { serve, counter, openApp, logSet, launch, completeExercise, sideScroll } = require('./helpers');

const ex = (name, more = {}) => ({ name, sets: 3, reps: '8–12 reps', weight: '2 reps in reserve', rest: 90, warmup: 0, ...more });
const PLAN = {
  planName: 'Four plus one', week: { min: 4 },
  days: [
    { title: 'Chest and Lats', exercises: [ex('Machine Chest Press', { key: true, step: 5 }), ex('Pec Deck Machine Flyes'), ex('Lat Pulldown', { key: true }), ex('Machine Lateral Raise'), ex('Overhead Cable Extension', { key: true, superset: true }), ex('Rope Hammer Curl')] },
    { title: 'Legs', exercises: [ex('Leg Press', { tare: 64 }), ex('Seated Leg Curl'), ex('Leg Extension'), ex('Machine Crunch')] },
    { title: 'Back', exercises: [ex('T-Bar Row'), ex('Reverse Pec Deck'), ex('Incline Dumbbell Curl', { step: 2.5 }), ex('Close-Grip Lat Pulldown')] },
    { title: 'Shoulders', exercises: [ex('Machine Shoulder Press'), ex('Cable Fly'), ex('Machine Lateral Raise')] },
    { title: 'Arms', exercises: [ex('Rope Pushdown'), ex('Rope Hammer Curl'), ex('Assisted Pull-ups', { step: 5 })] }
  ]
};

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('week');
  // Wednesday 2 December 2026
  const { page } = await openApp(browser, server.url, { time: '2026-12-02T18:00:00', profile: { name: 'T', sex: 'male', age: 30, heightCm: 175, weightKg: 70 } });
  await page.evaluate(p => { setActivePlan(normalizePlan(p)); }, PLAN);
  await page.waitForTimeout(300);

  // Sessions by date: day number and whether it was quick
  const seed = list => page.evaluate(list => {
    localStorage.setItem('recomp_history', JSON.stringify(list.map(([date, d, quick]) => {
      const id = new Date(`${date}T18:00:00`).getTime();
      const day = programData[d - 1];
      return { id, dateStr: date, displayDate: '', day: day.day, title: day.title, ...(quick ? { quick: true } : {}), exercises: day.exercises.slice(0, 3).map(e => ({ name: e.name, day: day.day, sets: [{ set: 1, weight: 30, reps: 10, restSec: 90 }] })) };
    })));
    updateStats();
  }, list);
  const next = () => page.evaluate(() => upNextDayIdx() + 1);
  const msg = () => page.evaluate(() => { const m = weekMessage(); return `${m.title} | ${m.sub}`; });

  // 1. The rule survives the plan's round trip, and the next day follows the core first
  ok(await page.evaluate(() => JSON.stringify(weekRule()) === '{"target":5,"min":4,"own":true}'), '1 aim 5, minimum 4');
  ok(await page.evaluate(() => { const p = normalizePlan(JSON.parse(planToJson())); return p.week.min === 4 && p.days[0].exercises[0].step === 5 && p.days[1].exercises[0].tare === 64 && p.days[0].exercises[0].key === true; }), '1 kept when the plan is copied out and in');
  await seed([]);
  ok(await next() === 1, '1 nothing done: day 1');
  await seed([['2026-11-30', 1], ['2026-12-01', 2]]);
  ok(await next() === 3, '1 days 1 and 2 done: day 3');
  await seed([['2026-11-23', 1], ['2026-11-24', 2], ['2026-11-26', 3]]);
  ok(await next() === 4, '1 day 4 missed last week: it comes first');
  await seed([['2026-11-23', 1], ['2026-11-24', 2], ['2026-11-26', 3], ['2026-11-27', 4]]);
  ok(await next() === 1, '1 all four done last week, not the fifth: a new week starts at day 1, legs never pushed back');
  await seed([['2026-11-24', 5], ['2026-11-28', 1], ['2026-11-29', 2], ['2026-11-30', 3], ['2026-12-01', 4]]);
  ok(await next() === 1, '1 only what was done since Monday counts');

  // 2. What the home card says
  await seed([['2026-11-30', 1]]);
  ok(/^4 workouts to go this week \| Aim for 5\. 4 is the least/.test(await msg()), `2 mid-week: ${await msg()}`);
  await seed([['2026-11-30', 1], ['2026-12-01', 2]]);
  await page.clock.setSystemTime(new Date('2026-12-05T18:00:00'));
  ok(/^2 more workouts keep the week/.test(await msg()), `2 five out of reach on Saturday: ${await msg()}`);
  await page.clock.setSystemTime(new Date('2026-12-06T18:00:00'));
  ok(/^Good to see you \| Nothing to catch up/.test(await msg()), `2 five days away: ${await msg()}`);
  await seed([['2026-12-03', 1]]);
  ok(/^Every session still counts/.test(await msg()), `2 four out of reach on Sunday: ${await msg()}`);
  await seed([['2026-11-30', 1], ['2026-12-01', 2], ['2026-12-03', 3], ['2026-12-04', 4]]);
  ok(/^Week kept\. One to go for the full 5/.test(await msg()) && await next() === 5, `2 four done: ${await msg()}`);
  ok(!/optional|bonus/i.test(await page.textContent('#view-workout')), '2 the fifth day is never called optional');
  await seed([['2026-11-30', 1], ['2026-12-01', 2], ['2026-12-03', 3], ['2026-12-04', 4], ['2026-12-05', 5]]);
  ok(/^Full week done/.test(await msg()), `2 five done: ${await msg()}`);
  // Quick ones count at most twice
  await seed([['2026-11-30', 1, true], ['2026-12-01', 2, true], ['2026-12-03', 3, true], ['2026-12-04', 4]]);
  ok(await page.evaluate(() => { const c = weekCount(startOfWeek(new Date()).getTime()); return c.n === 3 && c.quick === 3 && weeksKept() === 0; }), '2 three quick and one full: counts as 3, not kept');
  ok(/Make the next one full/.test(await msg()), `2 says so plainly: ${await msg()}`);
  ok(await page.evaluate(() => coachTips().some(t => /Quick is becoming your normal/.test(t.title))), '2 Coach notices quick becoming the habit');
  await seed([['2026-11-23', 1], ['2026-11-24', 2], ['2026-11-26', 3, true], ['2026-11-27', 4]]);
  ok(await page.evaluate(() => weeksKept()) === 1, '2 three full and one quick: the week is kept');

  // 3. A quick workout
  await page.clock.setSystemTime(new Date('2026-12-07T18:00:00'));
  await seed([]);
  await page.evaluate(() => { currentDayIdx = 0; initNav(); renderWorkout(); }); await page.waitForTimeout(200);
  await page.tap('.hero-alt button:first-child'); await page.waitForTimeout(400);
  const sheet = await page.textContent('#quick-body');
  ok(/Machine Chest Press/.test(sheet) && /Lat Pulldown/.test(sheet) && /Overhead Cable Extension/.test(sheet) && !/Rope Hammer/.test(sheet), '3 offers the plan\'s 3 key exercises');
  await page.tap('#quick-body .hero-start'); await page.waitForTimeout(500);
  const cards = () => page.evaluate(() => [...document.querySelectorAll('#workout-content .ex-card')].map(c => +c.id.replace('ex-card-', '')).join());
  ok(await cards() === '0,2,4', `3 only those three on screen (${await cards()})`);
  ok(await page.evaluate(() => !!workoutClock() && supersetPartner(0, 4) === null), '3 the clock runs; a partner left out means no superset today');
  ok(/Pec Deck/.test(await page.textContent('#quick-more')), '3 what was left out is listed, one tap to add');
  // On the plan's days without key marks: the first lift, then other muscles
  ok(await page.evaluate(() => quickPicks(2).map(i => programData[2].exercises[i].name).join()) === 'T-Bar Row,Reverse Pec Deck,Incline Dumbbell Curl', '3 no key marks: different muscles');
  for (const e of [0, 2, 4]) { for (let s = 1; s <= 3; s++) await logSet(page, e, s, 30, 10); await completeExercise(page, e, 8); await page.waitForTimeout(900); }
  ok(/quick workout done/.test(await page.textContent('#quick-more')), '3 all three done: says so, offers one more');
  ok(await page.evaluate(() => { const p = dayProgress(0); return p.done === 9 && p.total === 9 && document.querySelector('.live-finish').classList.contains('ready'); }), '3 Finish is ready');
  const y0 = await page.evaluate(() => { document.getElementById('quick-more').scrollIntoView({ block: 'center' }); return document.getElementById('quick-more').getBoundingClientRect().top; });
  await page.evaluate(() => finishAndSaveWorkout({})); await page.waitForTimeout(500);
  ok(await page.evaluate(() => getHistory()[0].quick === true && quickOn(0) === null), '3 saved as quick, tomorrow starts clean');
  ok(/You turned up when you didn't feel like it/.test(await page.textContent('#summary-week')) && /Next: Legs, the full version/.test(await page.textContent('#summary-week')), '3 the summary credits turning up and points at a full one');
  await page.evaluate(() => closeSummary()); await page.waitForTimeout(400);
  ok(await next() === 2, '3 the day counts as trained: legs next');

  // 4. Adding to it: one more, then the whole day, makes it a full workout
  await page.clock.setSystemTime(new Date('2026-12-08T18:00:00'));
  await seed([['2026-12-07', 1]]);
  await page.evaluate(() => { selectDay(0); startQuick(0); }); await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('quick-more').scrollIntoView({ block: 'center' })); await page.waitForTimeout(150);
  await page.tap('#quick-more .btn'); await page.waitForTimeout(300);
  ok(await cards() === '0,1,2,4', `4 + Add brings in the next one (${await cards()})`);
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(100);
  await page.tap('.quick-banner .btn'); await page.waitForTimeout(300);
  ok(await cards() === '0,1,2,3,4,5', '4 "Do the full one" brings everything back');
  await page.evaluate(() => startQuick(0));
  for (const e of [0, 2, 4]) await logSet(page, e, 1, 30, 10);
  await page.evaluate(() => { addQuickNext(); addQuickNext(); });
  for (const e of [1, 3]) await logSet(page, e, 1, 30, 10);
  await page.evaluate(() => finishAndSaveWorkout({})); await page.waitForTimeout(300);
  ok(await page.evaluate(() => !getHistory()[0].quick), '4 five of six exercises done: saved as a full one');
  await page.evaluate(() => closeSummary()); await page.waitForTimeout(400);

  // 5. Machine settings: steps drive suggestions, the pad and drops; the machine's own weight is allowed for
  const sug = (name, last, more = {}) => page.evaluate(({ name, last, more }) => suggestSet({ name, repTarget: '8–12 reps', weightTarget: '', ...more }, last), { name, last, more });
  let s = await sug('Machine Chest Press', { weight: 50, reps: 12 }, { step: 5 });
  ok(s.w === 55 && s.r === 8, `5 top of the range on a 5 kg stack: ${s.w} kg`);
  s = await sug('Cable Fly', { weight: 10, reps: 12 }, { step: 5 });
  ok(s.w === 10 && s.r === 13 && /big jump/.test(s.why), '5 a 50% jump: more reps first');
  s = await sug('Cable Fly', { weight: 10, reps: 17 }, { step: 5 });
  ok(s.w === 15, '5 …then the jump');
  s = await sug('Machine Chest Press', { weight: 50, reps: 12, all: [{ weight: 50, reps: 12 }, { weight: 50, reps: 7 }] }, { step: 5 });
  ok(s.w === 50, '5 another set still below the range: the weight waits');
  s = await sug('Assisted Pull-ups', { weight: 30, reps: 12 }, { step: 5 });
  ok(s.w === 25, `5 assisted: less help next (${s.w} kg)`);
  ok(await page.evaluate(() => judgeSet({ w: 25, r: 8 }, [{ w: 30, r: 10 }], true) === 'help' && judgeSet({ w: 35, r: 10 }, [{ w: 30, r: 10 }], true) === null), '5 assisted: less help is the record, more is not');
  s = await page.evaluate(() => recommendSet({ name: 'Single-Leg Leg Press', repTarget: '10–12 reps', tare: 64 }));
  ok(s && s.w === 0 && /64 kg/.test(s.why), '5 a sled as heavy as the estimate: start with it empty');
  await page.evaluate(() => { selectDay(1); focusExercise(0); }); await page.waitForTimeout(300);
  ok(/Log plates only, the machine adds 64 kg/.test(await page.textContent('#ex-card-0')), '5 the card says to log plates only');
  await page.tap('#ex-card-0 [onclick^="openGearSheet"]'); await page.waitForTimeout(400);
  await page.fill('#gear-note', 'Seat 4, feet high');
  await page.tap('#gear-steps [data-step="10"]');
  await page.tap('#gear-sheet .btn-primary'); await page.waitForTimeout(400);
  ok(/Seat 4, feet high/.test(await page.textContent('#ex-card-0')) && !(await page.$('#ex-card-0 [onclick^="openGearSheet"]')), '5 saved: the seat shows on the card every time');
  await page.evaluate(() => openPad(document.getElementById(setKey(1, 0, 1, 'w')))); await page.waitForTimeout(300);
  ok(/\+10/.test(await page.textContent('#numpad')), '5 the pad steps by 10 kg');
  await page.evaluate(() => closePad());
  const backup = await page.evaluate(() => JSON.parse(buildBackupJson()).gear);
  ok(backup['Leg Press'].step === 10, '5 in the backup');

  // 6. Too heavy for the rep range: the weight comes down until the reps are there
  s = await sug('Barbell Bench Press', { weight: 50, reps: 4 }, { repTarget: '8–10 reps' });
  ok(s.w < 50 && s.w >= 40 && s.r === 8 && /under the reps/.test(s.why || ''), `6 four reps where 8–10 is the aim: ${s.w} kg × ${s.r}`);
  s = await sug('Barbell Bench Press', { weight: 50, reps: 7 }, { repTarget: '8–10 reps' });
  ok(s.w === 50, '6 one short: same weight, get the rep');
  s = await sug('Lat Pulldown', { weight: 10, reps: 6 }, { step: 5 });
  ok(s.w === 5 || s.w === 10, `6 never below one step (${s.w} kg)`);
  s = await sug('Assisted Pull-ups', { weight: 30, reps: 4 }, { step: 5 });
  ok(s.w === 35, `6 assisted: more help (${s.w} kg)`);

  s = await sug('Lat Pulldown', { weight: 30, reps: 6 }, { step: 5 });
  ok(s.w === 25 && s.r >= 8, `6 on 5 kg steps: one pin down, back in the range (${s.w} kg × ${s.r})`);
  s = await sug('Lat Pulldown', { weight: 30, reps: 6, all: [{ weight: 30, reps: 8 }, { weight: 30, reps: 6 }] }, { step: 5 });
  ok(s.w === 30, '6 only the later sets fell short: tiredness, the weight stays');
  // A plan's own first weight beats the estimate, until you've logged the exercise
  s = await page.evaluate(() => { const e = normalizePlan({ days: [{ exercises: [{ name: 'Cable Curl', reps: '8–12 reps', start: 17.5 }] }] }).days[0].exercises[0]; return [recommendSet(e), e.start]; });
  ok(s[0].w === 17.5 && s[1] === 17.5, '6 the plan can say what to try first');
  // After a change of plan, an old "Day 4" isn't the new one
  await page.evaluate(() => localStorage.setItem('recomp_history', JSON.stringify([1, 2, 3, 4].map(k => ({ id: Date.now() - (10 - k) * 864e5, dateStr: '', day: `Day ${k}`, title: 'old', exercises: [{ name: k < 3 ? programData[k - 1].exercises[0].name : 'Something Else', day: `Day ${k}`, sets: [{ set: 1, weight: 20, reps: 8 }] }] })))));
  ok(await next() === 3, `6 days are matched by their exercises, not just the number (day ${await next()})`);

  // 7. Minutes follow your own pace, and a quick workout really fits half an hour
  const mins = () => page.evaluate(() => [dayMinutes(programData[0]), quickMinutes(0, quickPicks(0))]);
  await page.evaluate(() => localStorage.setItem('recomp_history', '[]'));
  const plain = await mins();
  await page.evaluate(() => localStorage.setItem('recomp_history', JSON.stringify([1, 2, 3, 4, 5, 6].map(k => ({ id: Date.now() - k * 3 * 864e5, dateStr: '', day: 'Day 2', title: 'x', durationSec: 12 * 5 * 60, exercises: [{ name: 'Leg Press', day: 'Day 2', sets: Array.from({ length: 12 }, (_, i) => ({ set: i + 1, weight: 40, reps: 10 })) }] })))));
  const slow = await mins();
  ok(slow[0] > plain[0] * 1.3, `7 five minutes a set in your log: the day reads ${slow[0]} min, not ${plain[0]}`);
  ok(slow[1] <= 32, `7 the quick one still fits: ${slow[1]} min`);
  await page.evaluate(() => { clearDayDraft(0); startQuick(0); }); await page.waitForTimeout(300);
  ok(await page.evaluate(() => quickOn(0).picks.every(i => getAllExercisesForDay(0)[i].sets === 2) && programData[0].exercises[0].sets === 3), '7 by doing two sets each; the plan keeps three');
  await page.evaluate(() => endQuick());
  ok(await page.evaluate(() => getAllExercisesForDay(0)[0].sets) === 3, '7 the full one brings the third back');

  // 8. A plan can start its exercises on fresh warm-ups; others keep theirs
  await page.evaluate(p => { localStorage.setItem('recomp_warmups', JSON.stringify({ 'Leg Press': [{ kg: 30, reps: 20 }], Other: [{ kg: 5, reps: 5 }] })); setActivePlan(normalizePlan({ ...p, freshWarmups: true })); }, PLAN);
  ok(await page.evaluate(() => Object.keys(getWarmups()).join() === 'Other' && !getCustomPlan().freshWarmups), '8 fresh warm-ups for the plan only');

  ok(y0 > 0 && await sideScroll(page) === 0, 'nothing pokes out sideways');
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})().catch(e => { console.log('Error', e.message); process.exit(1); });
