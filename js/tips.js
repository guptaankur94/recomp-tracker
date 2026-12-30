/* One-time coach tips and the How Recomp works guide. */

/* Coach tips: one short hint at the moment a feature becomes useful, each shown once.
   People who already have workouts saved start with all of them marked seen. */
const TIPS_KEY = 'recomp_tips_seen';

const TIP_IDS = ['rest', 'drop', 'swap', 'records'];

function tipsSeen() {
  return readJSON(TIPS_KEY, []);
}

function tipSeen(id) {
  return tipsSeen().includes(id);
}

function dismissTip(id) {
  localStorage.setItem(TIPS_KEY, JSON.stringify([...new Set([...tipsSeen(), id])]));
  haptic('light');
  if (id === 'records') renderExerciseProgress();
  else renderWorkout();
}

function coachTip(id, title, text, pointLeft = false) {
  return `
    <div class="coach ${pointLeft ? 'left' : ''}" role="note">
      <div class="coach-text"><strong>${title}</strong> ${text}</div>
      <button class="coach-ok" onclick="event.stopPropagation(); dismissTip('${id}')">Got it</button>
    </div>`;
}

function initTips() {
  if (localStorage.getItem(TIPS_KEY) === null && getHistory().length) localStorage.setItem(TIPS_KEY, JSON.stringify(TIP_IDS));
}

function replayTips() {
  localStorage.setItem(TIPS_KEY, '[]');
  closeSheet('guide-sheet');
  renderWorkout();
  showToast('Tips will show again as you train');
}

