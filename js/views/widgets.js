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

/** Mini écran d'iPhone qui rejoue les 4 gestes en boucle (12 s, 3 s par scène). */
function guideAnimation(w) {
  const icons = ['#2F6BFF', '#8B5CF6', '#FF9F43', '#8CE04A', '#FF4D5E', '#FFD84D', '#1c1c24', '#5AC8FA', '#2F6BFF', '#8B5CF6', '#8CE04A', '#3a3a48'];
  const grid = `<div class="gd-grid">${icons.map((c) => `<i style="background:${c}"></i>`).join('')}</div>`;
  const finger = (cls) => `<span class="gd-finger ${cls}"><span class="gd-ripple"></span></span>`;
  const lv = w.last ? Object.fromEntries(LEVELS.map((l) => [l.id, l]))[w.last.level] : LEVELS[4];
  return `<div class="gd-phone" aria-hidden="true">
    <div class="gd-screen">
      <div class="gd-scene gs1">${grid}${finger('f1')}</div>
      <div class="gd-scene gs2">
        <span class="gd-edit">Modifier</span>
        <div class="gd-menu"><span class="on">＋ Ajouter un widget</span><span>Modifier les pages</span></div>
        <div class="jiggle">${grid}</div>${finger('f2')}
      </div>
      <div class="gd-scene gs3">
        <div class="jiggle dim">${grid}</div>
        <div class="gd-gallery">
          <span class="gd-search">⌕ Rechercher des widgets</span>
          <span class="gd-row on"><i class="gd-app"></i>Nocta</span>
          <span class="gd-row"><i style="background:#5AC8FA"></i>Météo</span>
          <span class="gd-row"><i style="background:#FF4D5E"></i>Calendrier</span>
        </div>${finger('f3')}
      </div>
      <div class="gd-scene gs4">
        <div class="gd-gallery tall">
          <div class="gd-preview" style="--c:${lv.color}">
            <span class="gd-cap"><i></i>CETTE NUIT</span>
            <b class="num">${w.last ? fmtDur(w.last.min) : '7h30'}</b>
            <span class="gd-lv">${lv.name} · ${lv.label}</span>
          </div>
          <span class="gd-dots"><i class="on"></i><i></i><i></i></span>
          <span class="gd-add">＋ Ajouter le widget</span>
        </div>${finger('f4')}
      </div>
    </div>
  </div>
  <div class="gd-captions" aria-live="off">
    <p class="gd-cap-txt gs1">Appui long sur un espace vide de l’écran d’accueil</p>
    <p class="gd-cap-txt gs2">Touche « Modifier », puis « Ajouter un widget »</p>
    <p class="gd-cap-txt gs3">Cherche « Nocta » dans la liste</p>
    <p class="gd-cap-txt gs4">Choisis une taille, puis « Ajouter le widget »</p>
  </div>
  <div class="gd-progress"><i class="gs1"></i><i class="gs2"></i><i class="gs3"></i><i class="gs4"></i></div>`;
}

/** Guide d'ajout (fenêtre du bas). iOS ne permet pas à une app d'ajouter un widget elle-même :
 *  on montre les gestes, puis on détecte le widget quand l'utilisateur revient dans Nocta. */
export function renderGuide(ctx) {
  const m = ctx.state.ui.modal || {};
  if (m.status === 'success') {
    return `
      <div class="modal-backdrop"></div>
      <div class="sheet success" role="dialog" aria-modal="true" aria-labelledby="wg-title">
        <div class="sheet-grip"></div>
        <div class="gd-success"><span class="gd-check">✓</span><h2 id="wg-title">Widget ajouté</h2>
        <p class="sub">Il se mettra à jour à chaque nuit synchronisée.</p></div>
      </div>`;
  }
  const w = widgetSnapshot(ctx.state);
  return `
    <div class="modal-backdrop" data-action="close-modal"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="wg-title">
      <div class="sheet-grip"></div>
      <h2 id="wg-title">Ajouter un widget</h2>
      ${isNative ? '' : '<p class="hint gd-web">Les widgets sont disponibles dans l’app Nocta pour iPhone. Ici, tu peux ajouter le site à l’écran d’accueil : Safari › Partager › « Sur l’écran d’accueil ».</p>'}
      ${guideAnimation(w)}
      <details class="more gd-steps" ${matchMedia('(prefers-reduced-motion: reduce)').matches ? 'open' : ''}><summary>Voir les étapes en texte</summary>
        <ol class="how">
          <li><span class="how-ic" style="--c:#2F6BFF">1</span><div><b>Écran d’accueil</b><span>Appui long sur un espace vide, jusqu’à ce que les icônes bougent.</span></div></li>
          <li><span class="how-ic" style="--c:#8B5CF6">2</span><div><b>« Modifier » › « Ajouter un widget »</b><span>En haut à gauche de l’écran.</span></div></li>
          <li><span class="how-ic" style="--c:#8CE04A">3</span><div><b>Cherche « Nocta »</b><span>Choisis la taille petite ou moyenne, puis « Ajouter le widget ».</span></div></li>
          <li><span class="how-ic" style="--c:#FFD84D">4</span><div><b>Écran verrouillé (optionnel)</b><span>Appui long sur l’écran verrouillé › Personnaliser › zone des widgets › Nocta.</span></div></li>
        </ol>
      </details>
      ${isNative ? `<p class="hint gd-wait">${m.status === 'notyet' ? 'Pas encore détecté. Ajoute le widget, puis reviens dans Nocta : cette fenêtre se fermera toute seule.' : 'Va sur l’écran d’accueil et ajoute le widget. À ton retour dans Nocta, il sera détecté automatiquement.'}</p>` : ''}
      <div class="btn-row">
        <button class="btn ghost" data-action="close-modal">Fermer</button>
        ${isNative ? '<button class="btn primary" data-action="widget-done">C’est fait</button>' : ''}
      </div>
    </div>`;
}

export const actions = {
  'widget-add': (el, ctx) => {
    // On mémorise le nombre de widgets déjà installés pour détecter le nouveau
    ctx.state.ui.modal = { type: 'widget-guide', baseline: ctx.state.settings.widgetCount || 0, status: 'idle' };
    ctx.renderModal();
  },
  'widget-later': (el, ctx) => {
    ctx.state.settings.widgetDismissals = (ctx.state.settings.widgetDismissals || 0) + 1;
    ctx.persist();
    ctx.render();
  },
  'widget-done': async (el, ctx) => {
    const found = await ctx.checkNewWidget();
    if (!found && ctx.state.ui.modal?.type === 'widget-guide') {
      ctx.state.ui.modal.status = 'notyet';
      ctx.renderModal();
    }
  },
};
