// Supplements: one tap, the flower, the calendar's second face, the list, honest counts, undo and backup
const { serve, counter, openApp, launch, sideScroll, seedHistory } = require('./helpers');

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('supps');
  const { page } = await openApp(browser, server.url, { time: '2026-12-16T18:00:00', profile: { name: 'Test' } });
  const text = async s => (await page.locator(s).first().textContent()).replace(/\s+/g, ' ');
  const pause = (ms = 700) => page.waitForTimeout(ms);
  const day = d => page.evaluate(d => { const x = suppDay(d); return { logged: x.logged, n: x.taken.length, of: x.of.length, all: x.all }; }, d);
  await seedHistory(page, [{ daysAgo: 2, day: 0, sets: { 0: [[50, 8], [50, 8]] } }]);
  await page.reload(); await pause();
  const chip = name => page.locator('#supp-card .supp-chips button', { hasText: name });

  // 1. The Workout tab
  ok(await page.locator('#supp-card .supp-chips button').count() === 6 && !(await day('2026-12-16')).logged, '1 five to start with, nothing ticked for you');
  await page.click('#supp-card .supp-all'); await pause();
  ok((await day('2026-12-16')).all && /All taken/.test(await text('#supp-card')) && await page.locator('#supp-card .fl-petal.on').count() === 5 && await page.locator('#supp-card .fl-tick').count() === 1, '1 one tap: five petals and a tick');
  await chip('Zinc').click(); await pause();
  ok((await day('2026-12-16')).n === 4 && await page.locator('#supp-card .fl-tick').count() === 0, '1 one taken off');
  await page.click('#toast-action'); await pause();
  ok((await day('2026-12-16')).all, '1 and undone');
  await page.evaluate(() => { localStorage.removeItem('recomp_supps'); updateStats(); });
  await chip('Creatine').click(); await pause(); await chip('Creatine').click(); await pause();
  ok(!(await day('2026-12-16')).logged, '1 a slip taken back leaves the day blank, not "none"');

  // 2. The calendar: 3 full days, 1 with some, 1 none, 1 blank, today some
  await page.evaluate(() => { const s = getSupps(); const of = s.list.map(x => x.id); const e = t => ({ t, of }); s.days = { '2026-12-09': e(of), '2026-12-10': e(of), '2026-12-11': e(['s1', 's2']), '2026-12-12': e([]), '2026-12-14': e(of), '2026-12-16': e(['s1']) }; saveSupps(s); updateStats(); });
  ok(/Yesterday is blank/.test(await text('#supp-card')), '2 yesterday can be filled in');
  await page.evaluate(() => switchView('history')); await pause();
  ok(await page.isVisible('#month-score') && await page.locator('#calendar-grid .fl').count() === 0, '2 History opens on training');
  await page.locator('.cal-mode button').nth(1).click(); await pause(400);
  ok(await page.isHidden('#month-score') && await page.locator('#calendar-grid .fl-tick').count() === 3 && await page.locator('#calendar-grid .fl-petal.on').count() === 18, '2 three full flowers, the others in part');
  ok(await page.locator('#calendar-grid button.cal-date:not(.other) .fl-dot').count() === 10, '2 not logged is a dot; "none" is a flower with empty petals');
  const weeks = await page.evaluate(() => [...document.querySelectorAll('#calendar-grid .cal-week')].map(w => w.textContent));
  ok(weeks.join() === '2/7,1/7', `2 full days a week, only where something was logged (${weeks})`);
  ok(/Creatine5 of 8 days · 2 not logged/.test((await text('.supp-row')).replace(/\s*Creatine\s*/, 'Creatine')), `2 counted from the first day, blanks named (${await text('.supp-row')})`);
  ok(await sideScroll(page) === 0 && !/streak|missed|fail/i.test(await text('#cal-legend')), '2 it fits, and never scolds');
  await page.locator('.supp-row').nth(1).click(); await pause(300);
  ok(/Only Fish oil/.test(await text('#cal-legend')) && await page.locator('#calendar-grid .fl-petal.on').count() === 4, '2 one supplement on its own: four days');
  await page.locator('.supp-only button').click(); await pause(300);
  await page.locator('#calendar-grid button.cal-date:not(.other)').nth(14).click(); await pause(450);
  ok(/Dec 15/.test(await text('#supp-title')) && /Not logged/.test(await text('#supp-body')), '2 a day opens');
  await page.click('#supp-body .supp-all'); await pause();
  ok((await day('2026-12-15')).all && await page.locator('#calendar-grid .fl-tick').count() === 4, '2 filled in later, the calendar follows');
  await page.locator('#supp-body button', { hasText: 'Took none' }).click(); await pause();
  ok((await day('2026-12-15')).logged && (await day('2026-12-15')).n === 0, '2 "none" is an answer too');
  await page.evaluate(() => closeSheet('supp-sheet')); await pause(400);

  // 3. The list
  await page.evaluate(() => switchView('workout')); await pause(500);
  await page.click('.supp-edit'); await pause(450);
  ok(/25 mg in the EU/.test(await text('#supp-body')) && /Any time of day/.test(await text('#supp-body')), '3 zinc overlap and a useful line, said here only');
  await page.locator('#supp-body button', { hasText: 'Add a supplement' }).click(); await pause(200);
  await page.fill('#supp-name', 'zinc'); await page.locator('#supp-body .btn-primary').click(); await pause(200);
  ok(/on your list already/.test(await text('#supp-body')), '3 the same twice is refused');
  await page.fill('#supp-name', '<b>Collagen</b>'); await page.fill('#supp-dose', '10 g'); await page.locator('#supp-body .btn-primary').click(); await pause();
  ok(await page.evaluate(() => { const x = getSupps().list[5]; return x.name === '<b>Collagen</b>' && x.c === 6 && !document.querySelector('#supp-body b b'); }), '3 a sixth, with its own colour, shown as typed');
  ok((await day('2026-12-14')).all && (await day('2026-12-14')).of === 5, '3 old full days stay full');
  await page.evaluate(() => closeSheet('supp-sheet')); await pause(400);
  await page.click('#supp-card .supp-all'); await pause();
  ok((await day('2026-12-16')).of === 6 && (await day('2026-12-16')).all, '3 today has six');
  await page.click('.supp-edit'); await pause(450);
  await page.locator('.supp-item-main').nth(3).click(); await pause(200);
  await page.locator('#supp-body button', { hasText: 'Pause it' }).click(); await pause();
  ok(await page.evaluate(() => suppActive(getSupps()).length === 5 && !suppActive(getSupps()).some(x => x.name === 'Zinc')), '3 paused: off the buttons');
  await page.locator('.supp-item-main').nth(1).click(); await pause(200);
  await page.locator('#supp-body button', { hasText: 'Remove' }).click(); await pause();
  ok((await day('2026-12-14')).n === 5 && !/Fish oil/.test(await text('.supp-list')), '3 removed: past days keep it');
  await page.click('#toast-action'); await pause();
  ok(/Fish oil/.test(await text('.supp-list')), '3 and it can come back');
  await page.evaluate(() => closeSheet('supp-sheet')); await pause(400);

  // 4. A day's sheet, backup, off
  await page.evaluate(() => openDay('2026-12-11')); await pause(400);
  ok(/Creatine, Fish oil/.test(await text('#day-body')), '4 in the day beside food and sleep');
  await page.evaluate(() => closeSheet('day-sheet')); await pause(400);
  ok(await page.evaluate(() => { const j = buildBackupJson(); const was = localStorage.getItem('recomp_supps'); localStorage.removeItem('recomp_supps'); restoreBackupText(j); return JSON.stringify(getSupps().days) === JSON.stringify(JSON.parse(was).days) && getSupps().list.length === JSON.parse(was).list.length; }), '4 in the backup');
  await page.click('.supp-edit'); await pause(450);
  await page.locator('#supp-body button', { hasText: 'Turn supplements off' }).click(); await pause();
  ok(await page.isHidden('#supp-card'), '4 off: gone from the Workout tab');
  await page.evaluate(() => switchView('history')); await pause(400);
  ok(!(await page.$('.cal-mode')) && await page.isVisible('#month-score'), '4 and from History');
  await page.evaluate(() => switchView('settings')); await pause(400);
  await page.locator('#view-settings button', { hasText: 'Supplements' }).click(); await pause();
  ok(await page.evaluate(() => !getSupps().hide && Object.keys(getSupps().days).length === 7), '4 Settings turns it on again, nothing lost');
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})();
