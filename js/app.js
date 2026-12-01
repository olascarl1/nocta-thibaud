// Point d'entrée : état, navigation, délégation d'événements, infobulle.

import { load, save, defaultSettings } from './storage.js';
import { generateDemo } from './demo.js';
import { lastNightKey, esc } from './util.js';
import { isNative, syncHealth } from './native.js';
import * as onboarding from './views/onboarding.js';
import * as today from './views/today.js';
import * as calendar from './views/calendar.js';
import * as statsView from './views/stats.js';
import * as widgets from './views/widgets.js';
import * as settingsView from './views/settings.js';
import * as editor from './views/editor.js';

const VIEWS = { today, calendar, stats: statsView, widgets, settings: settingsView };
const TABS = [
  { id: 'today', label: 'Nuit', icon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>' },
  { id: 'calendar', label: 'Calendrier', icon: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>' },
  { id: 'stats', label: 'Stats', icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
  { id: 'widgets', label: 'Widgets', icon: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="17" height="7" rx="2"/>' },
  { id: 'settings', label: 'Réglages', icon: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>' },
];

const stored = load();
const state = {
  settings: stored?.settings || defaultSettings(),
  nights: stored?.nights || {},
  events: stored?.events || {},
  view: (location.hash.slice(1) in VIEWS) ? location.hash.slice(1) : 'today',
  ui: { statsRange: 30, calMonth: lastNightKey().slice(0, 7), ob: { step: 0 }, modal: null },
};

const app = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');

const ctx = {
  state,
  render,
  persist() { save(state); },
  go(view) { state.view = view; location.hash = view; render(); window.scrollTo(0, 0); },
  openEditor(key) { state.ui.modal = { type: 'editor', key }; renderModal(); },
  closeModal() { state.ui.modal = null; renderModal(); },
  async syncHealth(days = 30) {
    const res = await syncHealth(state, days);
    save(state);
    render();
    return res;
  },
  loadDemo() {
    const { nights, events } = generateDemo({ latencyMin: state.settings.latencyMin });
    state.nights = nights;
    state.events = events;
  },
};

function render() {
  if (!state.settings.onboarded) {
    app.innerHTML = onboarding.render(ctx);
    return;
  }
  const v = VIEWS[state.view];
  app.innerHTML = `
    <main class="view view-${state.view}">${v.render(ctx)}</main>
    <nav class="tabbar" aria-label="Navigation">
      ${TABS.map((t) => `
        <button class="tab ${t.id === state.view ? 'on' : ''}" data-action="go" data-view="${t.id}" aria-current="${t.id === state.view ? 'page' : 'false'}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${t.icon}</svg>
          <span>${t.label}</span>
        </button>`).join('')}
    </nav>`;
}

function renderModal() {
  const m = state.ui.modal;
  modalRoot.innerHTML = m?.type === 'editor' ? editor.render(ctx, m.key) : '';
  document.body.classList.toggle('modal-open', !!m);
}

// Délégation : chaque élément data-action="nom" appelle actions[nom] du module concerné
const shared = {
  go: (el) => ctx.go(el.dataset.view),
  edit: (el) => ctx.openEditor(el.dataset.key || null),
  'close-modal': () => ctx.closeModal(),
};
function findAction(name) {
  if (shared[name]) return shared[name];
  const mods = [editor, onboarding, ...Object.values(VIEWS)];
  for (const m of mods) if (m.actions?.[name]) return m.actions[name];
  return null;
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = findAction(el.dataset.action);
  if (fn) { e.preventDefault(); fn(el, ctx, e); }
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  const fn = findAction(el.dataset.change);
  if (fn) fn(el, ctx, e);
});
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-input]');
  if (!el) return;
  const fn = findAction(el.dataset.input);
  if (fn) fn(el, ctx, e);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.ui.modal) ctx.closeModal();
});
window.addEventListener('hashchange', () => {
  const v = location.hash.slice(1);
  if (v in VIEWS && v !== state.view) { state.view = v; render(); }
});

// Infobulle partagée par tous les graphiques
const tipEl = document.getElementById('tip');
function showTip(target, x, y) {
  tipEl.innerHTML = target.dataset.tip.split('\n').map((l, i) => (i === 0 ? `<strong>${esc(l)}</strong>` : `<span>${esc(l)}</span>`)).join('');
  tipEl.hidden = false;
  const r = tipEl.getBoundingClientRect();
  const left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2));
  const top = y - r.height - 14 < 8 ? y + 18 : y - r.height - 14;
  tipEl.style.transform = `translate(${left}px, ${top}px)`;
}
document.addEventListener('pointermove', (e) => {
  const t = e.target.closest?.('[data-tip]');
  if (t) showTip(t, e.clientX, e.clientY);
  else tipEl.hidden = true;
});
document.addEventListener('pointerdown', (e) => {
  const t = e.target.closest?.('[data-tip]');
  if (t && e.pointerType !== 'mouse') showTip(t, e.clientX, e.clientY);
});
document.addEventListener('scroll', () => { tipEl.hidden = true; }, { passive: true });

// Synchro silencieuse avec Santé (app iOS) : au lancement et au retour dans l'app
let lastAutoSync = 0;
function autoSync() {
  if (!isNative || !state.settings.onboarded || state.settings.source !== 'health') return;
  if (Date.now() - lastAutoSync < 10 * 60_000) return;
  lastAutoSync = Date.now();
  ctx.syncHealth(14).catch(() => {});
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoSync(); });

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

render();
renderModal();
autoSync();
if (isNative) save(state); // pousse le snapshot au widget dès l'ouverture
