// Twelve simulated weeks through the app's own save, suggestion, food and check-in code: good weeks, missed weeks, a
// ten-day break, quick days, a sore joint, bad nights, blank food days. After every step the pieces must still agree.
const { serve, counter, openApp, launch } = require('./helpers');

const ex = (name, sets, reps, rest, more = {}) => ({ name, sets, reps, weight: '2 reps in reserve', rest, warmup: 0, ...more });
const PLAN = {
  planName: 'Simulated', week: { min: 4 }, care: { part: 'Knee', side: 'R' }, targets: { protein: 150, calories: 2000 },
  program: { weeks: 12, startDate: 'today' }, milestones: [{ week: 4, weight: 79, waist: 91 }, { week: 8, weight: 78, waist: 90 }, { week: 12, weight: 77, waist: 89 }],
  days: [
    { title: 'Upper Chest, Lats & Arms', exercises: [ex('Smith Machine Incline Press', 3, '8–10 reps', 150, { key: true, warmup: 2, goal: { weight: 40, reps: 10 }, alt: ex('Incline Dumbbell Press', 3, '8–12 reps', 150) }), ex('Lat Pulldown', 3, '8–12 reps', 120, { key: true, step: 5, goal: { weight: 50, reps: 10 } }), ex('Pec Deck Machine Flyes', 3, '10–15 reps', 90, { step: 5 }), ex('Machine Lateral Raise', 3, '12–15 reps', 75, { step: 5 }), ex('Overhead Cable Extension', 3, '10–15 reps', 75, { key: true, superset: true, step: 5 }), ex('Rope Hammer Curl', 3, '10–12 reps', 75, { step: 5 })] },
    { title: 'Legs, One at a Time', exercises: [ex('Single-Leg Leg Press', 3, '10–12 reps', 120, { key: true, sides: 'L', extra: 1, tare: 64, step: 5 }), ex('Single-Leg Leg Extension', 3, '12–15 reps', 75, { key: true, sides: 'L', extra: 1, step: 5 }), ex('Romanian Deadlift', 2, '8–10 reps', 150, { key: true }), ex('Machine Crunch', 2, '10–15 reps', 60, { step: 5 })] },
    { title: 'Back & Biceps', exercises: [ex('T-Bar Row', 3, '8–12 reps', 120, { key: true }), ex('Close-Grip Lat Pulldown', 3, '10–12 reps', 120, { step: 5 }), ex('Reverse Pec Deck', 3, '12–15 reps', 75, { key: true, step: 5 }), ex('Incline Dumbbell Curl', 3, '8–12 reps', 90, { key: true, step: 2.5 })] },
    { title: 'Chest & Shoulders', exercises: [ex('Machine Chest Press', 3, '8–10 reps', 150, { key: true, step: 5 }), ex('Machine Shoulder Press', 2, '8–12 reps', 120, { step: 5 }), ex('Machine Lateral Raise', 3, '12–15 reps', 75, { key: true, step: 5 }), ex('Overhead Dumbbell Extension', 3, '10–12 reps', 90, { key: true, step: 2.5 })] },
    { title: 'Arms & Left Leg', exercises: [ex('Rope Pushdown', 3, '10–15 reps', 75, { key: true, step: 5 }), ex('Rope Hammer Curl', 3, '10–12 reps', 75, { key: true, step: 5 }), ex('Single-Leg Leg Extension', 2, '12–15 reps', 75, { sides: 'L', extra: 1, step: 5 })] }
  ]
};
// Which weekdays (0 = Monday) are trained each week; lower-case = a quick one
const WEEKS = ['01245', '0124', '012q4', '01245', '0q', '0124', '', '-4', '01245', 'q1q4', '01245', '0124'];

