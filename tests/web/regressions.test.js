// Bugs found in use, so they stay fixed
const { serve, counter, openApp, seedHistory, logSet, launch, completeExercise } = require('./helpers');
const { showDoneSets } = require('./helpers');

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('regressions');
  const { page } = await openApp(browser, server.url);
  await seedHistory(page, [{ daysAgo: 7, day: 0, sets: { 0: [[50, 8], [50, 8], [50, 8]] } }]);
  await page.evaluate(() => { selectDay(0); startWorkout(); });
  await page.waitForTimeout(300);

  // Finish an exercise, open its Done row again, tap + Add Set: it must stay open, on the new set, without moving
  const n = await page.evaluate(() => getSetCount(0, 0, getAllExercisesForDay(0)[0].sets));
  for (let s = 1; s <= n; s++) await logSet(page, 0, s, 50, 8);
  await completeExercise(page, 0);
  await page.waitForTimeout(1500);
  ok(await page.evaluate(() => document.getElementById('ex-card-0').classList.contains('collapsed')), 'finished exercise folds to its Done row');
  // You've moved on: you tapped the third exercise's preview to open it
  await page.tap('#ex-card-2'); await page.waitForTimeout(400);
  await showDoneSets(page, 0);
  ok(await page.evaluate(() => !document.getElementById('ex-card-0').classList.contains('collapsed')), 'tapping the Done row opens it');
  await page.evaluate(() => document.querySelector('#ex-card-0 .add-set-btn').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  const before = await page.evaluate(() => document.querySelector('#ex-card-0 .add-set-btn').getBoundingClientRect().top);
  await page.tap('#ex-card-0 .add-set-btn'); await page.waitForTimeout(500);
  const st = await page.evaluate(n => {
    const card = document.getElementById('ex-card-0');
    const newSet = document.getElementById(`block_d0_e0_s${n + 1}`);
    return { open: !card.classList.contains('preview') && !card.classList.contains('collapsed'), hasNew: !!newSet, newTop: newSet ? newSet.getBoundingClientRect().top : null, others: [...document.querySelectorAll('#workout-content .ex-card')].filter(c => !c.classList.contains('preview') && !c.classList.contains('collapsed')).map(c => c.id) };
  }, n);
  ok(st.open && st.hasNew, `+ Add Set keeps the exercise open with set ${n + 1} ready (open: ${st.others.join(', ')})`);
  const after = await page.evaluate(() => document.querySelector('#ex-card-0 .add-set-btn').getBoundingClientRect().top);
  const panel = await page.evaluate(() => clearArea().top);
  ok(st.newTop !== null && st.newTop < after && st.newTop >= panel - 1 && after < 844, `the new set opens in full above the button (${Math.round(st.newTop)} to ${Math.round(after)}, panel ends ${Math.round(panel)})`);
  // Adding another now puts a one-line set above the button, which stays under your finger
  await page.tap('#ex-card-0 .add-set-btn'); await page.waitForTimeout(500);
  const again = await page.evaluate(() => document.querySelector('#ex-card-0 .add-set-btn').getBoundingClientRect().top);
  await page.tap('#ex-card-0 .add-set-btn'); await page.waitForTimeout(500);
  const third = await page.evaluate(() => document.querySelector('#ex-card-0 .add-set-btn').getBoundingClientRect().top);
  ok(Math.abs(third - again) < 2, `+ Add Set stays under your finger (${Math.round(again)} → ${Math.round(third)})`);
  await page.evaluate(n => { removeSet(0, n + 3); removeSet(0, n + 2); }, n); await page.waitForTimeout(300);
  await logSet(page, 0, n + 1, 50, 8);
  ok(await page.isVisible('#complete-0'), 'after the extra set: "Exercise complete" again');
  await completeExercise(page, 0);
  await page.waitForTimeout(1500);
  ok(await page.evaluate(() => document.getElementById('ex-card-0').classList.contains('collapsed')), 'confirming folds it again');

  // Same again with no other exercise picked: still open, still under your finger
  await showDoneSets(page, 0);
  await page.evaluate(() => document.querySelector('#ex-card-0 .add-set-btn').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  const b2 = await page.evaluate(() => document.querySelector('#ex-card-0 .add-set-btn').getBoundingClientRect().top);
  await page.tap('#ex-card-0 .add-set-btn'); await page.waitForTimeout(500);
  const a2 = await page.evaluate(() => ({ top: document.querySelector('#ex-card-0 .add-set-btn').getBoundingClientRect().top, open: !document.getElementById('ex-card-0').classList.contains('preview') && !document.getElementById('ex-card-0').classList.contains('collapsed') }));
  const set2 = await page.evaluate(n => document.getElementById(`block_d0_e0_s${n + 2}`).getBoundingClientRect().top - clearArea().top, n);
  ok(a2.open && set2 >= -1 && a2.top < 844, `second time: open, the new set in full view (button ${Math.round(b2)} → ${Math.round(a2.top)})`);

  // Drop sets: a finished exercise shown again offers them too, and asks to reopen first…
  await logSet(page, 0, n + 2, 50, 8);
  await completeExercise(page, 0);
  await page.waitForTimeout(1200);
  await page.tap('#ex-card-2'); await page.waitForTimeout(400);
  await showDoneSets(page, 0);
  ok(await page.evaluate(() => !!document.querySelector('#ex-card-0 .link-drop')), 'finished exercise shown: "Drop set" still under its sets');
  await page.evaluate(() => { addDrop(0, 2); }); await page.waitForTimeout(400);
  ok(/reopens it/.test(await page.textContent('#dialog-sheet')) && !(await page.evaluate(() => document.getElementById('drop-sheet').classList.contains('open'))), 'tapping it asks to reopen the exercise first');
  await page.click('#dialog-cancel-btn'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => isClosed(0, 0)), 'cancel: it stays done');
  await page.evaluate(() => { addDrop(0, 2); }); await page.waitForTimeout(400);
  await page.click('#dialog-confirm-btn'); await page.waitForTimeout(400);
  ok(await page.evaluate(() => !isClosed(0, 0) && document.getElementById('drop-sheet').classList.contains('open') && /Set 2/.test(document.getElementById('drop-title').textContent)), '"Reopen and add drop": reopened, drop sheet for set 2');
  await page.evaluate(() => closeSheet('drop-sheet')); await page.waitForTimeout(300);
  await page.evaluate(() => collapseExercise(0)); await page.waitForTimeout(300);
  // …but the last set and an added set each take one straight after they're ticked (the old "never offered" bug)
  await page.evaluate(() => { focusExercise(1); }); await page.waitForTimeout(400);
  const n1 = await page.evaluate(() => getSetCount(0, 1, getAllExercisesForDay(0)[1].sets));
  for (let s = 1; s <= n1; s++) await logSet(page, 1, s, 20, 12);
  const dropOn = s => page.evaluate(s => { const row = document.getElementById(`block_d0_e1_s${s}`); const link = row && row.closest('.set-swipe').nextElementSibling; return !!link && !!link.querySelector('.link-drop'); }, s);
  ok(await dropOn(n1), `the last set (${n1}) offers "Drop set" once it's ticked`);
  await page.tap('#add-set-1'); await page.waitForTimeout(400);
  await logSet(page, 1, n1 + 1, 20, 12);
  ok(await dropOn(n1 + 1) && await dropOn(n1), `the added set (${n1 + 1}) offers it after its tick, and set ${n1} still does`);

  // Nothing on the card vanishes when the last set is ticked: the warm-up row and the goal stay (they used to go)
  const kept = await page.evaluate(() => { const c = document.getElementById('ex-card-1'); return { wu: !!c.querySelector('.wu-line, .wu-panel'), goal: !!c.querySelector('.goal-panel, .goal-empty') }; });
  ok(kept.wu && kept.goal, `all sets ticked: warm-up row ${kept.wu ? 'kept' : 'GONE'}, goal ${kept.goal ? 'kept' : 'GONE'}`);
  await page.evaluate(() => { const b = document.querySelector('#ex-card-1 .wu-line'); window.__wu = b && b.className; if (b) b.click(); }); await page.waitForTimeout(300);
  ok(await page.evaluate(() => /wu-add-line/.test(window.__wu) ? document.getElementById('warmup-sheet').classList.contains('open') : !!document.querySelector('#ex-card-1 .wu-panel .wu-head-btn')), 'and the warm-up still opens to edit');

  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})();
