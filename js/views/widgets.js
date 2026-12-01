// Aperçus des widgets iPhone, alimentés par le même « snapshot » que
// le futur widget WidgetKit lira dans l'App Group.
import { LEVELS } from '../thresholds.js';
import { fmtDur, fmtClock, DOW_LETTER, dowMon, esc } from '../util.js';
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
  return `<div class="lk lk-r"><b>${fmtDur(w.last.min)} · ${lv.name}</b><span>${fmtClock(w.last.bed)} → ${fmtClock(w.last.wake)}</span><span>${w.streak} nuits d’affilée</span></div>`;
}

export function render(ctx) {
  const w = widgetSnapshot(ctx.state);
  return `
    <header class="top"><h1>Widgets</h1></header>
    <p class="sub pad">Aperçu des widgets de l’écran d’accueil et de l’écran verrouillé, avec tes vraies données.</p>

    <section class="phone">
      <div class="phone-screen">
        <div class="lock-time num">07:12</div>
        <div class="lock-row">${lockCircle(w)}${lockRect(w)}</div>
        <div class="home-grid">
          ${small(w)}
          <div class="apps">${['#2F6BFF', '#8B5CF6', '#1c1c24', '#8CE04A'].map((c) => `<i style="background:${c}"></i>`).join('')}</div>
          ${medium(w)}
        </div>
      </div>
    </section>

    <section class="card">
      ${isNative ? `<h2>Ajouter le widget</h2>
      <p class="sub">Appui long sur l’écran d’accueil → bouton + → Nocta. Pour l’écran verrouillé : appui long sur l’écran verrouillé → Personnaliser → Widgets. Il se met à jour à chaque synchronisation.</p>` : `<h2>Comment ça marchera sur iPhone</h2>
      <p class="sub">Apple réserve les widgets aux apps natives. Dans l’app iOS (dossier <code>ios/</code>), le widget WidgetKit lit ce petit fichier partagé, mis à jour à chaque nuit :</p>`}
      <details class="more"><summary>Voir le snapshot partagé (JSON)</summary><pre class="code">${esc(JSON.stringify(w, null, 2))}</pre></details>
      ${isNative ? '' : '<p class="hint">D’ici là, ajoute la web app à ton écran d’accueil : dans Safari, bouton Partager → « Sur l’écran d’accueil ».</p>'}
    </section>`;
}

export const actions = {};
