// Point d'entrée : état, navigation, délégation d'événements, infobulle.

import { lang } from './i18n.js'; // en premier : la langue est fixée avant que les autres modules préparent leurs textes
import { load, save, defaultSettings } from './storage.js';
import { generateDemo } from './demo.js';
import { lastNightKey, esc } from './util.js';
import { isNative, call, syncHealth, syncScreenTime, pushFilters } from './native.js';
import { applyTheme, initTheme } from './theme.js';
import * as onboarding from './views/onboarding.js';
import * as today from './views/today.js';
import * as filtersView from './views/filters.js';
import * as screenView from './views/screen.js';
import * as calendar from './views/calendar.js';
import * as statsView from './views/stats.js';
import * as widgets from './views/widgets.js';
import * as settingsView from './views/settings.js';
import * as editor from './views/editor.js';
import { nightView, weekView } from './views/night.js';
import './sheet-swipe.js'; // fermer les fenêtres du bas en les faisant glisser

// App iOS : le widget et l'écran de blocage suivent la langue de l'app
if (isNative) call('setLang', { lang }).catch(() => {});

const VIEWS = { today, filters: filtersView, calendar, stats: statsView, settings: settingsView, screen: screenView, night: nightView, week: weekView };
// Vues sans onglet : on garde l'onglet du parent allumé
const PARENT_TAB = { screen: 'today', night: 'today', week: 'today' };
// Anciens liens #widgets → Stats (les widgets y sont présentés)
const ALIASES = { widgets: 'stats' };
const viewFromHash = () => { const h = location.hash.slice(1); return ALIASES[h] || (h in VIEWS ? h : null); };
const TABS = [
  { id: 'today', label: 'Nuit', icon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>' },
  { id: 'filters', label: 'Filtres', icon: '<path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6L12 3Z"/><path d="m9 12 2 2 4-4"/>' },
  { id: 'calendar', label: 'Calendrier', icon: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>' },
  { id: 'stats', label: 'Stats', icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
  { id: 'settings', label: 'Réglages', icon: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>' },
];

const stored = load();
const state = {
  settings: stored?.settings || defaultSettings(),
  nights: stored?.nights || {},
  events: stored?.events || {},
  filters: stored?.filters || [],
  breaks: stored?.breaks || [],   // pauses et exceptions prises sur les filtres
  pauses: stored?.pauses || {},   // fin de pause par filtre (ms)
  usage: stored?.usage || {},     // temps d'écran nocturne par nuit
  dayUsage: stored?.dayUsage || {}, // temps d'écran par jour (date → minutes)
  ruleState: stored?.ruleState || {}, // état du jour des règles (minutes, ouvertures, session)
  view: viewFromHash() || 'today',
  ui: { statsRange: '7', calMonth: lastNightKey().slice(0, 7), ob: { step: 0 }, modal: null, filterDraft: null },
};

const app = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');

const ctx = {
  state,
  render,
  renderModal: () => renderModal(),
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
  /** App iOS : un widget Nocta est-il déjà sur l'écran d'accueil ou verrouillé ? */
  async refreshWidgetStatus() {
    if (!isNative) return null;
    try {
      const families = (await call('widgetInfo')) || [];
      const installed = families.length > 0;
      if (installed !== !!state.settings.widgetInstalled || families.length !== state.settings.widgetCount) {
        state.settings.widgetInstalled = installed;
        state.settings.widgetCount = families.length;
        save(state);
        if (state.ui.modal?.type !== 'widget-guide') render();
      }
      return families.length;
    } catch { return null; /* ancienne version de l'app : on ignore */ }
  },
  /** Guide ouvert : un widget de plus qu'à l'ouverture ? → « Widget ajouté ✓ » puis fermeture */
  async checkNewWidget() {
    const m = state.ui.modal;
    if (m?.type !== 'widget-guide' || m.status === 'success') return false;
    const n = await ctx.refreshWidgetStatus();
    if (n == null || n <= (m.baseline || 0)) return false;
    m.status = 'success';
    renderModal();
    setTimeout(() => {
      if (state.ui.modal === m) { state.ui.modal = null; renderModal(); }
      render(); // la carte Widgets passe en bas de Stats
    }, 1800);
    return true;
  },
  loadDemo() {
    const demo = generateDemo({ latencyMin: state.settings.latencyMin, settings: state.settings });
    state.nights = demo.nights;
    state.events = demo.events;
    state.usage = demo.usage;
    state.dayUsage = demo.dayUsage;
    state.ruleState = demo.ruleState;
    state.breaks = demo.breaks;
    state.pauses = {};
    if (!state.filters.length) state.filters = demo.filters;
    state.settings.trackingSince = demo.trackingSince;
    state.settings.nightPicked = state.settings.nightPicked || { apps: 0, categories: 12, domains: 0 };
  },
};

function render() {
  if (!state.settings.onboarded) {
    app.innerHTML = onboarding.render(ctx);
    syncSlots();
    return;
  }
  const v = VIEWS[state.view];
  app.innerHTML = `
    <main class="view view-${state.view}">${v.render(ctx)}</main>
    <nav class="tabbar" aria-label="Navigation">
      ${TABS.map((t) => `
        <button class="tab ${t.id === (PARENT_TAB[state.view] || state.view) ? 'on' : ''}" data-action="go" data-view="${t.id}" aria-current="${t.id === state.view ? 'page' : 'false'}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${t.icon}</svg>
          <span>${t.label}</span>
        </button>`).join('')}
    </nav>`;
  v.mounted?.(ctx); // la vue finit sa mise en place une fois dans la page (carrousels…)
  syncSlots();
}

function modalHtml(m) {
  if (m?.type === 'editor') return editor.render(ctx, m.key);
  if (m?.type === 'filter') return filtersView.renderEditor(ctx);
  if (m?.type === 'widget-guide') return widgets.renderGuide(ctx);
  if (m?.type === 'sobriety') return today.renderSobrietySheet(ctx);
  return '';
}

let shownModal = null;
function renderModal() {
  const m = state.ui.modal;
  const html = modalHtml(m);
  const sheet = modalRoot.querySelector('.sheet');
  // Même fenêtre déjà ouverte : on remplace seulement son contenu (pas d'animation
  // rejouée, défilement et focus conservés) — sinon l'écran « saute » à chaque tap.
  if (m && sheet && shownModal === m) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const next = tpl.content.querySelector('.sheet');
    if (next) {
      const scroll = sheet.scrollTop;
      const focused = document.activeElement?.closest('.sheet') ? document.activeElement.dataset.field : null;
      sheet.className = next.className;
      sheet.innerHTML = next.innerHTML;
      sheet.scrollTop = scroll;
      if (focused) sheet.querySelector(`[data-field="${focused}"]`)?.focus();
      return;
    }
  }
  shownModal = m;
  modalRoot.innerHTML = html;
  document.body.classList.toggle('modal-open', !!m);
  syncSlots();
}

// App iOS : vue native (top 5 du temps d'écran) posée sur l'emplacement réservé par la page.
// On transmet sa position dans le document ; elle est cachée si une fenêtre s'ouvre.
let lastSlot = '';
function syncSlots() {
  if (!isNative) return;
  requestAnimationFrame(() => {
    const el = document.querySelector('[data-native-slot]');
    let msg = { name: 'top5', visible: false };
    if (el && !state.ui.modal) {
      const r = el.getBoundingClientRect();
      // tabbar : hauteur de la barre d'onglets, que la vue native ne doit pas recouvrir
      const tabbar = document.querySelector('.tabbar')?.getBoundingClientRect().height || 0;
      msg = { name: el.dataset.nativeSlot, visible: true, x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height, tabbar };
    }
    const key = JSON.stringify(msg);
    if (key === lastSlot) return;
    lastSlot = key;
    call('slot', msg).catch(() => {});
  });
}
window.addEventListener('resize', syncSlots);
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(syncSlots).observe(document.getElementById('app'));

// Délégation : chaque élément data-action="nom" appelle actions[nom] du module concerné
const shared = {
  go: (el) => ctx.go(el.dataset.view),
  edit: (el) => ctx.openEditor(el.dataset.key || null),
  'close-modal': () => ctx.closeModal(),
};
function findAction(name) {
  if (shared[name]) return shared[name];
  const mods = [editor, onboarding, widgets, ...Object.values(VIEWS)];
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
  if (e.key === 'Escape' && state.ui.modal) { state.ui.filterDraft = null; ctx.closeModal(); }
});
window.addEventListener('hashchange', () => {
  const v = viewFromHash();
  if (v && v !== state.view) { state.view = v; render(); }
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
  if (!isNative || !state.settings.onboarded) return;
  // Temps d'écran : à chaque retour dans l'app (léger)
  syncScreenTime(state).then(() => { save(state); render(); }).catch(() => {});
  ctx.refreshWidgetStatus();
  if (state.settings.source !== 'health' || Date.now() - lastAutoSync < 10 * 60_000) return;
  lastAutoSync = Date.now();
  ctx.syncHealth(14).catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  autoSync();
  watchWidget();
});

// Retour dans l'app avec le guide ouvert : iOS peut mettre un instant à enregistrer
// le nouveau widget, on vérifie toutes les 1,5 s pendant 15 s.
let widgetWatch = null;
function watchWidget() {
  if (!isNative || state.ui.modal?.type !== 'widget-guide') return;
  clearInterval(widgetWatch);
  let tries = 0;
  const tick = async () => {
    tries++;
    if (await ctx.checkNewWidget() || tries >= 10 || state.ui.modal?.type !== 'widget-guide') clearInterval(widgetWatch);
  };
  tick();
  widgetWatch = setInterval(tick, 1500);
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

applyTheme(state.settings); // tout de suite, pour éviter un flash de la mauvaise couleur
initTheme(state, () => save(state));
render();
renderModal();
autoSync();
if (isNative) {
  save(state); // pousse le snapshot au widget dès l'ouverture
  if (state.filters.length) pushFilters(state).catch(() => {}); // replanifie les filtres
}
// Le statut des filtres (actif, en pause…) change avec l'heure
setInterval(() => { if (!state.ui.modal && (state.view === 'filters' || state.view === 'today')) render(); }, 60_000);
