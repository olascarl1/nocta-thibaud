// Aperçus des widgets iPhone, alimentés par le même « snapshot » que
// le futur widget WidgetKit lira dans l'App Group.
import { LEVELS } from '../thresholds.js';
import { fmtDur, fmtClock, DOW_LETTER, dowMon } from '../util.js';
import { widgetSnapshot } from '../storage.js';
import { isNative } from '../native.js';

const byId = Object.fromEntries(LEVELS.map((l) => [l.id, l]));
const flame = '<svg viewBox="0 0 24 24" class="flame" aria-hidden="true"><path fill="currentColor" d="M12 2s5 4.5 5 10a5 5 0 0 1-10 0c0-2.4 1.3-4 2.4-5 .1 1.8 1 3 2.1 3.4C11 8 12 5 12 2Z"/></svg>';

function small(w) {
  if (!w.last) return '<div class="wg wg-s"><span class="muted">Aucune nuit</span></div>';
  const lv = byId[w.last.level];
  return `<div class="wg wg-s" style="--c:${lv.color}">
    <div class="wg-top"><span class="wg-dot"></span><span class="wg-cap">Cette nuit</span></div>
    <b class="num wg-big">${fmtDur(w.last.min)}</b>
    <span class="wg-lv">${lv.name} · ${lv.label}</span>
    <span class="wg-foot">${flame}${w.streak} nuit${w.streak > 1 ? 's' : ''}</span>
  </div>`;
}

function medium(w) {
  const max = Math.max(...w.week.map((d) => d.min || 0), 480);
  return `<div class="wg wg-m">
    <div class="wg-left">
      ${small(w).replace('wg wg-s', 'wg-inner')}
    </div>
    <div class="wg-right">
      <div class="wg-bars">${w.week.map((d) => `
        <div class="wg-col"><div class="wg-track"><i style="height:${d.min ? Math.max(10, (100 * d.min) / max) : 0}%;background:${d.level ? byId[d.level].color : 'transparent'}"></i></div>
        <span>${DOW_LETTER[dowMon(d.key)]}</span></div>`).join('')}</div>
      <div class="wg-sum"><span>Moy. 7 j</span><b class="num">${w.avg7 ? fmtDur(w.avg7) : '—'}</b><span>Qualité</span><b class="num">${w.quality7 ?? '—'}%</b></div>
    </div>
  </div>`;
}

function lockCircle(w) {
  const lv = w.last ? byId[w.last.level] : null;
  const p = w.last ? Math.min(1, w.last.min / 480) : 0;
  const r = 26, c = 2 * Math.PI * r;
  return `<div class="lk lk-c"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="${r}" stroke="rgba(255,255,255,.25)" stroke-width="5" fill="none"/>
    <circle cx="32" cy="32" r="${r}" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-dasharray="${c * p} ${c}" transform="rotate(-90 32 32)"/></svg>
    <span class="num">${w.last ? fmtDur(w.last.min) : '—'}</span>${lv ? '' : ''}</div>`;
}

function lockRect(w) {
  if (!w.last) return '';
  const lv = byId[w.last.level];
  return `<div class="lk lk-r"><b>${fmtDur(w.last.min)} · ${lv.name}</b><span>${fmtClock(w.last.bed)} → ${fmtClock(w.last.wake)}</span><span>${w.streak} nuit${w.streak > 1 ? "s" : ""} d’affilée</span></div>`;
}

export const MAX_DISMISSALS = 3;

/** La carte Widgets est-elle mise en avant en haut de Stats ? */
export function widgetFirst(state) {
  return !state.settings.widgetInstalled && (state.settings.widgetDismissals || 0) < MAX_DISMISSALS;
}

/** Aperçu des widgets avec tes vraies données (fond façon écran d'accueil) */
function showcase(w, { full = false } = {}) {
  if (!full) {
    return `<div class="wg-showcase">
      ${small(w)}
      <div class="wg-lock-col">${lockRect(w)}${lockCircle(w)}</div>
    </div>`;
  }
  return `<div class="phone">
      <div class="phone-screen">
        <div class="lock-time num">07:12</div>
        <div class="lock-row">${lockCircle(w)}${lockRect(w)}</div>
        <div class="home-grid">
          ${small(w)}
          <div class="apps">${['#2F6BFF', '#8B5CF6', '#1c1c24', '#8CE04A'].map((c) => `<i style="background:${c}"></i>`).join('')}</div>
          ${medium(w)}
        </div>
      </div>
    </div>`;
}

