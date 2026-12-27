// No gym today: the day's home version, dumbbells you own, the share of the gym day, clean gym records, away, coming back
const { serve, counter, openApp, launch, sideScroll } = require('./helpers');

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('home');
  const { page } = await openApp(browser, server.url, { time: '2026-12-16T18:00:00', profile: { name: 'Test', sex: 'male', age: '30', heightCm: '180', weightKg: '80' } });
  const text = async s => (await page.locator(s).first().textContent()).replace(/\s+/g, ' ');
  const pause = (ms = 700) => page.waitForTimeout(ms);
  const D = 864e5;
  // A plan of my own: pull and push, one exercise done with the left leg first
  await page.evaluate(D => {
    const e = (name, sets = 3, o = {}) => ({ name, sets, repTarget: '8–12 reps', weightTarget: 'Moderate', rest: 90, ...o });
    setActivePlan(normalizePlan({ planName: 'T', days: [
      { day: 'Day 1', title: 'Back & Biceps', exercises: [e('T-Bar Row'), e('Close-Grip Lat Pulldown'), e('Incline DB Curls (45°)'), e('Reverse Pec Deck'), e('Barbell Reverse Curls', 2)] },
      { day: 'Day 2', title: 'Chest & Legs', exercises: [e('Barbell Bench Press'), e('Standing DB Lateral Raises'), e('Single-Leg Leg Extension', 3, { sides: 'L' }), e('Leg Press', 2)] }] }));
    const s = (ago, day, exs) => ({ id: Date.now() - ago * D, dateStr: localDateStr(new Date(Date.now() - ago * D)), day, title: day, durationSec: 3000, exercises: exs.map(([name, w, r]) => ({ name, day, sets: [1, 2, 3].map(k => ({ set: k, weight: w, reps: r })) })) });
    saveHistory([s(3, 'Day 2', [['Barbell Bench Press', 60, 8], ['Standing DB Lateral Raises', 8, 12], ['Leg Press', 100, 10]]), s(5, 'Day 1', [['T-Bar Row', 40, 10], ['Close-Grip Lat Pulldown', 50, 10], ['Incline DB Curls (45°)', 12.5, 10]])]);
  }, D);
  await page.reload(); await pause();
  const gymBefore = await page.evaluate(() => JSON.stringify([strengthRefs().P, strengthRefs().C, programData]));

  // 1. Two taps: the button, then the day already swapped
  await page.click('.home-btn'); await pause(450);
  ok(/Back & Biceps at home/.test(await text('#home-title')) && await page.locator('.home-swaps button').count() === 5, '1 today\'s day, every exercise swapped');
  ok(/~45%/.test(await text('.home-guess')), `1 bodyweight on a back day: about 45% (${await text('.home-guess b')})`);
  await page.locator('.home-seg button').nth(1).click(); await pause(450);
  await page.fill('#dialog-input', 'abc'); await page.click('#dialog-confirm-btn'); await pause(400);
  ok(/between 0.5 and 60/.test(await text('#toast')), '1 not a weight: says so');
  await page.locator('.home-seg button').nth(1).click(); await pause(450);
  await page.fill('#dialog-input', '7, 10'); await page.click('#dialog-confirm-btn'); await pause(500);
  await page.locator('#dialog-choices button').first().click(); await pause(500);
  ok(/7 · 10 kg/.test(await text('.home-seg')) && /~70%/.test(await text('.home-guess')), `1 "7, 10" saved once; dumbbells: about 70% (${await text('.home-guess b')})`);
  ok(/Backpack Rowfor T-Bar RowPart/.test((await text('.home-swaps')).replace(/ (?=for|Part)/g, '')) && /Incline Dumbbell Curl/.test(await text('.home-swaps')) && await sideScroll(page) === 0, '1 the swaps, and it fits');
  ok(await page.evaluate(() => { const n = homeNames(programData[0].exercises, 'body'); return new Set(n).size === 5; }), '1 never the same exercise twice');
  // Change one: remembered
  await page.locator('.home-swaps button').nth(2).click(); await pause(450);
  await page.locator('#dialog-choices button', { hasText: 'Concentration Curl' }).click(); await pause(500);
  ok(/Concentration Curl/.test(await text('.home-swaps')), '1 a swap you don\'t like is one tap to change');

  // 2. Train it: names without "(home)", your dumbbells on − / +, the plan untouched
  await page.locator('#home-body .btn-primary').click(); await pause();
  ok(/At home/.test(await text('.home-banner')) && await page.locator('.ex-card').count() === 5 && !/\(home\)/.test(await page.evaluate(() => document.getElementById('workout-content').innerText)), '2 the home day is open');
  ok(await page.inputValue('#active_d0_e0_s1_w') === '' && await page.getAttribute('#active_d0_e0_s1_w', 'placeholder') === '10', '2 the bag starts at 10 kg');
  const log = async (e, s, w, r) => { await page.evaluate(e => focusExercise(e), e); await pause(150); if (w !== null) await page.evaluate(([e, s, w]) => { const i = document.getElementById(`active_d0_e${e}_s${s}_w`); i.value = w; saveVal(i.id, String(w)); }, [e, s, w]); await page.evaluate(([e, s, r]) => { const i = document.getElementById(`active_d0_e${e}_s${s}_r`); i.value = r; saveVal(i.id, String(r)); }, [e, s, r]); await page.locator(`#block_d0_e${e}_s${s} .check-btn`).click(); await pause(350); if (await page.isVisible('#dialog-confirm-btn')) { await page.locator('#dialog-choices button:visible, #dialog-confirm-btn:visible').first().click(); await pause(350); } };
  await page.evaluate(() => { focusExercise(2); }); await pause(200);
  ok(await page.evaluate(() => { const w = document.getElementById('active_d0_e2_s1_w'); w.value = '7'; stepSet(w.id, 1); const a = w.value; stepSet(w.id, -1); return `${a}|${w.value}`; }) === '10|7', '2 + goes from 7 to 10, the next one you own, and back');
  await page.evaluate(() => { const set = (e, n, w, r, felt) => { for (let s = 1; s <= n; s++) { localStorage.setItem(setKey(0, e, s, 'w'), String(w)); localStorage.setItem(setKey(0, e, s, 'r'), String(r)); localStorage.setItem(setKey(0, e, s, 'done'), 'true'); } if (felt) localStorage.setItem(`active_d0_e${e}_effort`, String(felt)); }; touchDraft(); set(0, 3, 10, 12, 9); set(1, 3, 10, 15, 9); set(2, 2, 10, 14, 9); set(3, 3, 7, 20, 10); set(4, 1, 7, 18, 9); renderWorkout(); });
  await pause(200);
  ok(!(await page.$('.home-banner .btn')), '2 with sets in, no way to turn them into gym sets by accident');
  await page.evaluate(() => finishAndSaveWorkout({ effort: 7 })); await pause();
  const s = await page.evaluate(() => getHistory()[0]);
  ok(s.day === 'Day 1' && s.home['Day 1'].eq === 'db' && s.exercises.every(e => e.home && / \(home\)$/.test(e.name)) && s.exercises[0].for === 'T-Bar Row', '2 saved as Day 1, done at home');

  // 3. The share, honest and rounded
  ok(/~60%/.test(await text('#summary-home')) && /12 of 14 sets/.test(await text('#summary-home')) && /would have been 0/.test(await text('#summary-home')) && /estimate/.test(await text('#summary-home')), `3 12 of 14 hard sets: ${await text('#summary-home .home-pct')}`);
  ok(!/only|missed|lost/i.test(await text('#summary-home')) && !/volume/.test(await text('#summary-compare')), '3 no scolding, no "−80% volume" against the gym day');
  const share = (fn) => page.evaluate(fn);
  ok(await share(() => { const h = getHistory()[0]; const c = x => Math.round(homeShare(x).share * 100); const easy = JSON.parse(JSON.stringify(h)); easy.exercises.forEach(e => { e.effort = 6; }); const heavy = JSON.parse(JSON.stringify(h)); heavy.exercises[0].sets.forEach(x => { x.weight = 16; }); return c(easy) < c(h) * 0.65 && c(heavy) > c(h) + 8; }), '3 easy sets count much less; a 16 kg bag counts in full');
  ok(await share(() => { const h = JSON.parse(JSON.stringify(getHistory()[0])); h.exercises.forEach(e => { e.effort = 10; e.fit = 'good'; e.sets = [...e.sets, ...e.sets, ...e.sets]; }); return homeShare(h).share; }) <= 0.9001, '3 never above 90%: the gym stays the 100% day');
  await page.evaluate(() => closeSummary()); await pause(500);

  // 4. It counts, and the gym stays clean
  ok(await page.evaluate(() => daysDoneThisWeek().has('Day 1') && upNextDayIdx() === 1 && weekCount(startOfWeek(new Date()).getTime()).n === 1), '4 counts as that day and for the week; the next day is up');
  ok(await page.evaluate(() => JSON.stringify([strengthRefs().P, strengthRefs().C, programData])) === gymBefore, '4 estimates from the gym and the plan are unchanged');
  ok(await page.evaluate(() => { const ex = programData[0].exercises[2]; const l = getLastPerformance(ex.name, getHistory()); return l.sets[0].weight; }) === 12.5, '4 the gym curl still remembers 12.5 kg');
  ok(await page.evaluate(() => Math.round(weeklySetsByMuscle(getHistory(), Date.now()).Back * 2)) === 12, '4 its sets count per muscle');
  await page.evaluate(() => { switchView('history'); openSessionModal(getHistory()[0].id); }); await pause(500);
  ok(/~60%/.test(await text('#modal-body')) && /At home/.test(await text('#history-list-container')), '4 the saved workout says so too');
  await page.evaluate(() => { closeModal(); switchView('workout'); }); await pause(500);

  // 5. Next time: one more rep, then the next dumbbell, then a harder version. One leg at a time stays
  const next = await page.evaluate(() => { const ex = homeExercise('Dumbbell Curl', 'db'); const g = (n, set) => homeSuggest(n, { all: [set], ...set }); return [g(ex, { weight: 7, reps: 12 }), g(ex, { weight: 7, reps: 25 }), g(ex, { weight: 10, reps: 25 }), g(homeExercise('Push-ups', 'body'), { weight: 0, reps: 25 })]; });
  ok(next[0].w === 7 && next[0].r === 13 && next[1].w === 10 && next[2].harder && /Decline/.test(next[3].why), `5 progress: ${next.map(n => `${n.w}×${n.r}`).join(', ')}, then ${next[3].why}`);
  await page.click('.home-btn'); await pause(450);
  await page.locator('#home-body .btn-primary').click(); await pause();
  ok(await page.evaluate(() => { const ex = getAllExercisesForDay(1)[2]; return ex.sides === 'L' && ex.sets === 6 && homeBase(ex.name) === 'Bag Leg Extension'; }), '5 the leg that goes first in the plan goes first at home');
  ok(await page.evaluate(() => { const bad = /pistol|sissy|jump|nordic|bench dips/i; return !Object.values(HOME_SWAPS).some(o => [...o.body, ...o.db].some(n => bad.test(n))) && Object.values(HOME_SWAPS).every(o => [...o.body, ...o.db].every(n => LIBRARY.has(n.replace('~', '')) && HOME_EX[n.replace('~', '')])); }), '5 no jumps, pistols or Nordics; every swap is a known exercise');
  await page.evaluate(() => { openExerciseMenu(0); }); await pause(400);
  await page.locator('#dialog-choices button', { hasText: 'Change exercise' }).click(); await pause(500);
  await page.locator('#dialog-choices button', { hasText: 'Knee Push-ups' }).click(); await pause(500);
  ok(/Knee Push-ups/.test(await text('#ex-card-0')), '5 changed while training');
  await page.evaluate(() => { discardWorkout(); }); await pause();
  ok(await page.evaluate(() => !homeOn(1) && !Object.keys(localStorage).some(k => /_home$/.test(k) && /^active/.test(k))), '5 cancelled: nothing left behind');
  await page.locator('.hero-start').click(); await pause();
  ok(await page.evaluate(() => getAllExercisesForDay(1)[0].name) === 'Barbell Bench Press' && !(await page.$('.home-banner')), '5 Start workout is the gym version again');
  await page.evaluate(() => { discardWorkout(); }); await pause();

  // 6. A body part
  await page.click('.home-btn'); await pause(400);
  await page.locator('.home-links button').first().click(); await pause(300);
  await page.locator('.home-parts button', { hasText: 'Chest' }).click(); await page.locator('.home-parts button', { hasText: 'Triceps' }).click();
  ok(await sideScroll(page) === 0 && /Start chest, triceps/.test(await text('#home-body .btn-primary')), '6 chest and triceps picked');
  await page.locator('#home-body .btn-primary').click(); await pause();
  ok(await page.locator('.ex-card').count() === 4 && await page.evaluate(() => getAllExercisesForDay(programData.length).every(e => e.home)), '6 a free workout, filled in');
  await page.evaluate(() => { const c = programData.length; touchDraft(); for (const s of [1, 2, 3]) { localStorage.setItem(setKey(c, 0, s, 'r'), '20'); localStorage.setItem(setKey(c, 0, s, 'done'), 'true'); } finishAndSaveWorkout({ effort: 7 }); }); await pause();
  ok(/3 sets done at home|sets done at home/.test(await text('#summary-home')), '6 its summary, without a made-up percentage');
  await page.evaluate(() => closeSummary()); await pause(500);

  // 7. Away: every Start is at home; back again
  await page.click('.home-btn'); await pause(400);
  await page.locator('.home-links button').nth(1).click(); await pause(300);
  await page.fill('#home-away', '2026-12-30'); await page.locator('#home-body .btn-primary').click(); await pause();
  ok(/Start at home/.test(await text('.hero-start')) && /Away until Dec 30/.test(await text('.home-btn')) && !/Bench Press/.test(await text('.home-names')), '7 away: the card shows the home version');
  await page.clock.setSystemTime(new Date('2026-12-31T09:00:00')); await page.evaluate(() => updateStats());
  ok(/Start workout/.test(await text('.hero-start')), '7 the day after: the gym again, by itself');

  // 8. Back after weeks of only home training: gym weights a little lighter, though you never stopped
  const back = await page.evaluate(D => {
    const h = getHistory().filter(x => !x.home);
    const at = n => Date.now() - n * D;
    const homeS = n => ({ id: at(n), dateStr: localDateStr(new Date(at(n))), day: 'Day 2', title: 'x', home: {}, exercises: [{ name: 'Push-ups (home)', home: true, for: 'Barbell Bench Press', day: 'Day 2', sets: [{ set: 1, weight: 0, reps: 20 }] }] });
    saveHistory([homeS(2), homeS(5), homeS(8), homeS(12), homeS(15), ...h]);
    const ex = programData[1].exercises[0]; const last = getLastPerformance(ex.name, getHistory());
    return { ...backFactor(last), sug: suggestFor(ex, last, 0, 1, 1) };
  }, D);
  ok(back.f === 0.9 && back.gym && back.sug.w < 60 && back.sug.w >= 52.5 && /away from the gym/.test(back.sug.why), `8 bench 60 → ${back.sug.w} kg (${back.sug.why})`);

  // 9. Backup, and sets left overnight stay home sets
  ok(await page.evaluate(() => { const j = buildBackupJson(); const was = JSON.stringify(getHome().db); localStorage.removeItem('recomp_home'); restoreBackupText(j); return JSON.stringify(getHome().db) === was; }), '9 the dumbbells are in the backup');
  await page.evaluate(() => { startHome(0, 'db'); touchDraft(); localStorage.setItem(setKey(0, 0, 1, 'r'), '12'); localStorage.setItem(setKey(0, 0, 1, 'done'), 'true'); });
  await page.clock.setSystemTime(new Date('2027-01-01T10:00:00'));
  ok(await page.evaluate(() => getAllExercisesForDay(0)[0].home === true), '9 unsaved home sets are still home sets the next morning');
  await page.evaluate(() => { clearDayDraft(0); saveClock(null); localStorage.setItem(homeKey(0), JSON.stringify({ at: Date.now() - 13 * 36e5, eq: 'db', ex: [] })); touchDraft(); localStorage.setItem(setKey(0, 0, 1, 'r'), '9'); });
  ok(await page.evaluate(() => getAllExercisesForDay(0)[0].name) === 'T-Bar Row', '9 and an old home choice never turns new gym sets into home ones');
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})();
