// Sleep: one tap on Home, the moon in the calendar, the month, a day in words, the watch's text, undo, check-in, backup
const { serve, counter, openApp, launch, sideScroll, seedHistory } = require('./helpers');

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('sleep');
  const { ctx, page } = await openApp(browser, server.url, { time: '2026-12-16T07:30:00', profile: { name: 'Test', sex: 'male', age: '30', heightCm: '180', weightKg: '80', proteinG: 160 } });
  const text = async s => (await page.locator(s).first().textContent()).replace(/\s+/g, ' ');
  const nights = () => page.evaluate(() => getSleep().nights);
  const pause = (ms = 700) => page.waitForTimeout(ms);
  await seedHistory(page, [{ daysAgo: 2, day: 0, sets: { 0: [[50, 8], [50, 8]] } }]);
  await page.reload(); await pause();

  // 1. Home: one tap, undone, changed
  ok(await page.locator('.sleep-picks button').count() === 5 && /Apple Watch/.test(await text('#sleep-card')), '1 Home asks, five choices');
  await page.locator('#sleep-card .sleep-picks button').nth(2).click(); await pause();
  ok((await nights())['2026-12-16'].m === 360 && /Slept 6 h/.test(await text('#sleep-card')) && await page.locator('.week-day.today .moon.short').count() === 1, '1 one tap: logged, the card becomes one line, the week shows a thin moon');
  await page.click('#undo-btn, [aria-label^="Undo"]'); await pause();
  ok(!(await nights())['2026-12-16'] && await page.isVisible('.sleep-picks'), '1 ↶ takes it back, and Home asks again');
  await page.locator('#sleep-card .sleep-picks button').nth(3).click(); await pause();
  await page.click('#sleep-card'); await pause(450);
  await page.click('[aria-label="15 minutes more"]'); await pause();
  ok((await nights())['2026-12-16'].m === 435 && /7 h 15 min/.test(await text('.sleep-val')), '1 fine-tuned by 15 minutes');
  ok(await sideScroll(page) === 0, '1 it fits');
  await page.evaluate(() => closeSheet('sleep-sheet')); await pause(400);

  // 2. What the shortcut copies. One night: 23:30–06:40 with 20 minutes awake, over midnight
  const parse = (t, now) => page.evaluate(([t, now]) => parseSleep(t, now ? new Date(now).getTime() : Date.now()), [t, now]);
  const iso = 'In Bed\n2026-12-14T23:10:00\n2026-12-15T06:50:00\nCore\n2026-12-14T23:30:00\n2026-12-15T02:00:00\nAwake\n2026-12-15T02:00:00\n2026-12-15T02:20:00\nDeep\n2026-12-15T02:20:00\n2026-12-15T04:00:00\nREM\n2026-12-15T04:00:00\n2026-12-15T06:40:00';
  const is = (r, date, m) => Object.keys(r.nights).length === 1 && r.nights[date] === m;
  ok(is(await parse(iso), '2026-12-15', 410), '2 only sleep counts, not time in bed or awake; it belongs to the day you wake up');
  const en = 'Core\n14 Dec 2026 at 11:30\u202fPM\n15 Dec 2026 at 2:00\u202fAM\nREM\n15 Dec 2026 at 2:20\u202fAM\n15 Dec 2026 at 6:40\u202fAM';
  ok(is(await parse(en), '2026-12-15', 410), '2 "14 Dec 2026 at 11:30 PM"');
  ok(is(await parse(en.replace(/(\d+) Dec 2026/g, 'Dec $1, 2026')), '2026-12-15', 410), '2 "Dec 14, 2026 at 11:30 PM"');
  ok(is(await parse('Core | 14/12/2026, 23:30 | 15/12/2026, 06:40'), '2026-12-15', 430) && is(await parse('Core, 12/14/26, 11:30 PM, 12/15/26, 6:40 AM'), '2026-12-15', 430), '2 numbers only, day or month first, on one line');
  ok(is(await parse('Core 03/12/2026 23:30 04/12/2026 06:30\nCore 04/12/2026 23:30 05/12/2026 06:30'.split('\n')[0]), '2026-12-04', 420), '2 3/12 in December is 3 December');
  ok(is(await parse(`${iso}\nAsleep\n2026-12-14T23:30:00\n2026-12-15T06:00:00`), '2026-12-15', 410 + 20), '2 two sources over each other count once');
  const none = await Promise.all(['hello', 'In Bed\n2026-12-14T23:10:00\n2026-12-15T06:50:00', 'Core\n2026-12-15T02:00:00\n2026-12-15T02:20:00', 'Core\n2026-12-17T23:00:00\n2026-12-18T06:00:00', ''].map(t => parse(t)));
  ok(none.every(r => !Object.keys(r.nights).length), '2 no sleep, only in bed, a scrap of 20 minutes, the future: nothing');

  // 3. The watch, end to end: set-up, clipboard, what you typed stays, undo
  const night = (d, h, m = 0) => { const p = n => String(n).padStart(2, '0'); return `Core\n2026-12-${p(d - 1)}T23:00:00\n2026-12-${p(d)}T${p(h)}:${p(m)}:00`; };
  const copied = [night(3, 5), night(10, 6), night(11, 4, 30), night(12, 7), night(13, 6, 30), night(14, 5), night(15, 7), night(16, 5)].join('\n');
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('#sleep-card'); await pause(450);
  await page.click('.sleep-setup'); await pause(500);
  ok(await page.getAttribute('#watch-body .ws-steps a', 'href') === 'shortcuts://create-shortcut' && await page.locator('.ws-step').count() === 6, '3 set-up: opens a new shortcut, six steps');
  await page.evaluate(t => navigator.clipboard.writeText(t), 'shopping list');
  await page.locator('#watch-body .ws-steps button', { hasText: 'Paste' }).click(); await pause();
  ok(/Nothing from Health in what was copied/.test(await text('#toast')) && await page.isVisible('#watch-body'), '3 something else on the clipboard: says so, changes nothing');
  await page.evaluate(t => navigator.clipboard.writeText(t), copied);
  await page.locator('#watch-body .ws-steps button', { hasText: 'Paste' }).click(); await pause();
  let n = await nights();
  ok(n['2026-12-14'].m === 360 && n['2026-12-11'].m === 330 && !n['2026-12-14'].hand, '3 the nights are in');
  ok(!n['2026-12-03'], '3 the oldest night, maybe cut off at the edge, is left out');
  ok(n['2026-12-16'].m === 435 && n['2026-12-16'].w === 360 && /Kept 1 you typed/.test(await text('#toast')), '3 the night you typed stays yours, with the watch\'s beside it');
  await page.click('#toast-action'); await pause();
  ok(Object.keys(await nights()).length === 1, '3 one Undo takes the whole paste back');
  await page.evaluate(t => { importHealth(t); }, copied); await pause();
  await page.evaluate(() => closeSheet('watch-sheet')); await pause(400);
  await page.locator('.sleep-use').click(); await pause();
  n = await nights();
  ok(n['2026-12-16'].m === 360 && !n['2026-12-16'].hand, '3 or use the watch\'s');
  ok(await page.getAttribute('.sleep-watch a', 'href') === 'shortcuts://run-shortcut?name=Recomp%20Health', '3 from then on: Get from Watch, Paste');
  await page.evaluate(t => importHealth(t), copied); await pause(300);
  ok(/Nothing new/.test(await text('#toast')), '3 the same again changes nothing');
  await page.evaluate(() => closeSheet('watch-sheet')); await pause(400);
  await page.evaluate(() => closeSheet('sleep-sheet')); await pause(400);

  // (the two buttons side by side, level)
  await page.evaluate(() => openSleep('2026-12-16')); await pause(450);
  ok(await page.evaluate(() => { const [a, b] = [...document.querySelectorAll('#sleep-body .sleep-watch .btn')].map(x => x.getBoundingClientRect()); return a.top === b.top && a.height === b.height; }), '3 both buttons level');
  await page.evaluate(() => closeSheet('sleep-sheet')); await pause(400);

  // 4. The month and a day
  await page.evaluate(() => { saveFood({ days: { '2026-12-14': { items: [{ id: 'chicken', q: 520, p: 31, k: 165, f: 3.6, c: 0, g: 1 }], done: 'all' } }, own: [] }); switchView('history'); }); await pause();
  const s = await page.evaluate(() => monthScore(2026, 11));
  ok(s.nights === 7 && s.rested === 4 && /3 under 7 h/.test(await text('#month-score')) && /7 nights/.test(await text('#month-score')), `4 the month: ${s.rested} of ${s.nights} nights enough, in words`);
  ok(await page.locator('#calendar-grid .moon').count() === 7 && await page.locator('#calendar-grid .moon.short').count() === 3, '4 a moon only on logged nights, yellow when short');
  ok(await page.evaluate(() => [...document.querySelectorAll('.score')].every(c => [...c.querySelectorAll('b, span, .score-head')].every(x => x.getBoundingClientRect().right <= c.getBoundingClientRect().right))) && await sideScroll(page) === 0, '4 three tiles fit');
  await page.click('#calendar-grid button.cal-date:not(.other) >> nth=13'); await pause(450);
  ok(/slept 6 h\. The building happens at night/.test(await text('.day-verdict')) && /slept 6 h/.test(await page.getAttribute('#calendar-grid button.cal-date:not(.other) >> nth=13', 'aria-label')), '4 the day in words, and for VoiceOver');
  await page.click('[aria-label="Day before"]'); await page.click('[aria-label="Day before"]'); await page.click('[aria-label="Day before"]'); await page.click('[aria-label="Day before"]'); await page.click('[aria-label="Day before"]'); await pause(200);
  await page.click('#day-body [aria-label^="Sleep"]'); await pause(450);
  await page.click('#sleep-body .sleep-picks button >> nth=4'); await pause();
  ok((await nights())['2026-12-09'].m === 480 && /Slept 8 h/.test(await text('#day-body')) && await page.locator('#calendar-grid .moon').count() === 8, '4 a missed night added later: the day and the month follow');
  ok(!/streak|score|fail/i.test(await text('#day-body')), '4 no scores, no streaks');
  await page.evaluate(() => { closeSheet('sleep-sheet'); closeSheet('day-sheet'); }); await pause(400);

  // 5. The check-in knows, and you can still say otherwise
  const lately = await page.evaluate(() => sleepLately());
  await page.evaluate(() => { switchView('workout'); openCheckin(); }); await pause(500);
  ok(lately.n === 8 && await page.locator('#checkin-body [aria-labelledby="sleep-label"] [aria-pressed="true"]').textContent() === ['Well', 'So-so', 'Badly'][lately.state] && /a night, 8 nights/.test(await text('#sleep-label')), '5 answered from your nights');
  await page.click('#checkin-body [aria-labelledby="sleep-label"] button >> nth=0'); await pause(200);
  ok(await page.getAttribute('#checkin-body [aria-labelledby="sleep-label"] button >> nth=0', 'aria-pressed') === 'true', '5 yours to change');
  await page.evaluate(() => { closeSheet('checkin-sheet'); const s = getSleep(); Object.values(s.nights).forEach(x => { x.m = 320; }); saveSleep(s); });
  ok(/averaged 5 h 20 min over 8 nights/.test(await page.evaluate(() => checkinAdvice({ ...checkinFacts(), joint: null, lifts: { down: 0, state: 'good' } }, 2).why)), '5 short nights: the reason is your own number');

  // 6. Backup, off, and the small hours
  const back = await page.evaluate(() => { const j = buildBackupJson(); const was = localStorage.getItem('recomp_sleep'); localStorage.removeItem('recomp_sleep'); restoreBackupText(j); return was === localStorage.getItem('recomp_sleep'); });
  ok(back, '6 in the backup');
  await page.evaluate(() => { closeSheet('checkin-sheet'); toggleReminder('sleep'); updateStats(); });
  ok(await page.isHidden('#sleep-card'), '6 switched off: Home never asks');
  await page.evaluate(() => { toggleReminder('sleep'); localStorage.removeItem('recomp_sleep'); updateStats(); });
  ok(await page.isVisible('#sleep-card'), '6 on again');
  await page.clock.setSystemTime(new Date('2026-12-17T01:00:00')); await page.evaluate(() => updateStats());
  ok(await page.isHidden('#sleep-card'), '6 at one in the morning it doesn\'t ask about a night that isn\'t over');
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})();
