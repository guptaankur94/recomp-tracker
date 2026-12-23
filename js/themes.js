/* Appearance: dark (default) and light, both daisyUI themes defined in ui/app.css. This file remembers the choice and
   draws the picker in Settings → Appearance. A name saved by an older version reads as light if it says so, else dark. */

const THEME_KEY = 'recomp_theme';

const THEMES = [
  { id: 'vivid-dark', name: 'Dark', tagline: 'Easy on the eyes in the gym', bar: '#0B0C0E' },
  { id: 'vivid-light', name: 'Light', tagline: 'For daylight', bar: '#F3F1EC' }
];

function currentThemeId() {
  const id = localStorage.getItem(THEME_KEY);
  return /light$/.test(id || '') ? 'vivid-light' : 'vivid-dark';
}

// Sets the theme on the page (the head script already did this before the first paint) and the browser bar colour
function applyTheme(id) {
  const theme = THEMES.find(t => t.id === id) || THEMES[0];
  document.documentElement.dataset.theme = theme.id;
  document.querySelector('meta[name="theme-color"]').setAttribute('content', theme.bar);
}

// Each card is drawn in its own theme (daisyUI themes nest)
function themeCardHtml(t, selected) {
  return `
    <button class="theme-card ${selected ? 'on' : ''}" data-theme="${t.id}" role="radio" aria-checked="${selected}" onclick="pickTheme('${t.id}')" aria-label="${t.name} theme. ${t.tagline}">
      <span class="theme-sample"><b>Bench</b><span>50 kg × 8</span><progress class="progress progress-primary" value="70" max="100" aria-hidden="true"></progress></span>
      <span class="theme-card-text"><span class="theme-card-name">${t.name}</span><span class="theme-card-sub">${t.tagline}</span></span>
    </button>`;
}

function renderThemeSheet() {
  const current = currentThemeId();
  document.getElementById('theme-list').innerHTML = THEMES.map(t => themeCardHtml(t, t.id === current)).join('');
}

function openThemeSheet() {
  renderThemeSheet();
  openSheet('theme-sheet');
}

function pickTheme(id) {
  localStorage.setItem(THEME_KEY, id);
  applyTheme(id);
  renderThemeSheet();
  haptic('light');
  if (!document.getElementById('view-settings').hidden) renderSettings();
}

function themeName() {
  return (THEMES.find(t => t.id === currentThemeId()) || THEMES[0]).name;
}

applyTheme(currentThemeId());
