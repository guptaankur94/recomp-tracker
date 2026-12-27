# Recomp tracker

A single-page workout tracker installed on an iPhone home screen. Plain HTML, CSS and JavaScript with no build step, served as static files (GitHub Pages). Data lives in the browser's localStorage on the phone.

## Files

- `index.html`: the page structure (header, screens, sheets, tab bar), `APP_VERSION`, and the list of style and script files.
- `styles/app.css`: the look, one built file (don't edit it). Its source is `ui/`: daisyUI 5 on Tailwind 4. `ui/app.css` has the two themes (`vivid-dark`, the default, and `vivid-light`; Settings → Appearance, `js/themes.js`, saved as `recomp_theme`), `ui/css/tokens.css` the tokens taken from them, `ui/css/*.css` the layout by area, `ui/css/look.css` then `vivid.css` the finishing rules (outside the layers, so they beat everything: never set a state colour on a shared class there). After any change to the look or to class names: `cd ui && npm install && npm run build`, then commit `styles/app.css`. The app itself still has no build step.
  - Rules of the look: every colour has one job. Accent (cyan): what to tap and what's live, one solid main button per screen, tinted buttons for the rest. Green: done / enough. Yellow: in progress / not enough. Kinds by where most sets go (`js/diary.js`): push blue, pull violet, legs pink; cardio, warm-ups and drop sets orange. Sleep moon blue (`--sleep`). Gold: goals and records. About five colours a screen, always with an icon, number or word too; surfaces stay mostly neutral. Four text sizes (13, 16, 20, 28; timer 40), sentence case, everything tappable 48 px or more. Use tokens and `.fam-…` (sets `--h`), never fixed colours. Fonts (`fonts/`): Space Grotesk, JetBrains Mono for numbers, Cormorant Garamond for page titles only. The owner found an earlier single-accent, airy version worse: it showed about a third less on Home. `look.test.js` checks sizes, contrast and cut-off labels in both themes.
  - The day picture (`dayGlyph` in `js/diary.js`) is the same everywhere: middle = workout (full, light, cardio), ring = protein (green once enough), dashes = not logged. The small moon beside the date = sleep (full from 7 h, thinner and yellow below, none = not logged). Home's week, History's month and a day's sheet use it.
  - `node ui/make-preview.js <folder>` makes a try-out copy with its own storage, to put under `preview/ui/`.
- `js/`: the behaviour, one file per feature (workout, rest timer, history, progress, plan, AI plan, setup, settings…). `js/data/` holds the exercise library, ready-made plans and the creator's original plan. `js/strength.js` works out starting weights from the log, Profile strength or bodyweight (one ratio per weighted library exercise in `STRENGTH`; add one with every new weighted exercise). `js/app.js` starts the app and loads last.
  - These are classic scripts sharing one global scope (inline `onclick` handlers call their functions), loaded in the order listed in `index.html`. Code that runs at load time may only use things from its own file or files listed before it.
  - The trainer: `js/week.js` (aim and minimum days, next day, quick workouts), `js/gear.js` (machine steps, own weight, seat), `js/sides.js` (left and right apart), `js/care.js` (joint check, and `suggestFor`, the one place every suggested weight comes from), `js/food.js` + `js/data/foods.js`, `js/sleep.js` (hours a night, and how its samples add up), `js/health.js` (one iPhone shortcut brings sleep, steps, active calories and weight from Apple Health), `js/trainer.js` (stuck lifts, lighter weeks, coming back, two-week check-in), `js/body.js` (tape and photos), `js/remind.js` (what's due to be logged, the calendar file), `js/free.js` (free workouts, and which plan day they stood in for), `js/undo.js` (undo and redo for everything), `js/edit.js` (correcting saved workouts).
  - What body data may change: the waist only beyond what the weight explains (about 1 cm per kg) and by at least 1.5 cm; an arm or chest only after 8 weeks, 3 readings and lifts that aren't climbing (a tape can't tell sooner); photos only through what the owner says they see. One calorie change, then two weeks without another (`kcalChangedLately`).
- `tests/web/`: browser checks for the web app (not loaded by the app, not in `ASSETS`).
- `sw.js`: offline support (it leaves `preview/` alone). `manifest.json`: home-screen name and icons. `images/`: icons and launch screens. `plans/`: saved plan files (not loaded by the app).
- `preview/`: the new app's browser build (generated, don't edit; see below). `404.html` sends reloaded `preview/…` addresses back into the preview. `.nojekyll` makes GitHub Pages serve its `_expo/` folder.

