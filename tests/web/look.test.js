// The look: everything you tap is at least 48 px high, only four text sizes (plus the timer's numerals), text is
// readable in both themes, the − / + controls move in the machine's step, and the rest timer sits at the top.
const { serve, counter, openApp, seedHistory, logSet, launch, sideScroll } = require('./helpers');

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('look');

  const audit = page => page.evaluate(() => {
    const small = [], sizes = {}, faint = [], cut = [];
    const box = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgb = c => { box.clearRect(0, 0, 1, 1); box.fillStyle = c; box.fillRect(0, 0, 1, 1); return [...box.getImageData(0, 0, 1, 1).data]; };
    const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const over = (top, under) => { const a = top[3] / 255; return [0, 1, 2].map(i => top[i] * a + under[i] * (1 - a)).concat(255); };
    const bgOf = el => { const chain = []; for (let e = el; e; e = e.parentElement) chain.push(rgb(getComputedStyle(e).backgroundColor)); let c = [0, 0, 0, 255]; chain.reverse().forEach(b => { c = over(b, c); }); return c; };
    const open = document.querySelector('.sheet-overlay.open, .rest-full.open');
    const root = open || document.body;
    const name = el => `${el.className.toString().split(' ').slice(0, 3).join('.') || el.tagName} "${(el.getAttribute('aria-label') || el.textContent || el.id || '').trim().slice(0, 24)}"`;
    root.querySelectorAll('button, [role=button], select, input:not([type=file]):not([type=checkbox]), summary, a[href]').forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden' || (!open && el.closest('.sheet-overlay, .rest-full, .summary, #onboarding, #numpad'))) return;
      if (Math.round(r.height) < 48) small.push(`${name(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      if (el.matches('.btn, .nav-item') && el.scrollWidth > el.clientWidth + 1) cut.push(name(el));
    });
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const el = w.currentNode.parentElement;
      if (!w.currentNode.textContent.trim() || !el || el.closest('script, style, option, svg, [hidden]') || (!open && el.closest('.sheet-overlay'))) continue;
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (!r.width || !r.height || cs.visibility === 'hidden') continue;
      (sizes[parseFloat(cs.fontSize)] = sizes[parseFloat(cs.fontSize)] || []).push(name(el));
      let dim = 1; for (let e = el; e; e = e.parentElement) dim *= Number(getComputedStyle(e).opacity);
      if (dim < 1 || el.closest('button:disabled, .swipe-delete, .photo-thumb, .theme-card, .app-toast')) continue;
      const bg = bgOf(el), fg = over(rgb(cs.color), bg); const a = lum(fg), b = lum(bg);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5) faint.push(`${name(el)} ${ratio.toFixed(1)}`);
    }
    return { small: [...new Set(small)], odd: Object.entries(sizes).filter(([s]) => ![13, 16, 20, 28, 40, 72].includes(Number(s))).map(([s, e]) => `${s}px ${e[0]}`), faint: [...new Set(faint)], cut };
  });
  const check = async (page, where) => {
    const a = await audit(page);
    ok(!a.small.length, `${where}: every tap target is 48 px or more${a.small.length ? ` · ${a.small.join(' ; ')}` : ''}`);
    ok(!a.odd.length, `${where}: only the set text sizes${a.odd.length ? ` · ${a.odd.join(' ; ')}` : ''}`);
    ok(!a.faint.length, `${where}: text is readable${a.faint.length ? ` · ${a.faint.join(' ; ')}` : ''}`);
    ok(!a.cut.length, `${where}: no button label is cut off${a.cut.length ? ` · ${a.cut.join(' ; ')}` : ''}`);
  };

  await Promise.all(['vivid-dark', 'vivid-light'].map(async theme => {
    const { page } = await openApp(browser, server.url, { theme, time: '2026-12-20T18:00:00' });
    await seedHistory(page, [2, 9, 16].map((daysAgo, i) => ({ daysAgo, day: 0, sets: { 0: [[50 - i, 8], [50 - i, 8]], 1: [[20, 12]] } })));
    await page.evaluate(() => { localStorage.setItem('recomp_bodyweight', JSON.stringify([9, 6, 3].map(k => ({ dateStr: localDateStr(new Date(Date.now() - k * 864e5)), kg: 80 - k / 10 })))); });
    await page.reload(); await page.waitForTimeout(500);
    await check(page, `${theme} home`);
    for (const v of ['plan', 'history', 'progress', 'settings']) {
      await page.evaluate(v => switchView(v), v); await page.waitForTimeout(500);
      await check(page, `${theme} ${v}`);
      ok(await sideScroll(page) === 0, `${theme} ${v}: no sideways scroll`);
    }
    for (const [name, open, id] of [['theme', 'openThemeSheet()', 'theme-sheet'], ['profile', 'openProfileSheet()', 'profile-sheet'], ['food', "openFoodSheet(); addFood('egg-white')", 'food-sheet'], ['cardio', 'openCardioSheet()', 'cardio-sheet'], ['edit food', "openFoodEdit('whey')", 'own-sheet'], ['quick', 'openQuickSheet()', 'quick-sheet'], ['plan editor', 'openPlanEditor()', 'editor-sheet'], ['starter plans', 'openTemplatesSheet()', 'templates-sheet'], ['measurements', 'openMeasureSheet()', 'measure-sheet'], ['guide', 'openGuide()', 'guide-sheet'], ['sleep', "openSleep('2026-12-20')", 'sleep-sheet'], ['supplements', "tookAll('2026-12-20'); openSuppDay('2026-12-20')", 'supp-sheet'], ['supplement list', 'openSuppList()', 'supp-sheet'], ['one supplement', "openSuppList(); openSuppItem('s2')", 'supp-sheet'], ['home day', "saveHome({ db: [7, 10], eq: 'db' }); openHomeSheet()", 'home-sheet'], ['home body part', "openHomeSheet(); homeView('part'); toggleHomePart('Chest')", 'home-sheet'], ['away', "openHomeSheet(); homeView('away')", 'home-sheet'], ['watch set-up', 'openWatchSetup()', 'watch-sheet'], ['reminders', 'openReminders()', 'remind-sheet'], ['free workout', 'openFreeSheet()', 'free-sheet'], ['edit workout', 'openSessionEdit(getHistory()[0].id)', 'edit-sheet'], ['recent changes', "saveUndo({ done: [{ t: Date.now(), label: 'Test', c: {} }], undone: [{ t: 1, label: 'Undone', c: {} }] }); openUndoSheet()", 'undo-sheet'], ['check-in', 'openCheckin(); pickSleep(0)', 'checkin-sheet']]) {
      const went = await page.evaluate(o => { try { (0, eval)(o); return true; } catch (e) { return String(e); } }, open);
      await page.waitForTimeout(350);
      if (went !== true || !(await page.$(`#${id}.open`))) { ok(false, `${theme} ${name} sheet opens (${went})`); continue; }
      await check(page, `${theme} ${name} sheet`);
      await page.evaluate(id => closeSheet(id), id); await page.waitForTimeout(300);
    }
    // Logging
    await page.evaluate(() => { switchView('workout'); selectDay(0); startWorkout(); }); await page.waitForTimeout(500);
    await check(page, `${theme} logging`);
    ok(await page.evaluate(() => [...document.querySelectorAll('.ex-card.preview')].every(c => { const n = c.querySelector('.preview-num').getBoundingClientRect(), t = c.querySelector('.ex-name').getBoundingClientRect(); return n.right <= t.left && n.top < t.bottom + 20; })), `${theme} exercises still to come are one row: number, then name`);
    ok(await page.evaluate(() => [...document.querySelectorAll('.wu-in input')].every(i => { const c = document.createElement('canvas').getContext('2d'); const cs = getComputedStyle(i); c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; return c.measureText(i.value || i.placeholder).width + (i.value || i.placeholder).length * parseFloat(cs.letterSpacing || 0) <= i.clientWidth - 4; })), `${theme} warm-up fields show their whole value`);
    const w = '#active_d0_e0_s1_w', r = '#active_d0_e0_s1_r';
    const step = await page.evaluate(() => padStep('w', 0));
    await page.tap(`#block_d0_e0_s1 [aria-label="More weight"]`);
    ok(Number(await page.inputValue(w)) === 50 + step, `${theme} + from last time's 50 kg goes one step: ${await page.inputValue(w)}`);
    await page.tap(`#block_d0_e0_s1 [aria-label="Less weight"]`); await page.tap(`#block_d0_e0_s1 [aria-label="More reps"]`);
    ok(await page.inputValue(w) === '50' && await page.inputValue(r) === '9' && await page.evaluate(() => localStorage.getItem('active_d0_e0_s1_r')) === '9', `${theme} − goes back, reps + adds one, saved at once`);
    ok(await page.evaluate(() => [...document.querySelectorAll('#block_d0_e0_s1 .step-btn')].every(b => b.offsetWidth >= 48 && b.offsetHeight >= 48)), `${theme} − and + are at least 48 × 48`);
    // A later set opens with a tap, and can be logged ahead
    await page.tap('#block_d0_e0_s2 .upcoming-val'); await page.waitForTimeout(200);
    ok(await page.isVisible('#active_d0_e0_s2_w') && await page.evaluate(() => document.getElementById('block_d0_e0_s1').textContent.includes('50 kg × 9')), `${theme} tapping set 2 opens it; set 1 keeps what was typed`);
    await page.tap('#block_d0_e0_s1 .upcoming-val'); await page.waitForTimeout(200);
    await page.tap('#block_d0_e0_s1 .check-btn'); await page.waitForTimeout(400);
    const rest = await page.evaluate(() => { const p = document.getElementById('rest-pill').getBoundingClientRect(); return { top: p.top, bottom: p.bottom, size: parseFloat(getComputedStyle(document.getElementById('rest-time')).fontSize), hero: document.querySelector('#hero').getBoundingClientRect().bottom, value: document.getElementById('rest-ring').style.getPropertyValue('--value') }; });
    ok(rest.top > 40 && rest.bottom < 200 && rest.size >= 40 && Math.abs(rest.bottom - rest.hero) < 12, `${theme} the rest timer is at the top, in the workout bar, ${rest.size} px (${Math.round(rest.top)}–${Math.round(rest.bottom)}, bar ends ${Math.round(rest.hero)})`);
    await check(page, `${theme} resting`);
    await page.evaluate(() => expandRestTimer()); await page.waitForTimeout(350);
    await check(page, `${theme} full-screen rest`);
    await page.evaluate(() => collapseRestTimer()); await page.waitForTimeout(300);
    await logSet(page, 0, 2, 50, 8); await logSet(page, 0, 3, 50, 8); await page.waitForTimeout(300);
    await check(page, `${theme} all sets done`);
    ok(page.errors.length === 0, `${theme} no errors ${page.errors.join(' | ')}`);
  }));
  // A theme saved by an older version opens as dark
  const { page } = await openApp(browser, server.url, { theme: 'neon' });
  ok(await page.evaluate(() => document.documentElement.dataset.theme) === 'vivid-dark', "an old theme's name reads as dark");
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})();
