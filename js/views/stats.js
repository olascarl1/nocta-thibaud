import { LEVELS, levelIndex, streakThreshold } from '../thresholds.js';
import { lastNightKey, fmtDur, fmtClock, fmtNightLabel, minToClock, addDays, parseKey, DAY, MONTHS_SHORT } from '../util.js';
import { lastDays, summary, streaks, weeks, months, advice } from '../stats.js';
import { widgetSection, widgetFirst } from './widgets.js';
import { nightScore, sobrietySummary, sobrietyTips } from '../filters.js';
import { durationChart, scheduleChart, weeklyChart, distribution } from '../charts.js';

/** Plages proposées dans le menu en haut à droite */
const RANGES = [
  { id: '7', days: 7, label: '7 jours', last: '7 derniers jours' },
  { id: '30', days: 30, label: '30 jours', last: '30 derniers jours' },
  { id: '90', days: 90, label: '90 jours', last: '90 derniers jours' },
  { id: '180', days: 180, label: '6 mois', last: '6 derniers mois' },
  { id: '365', days: 365, label: '1 an', last: '12 derniers mois' },
  { id: '730', days: 730, label: '2 ans', last: '2 dernières années' },
  { id: 'all', days: null, label: 'Tout', last: 'Depuis le début' },
];

const WEEKS_WINDOW = 84; // 12 semaines : la carte « Semaines » des plages courtes

function kpi(label, value, sub = '', extra = '') {
  return `<div class="kpi" ${extra}><span class="eyebrow">${label}</span><b class="num">${value}</b>${sub ? `<span class="meta">${sub}</span>` : ''}</div>`;
}

const ICONS = {
  warn: '<path d="M12 4 2.5 20h19L12 4Z"/><path d="M12 10v4M12 17v.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  good: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
};
const CHEVRON = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// ---------------------------------------------------------------------------
// Périodes

function firstNightKey(nights) {
  let first = null;
  for (const k in nights) if (!first || k < first) first = k;
  return first;
}

const diffDays = (a, b) => Math.round((parseKey(b) - parseKey(a)) / DAY);

/** Plage choisie dans le menu (« Tout » = depuis la première nuit enregistrée) */
function rangeOf(state) {
  const r = RANGES.find((x) => x.id === String(state.ui.statsRange)) || RANGES[1];
  const end = lastNightKey();
  const first = firstNightKey(state.nights) || end;
  return { ...r, days: r.days ?? Math.max(7, diffDays(first, end) + 1), end, first };
}

/** Période affichée par une carte : la plage choisie, reculée de `off` fois sa longueur (glissement). */
function periodOf(state, card) {
  const r = rangeOf(state);
  const off = r.id === 'all' ? 0 : state.ui.statsOffset?.[card] || 0;
  const days = card === 'weeks' && r.days <= 90 ? WEEKS_WINDOW : r.days;
  const end = addDays(r.end, -off * days);
  const start = addDays(end, -(days - 1));
  return { r, off, days, start, end, canPrev: r.id !== 'all' && start > r.first, canNext: off > 0 };
}