/** Section Widgets de l'écran Stats : en haut (proposition) ou en bas (présentation) */
export function widgetSection(ctx, { top }) {
  const { settings } = ctx.state;
  const w = widgetSnapshot(ctx.state);
  if (top) {
    return `<section class="card widget-promo">
      <div class="card-head"><h2>Ta nuit sur l’écran d’accueil</h2><span class="pill sm" style="--c:#8B5CF6">Widget</span></div>
      <p class="sub">Durée, couleur et série en un coup d’œil, sans ouvrir Nocta. Écran d’accueil et écran verrouillé.</p>
      ${showcase(w)}
      <div class="btn-row">
        <button class="btn ghost" data-action="widget-later">Plus tard</button>
        <button class="btn primary" data-action="widget-add">Ajouter un widget</button>
      </div>
    </section>`;
  }
  return `<section class="card widget-bottom">
    <div class="card-head"><h2>Widgets</h2>${settings.widgetInstalled ? '<span class="pill sm" style="--c:#8CE04A">Installé</span>' : ''}</div>
    <p class="sub">${settings.widgetInstalled ? 'Ton widget Nocta est en place. Il se met à jour à chaque nuit synchronisée.' : 'Écran d’accueil et écran verrouillé, avec tes vraies données.'}</p>
    ${showcase(w, { full: true })}
    <div class="btn-col"><button class="btn" data-action="widget-add">${settings.widgetInstalled ? 'Ajouter un autre widget' : 'Ajouter un widget'}</button></div>
  </section>`;
}

/** Guide d'ajout (fenêtre du bas). iOS ne permet pas à une app d'ajouter un widget elle-même. */
export function renderGuide() {
  const steps = isNative
    ? [
      ['Écran d’accueil', 'Appui long sur un espace vide jusqu’à ce que les icônes bougent.'],
      ['Bouton « Modifier » › « Ajouter un widget »', 'En haut à gauche de l’écran.'],
      ['Cherche « Nocta »', 'Choisis la taille petite ou moyenne, puis « Ajouter le widget ».'],
      ['Écran verrouillé (optionnel)', 'Appui long sur l’écran verrouillé › Personnaliser › touche la zone des widgets › Nocta.'],
    ]
    : [
      ['Installe d’abord Nocta', 'Les widgets iPhone ne sont disponibles que dans l’app Nocta pour iPhone.'],
      ['En attendant : l’écran d’accueil', 'Dans Safari, bouton Partager › « Sur l’écran d’accueil » pour ouvrir Nocta en plein écran.'],
    ];
  return `
    <div class="modal-backdrop" data-action="close-modal"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="wg-title">
      <div class="sheet-grip"></div>
      <h2 id="wg-title">Ajouter un widget</h2>
      <ol class="how">${steps.map(([t, d], i) => `
        <li><span class="how-ic" style="--c:${['#2F6BFF', '#8B5CF6', '#8CE04A', '#FFD84D'][i]}">${i + 1}</span><div><b>${t}</b><span>${d}</span></div></li>`).join('')}
      </ol>
      <div class="btn-row">
        <button class="btn ghost" data-action="close-modal">Fermer</button>
        ${isNative ? '<button class="btn primary" data-action="widget-done">C’est fait</button>' : ''}
      </div>
    </div>`;
}

export const actions = {
  'widget-add': (el, ctx) => { ctx.state.ui.modal = { type: 'widget-guide' }; ctx.renderModal(); },
  'widget-later': (el, ctx) => {
    ctx.state.settings.widgetDismissals = (ctx.state.settings.widgetDismissals || 0) + 1;
    ctx.persist();
    ctx.render();
  },
  'widget-done': async (el, ctx) => {
    ctx.closeModal();
    await ctx.refreshWidgetStatus();
  },
};
