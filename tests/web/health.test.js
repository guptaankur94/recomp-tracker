// Apple Health through one shortcut: steps, active calories and weight beside sleep, in the formats a phone writes
const { serve, counter, openApp, launch, sideScroll, seedHistory } = require('./helpers');

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('health');
  const { ctx, page } = await openApp(browser, server.url, { time: '2026-12-16T09:30:00', profile: { name: 'Test', sex: 'male', age: '30', heightCm: '180', weightKg: '80' } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const text = async s => (await page.locator(s).first().textContent()).replace(/\s+/g, ' ');
  const pause = (ms = 700) => page.waitForTimeout(ms);
  const parse = t => page.evaluate(t => parseHealth(t), t);
  await seedHistory(page, [{ daysAgo: 2, day: 0, sets: { 0: [[50, 8], [50, 8]] } }]);
  await page.evaluate(() => localStorage.setItem('recomp_bodyweight', JSON.stringify([{ dateStr: '2026-12-10', kg: 80 }, { dateStr: '2026-12-14', kg: 80.2 }])));
  await page.reload(); await pause();

  // 1. One line per reading, as asked for in the description
  const p2 = n => String(n).padStart(2, '0');
  const all = [
    ...Array.from({ length: 13 }, (_, i) => `Sleep; Core; ${i + 3} Dec 2026 at 11:30\u202fPM; ${i + 4} Dec 2026 at 6:45\u202fAM`),
    ...Array.from({ length: 14 }, (_, i) => `Steps; ${(6000 + i * 100).toLocaleString('en-US')} count; ${i + 3} Dec 2026 at 12:00\u202fAM`),
    ...Array.from({ length: 14 }, (_, i) => `Active calories; ${400 + i}.37 kcal; ${i + 3} Dec 2026 at 12:00\u202fAM`),
    'Weight; 79.6; kg; 12 Dec 2026 at 7:05\u202fAM', 'Weight; 81.3; kg; 12 Dec 2026 at 9:00\u202fPM', 'Weight; 79.0; kg; 14 Dec 2026 at 7:00\u202fAM', 'Weight; 24.5; kg; 15 Dec 2026 at 7:00\u202fAM'
  ].join('\n');
  let r = await parse(all);
  ok(Object.keys(r.nights).length === 13 && r.nights['2026-12-16'] === 435, `1 sleep still reads (${r.nights['2026-12-16']})`);
  ok(r.days['2026-12-05'].s === 6200 && r.days['2026-12-05'].k === 402, `1 "6,200 count" and "402.37 kcal" (${JSON.stringify(r.days['2026-12-05'])})`);
  ok(r.weights['2026-12-12'] === 79.6, '1 two weighings: the morning one');
  // 2. Other ways a phone, or the AI, may write it
  r = await parse('Steps:\n8.123, 2026-12-15\n950, 2026-12-14\n\nActive Energy:\n1,234 kcal, 2026-12-15T00:00:00\n2140 kJ, 2026-12-14T00:00:00\n\nWeight:\n176.4 lb, 2026-12-13T07:00:00');
  ok(r.days['2026-12-15'].s === 8123 && r.days['2026-12-14'].s === 950 && r.days['2026-12-15'].k === 1234 && r.days['2026-12-14'].k === 511 && r.weights['2026-12-13'] === 80, `2 headings, 8.123, 1,234, kJ and pounds (${JSON.stringify([r.days, r.weights])})`);
  r = await parse('Steps; 7012.0000001; 12/11/2026, 12:00 AM\nSteps; 6500; 12/14/2026, 12:00 AM\nWeight; 176; 12/14/2026, 7:00 AM');
  ok(r.days['2026-12-11'] && r.days['2026-12-11'].s === 7012 && r.days['2026-12-14'].s === 6500 && r.weights['2026-12-14'] === 79.8, `2 month first, long decimals, pounds without a unit (${JSON.stringify([r.days, r.weights])})`);
  r = await parse('Steps; 9000; 20 Dec 2026 at 12:00 AM\nSteps; ; 15 Dec 2026 at 12:00 AM\nMy steps to success');
  ok(!Object.keys(r.days).length, '2 the future, an empty value and other text: nothing');

  // 3. Settings leads there; the description can be copied; paste brings everything, one Undo takes it back
  await page.evaluate(() => switchView('settings')); await pause(400);
  await page.locator('#view-settings button', { hasText: 'Apple Health and Watch' }).click(); await pause(500);
  await page.locator('button', { hasText: 'Copy the description' }).click(); await pause(300);
  const said = await page.evaluate(() => navigator.clipboard.readText());
  ok(/named "Recomp Health"/.test(said) && ['Sleep', 'Steps', 'Active Energy', 'Weight', 'clipboard', 'Do not use an AI model'].every(w => said.includes(w)), '3 the description is on the clipboard');
  for (const d of await page.locator('.ws-hand summary').all()) { await d.click(); await pause(100); }
  ok(await sideScroll(page) === 0, '3 the set-up fits, by hand too');
  await page.evaluate(t => navigator.clipboard.writeText(t), all);
  await page.locator('.ws-steps button', { hasText: 'Paste' }).click(); await pause();
  const state = () => page.evaluate(() => ({ n: Object.keys(getSleep().nights).length, d: getActivity().days, bw: getBodyweight() }));
  let s = await state();
  ok(s.n === 13 && s.d['2026-12-15'].s === 7200 && !s.d['2026-12-03'], '3 nights and days in; the oldest, maybe half a day, left out');
  ok(s.bw.length === 3 && s.bw.find(e => e.dateStr === '2026-12-12').kg === 79.6 && s.bw.find(e => e.dateStr === '2026-12-14').kg === 80.2, '3 weights fill empty days, yours stay, 24.5 kg is left out');
  ok(/13 nights, 13 days of steps, 1 weight.*Last night: 7 h 15 min.*Left out 1 odd weight/.test(await text('#toast')), `3 and it says so (${await text('#toast')})`);
  // Did it work? The answer stays on screen: every kind, its latest day, two weeks of dots
  ok(await page.isVisible('#watch-sheet .sheet') && /Updated just now/.test(await text('.hs-head')) && /Everything you use is coming in/.test(await text('.hs-head')), '3 after a paste: updated just now');
  ok(/Last night: 7 h 15 min/.test(await text('#hs-z')) && /Yesterday: 7,200 steps/.test(await text('#hs-s')) && /Yesterday: about 412 kcal/.test(await text('#hs-k')) && /80\.2 kg/.test(await text('#hs-w')), '3 each kind with its latest whole day');
  ok(await page.locator('#hs-s .hs-dots i.on').count() === 13 && await page.locator('#hs-w .hs-dots i.on').count() === 3 && await sideScroll(page) === 0, '3 the days that are in, as dots');
  await page.click('#toast-action'); await pause();
  ok(!(await page.$('.hs-head')) && await page.evaluate(() => !getHealthSync()), '3 undone: the status goes too');
  s = await state();
  ok(!s.n && !Object.keys(s.d).length && s.bw.length === 2, '3 one Undo takes all of it back');
  await page.evaluate(t => importHealth(t), all); await pause(300);
  await page.evaluate(t => importHealth(t), all.replace('Steps; 7,300 count', 'Steps; 7,900 count')); await pause(300);
  s = await state();
  ok(s.d['2026-12-16'].s === 7900 && /1 day of steps/.test(await text('#toast')), '3 again later: today\'s steps grow, nothing doubles');
  // Something missing is said, with the way to fix it; nothing new still counts as updated
  await page.clock.setSystemTime(new Date('2026-12-16T11:30:00'));
  await page.evaluate(t => importHealth(t), all.split('\n').filter(l => !/^Steps|^Weight/.test(l)).join('\n')); await pause(300);
  ok(/Nothing new/.test(await text('#toast')) && /Updated just now/.test(await text('.hs-head')) && /Steps didn't come in/.test(await text('.hs-head')) && /Nothing came in/.test(await text('#hs-s')) && /log it here/.test(await text('#hs-w')) && /Privacy & Security/.test(await text('#watch-body')), '3 steps blocked: said in words, with where to allow them; no weight is fine');
  await page.evaluate(t => importHealth(t), all); await pause(300);
  await page.evaluate(() => { closeSheet('watch-sheet'); switchView('settings'); }); await pause(500);
  ok(/Apple Health and Watch\s*Updated just now/.test(await text('#view-settings')), '3 Settings says when');
  const dueAt = d => page.evaluate(d => { const h = getHealthSync(); localStorage.setItem('recomp_health_sync', JSON.stringify({ ...h, at: Date.now() - d * 864e5 })); const l = dueLogs().some(x => /from Health/.test(x.title)); localStorage.setItem('recomp_health_sync', JSON.stringify(h)); return l; }, d);
  ok(!(await dueAt(6)) && await dueAt(10), '3 after ten days the Workout tab reminds you, before a gap opens');

  // 4. Where it shows
  await page.evaluate(() => switchView('progress')); await pause(600);
  ok(await page.isVisible('#activity-card') && /Steps, 7-day/.test(await text('#activity-card')) && /\+600/.test(await text('#activity-card')) && await page.locator('#activity-card .food-col').count() === 14, `4 Progress: steps, against the week before (${await text('#activity-card .stat-tiles')})`);
  ok(await sideScroll(page) === 0, '4 it fits');
  await page.locator('#activity-card .food-col').nth(12).click(); await pause(450);
  ok(/7,200 steps · about 412 active kcal/.test(await text('.day-moved')), '4 and in the day');
  await page.evaluate(() => openDay('2026-11-20')); await pause(200);
  ok(!(await page.$('.day-moved')), '4 no steps that day: no empty box');
  await page.evaluate(() => closeSheet('day-sheet')); await pause(300);
  const facts = await page.evaluate(() => ({ f: checkinFacts().steps, t: foodTargets().kcal, v: checkinVerdict(checkinFacts()).key }));
  ok(facts.f && /a day/.test(facts.f.value) && facts.f.state === 'none', `4 the check-in shows it without judging (${facts.f && facts.f.value})`);
  ok(await page.evaluate(() => { const k = foodTargets().kcal; const a = getActivity(); Object.values(a.days).forEach(d => { d.k = 3000; }); saveActivity(a); return foodTargets().kcal === k; }), '4 burned calories never change the food target');
  const same = await page.evaluate(() => { const j = buildBackupJson(); const was = localStorage.getItem('recomp_activity'); localStorage.removeItem('recomp_activity'); restoreBackupText(j); return was === localStorage.getItem('recomp_activity'); });
  ok(same, '4 in the backup');
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})();
