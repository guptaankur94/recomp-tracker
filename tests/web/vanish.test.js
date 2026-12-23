// Nothing vanishes while you log: at each step of an exercise, every control that leaves the card is one that is
// replaced on purpose (fields → a ticked row that taps to edit, a live rest → the rest taken that taps to edit,
// + Add Set → "+ 1 more set", the complete panel → the Done row's menu). Anything else going is the "drop set
// vanished" bug again. Prints what went at each step.
const { serve, counter, openApp, seedHistory, logSet, launch, completeExercise, showDoneSets } = require('./helpers');

const REPLACED = [/^INPUT\|Set # (weight|reps)/, /^check-btn\|Complete set/, /^set-hint\|/, /^rs-(val|btn)\|/,
  /^btn\|\+ Add Set/,
  // The set you're on has big − / + controls; ticked, they become its row. The next set's line becomes the big controls
  /^step-btn\|(Less|More) (weight|reps)/, /^join-item\|Set # (weight|reps)/, /^btn\|Complete set/, /^set-block\|Set #/, /^btn\|\+ # more set/, /^ex-complete-btn\|/,
  // A ticked warm-up folds into its "Warm-up done" line (tap to open it again)
  /^wu-panel\|/, /^wu-head-btn\|/, /^INPUT\|Warm-up #/, /^wu-chk\|/];

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('vanish');
  const { page } = await openApp(browser, server.url, { time: '2026-12-01T18:00:00' });
  await seedHistory(page, [{ daysAgo: 7, day: 0, sets: { 0: [[50, 8], [50, 8], [50, 8]] } }]);
  await page.evaluate(() => { selectDay(0); startWorkout(); });
  await page.waitForTimeout(300);
  const snap = () => page.evaluate(() => {
    const c = document.getElementById('ex-card-0');
    const norm = t => t.replace(/\d+:\d\d|\d+(\.\d+)?/g, '#').replace(/\s+/g, ' ').trim().slice(0, 60);
    const out = new Set();
    c.querySelectorAll('button, input, [role=button], .goal-panel, .wu-line, .wu-panel, .set-hint, .chip').forEach(el => {
      if (!el.getBoundingClientRect().height) return;
      out.add(`${el.className.split(' ')[0] || el.tagName}|${norm(el.getAttribute('aria-label') || el.textContent || el.placeholder || '')}`);
    });
    return [...out];
  });
  let prev = await snap();
  const step = async (name, fn) => {
    await fn(); await page.waitForTimeout(400);
    const now = await snap();
    const gone = prev.filter(x => !now.includes(x));
    const wrong = gone.filter(g => !REPLACED.some(re => re.test(g)));
    ok(!wrong.length, `${name}: nothing vanished${gone.length ? ` (replaced: ${gone.length})` : ''}${wrong.length ? ` · GONE: ${wrong.join(' ; ')}` : ''}`);
    prev = now;
  };
  await step('warm-ups ticked', () => page.evaluate(() => { toggleWarmup(0, 0); toggleWarmup(0, 1); }));
  await step('set 1 ticked', () => logSet(page, 0, 1, 50, 8));
  await step('rest 1 over', () => page.clock.runFor(200000));
  await step('set 2 ticked', () => logSet(page, 0, 2, 50, 8));
  await step('last set ticked', () => logSet(page, 0, 3, 50, 8));
  await step('rest 3 over', () => page.clock.runFor(200000));
  await step('marked done, sets shown', async () => { await completeExercise(page, 0); await page.waitForTimeout(1300); await showDoneSets(page, 0); });
  // The replacements are really there
  ok(await page.evaluate(() => document.querySelectorAll('#ex-card-0 .link-drop').length === 3 && document.querySelectorAll('#ex-card-0 .rest-taken').length >= 2), 'done and shown: "Drop set" and the rest taken (tap to edit) on every set');

  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})();
