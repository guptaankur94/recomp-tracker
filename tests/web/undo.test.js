// Taking things back: ↶ and redo for sets, food, weight and saved workouts, cancelling a workout, and correcting a
// saved one. Everything is done with real taps, because that's what the recorder listens to.
const { serve, counter, openApp, launch, seedHistory, sideScroll } = require('./helpers');

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('undo');
  const { page } = await openApp(browser, server.url, { time: '2026-12-16T18:00:00', profile: { name: 'Test', sex: 'male', age: '30', heightCm: '180', weightKg: '80' } });
  await seedHistory(page, [{ daysAgo: 7, day: 0, sets: { 0: [[50, 8, 120], [50, 8, 120], [50, 8, 120]] } }]);
  const text = s => page.locator(s).first().textContent();
  const get = k => page.evaluate(k => localStorage.getItem(k), k);
  const pause = (ms = 650) => page.waitForTimeout(ms); // a step closes half a second after the tap
  const undo = async () => { await page.locator('.undo-btn:visible').first().click(); await page.waitForTimeout(250); };
  const steps = () => page.evaluate(() => { closeUndoStep(); return undoList().done.map(s => s.label); });
  const setK = (s, f) => `active_d0_e0_s${s}_${f}`;

  // 1. Started by mistake
  ok(await page.locator('.undo-btn:visible').isDisabled(), '1 nothing done yet: ↶ is there, but dim');
  await page.evaluate(() => { selectDay(0); window.scrollTo(0, 0); });
  await page.click('.hero-start'); await pause();
  ok(/Cancel/.test(await text('.live-row')) && !/Finish/.test(await text('.live-row')), '1 a workout with nothing in it: Cancel, not Finish');
  await page.click('.live-cancel'); await pause();
  ok(await page.evaluate(() => !workoutClock()) && await page.isVisible('.hero-start') && !(await page.isVisible('#dialog-sheet.open')), '1 cancelled at once, back on Home');
  await undo();
  ok(await page.evaluate(() => !!workoutClock()), '1 and that can be undone too');

  // 2. A set ticked by mistake
  await page.locator('#block_d0_e0_s1 .check-btn').scrollIntoViewIfNeeded();
  await page.click('#block_d0_e0_s1 [aria-label="More weight"]'); await pause(100);
  const typed = await page.inputValue(`#${setK(1, 'w')}`);
  await page.click('#block_d0_e0_s1 .check-btn'); await pause();
  ok(await get(setK(1, 'done')) === 'true' && await page.evaluate(() => !!restTimer), '2 set 1 ticked, rest running');
  ok(/set 1 logged/.test((await steps()).pop()), `2 it has a name: ${(await steps()).pop()}`);
  await undo();
  ok(await get(setK(1, 'done')) !== 'true' && await page.inputValue(`#${setK(1, 'w')}`) === typed && await page.evaluate(() => !restTimer && document.getElementById('rest-pill').hidden), `2 undone: unticked, the weight you typed (${typed}) kept, the rest gone`);
  ok(await get(setK(1, 'restOver')) === null, '2 no trace of that rest');
  await page.click('#toast-action'); await pause();
  ok(await get(setK(1, 'done')) === 'true', '2 Redo in the message brings it back');
  // A rest that runs out by itself is not a step, and doesn't block going back
  const n = (await steps()).length;
  await page.click('#block_d0_e0_s2 .check-btn'); await pause();
  await page.clock.runFor(400000); await pause(200);
  ok((await steps()).length === n + 1 && await get(setK(2, 'restOver')) === 'true', '2 a rest running out by itself is not something you did');
  await undo();
  ok(await get(setK(2, 'done')) !== 'true' && await get(setK(2, 'restOver')) === null && await get(setK(1, 'done')) === 'true', '2 only the last set goes');

  // 3. Food: the message's own Undo and ↶ agree
  await page.evaluate(() => { switchView('history'); }); await pause(300);
  await page.evaluate(() => { openFoodSheet(); }); await pause(400);
  await page.locator('#food-sheet .food-tile').first().click(); await pause();
  const label = (await steps()).pop();
  ok(/added/.test(label), `3 named as in the message: ${label}`);
  const items = () => page.evaluate(() => foodDay(localDateStr(new Date())).items.length);
  await page.click('#toast-action'); await pause();
  ok(await items() === 0 && !(await steps()).includes(label) && await page.evaluate(() => undoList().undone.length) === 1, '3 the message\'s Undo takes that step back, it isn\'t a new one');
  await page.evaluate(() => closeSheet('food-sheet')); await pause(400);
  await page.evaluate(() => { switchView('settings'); openUndoSheet(); }); await pause(400);
  ok(/Undone/.test(await text('.undo-row.gone')), '3 it waits under Recent changes');
  await page.click('.undo-row.gone'); await pause();
  ok(await items() === 1, '3 redo from the list');

  // 4. Going further back, and forward again
  const before = (await steps()).length;
  await page.locator('.undo-row.done').nth(1).click(); await pause(400);
  ok(/Undo 2 changes/.test(await text('#dialog-title')), '4 an older one says how many go with it');
  await page.click('#dialog-confirm-btn'); await pause();
  ok((await steps()).length === before - 2 && await items() === 0 && await get(setK(1, 'done')) !== 'true', '4 both gone, food and set');
  await page.locator('.undo-row.gone').first().click(); await pause();
  ok((await steps()).length === before && await items() === 1 && await get(setK(1, 'done')) === 'true', '4 and both back');
  await page.evaluate(() => closeSheet('undo-sheet')); await pause(400);

  // 5. It survives closing the app; after 10 minutes it asks first; data changed elsewhere is never damaged
  await page.reload(); await pause(700);
  ok(await page.locator('.undo-btn:visible').first().isEnabled(), '5 still there after closing the app');
  await page.clock.setSystemTime(new Date('2026-12-16T18:40:00'));
  await undo(); await pause(300);
  ok(/Undo this/.test(await text('#dialog-title')) && await items() === 1, '5 an old one asks first');
  await page.click('#dialog-cancel-btn'); await pause();
  await page.evaluate(() => { const f = getFood(); f.days['2026-12-01'] = { items: [{ id: 'whey', q: 1, p: 25, k: 120, f: 2, c: 3 }] }; saveFood(f); });
  await undo(); await pause(300); await page.click('#dialog-confirm-btn'); await pause();
  ok(await items() === 1 && await page.evaluate(() => !!getFood().days['2026-12-01']) && /can't be undone/.test(await text('#toast')), '5 the food changed some other way since: left alone, and it says so');

  // 6. Throwing a workout away, and getting it back
  await page.evaluate(() => { switchView('workout'); }); await pause(400);
  await page.evaluate(() => { selectDay(0); if (!workoutClock()) startWorkout(); }); await pause(200);
  await page.locator('#block_d0_e0_s2 .check-btn').scrollIntoViewIfNeeded(); await page.click('#block_d0_e0_s2 .check-btn'); await pause();
  await page.click('.live-finish'); await pause(400);
  await page.locator('#finish-sheet button', { hasText: 'Throw this workout away' }).click(); await pause(400);
  ok(/2 sets won't be saved/.test(await text('#dialog-message')), '6 with sets in it, it asks');
  await page.click('#dialog-confirm-btn'); await pause();
  ok(await page.evaluate(() => !workoutClock() && !dayHasDraft(0) && getHistory().length === 1), '6 gone, nothing saved');
  await page.click('#toast-action'); await pause();
  ok(await get(setK(2, 'done')) === 'true' && await page.evaluate(() => !!workoutClock()), '6 Undo brings back every set and the clock');
  // Finished too early
  await page.click('.live-finish'); await pause(400); await page.click('#finish-sheet .finish-btn'); await pause(900);
  ok(await page.evaluate(() => getHistory().length) === 2 && (await steps()).pop() === 'Workout saved', '6 finished');
  await page.evaluate(() => closeSummary()); await pause(500);
  await undo();
  ok(await page.evaluate(() => getHistory().length === 1 && !!workoutClock()) && await get(setK(1, 'done')) === 'true', '6 finished too early: ↶ and you\'re training again');

  // 7. Correcting a saved workout
  await page.evaluate(() => { [1, 2, 3].forEach(s => clearDayDraft(0)); saveClock(null); localStorage.removeItem('recomp_undo'); });
  const names = await page.evaluate(() => {
    const at = d => new Date(2026, 11, d, 18).getTime();
    const [a, b] = programData[0].exercises.map(e => e.name);
    const s = (d, sets, extra = {}) => ({ id: at(d), dateStr: `2026-12-${String(d).padStart(2, '0')}`, day: 'Day 1', title: programData[0].title, durationSec: 3600, exercises: [{ name: a, day: 'Day 1', sets: sets.map(([weight, reps, pr], i) => ({ set: i + 1, weight, reps, restSec: 120, ...(pr ? { pr } : {}) })) }], ...extra });
    // On the 9th a slip: 82.5 for 52.5. The 12th was a real record that got no badge because of it; the 2nd has an old one
    saveHistory([s(12, [[55, 8], [55, 8]]), s(9, [[82.5, 8, 'weight'], [52.5, 8]]), s(4, [[50, 8, 'rest'], [50, 8]]), s(2, [[50, 7], [50, 7]])]);
    return [a, b];
  });
  const sess = d => page.evaluate(d => getHistory().find(s => s.dateStr === `2026-12-${d}`), d);
  await page.evaluate(() => { switchView('history'); openSessionModal(getHistory()[1].id); }); await pause(500);
  await page.click('#modal-edit-btn'); await pause(450);
  ok(await page.locator('#edit-body .edit-set').count() === 2 && await sideScroll(page) === 0, '7 every set can be corrected');
  await page.fill('#ed_0_0_weight', '52,5');
  await page.locator('#edit-foot .btn-ghost').click(); await pause(450);
  ok((await sess('09')).exercises[0].sets[0].weight === 82.5 && /Corrections dropped/.test(await text('#toast')), '7 Cancel changes nothing');
  await page.click('#toast-action'); await pause(450);
  ok(await page.inputValue('#ed_0_0_weight') === '52.5', '7 "Bring back" for a slip');
  await page.fill('#ed_0_1_reps', '0'); await page.click('#edit-foot .btn-primary'); await pause(200);
  ok(/how many reps/.test(await text('#toast')) && (await sess('09')).exercises[0].sets[0].weight === 82.5, '7 an impossible value is refused, nothing half-saved');
  await page.fill('#ed_0_1_reps', '9');
  await page.locator('.edit-ex .free-more').click(); await pause(150);
  await page.click('#edit-foot .btn-primary'); await pause();
  let s9 = await sess('09');
  ok(s9.exercises[0].sets.map(x => `${x.set}:${x.weight}×${x.reps}`).join() === '1:52.5×8,2:52.5×9,3:52.5×9' && !('at' in s9.exercises[0].sets[0]) && !('was' in s9.exercises[0]), '7 saved: weight, reps and a forgotten set');
  ok(s9.exercises[0].sets[0].pr === 'weight' && s9.exercises[0].sets[1].pr === 'reps' && (await sess('12')).exercises[0].sets[0].pr === 'weight', '7 records follow: the real one on the 12th gets its badge');
  ok((await sess('04')).exercises[0].sets[0].pr === 'rest', '7 older badges the correction has nothing to do with stay');
  ok(/52.5 kg × 8/.test(await text('#modal-body')), '7 the open workout shows it');
  await page.evaluate(() => closeModal()); await pause(400);
  await undo();
  s9 = await sess('09');
  ok(s9.exercises[0].sets[0].weight === 82.5 && s9.exercises[0].sets.length === 2 && !(await sess('12')).exercises[0].sets[0].pr, '7 one ↶ takes the whole correction back');

  // 8. The date, the length, another exercise, removing
  await page.evaluate(() => { openSessionModal(getHistory()[1].id); }); await pause(400); await page.click('#modal-edit-btn'); await pause(450);
  await page.fill('#edit-date', '2026-12-12'); await page.locator('#edit-date').dispatchEvent('change');
  await page.click('#edit-foot .btn-primary'); await pause(200);
  ok(/already a workout/.test(await text('#toast')), '8 not onto a day that has one');
  await page.fill('#edit-date', '2026-12-10'); await page.locator('#edit-date').dispatchEvent('change'); await page.fill('#edit-min', '45');
  await page.click('.edit-ex-head .icon-btn'); await pause(400);
  await page.locator('#dialog-choices .choice', { hasText: 'another exercise' }).click(); await pause(500);
  await page.fill('#add-ex-search', names[1]); await pause(200);
  await page.locator('#add-ex-list .choice:not(.add-new)').first().click(); await pause(450);
  await page.click('#edit-foot .btn-primary'); await pause();
  const s10 = await sess('10');
  ok(s10 && !(await sess('09')) && s10.durationSec === 2700 && s10.exercises[0].name === names[1] && new Date(s10.id).getDate() === 10 && await page.evaluate(() => getHistory().map(s => s.dateStr.slice(8)).join()) === '12,10,04,02', '8 moved to the 10th, 45 min, the right exercise, in order');
  await page.evaluate(() => { closeModal(); openSessionEdit(getHistory()[1].id); }); await pause(700);
  await page.locator('#edit-body [aria-label^="Remove set 1"]').click(); await pause(120); await page.locator('#edit-body [aria-label^="Remove set 1"]').click(); await pause(120);
  await page.click('#edit-foot .btn-primary'); await pause(200);
  ok(/Use Delete/.test(await text('#toast')) && !!(await sess('10')), '8 an empty workout isn\'t saved by accident');
  await page.evaluate(() => closeSheet('edit-sheet')); await pause(400);

  await page.evaluate(() => openSessionModal(getHistory()[0].id)); await pause(400);
  const was = await get('recomp_history');
  await page.tap('#modal-edit-btn'); await pause(450); await page.click('#edit-foot .btn-primary'); await pause();
  ok(await get('recomp_history') === was && !(await page.isVisible('#edit-sheet.open')), '8 Edit works by touch too; saving without a change changes nothing');
  await page.evaluate(() => closeModal()); await pause(400);

  // 8b. Put back by hand is a change of its own: Undo then takes back just that
  await page.evaluate(() => { localStorage.removeItem('recomp_undo'); openFoodSheet(); addFood('whey', 1); }); await pause();
  await page.locator('#food-day [aria-label^="More Whey"]').click(); await pause();
  await page.locator('#food-day [aria-label^="Less Whey"]').click(); await pause();
  ok((await steps()).length === 2, '8b more, then less: two changes');
  await page.evaluate(() => closeSheet('food-sheet')); await pause(400);
  await undo();
  ok(await page.evaluate(() => foodDay(localDateStr(new Date())).items.find(i => i.id === 'whey').q) === 1.5, '8b ↶ takes back only the last one');

  // 9. Your data comes first
  const size = await page.evaluate(() => { const big = 'x'.repeat(3000); for (let i = 0; i < 80; i++) { const u = undoList(); u.done.push({ t: 1, label: 'x', c: { recomp_notes: [big, big + i] } }); saveUndo(u); } return [undoList().done.length, localStorage.getItem('recomp_undo').length]; });
  ok(size[0] <= 40 && size[1] <= 400000, `9 the list stays small (${size[0]} steps, ${Math.round(size[1] / 1000)} kB)`);
  ok(await page.evaluate(() => !/recomp_undo|"undo"/.test(buildBackupJson())), '9 and out of the backup');
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})();