const GUIDE = [
  ['plan', 'Your plan', 'The <strong>Plan</strong> tab holds your training days. Tap a day to change its exercises, sets, reps, rest or warm-ups, or tap <strong>Start</strong> to train it. You can build your own plan, pick a starter plan or create one with AI at any time. Your history is always kept.'],
  ['check', 'Logging a set', 'Type the weight and reps, then tap <strong>✓</strong>. Grey numbers are suggestions from last time; tap ✓ with them empty to accept them. Tap a logged set to edit it, or swipe it left to delete it.'],
  ['clock', 'Rest', 'The rest timer starts on its own after each set. Use <strong>− / +</strong> under a set to change the rest after it, or the rest chip to change it for every set. Doing the same weight and reps after a shorter rest than ever is progress too, and earns a <strong>Less rest</strong> record on the set that follows it.'],
  ['plus', 'Drop sets, warm-ups and swaps', 'Tap <strong>+ Drop set</strong> under any set to add a lighter set straight after it. Warm-up chips show suggested ramp-up sets; tap <strong>Edit</strong> (or a set\'s <strong>⋯</strong>) to set your own. Machine taken? Open <strong>ⓘ</strong> on an exercise and swap to its alternative.'],
  ['check', 'Logging a set', 'One exercise is open at a time; the others are one-line previews (tap to open one). Tap a weight or reps box for the number pad: <strong>±2.5</strong>, <strong>Next</strong> and <strong>Log set</strong>. The line under the next set shows last time; with nothing typed, ✓ logs that. Tap a ticked set to edit it; it stays ticked. Warm-ups log the same way: type over the hint on the number pad (Next, Log warm-up) or just ✓; a change is kept for next time. Tap a finished exercise to change how hard it felt, edit a set, add one or reopen it. The screen never scrolls on its own when you log. When every set is ticked you decide: <strong>Exercise complete</strong> (then rate how hard it was, by reps left) or <strong>+ 1 more set</strong>. If it felt easy, next time suggests a step heavier. <strong>Drop set</strong> appears on a set straight after you tick it: log the lighter set (about 20% off), up to three, and the rest starts again after the last one.'],
  ['clock', 'Your week and quick workouts', 'Aim for every day of your plan. In <strong>Edit Plan</strong> you can set the fewest days that still keep the week. The first days on the list are the core: miss one and it comes back first next week. On a low day, tap <strong>Low energy? 30 min</strong> for the day\'s 3 key exercises; you can always add one more. Quick ones count twice a week at most, so the full days stay your normal.'],
  ['swap', 'One leg at a time', 'If one side is weaker, tap <strong>⋯</strong> → <strong>One side at a time</strong>. The weaker side goes first, each side keeps its own weight and records, and it gets an extra set after two calm sessions. The card shows its progress and the gap to the other side (aim for 90%).'],
  ['infoCircle', 'Looking after a joint', 'Settings → <strong>Look after a joint</strong>. After exercises that load it, and the next morning, the app asks how it feels. Sore holds the weight; hurting or swollen rests it 2 days and starts lighter. Any exercise: <strong>⋯</strong> → <strong>This hurts…</strong>'],
  ['arrowUp', 'The two-week check-in', 'Every two weeks the Workout tab offers a check-in: weight, waist, lifts, workouts, protein and your joint together, one verdict, and <strong>one</strong> thing to change with its reason. It checks in this order: joint, tiredness, turning up, food, and only then the exercise. A stuck lift gets the next fix each time: longer rest, a set more, a lighter go, then a swap. Everything can be undone.'],
  ['plus', 'Food', 'The Workout tab shows today\'s protein and the foods you usually have: one tap logs one. Tap the card for every food, your own foods, and other days. Calories and fat fill in by themselves. The target is the same on rest days. Answer <strong>Was that everything?</strong> so half-logged days stay out of the 7-day average. Set your own targets in Settings → your profile.'],
  ['plus', 'Machine settings', 'Tap <strong>Seat &amp; steps</strong> on a machine (or <strong>⋯</strong> → Machine settings) to save your seat and pulley, the smallest weight jump, and what the empty machine weighs. Suggestions and the number pad then move in that machine\'s real steps.'],
  ['swap', 'Supersets, notes and today\'s order', 'Colours: grey = not started, yellow = in progress, green = done. The <strong>⋯</strong> on an open exercise: <strong>Superset</strong> it with the next one (one set of each, then rest), add a <strong>note</strong> (seat height, grip…), <strong>Move…</strong> it, <strong>do it later</strong> or <strong>skip it today</strong>. The day\'s ⋯ has <strong>Reorder exercises</strong>. Or press and hold an exercise (a preview, a Done row or an open one\'s title) and drag it, like apps on your home screen. Later and skip only change today. For barbell lifts the number pad shows the plates for each side.'],
  ['arrowUp', 'Body and photos', 'On Progress, <strong>Body</strong>: log your waist (and chest, hips, arm, thigh, body fat) every week or two. On a recomp the waist often drops while weight holds, and the Coach says so. Progress photos stay on this phone (not in backups); tap one to compare two dates side by side. The chips at the top jump to any section.'],
  ['clock', 'History', 'Search by exercise to see every workout with it and its best set. Open a workout and tap <strong>Repeat this workout</strong> to start it again.'],
  ['infoCircle', 'Settings', 'Switch the rest timer, sounds, vibration and keep-screen-on on or off, and set a default rest for exercises you add. A week after your last backup, the Workout tab offers <strong>Back up now</strong> (save it to Files or iCloud Drive).'],
  ['clock', 'Cardio', 'Tap <strong>+ Cardio</strong> (or <strong>Log cardio</strong> on the Workout tab) to add a run, ride, row and more. Logged before any set it counts as before lifting, otherwise after. One tap repeats last time. It\'s saved with the workout at Finish, or on its own, and the Coach tracks your weekly minutes.'],
  ['arrowUp', 'Getting stronger', 'When you hit the top of the rep range, the tip suggests adding weight or cutting rest. Gold <strong>PR</strong> badges mark sets that beat every set of that exercise before them: heavier than ever, more reps at a weight you\'ve done, a better estimated 1RM (sets of up to 12 reps), or the same work after less rest. Your first session of an exercise sets the baseline.'],
  ['chevronUp', 'Start and finish', 'Tap <strong>Start workout</strong> at the top, then log any day of your plan and switch days as you go. A finished exercise turns green with a ✓. <strong>Finish workout</strong> at the bottom saves every day you trained and asks how hard it was.'],
  ['undo', 'Undo, cancel, edit', '<strong>↶</strong> at the top takes back the last thing you did, on any screen, with <strong>Redo</strong> in the message. Settings → <strong>Recent changes</strong> goes further back. Started a workout by mistake: <strong>Cancel</strong>. Something wrong in a past workout: open it in History and tap <strong>Edit</strong>.'],
  ['swap', 'Free workout', 'Training with a friend, or not in the mood for the plan? Tap <strong>Free workout</strong> on the Workout tab, pick push, pull, legs or anything, and add exercises as you go. If it covered most of a plan day, the app asks whether to count it as that day.'],
  ['check', 'Supplements', 'On the Workout tab, under protein: <strong>Took all</strong>, or tap the ones you took. <strong>Edit list</strong> adds, renames, colours, pauses or removes them. In History, switch the calendar to <strong>Supplements</strong>: each petal is one supplement, always the same colour and place, with a tick when the day is full; a dot means not logged. Tap a row below to see only that one.'],
  ['swap', 'No gym today', 'On the Workout tab, tap <strong>No gym today? Train at home</strong>. Today\'s day opens with a home exercise for each gym one, for bodyweight or the dumbbells you own; tap one to change it. Pick <strong>Another body part</strong>, or <strong>Away until…</strong> when you travel. It counts as that day, your gym weights and records stay as they are, and at the end you see about how much of the gym day it gave you.'],
  ['clock', 'What to log', 'The Workout tab lists what is due: weight every 3 days, waist, arm and chest every 2 weeks, a photo every 4. They feed your two-week check-in, which suggests one change. Settings → <strong>Reminders</strong> turns each on or off, and makes a calendar file so your iPhone alerts you when the app is closed.'],
  ['clock', 'Sleep', 'In the morning the Workout tab asks how long you slept: one tap. With an Apple Watch, tap <strong>Fill it in from my Apple Watch</strong> and set up one shortcut; after that it brings in two weeks of sleep, steps, active calories and weight at a time (also under Settings → <strong>Apple Health and Watch</strong>). Missed a night? Tap the day in History. With 7 nights or more, your check-in uses the real hours.'],
  ['infoCircle', 'History and Progress', '<strong>History</strong> draws each day as one picture: the middle is the workout (dumbbell = full, bolt = light, runner = cardio), the ring is protein (green once you reach enough, dashes = not logged), the small moon is sleep (full from 7 hours, none = not logged). Tap a day to see or fix it. <strong>Progress</strong> charts each exercise (top set, 1RM, volume, reps and rest) and your bodyweight trend.'],
  ['check', 'Your data', 'Everything stays on this phone. Back up from <strong>Settings</strong> now and then, especially before deleting the app.']
];

function openGuide() {
  document.getElementById('guide-body').innerHTML = GUIDE.map(([ic, title, text]) => `
    <div class="guide-item">
      <span class="guide-ico">${ic === 'plan' ? ROW_ICONS.plan : icon(ic, 2.4)}</span>
      <div><div class="guide-title">${title}</div><div class="guide-text">${text}</div></div>
    </div>`).join('');
  openSheet('guide-sheet');
}