(async () => {
  const server = await serve();
  const browser = await launch();
  const { ok, done } = counter('sim');
  const START = Date.UTC(2026, 11, 28, 18); // a Monday
  const at = d => new Date(START + d * 864e5);
  const { page } = await openApp(browser, server.url, { time: at(0).toISOString(), reducedMotion: 'reduce', profile: { name: 'T', sex: 'male', age: 30, heightCm: 180, weightKg: 80, goalType: 'recomp', strength: { press: { w: 60, r: 8 }, curl: { w: 14, r: 10 } } } });
  await page.evaluate(p => {
    setActivePlan(normalizePlan(p));
    // A steady lifter: what they can really do today, growing a little each time it's trained
    window.sim = { skill: {}, bad: [], maxMs: 0, checkins: [], days: [] };
    window.canDo = (name, side) => { const k = name + (side || ''); if (!sim.skill[k]) { const r = recommendSet({ name, repTarget: '10 reps' }); sim.skill[k] = Math.max(12, (r && r.w ? r.w : 15) * 1.5) * (side === 'L' ? 0.8 : 1); } return sim.skill[k]; };
    window.check = (cond, msg) => { if (!cond) sim.bad.push(msg); };
    window.train = ({ quick, sore }) => {
      const d = upNextDayIdx();
      const day = programData[d];
      check(d >= 0 && d < programData.length, `next day ${d}`);
      if (careRestUntil()) check(!careDay(d) || programData.every((_, i) => careDay(i) || daysDoneThisWeek().has(programData[i].day)), `${day.title} while the joint rests`);
      if (quick) startQuick(d); else { selectDay(d); startWorkout(); }
      const exs = getAllExercisesForDay(d);
      const hist = getHistory();
      let shown = 0;
      exs.forEach((ex, i) => {
        if (isSkipped(d, i)) return;
        shown++;
        const last = getLastPerformance(ex.name, hist);
        const n = getSetCount(d, i, ex.sets);
        check(n >= 1 && n <= 6, `${ex.name}: ${n} rows`);
        for (let s = 1; s <= n; s++) {
          const side = sideOf(d, i, s, ex);
          const sug = suggestFor(ex, last, i, s, d);
          const prev = lastFor(ex, last, i, s, d);
          check(!sug || (Number.isFinite(sug.w) && sug.w >= 0 && Number.isInteger(sug.r) && sug.r > 0), `${ex.name} suggestion ${JSON.stringify(sug)}`);
          const step = stepFor(ex);
          if (sug && !sug.today && gearFor(ex).step) check(Math.abs(sug.w / step - Math.round(sug.w / step)) < 1e-6, `${ex.name}: ${sug.w} kg isn't a ${step} kg step`);
          if (sug && prev) {
            check(sug.w <= prev.weight + step + 1e-6, `${ex.name}: jumps from ${prev.weight} to ${sug.w}`);
            if (painLast(ex, last) > 0) check(sug.w <= prev.weight, `${ex.name}: goes up (${prev.weight} → ${sug.w}) though it was sore`);
          }
          const w = sug ? sug.w : 10;
          const load = w + (gearFor(ex).tare ? 1 : 0);
          const reps = Math.max(1, Math.min(20, Math.round((canDo(ex.name, side) / Math.max(1, load) - 1) * 30)));
          localStorage.setItem(setKey(d, i, s, 'w'), String(w));
          localStorage.setItem(setKey(d, i, s, 'r'), String(sug ? Math.min(reps, sug.r + 1) : reps));
          localStorage.setItem(setKey(d, i, s, 'done'), 'true');
        }
        ['', 'L', 'R'].forEach(k => { if (sim.skill[ex.name + k]) sim.skill[ex.name + k] *= 1.006; });
        if (careLoads(ex)) localStorage.setItem(painKey(d, i), sore ? '1' : '0');
        localStorage.setItem(closedKey(d, i), 'true');
        localStorage.setItem(exEffortKey(d, i), '8');
      });
      check(!quick || shown === Math.min(3, exs.length), `quick day shows ${shown}`);
      touchDraft();
      const t0 = performance.now();
      renderWorkout();
      sim.maxMs = Math.max(sim.maxMs, performance.now() - t0);
      const before = getHistory().length;
      finishAndSaveWorkout({ effort: 7 });
      closeSummary();
      const h = getHistory();
      check(h.length === before + 1, 'one session saved');
      check(!!h[0].quick === (!!quick && 3 < Math.ceil(day.exercises.length * 0.75)), `quick flag on ${day.title}`);
      check(!dayHasDraft(d), 'the day is clean after saving');
      check(h[0].exercises.every(e => e.sets.every(x => x.reps > 0 && Number.isFinite(x.weight))), 'every set is whole');
      sim.days.push(`${d + 1}${quick ? 'q' : ''}`);
    };
    window.eat = (i) => {
      const items = [['egg-white', i % 3 ? 8 : 10], ['chicken', 150], ['whey', 1], ['egg', 2], ['dal', 1], ['roti', 3], ['rice', 1], ['curd', 200], ['sabzi', 2], ['oil', 2]];
      foodDate = localDateStr(new Date());
      items.forEach(([id, q]) => addFood(id, q));
      const day = foodDay(foodDate);
      check(day.items.length === items.length, 'every food logged once');
      markFoodDay('all');
    };
  }, PLAN);
  ok(await page.evaluate(() => getProgram().startDate === localDateStr(new Date()) && foodTargets().protein === 150 && getCare().side === 'R'), 'the plan brings its start, food targets and joint');

  let trained = 0;
  for (let week = 0; week < 12; week++) {
    const plan = WEEKS[week].padEnd(5, ' ');
    const days = [0, 1, 2, 3, 4, 5].map(d => (WEEKS[week].includes(String(d)) ? 'full' : null));
    [...WEEKS[week]].forEach((c, i) => { if (c === 'q') days[Math.min(5, i === 0 ? 0 : Number(WEEKS[week][i - 1]) + 1 || i)] = 'quick'; });
    for (let d = 0; d < 7; d++) {
      await page.clock.setSystemTime(at(week * 7 + d));
      const what = { kind: days[d] || null, sore: week === 5 && d < 3, eat: !(week === 6 || (week * 7 + d) % 5 === 4), i: week * 7 + d, swollen: week === 5 };
      if (what.kind) trained++;
      await page.evaluate(({ kind, sore, eat: e, i, swollen }) => {
        renderWorkout();
        // The morning question, when it's due
        if (morningDue()) logMorning(swollen ? 2 : 0);
        if (i % 2 === 0) { document.getElementById('bw-input').value = String(Math.round((80 - i * 0.035 + Math.sin(i) * 0.4) * 10) / 10); document.getElementById('bw-date').value = ''; logBodyweight(); }
        if (i % 14 === 0) saveMeasurements([...getMeasurements(), { dateStr: localDateStr(new Date()), waist: Math.round((92 - i * 0.03) * 10) / 10 }]);
        if (kind) train({ quick: kind === 'quick', sore });
        if (e) eat(i);
        if (checkinDue()) {
          openCheckin(); pickSleep(i > 40 && i < 60 ? 2 : 0);
          const a = checkin.advice;
          check(!!a.title && !!a.why && !/undefined|NaN/.test(a.title + a.body + a.why), `check-in text: ${a.title}`);
          sim.checkins.push(`w${Math.floor(i / 7) + 1} ${checkinVerdict(checkin.facts).key}: ${a.key}`);
          acceptCheckin(true);
        }
        // The week adds up, however it's counted
        const c = weekCount(startOfWeek(new Date()).getTime());
        const list = weekSessions(startOfWeek(new Date()).getTime());
        check(c.full + c.quick === list.length && c.n <= list.length, `week count ${JSON.stringify(c)} of ${list.length}`);
        check(document.querySelector('.hero-ring-num') === null || Number(document.querySelector('.hero-ring-num').firstChild.textContent) === c.n, 'the ring shows the same number');
        const text = document.getElementById('view-workout').innerText;
        check(!/undefined|NaN|\bnull\b|\[object/.test(text), `stray text on Home: ${(text.match(/.{0,30}(undefined|NaN|\bnull\b|\[object).{0,30}/) || [''])[0]}`);
      }, what);
    }
    // Once a week, every other screen
    await page.evaluate(() => {
      ['plan', 'history', 'progress', 'settings'].forEach(v => { currentView = v; renderViewContent(v); const t = document.getElementById(`view-${v}`).textContent; check(!/undefined|NaN|\bnull\b|\[object/.test(t), `stray text on ${v}: ${(t.match(/.{0,40}(undefined|NaN|\bnull\b|\[object).{0,20}/) || [''])[0]}`); });
      currentView = 'workout';
      check(coachTips().every(t => t.title && t.why && !/undefined|NaN/.test(t.title + t.body + t.why)), 'coach texts are whole');
    });
  }
  const r = await page.evaluate(() => ({ bad: [...new Set(sim.bad)], maxMs: Math.round(sim.maxMs), checkins: sim.checkins, days: sim.days.join(' '), n: getHistory().length, kept: weeksKept(), size: JSON.stringify(localStorage).length, press: liftSeries('Machine Chest Press', getHistory()).points.map(p => Math.round(p.v)), status: programStatus(getProgram()), gap: sideGap('Single-Leg Leg Extension') }));
  console.log(`days trained: ${r.days}\ncheck-ins: ${r.checkins.join(' | ')}\nchest press est. 1RM: ${r.press.join(' ')}\nweeks kept ${r.kept}, storage ${Math.round(r.size / 1024)} kB, slowest redraw ${r.maxMs} ms`);
  ok(!r.bad.length, `twelve weeks, nothing disagrees ${r.bad.slice(0, 12).join(' || ')}`);
  ok(r.n === trained, `${r.n} workouts saved, ${trained} done`);
  const light = r.checkins.map((c, i) => (/: light$/.test(c) ? i : -1)).filter(i => i >= 0);
  ok(light.every((v, i) => !i || v - light[i - 1] > 2), `never two lighter weeks close together (${r.checkins.join(' | ')})`);
  ok(r.checkins.length >= 4, `${r.checkins.length} check-ins`);
  ok(r.press[r.press.length - 1] > r.press[0], 'the lifter got stronger, and the app\'s weights followed');
  ok(r.gap && r.gap.weak === 'L' && r.gap.ratio > 0.5 && r.gap.ratio < 1, `the left–right gap reads ${Math.round(r.gap.ratio * 100)}%`);
  ok(r.maxMs < 400, `still quick after twelve weeks (${r.maxMs} ms)`);
  // Everything survives a backup onto an empty phone
  const back = await page.evaluate(() => {
    const json = buildBackupJson();
    const want = { h: getHistory().length, food: Object.keys(getFood().days).length, c: getCheckins().length, kept: weeksKept(), next: upNextDayIdx(), gear: JSON.stringify(getGear()) };
    localStorage.clear();
    loadActivePlan();
    restoreBackupText(json);
    return { want, got: { h: getHistory().length, food: Object.keys(getFood().days).length, c: getCheckins().length, kept: weeksKept(), next: upNextDayIdx(), gear: JSON.stringify(getGear()) } };
  });
  ok(JSON.stringify(back.want) === JSON.stringify(back.got), `a backup restores all of it (${JSON.stringify(back.got)})`);
  ok(page.errors.length === 0, 'no errors or native pop-ups ' + page.errors.slice(0, 3).join(' | '));
  await browser.close();
  server.stop();
  process.exit(done() ? 1 : 0);
})().catch(e => { console.log('Error', e.message); process.exit(1); });
