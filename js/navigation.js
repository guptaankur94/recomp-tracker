/* Switching sections, and the header. */

const VIEW_ORDER = ['plan', 'history', 'workout', 'progress', 'settings'];

function switchView(viewName) {
  const from = currentView;
  if (viewName !== currentView) window.scrollTo(0, 0);
  currentView = viewName;
  if (from !== viewName) {
    const view = document.getElementById(`view-${viewName}`);
    const dir = VIEW_ORDER.indexOf(viewName) > VIEW_ORDER.indexOf(from) ? 'enter-right' : 'enter-left';
    view.classList.remove('enter-right', 'enter-left');
    void view.offsetWidth;
    view.classList.add(dir);
    view.addEventListener('animationend', () => view.classList.remove(dir), { once: true });
  }
  updateHeader();
  closePad();
  ['workout', 'plan', 'history', 'progress', 'settings'].forEach(name => {
    document.getElementById(`view-${name}`).hidden = viewName !== name;
    const tab = document.getElementById(`tab-nav-${name}`);
    tab.classList.toggle('active', viewName === name);
    tab.classList.toggle('dock-active', viewName === name);
    if (viewName === name) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  syncHeaderVisibility();
  // Fill the section a frame later, so building it can't stall the tab's own feedback
  if (from !== viewName) return requestAnimationFrame(() => requestAnimationFrame(() => renderViewContent(viewName)));
  renderViewContent(viewName);
}

function renderViewContent(viewName) {

  if (viewName === 'history') {
    renderCalendarAndHistory();
  } else if (viewName === 'progress') {
    renderProgress();
  } else if (viewName === 'settings') {
    renderSettings();
  } else if (viewName === 'plan') {
    renderPlanView();
  }
}

function shiftCalendarMonth(delta) {
  if (calendarMonthOffset + delta > 0) return;
  calendarMonthOffset += delta;
  renderCalendarAndHistory();
}

let currentView = 'workout';

// Large title per tab; the Workout tab greets you, with the date and the week of your program.
function updateHeader() {
  const profile = getProfile();
  const goal = getGoalKg();
  const now = new Date();
  const hour = now.getHours();
  const part = hour < 5 ? 'evening' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const program = programStatus(getProgram());
  const name = profile && profile.name ? profile.name.split(' ')[0] : '';
  const views = {
    workout: { kicker: `${now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}${program && !program.ended ? ` · Week ${program.week} of ${program.weeks}` : ''}`, title: `Good ${part}${name ? `, ${name}` : ''}` },
    plan: { kicker: 'Yours to change', title: 'Your Plan' },
    history: { kicker: getPlanName(), title: 'History' },
    progress: { kicker: goal ? `Goal ${fmtNum(goal)} kg` : 'Your trends', title: 'Progress' },
    settings: { kicker: getPlanName(), title: 'Settings' }
  };
  const v = views[currentView] || views.workout;
  document.getElementById('header-kicker').textContent = v.kicker;
  document.getElementById('header-title').textContent = v.title;
  const avatar = document.getElementById('header-avatar');
  avatar.hidden = currentView === 'settings';
  avatar.innerHTML = name
    ? escapeHtml(name[0].toUpperCase())
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.4-3.6 4.2-5.2 7.5-5.2s6.1 1.6 7.5 5.2"/></svg>';
}