function fmtDay(key, withYear) {
  const d = parseKey(key);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}${withYear ? ` ${d.getFullYear()}` : ''}`;
}
const fmtMonth = (key) => `${MONTHS_SHORT[parseKey(key).getMonth()]} ${key.slice(0, 4)}`;

function periodLabel(p, card) {
  if (p.r.id === 'all' && card !== 'weeks') return `Depuis le ${fmtDay(p.start, true)}`;
  if (!p.off) return card === 'weeks' && p.days === WEEKS_WINDOW ? '12 dernières semaines' : p.r.last;
  if (p.days > 90) return `${fmtMonth(p.start)} – ${fmtMonth(p.end)}`;
  const year = String(new Date().getFullYear());
  const showYear = p.start.slice(0, 4) !== year || p.end.slice(0, 4) !== year;
  return `${fmtDay(p.start, showYear && p.start.slice(0, 4) !== p.end.slice(0, 4))} – ${fmtDay(p.end, showYear)}`;
}

/** Libellé de période + flèches (les mêmes que le glissement) */
function nav(p, card) {
  const arrows = p.canPrev || p.canNext;
  const btn = (dir, ok, label, d) => `<button class="per-btn" data-action="stats-shift" data-card="${card}" data-dir="${dir}" ${ok ? '' : 'disabled'} aria-label="${label}">${CHEVRON(d)}</button>`;
  return `<div class="per-nav">
    ${arrows ? btn(1, p.canPrev, 'Période précédente', 'M10 3.5 5.5 8l4.5 4.5') : ''}
    <span class="per-label">${periodLabel(p, card)}</span>
    ${arrows ? btn(-1, p.canNext, 'Période suivante', 'M6 3.5 10.5 8 6 12.5') : ''}
  </div>`;
}

const EMPTY = '<p class="sub per-empty">Pas de nuit sur cette période.</p>';

// ---------------------------------------------------------------------------
// Cartes : chacune se dessine seule, pour être remplacée quand on la fait glisser

const CARDS = {
  quality(ctx) {
    const { nights, settings } = ctx.state;
    const p = periodOf(ctx.state, 'quality');
    const s = summary(lastDays(nights, p.days, p.end), settings);
    const prev = summary(lastDays(nights, p.days, addDays(p.end, -p.days)), settings);
    const qLv = s.n ? LEVELS[Math.min(4, Math.round(s.quality / 25))] : null;
    return `<section class="card quality swipe" data-swipe="quality" ${qLv ? `style="--c:${qLv.color}"` : ''}>
      <div class="card-head"><span class="eyebrow">Qualité du sommeil</span>${nav(p, 'quality')}</div>
      ${s.n ? `<div class="q-main">
        <b class="num xxl">${s.quality}<small>%</small></b>
        <span class="meta">${p.r.id !== 'all' && prev.n ? delta(s.quality, prev.quality, ' pts') : ''}</span>
      </div>` : EMPTY}
      <p class="q-def">Score moyen de tes nuits : rouge 0, orange 25, jaune 50, vert 75, bleu 100.</p>
    </section>`;
  },

  kpis(ctx) {
    const { nights, settings } = ctx.state;
    const p = periodOf(ctx.state, 'kpis');
    const list = lastDays(nights, p.days, p.end);
    const s = summary(list, settings);
    const prev = summary(lastDays(nights, p.days, addDays(p.end, -p.days)), settings);
    let body = EMPTY;
    if (s.n) {
      const sb = sobrietySummary(ctx.state, list.map((n) => n.key));
      body = `<div class="kpis">
        ${kpi('Nuits réussies', `${s.success}<small>%</small>`, 'vertes ou bleues')}
        ${kpi('Durée moyenne', fmtDur(s.avgDur), p.r.id !== 'all' && prev.n ? delta(s.avgDur, prev.avgDur, ' min') : '')}
        ${kpi('Coucher moyen', minToClock(s.avgBed), `±${Math.round(s.bedStd)} min`)}
        ${kpi('Réveil moyen', minToClock(s.avgWake), `±${Math.round(s.wakeStd)} min`)}
        ${kpi('Score de nuit', `${Math.round(list.reduce((a, n) => a + nightScore(ctx.state, n.key).score, 0) / list.length)}<small>/100</small>`, 'sommeil 70 % · sobriété 30 %')}
        ${kpi('Sobriété numérique', sb ? `${sb.score}<small>/100</small>` : '—', sb ? `${sb.minutes ?? '—'} min d’écran/nuit · ${sb.pauses + sb.exceptions} écart${sb.pauses + sb.exceptions > 1 ? 's' : ''}` : 'non mesurée')}
      </div>`;
    }
    return `<section class="kpi-group swipe" data-swipe="kpis">
      <div class="card-head group-head"><span class="eyebrow">Moyennes</span>${nav(p, 'kpis')}</div>
      ${body}
    </section>`;
  },

  dur(ctx) {
    const { nights, settings } = ctx.state;
    const p = periodOf(ctx.state, 'dur');
    return `<section class="card swipe" data-swipe="dur">
      <div class="card-head"><h2>Durée par nuit</h2>${nav(p, 'dur')}</div>
      ${durationChart(nights, settings, p.days, p.end)}
      <p class="hint">Les bandes de fond reprennent ton barème de couleurs.${p.days > 92 ? ` Un point = la moyenne ${p.days > 800 ? 'd’un mois' : 'd’une semaine'}.` : ''}</p>
    </section>`;
  },

  sched(ctx) {
    const { nights, settings } = ctx.state;
    const p = periodOf(ctx.state, 'sched');
    return `<section class="card swipe" data-swipe="sched">
      <div class="card-head"><h2>Coucher et réveil</h2>${nav(p, 'sched')}</div>
      ${scheduleChart(nights, settings, p.days, p.end)}
      <div class="key"><span><i class="k-bar"></i>Sommeil${p.days > 92 ? ' (moyenne)' : ''}</span><span><i class="k-lat2"></i>Endormissement</span><span><i class="k-target"></i>Objectifs ${settings.targetBed} / ${settings.targetWake}</span></div>
    </section>`;
  },

  weeks(ctx) {
    const { nights, settings } = ctx.state;
    const p = periodOf(ctx.state, 'weeks');
    const byMonth = p.days > 90;
    const data = byMonth ? months(nights, settings, p.start, p.end) : weeks(nights, settings, 12, p.end);
    return `<section class="card swipe" data-swipe="weeks">
      <div class="card-head"><h2>${byMonth ? 'Mois' : 'Semaines'}</h2>${nav(p, 'weeks')}</div>
      ${weeklyChart(data, settings, { unit: byMonth ? 'month' : 'week' })}
      <p class="hint">Hauteur = score de qualité, couleur = niveau de la durée moyenne. Barre pâle = ${byMonth ? 'mois incomplet' : 'semaine en cours'}.</p>
    </section>`;
  },

  dist(ctx) {
    const { nights, settings } = ctx.state;
    const p = periodOf(ctx.state, 'dist');
    const s = summary(lastDays(nights, p.days, p.end), settings);
    return `<section class="card swipe" data-swipe="dist">
      <div class="card-head"><h2>Répartition</h2>${nav(p, 'dist')}</div>
      ${s.n ? `${distribution(s.counts, settings)}<p class="hint">${s.n} nuit${s.n > 1 ? 's' : ''} sur la période.</p>` : EMPTY}
    </section>`;
  },

  data(ctx) {
    const { nights, settings } = ctx.state;
    const p = periodOf(ctx.state, 'data');
    const list = lastDays(nights, p.days, p.end);
    return `<details class="card table-card swipe" data-swipe="data">
      <summary><span>Voir les données (${list.length} nuit${list.length > 1 ? 's' : ''})</span>${nav(p, 'data')}</summary>
      ${list.length ? `<table class="data">
        <thead><tr><th>Nuit</th><th>Coucher</th><th>Réveil</th><th>Durée</th><th>Couleur</th></tr></thead>
        <tbody>${[...list].reverse().map((n) => {
          const lv = LEVELS[levelIndex(n.duration, settings.cuts)];
          return `<tr><td>${fmtNightLabel(n.key)}</td><td class="num">${fmtClock(n.bed)}</td><td class="num">${fmtClock(n.wake)}</td><td class="num">${fmtDur(n.duration)}</td><td><i class="dot" style="background:${lv.color}"></i>${lv.name}</td></tr>`;
        }).join('')}</tbody>
      </table>` : EMPTY}
    </details>`;
  },
};

function delta(a, b, unit = '') {
  return b == null || Number.isNaN(b) ? '' : `${a - b >= 0 ? '+' : '−'}${Math.abs(Math.round(a - b))}${unit} vs période préc.`;
}

function rangePicker(state) {
  const cur = String(state.ui.statsRange);
  return `<select class="range-select" data-change="stats-range" aria-label="Période des statistiques">
    ${RANGES.map((r) => `<option value="${r.id}" ${r.id === cur ? 'selected' : ''}>${r.label}</option>`).join('')}
  </select>`;
}

// ---------------------------------------------------------------------------

let current = null; // contexte du dernier rendu, pour le glissement

export function render(ctx) {
  current = ctx;
  const { nights, settings } = ctx.state;
  const end = lastNightKey();
  const st = streaks(nights, streakThreshold(settings), end);
  // Alertes de sobriété d'abord, puis conseils sommeil, puis encouragements
  const sobTips = sobrietyTips(ctx.state, end);
  const tips = [...sobTips.filter((t) => t.tone !== 'good'), ...advice(nights, settings, end), ...sobTips.filter((t) => t.tone === 'good')].slice(0, 4);

  const header = `<header class="top"><h1>Statistiques</h1>${rangePicker(ctx.state)}</header>`;
  const top = widgetFirst(ctx.state);
  const promo = top ? widgetSection(ctx, { top: true }) : '';
  const bottom = top ? '' : widgetSection(ctx, { top: false });

  if (!Object.keys(nights).length) {
    return `${header}${promo}<section class="card empty"><p class="sub">Pas encore de nuit enregistrée.</p></section>${bottom}`;
  }

  return `
    ${header}
    ${promo}
    ${CARDS.quality(ctx)}
    ${CARDS.kpis(ctx)}

    <div class="kpis">
      ${kpi('Série en cours', `${st.current}<small> nuits</small>`, `≥ ${fmtDur(streakThreshold(settings))}`)}
      ${kpi('Record', `${st.best}<small> nuits</small>`, st.bestEnd ? `jusqu’au ${fmtNightLabel(st.bestEnd)}` : '')}
    </div>

    <section class="card">
      <h2>Conseils de la semaine</h2>
      <ul class="tips">${tips.map((t) => `
        <li class="tone-${t.tone}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[t.tone]}</svg>
          <div><b>${t.title}</b><p>${t.text}</p></div>
        </li>`).join('')}</ul>
    </section>

    ${CARDS.dur(ctx)}
    ${CARDS.sched(ctx)}
    ${CARDS.weeks(ctx)}
    ${CARDS.dist(ctx)}
    ${CARDS.data(ctx)}
    ${bottom}`;
}

/** Recule (dir = 1) ou avance (dir = -1) la période d'une carte et ne redessine que cette carte. */
function shift(ctx, card, dir) {
  const p = periodOf(ctx.state, card);
  if (dir > 0 ? !p.canPrev : !p.canNext) return;
  ctx.state.ui.statsOffset = { ...ctx.state.ui.statsOffset, [card]: p.off + dir };
  const old = document.querySelector(`[data-swipe="${card}"]`);
  if (!old) return;
  const tpl = document.createElement('template');
  tpl.innerHTML = CARDS[card](ctx).trim();
  const el = tpl.content.firstElementChild;
  if (old.open) el.open = true;
  el.classList.add(dir > 0 ? 'slide-prev' : 'slide-next');
  old.replaceWith(el);
}

// ---------------------------------------------------------------------------
// Glissement au doigt : vers la droite = période précédente, vers la gauche = suivante

const SWIPE_MIN = 50;
let drag = null;
let swallowClick = false;

document.addEventListener('pointerdown', (e) => {
  swallowClick = false; // nouveau toucher : seul le clic qui suit un glissement est ignoré
  if (e.pointerType === 'mouse' || !current || current.state.view !== 'stats') return;
  const el = e.target.closest('[data-swipe]');
  if (!el || e.target.closest('button, select, input, a')) return;
  drag = { el, card: el.dataset.swipe, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, axis: null };
});

document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (!drag.axis) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
  }
  if (drag.axis !== 'x') return;
  drag.dx = dx;
  const p = periodOf(current.state, drag.card);
  const free = dx > 0 ? p.canPrev : p.canNext;
  drag.el.style.transition = 'none';
  drag.el.style.transform = `translateX(${dx * (free ? 0.45 : 0.12)}px)`; // résistance s'il n'y a rien de ce côté
  document.getElementById('tip').hidden = true;
});

function release(e, cancelled) {
  if (!drag || e.pointerId !== drag.id) return;
  const { el, card, dx, axis } = drag;
  drag = null;
  el.style.transition = '';
  el.style.transform = '';
  if (axis !== 'x' || cancelled) return;
  swallowClick = true; // pas d'ouverture du tableau ni d'infobulle après un glissement
  setTimeout(() => { swallowClick = false; }, 350);
  if (Math.abs(dx) >= SWIPE_MIN) shift(current, card, dx > 0 ? 1 : -1);
}
document.addEventListener('pointerup', (e) => release(e, false));
document.addEventListener('pointercancel', (e) => release(e, true));
document.addEventListener('click', (e) => {
  if (!swallowClick || !e.target.closest?.('[data-swipe]')) return;
  swallowClick = false;
  e.preventDefault();
  e.stopPropagation();
}, true);

export const actions = {
  'stats-range': (el, ctx) => {
    ctx.state.ui.statsRange = el.value ?? el.dataset.r;
    ctx.state.ui.statsOffset = {};
    ctx.render();
  },
  'stats-shift': (el, ctx) => shift(ctx, el.dataset.card, Number(el.dataset.dir)),
};