## What the owner wants (product principles)

The goal of every change: **log as seamlessly as possible, push for more work, keep rests strict.** Judge each change by it.

- **The screen never moves on its own when logging.** No automatic scrolling after a tick or when rest ends; what you tapped stays exactly where it was (re-draws are anchored on it). The only motion is the fold after the user calls an exercise done (fold and scroll as one eased motion).
- **One way to do a thing, everywhere.** Warm-ups log like working sets (inline fields, the same number pad, ✓); a done row taps open its menu. The set you're on has big − / + controls; later sets are one line that opens with a tap (the owner's choice, 2026-12-22). Don't hide controls beyond that: it once read as broken.
- **Decisions are the user's.** Nothing ends or folds by itself: the last set shows "Exercise complete / + 1 more set"; complete asks to confirm, then effort. A finished exercise asks what to change (effort, a set, add a set, show, reopen).
- **Logic like a trainer.** Rest belongs to the set it follows: planned → live (its − / + are the timer) → taken (recorded, locked). Drop sets belong to their set: "Drop set" under every ticked set (never only in a timing window: that made it vanish once the rest ended and read as removed), lighter (≈20 % off, then 15 %); the set's rest starts again after it unless that rest is already taken (then it stays as recorded); up to 3; on an exercise marked done it asks to reopen first. Effort is reps in reserve (easy 4+ = RPE 6, moderate 8, hard 9, all out 10); felt easy → next time a step heavier.
- **State colours mean one thing everywhere**: untouched = grey, logging now (the exercise ticked last, not called done; its superset partner too) = accent (`--accent`) with "Logging now", while the others are greyed, in progress but left for another = yellow (`--progress`), done (called done) = green (`--done`); always with a non-colour cue too (number, count, tick, label).
- **The app knows what you're logging.** Ticking a set or warm-up on another exercise asks first ("Switch from X?": log here / back to X; if every set of X is ticked: "Mark X done, log here"). Never silently, never a native pop-up.
- **Today's changes stay today**: move / reorder / long-press drag / do later / skip change only today's order (dated `active_d{n}_order`), never the plan; a superset pair moves as one.
- **Slips never become records.** Values save on every keystroke; impossible values are refused; unusual jumps (e.g. 525 for 52.5) ask first; a weighted exercise needs a weight. PRs are re-judged whenever a set changes.
- **Aim high, forgive one.** The week's target is always the full plan (5); the minimum (4) keeps the week. Never call a day optional or bonus. Quick workouts (3 key exercises, 30 min) count at most twice a week and always offer one more: turning up is praised, the full day stays the normal.
- **Free workouts are real workouts.** Picking exercises with a friend counts for the week, records and sets per muscle, and is matched to the plan muscle by muscle (a chest machine stands in for the bench press). The app asks which day it stood in for (from 60 % on, all days that fit, best first) and never decides; the same sets never count for two days.
- **One change at a time, in this order**: joint, recovery, turning up, food, then the exercise. A sore joint always blocks a weight increase. No second lighter week within 4 weeks, and lifts that are lower after a break aren't tiredness.
- **Gaps in plain sight, with the way back beside them.** The owner wants to feel it: History says how many workouts were missed and how many days were short of protein, in yellow and in words, always next to the next thing to do. Never red, "failed" or a lost streak (people stop opening apps that scold them).
- **Food is numbers, not verdicts**: protein first, no red, no "over", no streaks. A blank day is "not logged", never 0 g; the same target on rest days.
- **Sleep is hours, nothing more**: no score, no streak, no stages (chasing a perfect number harms sleep). What the owner types wins over the watch. A web app can't read Apple Health and a link from Shortcuts opens Safari (separate storage), so the shortcut copies raw samples and the app does the sums; the parser takes any date format. Home asks from 4 in the morning until it's logged.
- **From Apple Health, only what is used**: sleep, steps, active calories, weight; typed values win, an odd weight is left out, all one undoable step. Burned calories are shown as a guess and never change the food target (watches are often 15–25 % off); steps are shown without a goal. The shortcut is made from `SHORTCUT_TEXT` (iOS 27's "describe a shortcut") or by hand, so its lines vary: the parser must stay forgiving.
- **Say "the Workout tab", never "Home"**, to the owner and in the app: there is no tab called Home.
- **Ask for data only when it's due, and only for what is used.** Home's "To log" list: at most three, one tap each, "Later" until tomorrow, never during a workout. A home-screen web app can't ring while closed without a server, so alerts come from a calendar file.
- **Everything can be taken back.** ↶ on every screen undoes the last thing done, with Redo; an empty workout has Cancel, one with sets can be thrown away; saved workouts can be corrected. `js/undo.js` records what each real tap writes to the owner's data (keys in `UNDO_DATA` and the workout draft), so a new feature gets undo for free: add a new data key there, write within half a second of the tap, and show a toast that names the change (it becomes the step's name). What the app writes by itself is never a step. Badges given under older record rules change only where a correction changes the answer.
- **Explain, don't impose.** Every Coach tip says why; smart suggestions are one tap and undoable; nothing is uploaded.
- **Private stays private**: health, body and gym details never go into the repo (it's public), tests or commit messages. Features are generic; the owner's own plan is a file they import (it can carry `care`, `targets`, `milestones`, `program`).
- **Expertise hats on by default**: for anything needing judgement, first think as a small committee of masters from every field that matters (coach, psychologist, information designer, sceptic…), use evidence, settle the disagreements, then act. The owner shouldn't have to ask.
- The owner writes in plain language and often from the gym: answer in short plain words, list what changed and what was found, say what couldn't be checked (real iPhone keyboard, Live Activities).

## Lessons from building it (how to work here)

- **Reproduce first.** Write the failing check in `tests/web/` (use the user's exact scenario: e.g. another exercise already open), see it fail, then fix; it stays as a regression check (`regressions.test.js`).
- **Nothing vanishes.** A control may leave the screen only when something replaces it on purpose (fields → a ticked row that taps to edit, a live rest → the rest taken). Drop sets once showed only during a rest, and the warm-up row and goal went when the last set was ticked: both read as "removed". `vanish.test.js` snapshots an exercise's controls at every logging step; add new controls there.
- **Check motion frame by frame**, not just the end state: `stillness.test.js` records every frame after each kind of logging tap; a "fold" once snapped in one frame and passed end-state checks. Measure scroll too, and row heights when an element changes state (every state the same height).
- **The app anchors scroll itself**: `overflow-anchor: none` turns off the browser's own scroll anchoring, which fought it and moved the page by ~117 px about one run in three; a `#scroll-room` spacer under the workout keeps a short page from being pulled when something below shrinks. Run motion checks several times: some movement is intermittent.
- **Re-query elements after a frame**: a re-draw detaches old nodes, and a detached node measures as 0 (the pad once scrolled the page 117 px to "reveal" a field that had been replaced). In `requestAnimationFrame`/timeouts, look elements up again by id and check `isConnected`.
- **Global class names clash**: `.live` is the workout panel; a `rest-stepper live` inherited its padding. Name new state classes uniquely (`rest-live`).
- **Load order**: scripts share one scope; code running at load can only use earlier files (`currentView` lives in `navigation.js`, loaded after `workout.js`). Check the DOM instead, or call at runtime.
- **Number formatting**: `fmtNum` rounds to one decimal (1.25 → 1.3); use exact values where precision matters (plates).
- **Fresh sessions**: the container can start on an old branch with `CLAUDE.md` "missing": `git fetch origin main && git checkout -B main origin/main`. The scratchpad is wiped on restarts; keep tests in `tests/web/`.
- **Simulate the weeks**: `sim.test.js` trains 12 weeks through the real code and checks that everything still agrees; it caught wrong advice no single check would. Extend it when a rule depends on history.
- A machine's own weight (`tare`) means 0 kg can be a real set: use `tareOf`/`withTare` before comparing or dividing by loads.
- **Test-writing pitfalls**: the undo recorder only hears real taps (`page.click`), not functions called through `page.evaluate`, and a step closes 500 ms after the tap; seed history after the plan has loaded (names must match `getAllExercisesForDay`); don't `await` a function that waits on a dialog; stop an earlier frame-recording loop before starting the next; jump the fake clock with `setSystemTime` (not `runFor` over hours); `scrollWidth` counts clipped overflow, so test real sideways movement (`sideScroll`).
- Touch behaves differently from a mouse (the browser scrolls, iOS long-press shows a callout): test touch gestures with CDP `Input.dispatchTouchEvent` (see `drag.test.js`), not only `page.mouse`.
- Only one exercise is open at a time (focus mode): to type into another exercise in a test, `focusExercise(i)` first; `logSet()` and `completeExercise()` in `helpers.js` do the usual steps.

## How changes go live

The owner wants every change in the app immediately:

- Test each change, then commit and push it straight to `main`. Don't open pull requests unless asked.
- The phone picks it up on next launch through the "Update ready · Reload" toast.
- Bump `APP_VERSION` in `index.html` (date-based, e.g. `2026.10.16` or `2026.10.16b`) with every pushed change. Settings shows it, and the app's update check compares it, so people can tell which version they're on.
- When a change adds, renames or removes a file the app needs (style, script, image), update `index.html` and `ASSETS` in `sw.js`, and bump `CACHE`.

## Before pushing

- Run `sh tests/web/run.sh` (all, 3 at a time; or name some: `run.sh week food`): the web app's browser checks (`tests/web/*.test.js`, shared set-up in `helpers.js`) serve the folder and drive it at iPhone size (390×844) in headless Chromium with Playwright. Add checks there for new features, and keep them passing.
- For anything they don't cover yet, serve the folder (`python3 -m http.server`) and drive it at 390×844 yourself.
- Check there are no page errors and that no native `alert`, `confirm` or `prompt` popups appear. The app uses its own toasts and sheets.
- Keep existing localStorage keys and saved-history fields readable; old data must keep working.

## The new app (`mobile/`)

The iPhone/Android rebuild in Expo (React Native) + TypeScript, headed for the App Store and Google Play. See `mobile/README.md`.

**Paused (owner's decision, 2026-10-30): new features go into the web app only.** Don't change `mobile/` for new features; instead add a line for each web change the new app will need to `mobile/PORTING.md`. When the Apple Developer account is ready, port the list in one batch, bring the parity tests up to date, rebuild the preview, and put `'js/**'` back in the push paths of `.github/workflows/app-checks.yml` (taken out so web-only changes don't fail the parity tests meanwhile). Until then the parity tests may fail for logic that has moved on in `js/`; that's expected, and is fixed by the batch port.

- Logic lives in `mobile/src/core` with no screens or storage. `npm test` there runs parity tests that load the web app's own `js/` files and check the new core gives the same answers. Keep them passing; when web app logic changes, change the core to match.
- Data in `mobile/src/core/data` is generated from `js/data` with `npm run export-web-data`; don't edit it by hand.
- Expo changes every SDK: follow `mobile/AGENTS.md`. Install packages with `npx expo install` (add `EXPO_OFFLINE=1` here, since api.expo.dev is blocked). Run `npx tsc --noEmit` and `npx expo lint` before pushing.
- Browser checks: `npx expo export --platform web && sh e2e/run.sh` (here: `PLAYWRIGHT=/opt/node22/lib/node_modules/playwright CHROMIUM=/opt/pw-browsers/chromium-1194/chrome-linux/chrome`). Keep them passing and add checks for new screens.
- Preview: `npx expo export --platform web`, serve it with `python3 scripts/serve-web.py dist 8792` (plain `http.server` won't do: browser SQLite needs extra headers), and drive it at 390×844 in Playwright.
- Data lives in SQLite (`mobile/src/data`). Schema changes go in a new entry at the end of `MIGRATIONS` in `db.ts`; never edit one that has shipped.
- Use `aria-*` props (`aria-checked`, `aria-selected`, `aria-expanded`) rather than `accessibilityState`, which the web build ignores.
- Changes only inside `mobile/` don't touch the web app, so they don't bump `APP_VERSION`.
- Browser preview on GitHub Pages (`/recomp-tracker/preview/`): `npm run build-preview` in `mobile/` rebuilds `../preview`; commit it when the app changes. It works without special headers through `mobile/public/coi-sw.js`; test it with `e2e/preview.js` against a server that behaves like Pages (plain files, `404.html` for missing paths).
- GitHub runs `.github/workflows/app-checks.yml` (tests, typecheck, lint) on every push touching `mobile/` or `js/`. `ios-beta.yml` builds for TestFlight when started by hand (see `mobile/RELEASING.md`).
