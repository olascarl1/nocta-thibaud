import { LEVELS, levelIndex, streakThreshold } from '../thresholds.js';
import { lastNightKey, fmtDur, fmtClock, fmtNightLabel, minToClock } from '../util.js';
import { lastDays, summary, streaks, weeks, advice } from '../stats.js';
import { widgetSection, widgetFirst } from './widgets.js';
import { nightScore, sobrietySummary, sobrietyTips } from '../filters.js';
import { durationChart, scheduleChart, weeklyChart, distribution } from '../charts.js';

const RANGES = [7, 30, 90];

function kpi(label, value, sub = '', extra = '') {
  return `<div class="kpi" ${extra}><span class="eyebrow">${label}</span><b class="num">${value}</b>${sub ? `<span class="meta">${sub}</span>` : ''}</div>`;
}

const ICONS = {
  warn: '<path d="M12 4 2.5 20h19L12 4Z"/><path d="M12 10v4M12 17v.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  good: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
};

export function render(ctx) {
  const { nights, settings, ui } = ctx.state;
  const days = ui.statsRange;
  const end = lastNightKey();
  const list = lastDays(nights, days, end);
  const s = summary(list, settings);
  const p = summary(lastDays(nights, days, addDaysSafe(end, -days)), settings);
  const st = streaks(nights, streakThreshold(settings), end);
  const wk = weeks(nights, settings, 12, end);
  // Alertes de sobriété d'abord, puis conseils sommeil, puis encouragements
  const sobTips = sobrietyTips(ctx.state, end);
  const tips = [...sobTips.filter((t) => t.tone !== 'good'), ...advice(nights, settings, end), ...sobTips.filter((t) => t.tone === 'good')].slice(0, 4);

  const seg = `<div class="segmented" role="tablist">${RANGES.map((r) => `<button role="tab" aria-selected="${r === days}" class="${r === days ? 'on' : ''}" data-action="stats-range" data-r="${r}">${r} j</button>`).join('')}</div>`;

  const top = widgetFirst(ctx.state);
  const promo = top ? widgetSection(ctx, { top: true }) : '';
  const bottom = top ? '' : widgetSection(ctx, { top: false });

  if (!list.length) {
    return `<header class="top"><h1>Statistiques</h1></header>${promo}${seg}<section class="card empty"><p class="sub">Pas encore de nuit sur cette période.</p></section>${bottom}`;
  }

  const delta = (a, b, unit = '') => (b == null || Number.isNaN(b) ? '' : `${a - b >= 0 ? '+' : '−'}${Math.abs(Math.round(a - b))}${unit} vs période préc.`);
  const qLv = LEVELS[Math.min(4, Math.round(s.quality / 25))];

  return `
    <header class="top"><h1>Statistiques</h1></header>
    ${promo}
    ${seg}

    <section class="card quality" style="--c:${qLv.color}">
      <div class="q-main">
        <span class="eyebrow">Qualité du sommeil</span>
        <b class="num xxl">${s.quality}<small>%</small></b>
        <span class="meta">${delta(s.quality, p.n ? p.quality : null, ' pts')}</span>
      </div>
      <p class="q-def">Score moyen de tes nuits : rouge 0, orange 25, jaune 50, vert 75, bleu 100.</p>
    </section>

    <div class="kpis">
      ${kpi('Nuits réussies', `${s.success}<small>%</small>`, 'vertes ou bleues')}
      ${kpi('Durée moyenne', fmtDur(s.avgDur), p.n ? delta(s.avgDur, p.avgDur, ' min') : '')}
      ${kpi('Coucher moyen', minToClock(s.avgBed), `±${Math.round(s.bedStd)} min`)}
      ${kpi('Réveil moyen', minToClock(s.avgWake), `±${Math.round(s.wakeStd)} min`)}
      ${kpi('Score de nuit', `${Math.round(list.reduce((a, n) => a + nightScore(ctx.state, n.key).score, 0) / list.length)}<small>/100</small>`, 'sommeil 70 % · sobriété 30 %')}
      ${(() => { const sb = sobrietySummary(ctx.state, list.map((n) => n.key)); return kpi('Sobriété numérique', sb ? `${sb.score}<small>/100</small>` : '—', sb ? `${sb.minutes ?? '—'} min d’écran/nuit · ${sb.pauses + sb.exceptions} écart${sb.pauses + sb.exceptions > 1 ? 's' : ''}` : 'non mesurée'); })()}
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

    <section class="card">
      <div class="card-head"><h2>Durée par nuit</h2><span class="muted">${days} derniers jours</span></div>
      ${durationChart(nights, settings, days, end)}
      <p class="hint">Les bandes de fond reprennent ton barème de couleurs.</p>
    </section>

    <section class="card">
      <div class="card-head"><h2>Coucher et réveil</h2><span class="muted">${days > 30 ? 30 : days} derniers jours</span></div>
      ${scheduleChart(nights, settings, Math.min(days, 30), end)}
      <div class="key"><span><i class="k-bar"></i>Sommeil</span><span><i class="k-lat2"></i>Endormissement</span><span><i class="k-target"></i>Objectifs ${settings.targetBed} / ${settings.targetWake}</span></div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Semaines</h2><span class="muted">12 dernières</span></div>
      ${weeklyChart(wk, settings)}
      <p class="hint">Hauteur = score de qualité, couleur = niveau de la durée moyenne. Barre pâle = semaine en cours.</p>
    </section>

    <section class="card">
      <div class="card-head"><h2>Répartition</h2><span class="muted">${s.n} nuits</span></div>
      ${distribution(s.counts, settings)}
    </section>

    <details class="card table-card">
      <summary>Voir les données (${s.n} nuits)</summary>
      <table class="data">
        <thead><tr><th>Nuit</th><th>Coucher</th><th>Réveil</th><th>Durée</th><th>Couleur</th></tr></thead>
        <tbody>${[...list].reverse().map((n) => {
          const lv = LEVELS[levelIndex(n.duration, settings.cuts)];
          return `<tr><td>${fmtNightLabel(n.key)}</td><td class="num">${fmtClock(n.bed)}</td><td class="num">${fmtClock(n.wake)}</td><td class="num">${fmtDur(n.duration)}</td><td><i class="dot" style="background:${lv.color}"></i>${lv.name}</td></tr>`;
        }).join('')}</tbody>
      </table>
    </details>
    ${bottom}`;
}

function addDaysSafe(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export const actions = {
  'stats-range': (el, ctx) => {
    ctx.state.ui.statsRange = Number(el.dataset.r);
    ctx.render();
  },
};
