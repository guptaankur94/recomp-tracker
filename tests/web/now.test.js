// Knowing which exercise you're logging: it's shown as "Logging now" (accent), the others greyed; ticking on a
// different one asks first (back to it, or switch); when every set there is ticked, it offers to mark it done
const { serve, counter, openApp, logSet, launch } = require('./helpers');

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('now');
  const { page } = await openApp(browser, server.url, { time: '2026-12-01T18:00:00' });
  await page.evaluate(() => { selectDay(0); startWorkout(); });
  await page.waitForTimeout(300);
  const names = await page.evaluate(() => getAllExercisesForDay(0).map(e => e.name));
  // Type and tick like a person would (no "it's fine to switch" flag), without waiting on a question
  const tick = (i, s, w = 20, r = 10) => page.evaluate(({ i, s, w, r }) => {
    if (!document.getElementById(setKey(0, i, s, 'r'))) focusExercise(i);
    const wi = document.getElementById(setKey(0, i, s, 'w'));
    const ri = document.getElementById(setKey(0, i, s, 'r'));
    wi.value = String(w); saveVal(wi.id, wi.value); ri.value = String(r); saveVal(ri.id, ri.value);
    completeSet(i, s);
  }, { i, s, w, r });
  const isDone = (i, s) => page.evaluate(({ i, s }) => localStorage.getItem(setKey(0, i, s, 'done')) === 'true', { i, s });
  const cls = i => page.evaluate(i => document.getElementById(`ex-card-${i}`).className, i);
  const dialog = () => page.evaluate(() => document.getElementById('dialog-sheet').classList.contains('open') ? document.getElementById('dialog-sheet').textContent.replace(/\s+/g, ' ') : '');

  // 1. Nothing logged yet: no question, nothing marked
  await tick(0, 1, 50, 8); await page.waitForTimeout(400);
  ok(await isDone(0, 1) && !(await dialog()), '1 the first set of the day logs straight away');
  ok(/st-now/.test(await cls(0)) && await page.evaluate(() => document.getElementById('workout-content').classList.contains('has-now')), `1 ${names[0]} is "now" (accent edge); the others greyed`);

  // 2. Opened another exercise to look: the one you're on stays marked, "Logging now"
  await page.evaluate(() => focusExercise(1)); await page.waitForTimeout(400);
  ok(/preview/.test(await cls(0)) && /st-now/.test(await cls(0)) && /Logging now/.test(await page.textContent('#ex-card-0')), '2 folded to a preview, it still says "Logging now"');
  const greyed = await page.evaluate(() => getComputedStyle(document.querySelector('#ex-card-2 .ex-name')).color !== getComputedStyle(document.querySelector('#ex-card-0 .ex-name')).color);
  ok(greyed, '2 the other previews are greyed next to it');

  // 3. A set ticked on the other one: asks first; "Back to" leaves it unlogged and opens the one you're on
  await tick(1, 1); await page.waitForTimeout(400);
  const q = await dialog();
  ok(new RegExp(`Switch from ${names[0]}`).test(q) && /1 of \d sets/.test(q) && !(await isDone(1, 1)), `3 asks "Switch from ${names[0]}?" and logs nothing yet`);
  await page.click(`#dialog-sheet >> text=Back to ${names[0]}`); await page.waitForTimeout(400);
  ok(!(await isDone(1, 1)) && !/preview/.test(await cls(0)), `3 "Back to ${names[0]}": nothing logged, ${names[0]} open again`);

  // 4. A real switch: logged, and the new one is now; the first is left in progress (yellow)
  await tick(1, 1); await page.waitForTimeout(400);
  await page.click(`#dialog-sheet >> text=Yes, log on ${names[1]}`); await page.waitForTimeout(400);
  ok(await isDone(1, 1) && /st-now/.test(await cls(1)) && /st-progress/.test(await cls(0)) && !/st-now/.test(await cls(0)), `4 switched: ${names[1]} is now, ${names[0]} in progress (yellow)`);

  // 5. Warm-ups ask the same way
  await page.evaluate(() => { focusExercise(0); toggleWarmup(0, 0); }); await page.waitForTimeout(400);
  ok(new RegExp(`Switch from ${names[1]}`).test(await dialog()) && await page.evaluate(() => localStorage.getItem(warmupKey(0, 0, 0)) !== 'true'), '5 ticking a warm-up elsewhere asks too');
  await page.click('#dialog-cancel-btn'); await page.waitForTimeout(300);

  // 6. Every set ticked but not called done: offers to mark it done
  const n1 = await page.evaluate(() => getSetCount(0, 1, getAllExercisesForDay(0)[1].sets));
  for (let s = 2; s <= n1; s++) await logSet(page, 1, s, 20, 10);
  await tick(0, 2, 50, 8); await page.waitForTimeout(400);
  ok(new RegExp(`Finished ${names[1]}\\?`).test(await dialog()) && /Mark .* done, log here/.test(await dialog()), `6 all of ${names[1]} ticked: "Finished ${names[1]}?" with "Mark it done, log here"`);
  await page.click('#dialog-sheet >> text=/Mark .* done, log here/'); await page.waitForTimeout(500);
  ok(await isDone(0, 2) && await page.evaluate(() => isClosed(0, 1)) && /collapsed/.test(await cls(1)), `6 ${names[1]} marked done (the green Done row), the set logged on ${names[0]}`);
  ok(/st-now/.test(await cls(0)), `6 ${names[0]} is now again`);

  // 7. A superset partner is the same exercise: no question going back and forth
  await page.evaluate(() => toggleSuperset(3)); await page.waitForTimeout(300);
  await logSet(page, 3, 1, 20, 10);
  await tick(4, 1); await page.waitForTimeout(400);
  ok(!(await dialog()) && await isDone(4, 1), '7 superset: its partner logs without asking');
  ok(/st-now/.test(await cls(3)) || /st-now/.test(await cls(4)), '7 the pair is "now" together');

  // 8. Called done: nothing is "now"
  await page.evaluate(() => { localStorage.setItem('active_d0_e3_tickAt', '0'); localStorage.setItem('active_d0_e4_tickAt', '0'); localStorage.setItem('active_d0_e0_tickAt', String(Date.now())); });
  const n0 = await page.evaluate(() => getSetCount(0, 0, getAllExercisesForDay(0)[0].sets));
  for (let s = 3; s <= n0; s++) await logSet(page, 0, s, 50, 8);
  await page.evaluate(() => { askCompleteExercise(0); confirmCompleteExercise(); rateExercise(8); }); await page.waitForTimeout(1300);
  ok(await page.evaluate(() => loggingNow() === null && !document.getElementById('workout-content').classList.contains('has-now')), '8 marked done: nothing is "now", nothing greyed');

  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})();
