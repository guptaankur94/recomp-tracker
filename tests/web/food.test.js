// Food: one-tap protein, the day's list, usual foods, averages that ignore half-logged days, your own foods, backup
const { serve, counter, openApp, launch, sideScroll } = require('./helpers');

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('food');
  const { page } = await openApp(browser, server.url, { time: '2026-12-02T19:00:00', profile: { name: 'T', sex: 'male', age: 30, heightCm: 175, weightKg: 70 } });
  const text = sel => page.textContent(sel);
  const num = () => page.evaluate(() => Number(document.querySelector('#food-card .food-num b').textContent));

  // 0. The food table itself: calories match the parts (4/4/9) for every food
  const off = await page.evaluate(() => [...FOODS.values()].filter(f => Math.abs(f.p * 4 + f.c * 4 + f.f * 9 - f.k) > Math.max(12, f.k * 0.22)).map(f => `${f.id} ${Math.round(f.p * 4 + f.c * 4 + f.f * 9)}/${f.k}`));
  ok(!off.length, `0 every food's calories fit its protein, fat and carbs ${off.join(', ')}`);
  ok(await page.evaluate(() => new Set(FOOD_ROWS.map(r => r[0])).size === FOOD_ROWS.length && FOOD_ROWS.every(r => r.length === 11 && FOOD_GROUPS.includes(r[9]))), '0 the table is complete');

  // 1. Targets
  let t = await page.evaluate(() => foodTargets());
  ok(t.protein === 140 && t.good === 110 && t.floor === 90, `1 worked out from bodyweight (${t.protein} / ${t.good} / ${t.floor})`);
  await page.evaluate(() => openProfileSheet()); await page.waitForTimeout(350);
  await page.fill('#pf-protein', '150'); await page.fill('#pf-kcal', '2000'); await page.press('#pf-kcal', 'Tab'); await page.waitForTimeout(200);
  await page.evaluate(() => closeSheet('profile-sheet')); await page.waitForTimeout(350);
  t = await page.evaluate(() => foodTargets());
  ok(t.protein === 150 && t.kcal === 2000, '1 your own numbers win');
  ok(/of 150 g/.test(await text('#food-card')) && /Same 150 g on days off/.test(await text('#food-card')), '1 home shows them, and says rest days are the same');
  await page.fill('#pf-protein', '9').catch(() => {});

  // 2. One tap logs; Undo takes it back; nothing below moves
  const below = () => page.evaluate(() => document.getElementById('day-nav-tabs').getBoundingClientRect().top);
  const y = await below();
  await page.tap('#food-card .food-tile:nth-child(1)'); await page.waitForTimeout(150);
  ok(await num() === 14, `2 four egg whites: ${await num()} g`);
  ok(Math.abs(await below() - y) < 1, '2 the page below stays put');
  await page.tap('#toast-action'); await page.waitForTimeout(150);
  ok(await num() === 0, '2 Undo');
  await page.tap('#food-card .food-tile:nth-child(1)'); await page.waitForTimeout(100);
  ok(!/Egg white/.test(await text('#food-card .food-tiles')), '2 once logged, its tile makes room for the next');

  // 3. The sheet: steppers, typing, search, marking the day
  await page.tap('#food-card .food-head'); await page.waitForTimeout(400);
  const plus = '#food-day .food-step button:nth-child(3)';
  for (let i = 0; i < 4; i++) await page.tap(plus);
  ok(/8/.test(await text('#food-day .food-q')) && /29 g protein · 136 kcal/.test(await text('#food-day .food-item')), '3 eight egg whites: 29 g, 136 kcal');
  await page.fill('#food-search', 'dahi'); await page.waitForTimeout(100);
  ok(await page.locator('#food-list .food-row').count() === 2, '3 search knows other names (dahi)');
  await page.fill('#food-search', 'chicken breast, cooked'); await page.tap('#food-list .food-row-add'); await page.waitForTimeout(150);
  await page.fill('#food-search', '');
  await page.tap('#food-day .food-item:nth-child(2) .food-q'); await page.waitForTimeout(350);
  await page.fill('#dialog-input', '150'); await page.tap('#dialog-confirm-btn'); await page.waitForTimeout(400);
  ok(await num() === 75, `3 150 g typed: ${await num()} g in all`);
  await page.tap('#food-day .food-item:nth-child(2) .food-q'); await page.waitForTimeout(350);
  await page.fill('#dialog-input', '99999'); await page.tap('#dialog-confirm-btn'); await page.waitForTimeout(400);
  ok(await num() === 75, '3 an impossible amount is refused');
  await page.evaluate(() => { addFood('whey'); addFood('dal'); addFood('curd'); }); await page.waitForTimeout(100);
  ok(await num() === 115 && /Good day already/.test(await text('#food-card .food-msg')), `3 a good day at ${await num()} g`);
  ok(await page.evaluate(() => document.querySelector('#food-card .food-bar').classList.contains('good')), '3 the bar turns green at a good day, not only at 150');
  ok(await page.evaluate(() => foodAverage().n) === 0, '3 today isn\'t in the average yet');
  await page.tap('.food-done-btns button:first-child'); await page.waitForTimeout(100);
  ok(await page.evaluate(() => { const a = foodAverage(); return a.n === 1 && Math.round(a.p) === 115; }), '3 "Yes, everything": now it is');

  // 4. Averages: blank and partly logged days stay out; a lone snack too
  await page.evaluate(() => {
    const day = (items, done) => ({ items: items.map(([id, q]) => { const f = FOODS.get(id); return { id, q, p: f.p, k: f.k, f: f.f, c: f.c, ...(f.unit === 'g' ? { g: 1 } : {}) }; }), ...(done ? { done } : {}) });
    saveFood({ own: [], days: {
      '2026-12-01': day([['egg-white', 10], ['chicken', 200], ['whey', 1], ['rice', 2], ['dal', 2]]),
      '2026-11-30': day([['egg-white', 10], ['chicken', 200], ['whey', 1], ['rice', 2], ['dal', 2]], 'part'),
      '2026-11-29': day([['banana', 1]]),
      '2026-11-27': day([['egg-white', 8], ['whey', 1]], 'all')
    } });
    renderFoodSpots();
  });
  const a = await page.evaluate(() => { const x = foodAverage(); return { n: x.n, p: Math.round(x.p) }; });
  ok(a.n === 2 && a.p === Math.round((36 + 62 + 25 + 8 + 14.6 + 28.8 + 25) / 2), `4 two days count, ${a.p} g (blank, partly and one-banana days don't)`);

  // 5. What you usually have, in the amount you usually have it
  await page.evaluate(() => closeSheet('food-sheet')); await page.waitForTimeout(350);
  const tiles = await page.evaluate(() => [...document.querySelectorAll('#food-card .food-tile')].map(e => e.textContent.replace(/\s+/g, ' ')));
  ok(/Egg white.*10/.test(tiles[0]) && /\+36 g/.test(tiles[0]), `5 tiles follow you: ${tiles.join(' | ')}`);
  await page.evaluate(() => openFoodSheet()); await page.waitForTimeout(400);
  await page.tap('.food-same'); await page.waitForTimeout(150);
  ok(await page.evaluate(() => foodDay('2026-12-02').items.length === 5 && Math.round(foodTotals(foodDay('2026-12-02')).p) === 146), '5 "Same as the day before" copies it');
  // Another day
  await page.tap('#food-sheet [aria-label="Day before"]'); await page.waitForTimeout(100);
  ok(await text('#food-title') === 'Yesterday', '5 yesterday can be opened');
  await page.evaluate(() => addFood('banana')); await page.waitForTimeout(100);
  ok(await page.evaluate(() => foodDay('2026-12-01').items.some(i => i.id === 'banana') && !foodDay('2026-12-02').items.some(i => i.id === 'banana')), '5 adding there stays there');
  await page.tap('#food-next'); await page.waitForTimeout(100);
  ok(await page.isDisabled('#food-next'), '5 no logging in the future');

  // 6. Your own food
  await page.fill('#food-search', 'My whey'); await page.tap('.food-new'); await page.waitForTimeout(400);
  ok(await page.inputValue('#own-name') === 'My whey', '6 the search text becomes the name');
  await page.tap('#own-sheet .btn-primary'); await page.waitForTimeout(100);
  ok(/Protein is the one/.test(await text('#own-sheet')), '6 protein is the only number it insists on');
  await page.fill('#own-p', '24'); await page.fill('#own-c', '3'); await page.fill('#own-f', '2'); await page.tap('#own-sheet .btn-primary'); await page.waitForTimeout(450);
  ok(await page.evaluate(() => { const o = getFood().own[0]; return o.name === 'My whey' && o.k === 126 && foodDay('2026-12-02').items.some(i => i.id === o.id); }), '6 saved and logged; calories worked out from the parts');
  // Changing it later never rewrites the past
  await page.evaluate(() => openOwnFood(getFood().own[0].id)); await page.waitForTimeout(350);
  await page.fill('#own-p', '30'); await page.tap('#own-sheet .btn-primary'); await page.waitForTimeout(350);
  ok(await page.evaluate(() => foodDay('2026-12-02').items.find(i => i.id.startsWith('own-')).p) === 30, '6 editing it corrects the day you are looking at');

  // 6b. Your own numbers for a food from the list
  await page.evaluate(() => { closeSheet('own-sheet'); closeSheet('food-sheet'); const f = getFood(); const w = FOODS.get('whey'); const it = q => ({ id: 'whey', q, p: w.p, k: w.k, f: w.f, c: w.c }); window.keepFood = localStorage.getItem('recomp_food'); f.days = { '2026-12-01': { items: [it(1)] }, '2026-12-02': { items: [it(2)] } }; saveFood(f); openFoodSheet(); }); await page.waitForTimeout(500);
  await page.locator('#food-day .food-item-text').first().click(); await page.waitForTimeout(400);
  ok(await page.isHidden('#own-name-row') && await page.isHidden('#own-per-row') && /per scoop/.test(await text('#own-sub')) && await page.isHidden('#own-reset'), '6b tap a logged food: its numbers per scoop');
  await page.fill('#own-p', '30'); await page.click('#own-sheet .btn-primary'); await page.waitForTimeout(700);
  const whey = d => page.evaluate(d => foodDay(d).items[0], d);
  ok((await whey('2026-12-02')).p === 30 && (await whey('2026-12-02')).q === 2 && /60 of/.test((await text('#food-sum')).replace(/\s+/g, ' ')), '6b 30 g a scoop: today\'s two scoops are 60 g at once');
  ok((await whey('2026-12-01')).p === 25 && (await whey('2026-12-02')).k >= 128, '6b yesterday stays as logged; calories never less than the parts');
  await page.fill('#food-search', 'whey'); const row = page.locator('#food-list .food-row', { hasText: 'Whey protein' });
  ok(/30 g protein.*yours/.test(await row.textContent()), '6b the list shows your number');
  ok(await page.evaluate(() => { const j = buildBackupJson(); const was = localStorage.getItem('recomp_food'); localStorage.removeItem('recomp_food'); restoreBackupText(j); const p = foodById('whey').p; localStorage.setItem('recomp_food', was); return p; }) === 30, '6b in the backup');
  await row.locator('.food-row-edit').click(); await page.waitForTimeout(400);
  await page.click('#own-reset'); await page.waitForTimeout(700);
  ok(await page.evaluate(() => foodById('whey').p === 25 && !getFood().edits) && (await whey('2026-12-02')).p === 25, '6b back to the original');
  await page.click('#toast-action'); await page.waitForTimeout(400);
  ok((await whey('2026-12-02')).p === 30, '6b and that can be undone');
  // High protein paneer: one tap from the search, per 100 g, with the amount you have
  await page.fill('#food-search', 'High protein paneer');
  ok(/Add “High protein paneer”/.test(await text('#food-list')), '6b not in the list: add it right there');
  await page.click('#food-list .food-new'); await page.waitForTimeout(400);
  await page.selectOption('#own-per', 'g'); await page.fill('#own-p', '125'); await page.click('#own-sheet .btn-primary');
  ok(/looks off/.test(await text('#own-sheet')), '6b 125 g of protein in 100 g is refused');
  await page.fill('#own-p', '26'); await page.fill('#own-q', '150'); await page.click('#own-sheet .btn-primary'); await page.waitForTimeout(700);
  ok(await page.evaluate(() => { const o = getFood().own.find(x => x.name === 'High protein paneer'); const i = foodDay('2026-12-02').items.find(x => x.id === o.id); return i.q === 150 && itemProtein(i) === 39; }), '6b saved, and 150 g logged: 39 g protein');
  await page.evaluate(() => { localStorage.setItem('recomp_food', window.keepFood); closeSheet('food-sheet'); }); await page.waitForTimeout(400);

  // 7. Backup and restore, Progress, the AI text
  const json = await page.evaluate(() => buildBackupJson());
  ok(await page.evaluate(j => { localStorage.removeItem('recomp_food'); restoreBackupText(j); return getFood().own.length === 1 && Object.keys(getFood().days).length === 5; }, json), '7 backup brings food back');
  await page.evaluate(() => { closeSheet('food-sheet'); switchView('progress'); }); await page.waitForTimeout(600);
  ok(await page.locator('.food-col').count() === 14 && await page.locator('.food-col.none').count() === 9, '7 Progress: 14 days, empty ones shown as not logged');
  ok(/Eaten, 7-day average/.test(await page.evaluate(() => aiCoachPrompt())), '7 the AI coach text includes what you eat');
  const colors = await page.evaluate(() => { const d = getComputedStyle(document.documentElement).getPropertyValue('--danger').trim(); return document.getElementById('food-progress').innerHTML.includes(d); });
  ok(!colors, '7 no red anywhere in food');
  await page.evaluate(() => { document.querySelector('.food-col:last-child').click(); }); await page.waitForTimeout(400);
  ok(await text('#food-title') === 'Food today', '7 tap a day to open it');
  // During a workout, food steps aside
  await page.evaluate(() => { closeSheet('food-sheet'); switchView('workout'); startWorkout(); }); await page.waitForTimeout(500);
  ok(!(await page.$('#food-card')), '7 during a workout the food card steps aside');
  ok(await sideScroll(page) === 0, 'nothing pokes out sideways');
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})().catch(e => { console.log('Error', e.message); process.exit(1); });
