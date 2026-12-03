// Pages de détail ouvertes depuis la page Nuit :
//   - « night » : tout sur une nuit (carte du haut)
//   - « week »  : les 7 nuits d'une semaine glissante (carte « 7 dernières nuits »)
import { LEVELS, levelIndex } from '../thresholds.js';
import {
  lastNightKey, addDays, fmtClock, fmtDur, fmtGap, fmtNightLabel, nightMinutes, hhmmToMin,
  minToClock, parseKey, MONTHS_SHORT, mean,
} from '../util.js';
import { summary, lastDays, sortedNights } from '../stats.js';
import { nightTimeline, ring, durationChart, scheduleChart, distribution } from '../charts.js';
import { nightScore, sobriety, sobrietySummary, fmtGoal } from '../filters.js';
import { sourceLabel } from './today.js';

const BACK = '<button class="link back" data-action="go" data-view="today">‹ Nuit</button>';
const arrow = (action, key, ok, label, d) => `<button class="per-btn" data-action="${action}" data-key="${key || ''}" ${ok ? '' : 'disabled'} aria-label="${label}">
  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
const PREV = 'M10 3.5 5.5 8l4.5 4.5';
const NEXT = 'M6 3.5 10.5 8 6 12.5';

const row = (label, value, sub = '') => `<div class="d-row"><span>${label}</span><b class="num">${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
/** Écart signé en minutes : « +16 min », « −1h05 » */
const dm = (m) => { const a = Math.abs(Math.round(m)); return `${m > 0 ? '+' : m < 0 ? '−' : '±'}${a < 60 ? `${a} min` : fmtDur(a)}`; };
const signedMin = (m) => (Math.abs(m) < 1 ? 'pile à l’heure' : `${dm(m).slice(1)} ${m > 0 ? 'plus tard' : 'plus tôt'} que l’objectif`);
const short = (key) => { const d = parseKey(key); return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`; };

/** Écart (en minutes, signé) entre une heure de la nuit et une heure visée « HH:MM » */
function gapToTarget(key, ts, hhmm) {
  let target = hhmmToMin(hhmm);
  if (target < 15 * 60) target += 1440; // heures du matin : le lendemain
  return nightMinutes(key, ts) - target;
}

/** Barème de couleurs (5 parts égales) avec un repère placé dans la part de la durée */
function levelScale(min, cuts) {
  const edges = [cuts[0] - 60, ...cuts, cuts[3] + 60];
  const i = levelIndex(min, cuts);
  const f = Math.max(0, Math.min(1, (min - edges[i]) / (edges[i + 1] - edges[i])));
  const pos = Math.max(1, Math.min(99, (i + f) * 20));
  return `<div class="lv-scale">
    <div class="lv-bar">${LEVELS.map((l) => `<i style="background:${l.color}"></i>`).join('')}</div>
    <span class="lv-mark" style="left:${pos}%"></span>
    <div class="lv-ticks">${cuts.map((c, k) => `<span style="left:${(k + 1) * 20}%">${fmtDur(c, { compact: true })}</span>`).join('')}</div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Une nuit

function nightKeyOf(state) {
  const { nights } = state;
  const k = state.ui.nightKey;
  if (k && nights[k]) return k;
  const end = lastNightKey();
  return nights[end] ? end : Object.keys(nights).sort().pop();
}

export function renderNight(ctx) {
  const state = ctx.state;
  const { nights, settings, events } = state;
  const key = nightKeyOf(state);
  if (!key) return `<header class="top screen-top"><div>${BACK}<h1>Nuit</h1></div></header><section class="card empty"><p class="sub">Pas encore de nuit enregistrée.</p></section>`;

  const n = nights[key];
  const keys = sortedNights(nights).map((x) => x.key);
  const i = keys.indexOf(key);
  const prevKey = keys[i - 1], nextKey = keys[i + 1];
  const { cuts } = settings;
  const li = levelIndex(n.duration, cuts);
  const lv = LEVELS[li];
  const ns = nightScore(state, key);
  const sob = sobriety(state, key);

  const inBed = Math.round((n.wake - n.bed) / 60000);
  const latency = Math.round((n.sleep - n.bed) / 60000);
  const wakes = n.interruptions || [];
  const awakeMin = Math.round(wakes.reduce((s, w) => s + (w.dur || 0), 0) / 60);
  const efficiency = inBed > 0 ? Math.round((100 * n.duration) / inBed) : null;

  // Comparaison avec les 7 nuits d'avant
  const before = lastDays(nights, 7, addDays(key, -1));
  const ref = summary(before, settings);
  const cmp = (label, diff, unit, betterLow) => {
    const good = betterLow ? diff <= 0 : diff >= 0;
    return `<div class="d-row"><span>${label}</span><b class="num ${Math.abs(diff) < 5 ? '' : good ? 'up' : 'down'}">${unit(diff)}</b></div>`;
  };
  const next = li < 4 ? LEVELS[li + 1] : null;

  return `
    <header class="top screen-top">
      <div>${BACK}<p class="eyebrow">Nuit du</p><h1>${fmtNightLabel(key).replace(/^./, (c) => c.toUpperCase())}</h1></div>
      <div class="per-nav">${arrow('night-step', prevKey, !!prevKey, 'Nuit précédente', PREV)}${arrow('night-step', nextKey, !!nextKey, 'Nuit suivante', NEXT)}</div>
    </header>

    <section class="card hero" style="--c:${lv.color}">
      <div class="hero-main">
        <div class="ring-wrap">${ring(n.duration, cuts[3] + 30, lv.color)}
          <div class="ring-center"><b class="num">${fmtDur(n.duration)}</b><span>de sommeil</span></div></div>
        <div class="hero-side">
          <span class="pill big" style="--c:${lv.color}">${lv.name} · ${lv.label}</span>
          <p class="score-line"><b class="num">${ns.score}</b><span>score de la nuit</span></p>
          <p class="meta">Sommeil ${ns.sleep}/100${ns.sobriety ? ` · sobriété ${ns.sobriety.score}/100` : ''}</p>
          <p class="sub">${next ? `Encore ${fmtGap(cuts[li] - n.duration)} pour une nuit ${next.adj}.` : 'Nuit au top niveau.'}</p>
        </div>
      </div>
      ${levelScale(n.duration, cuts)}
    </section>

    <section class="card">
      <div class="card-head"><h2>Horaires</h2><span class="muted">objectifs ${settings.targetBed} / ${settings.targetWake}</span></div>
      <div class="d-list">
        ${row('Coucher', fmtClock(n.bed), signedMin(gapToTarget(key, n.bed, settings.targetBed)))}
        ${row('Endormi·e vers', fmtClock(n.sleep), `${latency} min pour s’endormir`)}
        ${row('Réveil', fmtClock(n.wake), signedMin(gapToTarget(key, n.wake, settings.targetWake)))}
        ${row('Temps au lit', fmtDur(inBed))}
        ${row('Temps de sommeil', fmtDur(n.duration))}
        ${efficiency != null ? row('Efficacité', `${efficiency} %`, 'sommeil / temps au lit') : ''}
      </div>
    </section>

    ${n.source !== 'manual' ? `<section class="card">
      <div class="card-head"><h2>Déroulé de la nuit</h2><span class="muted">${wakes.length} micro-réveil${wakes.length > 1 ? 's' : ''}</span></div>
      ${nightTimeline(n, events[key])}
      <div class="key">${n.source === 'health' ? '' : '<span><i class="k-tick"></i>Utilisation</span>'}<span><i class="k-lat"></i>Endormissement</span><span><i class="k-sleep"></i>Sommeil</span><span><i class="k-wake"></i>${n.source === 'health' ? 'Réveil nocturne' : 'Coup d’œil'}</span></div>
      ${wakes.length ? `<div class="d-list sep">
        ${row('Éveillé·e pendant la nuit', awakeMin ? fmtGap(awakeMin) : '< 1 min', `${wakes.length} fois`)}
        ${wakes.slice(0, 8).map((w) => row(`Réveil à ${fmtClock(w.t)}`, w.dur >= 60 ? `${Math.round(w.dur / 60)} min` : `${Math.round(w.dur || 0)} s`)).join('')}
      </div>` : '<p class="hint">Aucun réveil détecté pendant la nuit.</p>'}
    </section>` : ''}

    ${ref.n ? `<section class="card">
      <div class="card-head"><h2>Comparé à d’habitude</h2></div>
      <div class="d-list">
        ${cmp('Durée', n.duration - ref.avgDur, dm, false)}
        ${cmp('Coucher', nightMinutes(key, n.bed) - ref.avgBed, dm, true)}
        ${cmp('Réveil', nightMinutes(key, n.wake) - ref.avgWake, dm, false)}
      </div>
      <p class="hint">Moyenne des 7 nuits d’avant : ${fmtDur(ref.avgDur)}, coucher ${minToClock(ref.avgBed)}, réveil ${minToClock(ref.avgWake)}.</p>
    </section>` : ''}

    <section class="card">
      <button class="card-head as-link" data-action="sobriety-open" data-key="${key}"><h2>Sobriété numérique</h2><span class="muted">${sob ? `${sob.score}/100` : 'non mesurée'} <span class="chev">›</span></span></button>
      ${sob ? `<div class="d-list">
        ${row('Écran autour du coucher', sob.minutes == null ? '—' : `${sob.minutes} min`, 'apps suivies')}
        ${sob.last ? row('Dernière utilisation', fmtClock(sob.last)) : ''}
        ${row('Pauses prises', sob.pauses)}
        ${row('Exceptions utilisées', sob.exceptions)}
        ${state.dayUsage?.[key] != null ? row('Écran dans la journée', fmtGoal(Math.round(state.dayUsage[key] / 5) * 5)) : ''}
      </div>` : '<p class="sub">Active un filtre ou autorise Temps d’écran pour mesurer l’usage du téléphone la nuit.</p>'}
    </section>

    <section class="card">
      <div class="d-list">
        ${row('Source', sourceLabel(n))}
      </div>
      <div class="btn-col"><button class="btn" data-action="edit" data-key="${key}">Corriger cette nuit</button></div>
    </section>`;
}

// ---------------------------------------------------------------------------
// 7 nuits

function weekEnd(state) {
  const end = lastNightKey();
  const k = state.ui.weekEnd;
  return k && k <= end ? k : end;
}

export function renderWeek(ctx) {
  const state = ctx.state;
  const { nights, settings } = state;
  const { cuts } = settings;
  const end = weekEnd(state);
  const start = addDays(end, -6);
  const latest = end === lastNightKey();
  const first = Object.keys(nights).sort()[0];
  const canPrev = !!first && first < start;

  const list = lastDays(nights, 7, end);
  const s = summary(list, settings);
  const p = summary(lastDays(nights, 7, addDays(end, -7)), settings);
  const lv = s.n ? LEVELS[levelIndex(s.avgDur, cuts)] : null;
  const title = latest ? '7 dernières nuits' : `${short(start)} – ${short(end)}`;
  const head = `<header class="top screen-top">
      <div>${BACK}<h1>${title}</h1>${latest ? `<p class="meta">${short(start)} – ${short(end)}</p>` : ''}</div>
      <div class="per-nav">${arrow('week-step', addDays(end, -7), canPrev, '7 nuits d’avant', PREV)}${arrow('week-step', latest ? '' : addDays(end, 7), !latest, '7 nuits d’après', NEXT)}</div>
    </header>`;
  if (!s.n) return `${head}<section class="card empty"><p class="sub">Pas de nuit sur ces 7 jours.</p></section>`;

  const scores = list.map((n) => nightScore(state, n.key).score);
  const sb = sobrietySummary(state, list.map((n) => n.key));
  const green = cuts[2];
  const debt = list.reduce((acc, n) => acc + Math.max(0, green - n.duration), 0);
  const best = list.reduce((a, b) => (b.duration > a.duration ? b : a));
  const worst = list.reduce((a, b) => (b.duration < a.duration ? b : a));
  const d = (a, b, unit, betterLow) => {
    if (b == null || Number.isNaN(b)) return '';
    const v = Math.round(a - b);
    const good = betterLow ? v <= 0 : v >= 0;
    return `<span class="${Math.abs(v) < 3 ? '' : good ? 'up' : 'down'}">${unit(v)}</span>`;
  };

  return `${head}
    <section class="card hero" style="--c:${lv.color}">
      <div class="hero-main">
        <div class="ring-wrap">${ring(s.avgDur, cuts[3] + 30, lv.color)}
          <div class="ring-center"><b class="num">${fmtDur(s.avgDur)}</b><span>en moyenne</span></div></div>
        <div class="hero-side">
          <span class="pill big" style="--c:${lv.color}">${lv.name} · ${lv.label}</span>
          <p class="score-line"><b class="num">${Math.round(mean(scores))}</b><span>score moyen</span></p>
          <p class="meta">${s.n}/7 nuits enregistrées · qualité ${s.quality} %</p>
          ${p.n ? `<p class="sub">${dm(s.avgDur - p.avgDur)} par nuit vs les 7 nuits d’avant.</p>` : ''}
        </div>
      </div>
      ${levelScale(s.avgDur, cuts)}
    </section>

    <div class="kpis">
      <div class="kpi"><span class="eyebrow">Nuits réussies</span><b class="num">${s.success}<small>%</small></b><span class="meta">vertes ou bleues</span></div>
      <div class="kpi"><span class="eyebrow">Manque de sommeil</span><b class="num">${debt ? fmtGap(debt) : '0 min'}</b><span class="meta">sous ${fmtDur(green)} sur la semaine</span></div>
      <div class="kpi"><span class="eyebrow">Coucher moyen</span><b class="num">${minToClock(s.avgBed)}</b><span class="meta">±${Math.round(s.bedStd)} min</span></div>
      <div class="kpi"><span class="eyebrow">Réveil moyen</span><b class="num">${minToClock(s.avgWake)}</b><span class="meta">±${Math.round(s.wakeStd)} min</span></div>
      <div class="kpi"><span class="eyebrow">Micro-réveils</span><b class="num">${s.interruptions.toFixed(1).replace('.', ',')}</b><span class="meta">par nuit</span></div>
      <button class="kpi kpi-link" data-action="sobriety-open" data-key="${end}"><span class="eyebrow">Sobriété <span class="chev">›</span></span><b class="num">${sb ? `${sb.score}<small>/100</small>` : '—'}</b><span class="meta">${sb ? `${sb.minutes ?? '—'} min d’écran/nuit` : 'non mesurée'}</span></button>
    </div>

    <section class="card">
      <div class="card-head"><h2>Durée par nuit</h2></div>
      ${durationChart(nights, settings, 7, end)}
    </section>

    <section class="card">
      <div class="card-head"><h2>Coucher et réveil</h2></div>
      ${scheduleChart(nights, settings, 7, end)}
      <div class="key"><span><i class="k-bar"></i>Sommeil</span><span><i class="k-lat2"></i>Endormissement</span><span><i class="k-target"></i>Objectifs ${settings.targetBed} / ${settings.targetWake}</span></div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Nuit par nuit</h2><span class="muted">touche une nuit</span></div>
      <div class="n-list">${Array.from({ length: 7 }, (_, i) => addDays(end, -i)).map((k) => {
        const n = nights[k];
        if (!n) return `<div class="n-row empty"><span class="n-day">${fmtNightLabel(k)}</span><span class="muted">Pas de nuit</span></div>`;
        const l = LEVELS[levelIndex(n.duration, cuts)];
        return `<button class="n-row" data-action="night-open" data-key="${k}">
          <span class="n-day">${fmtNightLabel(k)}</span>
          <i class="dot" style="background:${l.color}"></i>
          <span class="n-main"><b class="num">${fmtDur(n.duration)}</b><small>${fmtClock(n.bed)} → ${fmtClock(n.wake)}</small></span>
          <span class="n-score num">${nightScore(state, k).score}</span><span class="chev">›</span>
        </button>`;
      }).join('')}</div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Répartition</h2></div>
      ${distribution(s.counts, settings)}
      <div class="d-list sep">
        ${row('Meilleure nuit', fmtDur(best.duration), fmtNightLabel(best.key))}
        ${row('Nuit la plus courte', fmtDur(worst.duration), fmtNightLabel(worst.key))}
      </div>
    </section>

    ${p.n ? `<section class="card">
      <div class="card-head"><h2>Comparé aux 7 nuits d’avant</h2></div>
      <div class="d-list">
        <div class="d-row"><span>Durée moyenne</span><b class="num">${fmtDur(s.avgDur)}</b><small>${d(s.avgDur, p.avgDur, dm, false)}</small></div>
        <div class="d-row"><span>Qualité</span><b class="num">${s.quality} %</b><small>${d(s.quality, p.quality, (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v)} pts`, false)}</small></div>
        <div class="d-row"><span>Coucher moyen</span><b class="num">${minToClock(s.avgBed)}</b><small>${d(s.avgBed, p.avgBed, dm, true)}</small></div>
        <div class="d-row"><span>Réveil moyen</span><b class="num">${minToClock(s.avgWake)}</b><small>${d(s.avgWake, p.avgWake, dm, false)}</small></div>
        <div class="d-row"><span>Régularité du coucher</span><b class="num">±${Math.round(s.bedStd)} min</b><small>${d(s.bedStd, p.bedStd, (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v)} min`, true)}</small></div>
      </div>
    </section>` : ''}`;
}

// ---------------------------------------------------------------------------

export const actions = {
  'night-open': (el, ctx) => { ctx.state.ui.nightKey = el.dataset.key || null; ctx.go('night'); },
  'night-step': (el, ctx) => { if (!el.dataset.key) return; ctx.state.ui.nightKey = el.dataset.key; ctx.render(); window.scrollTo(0, 0); },
  'week-open': (el, ctx) => { ctx.state.ui.weekEnd = el.dataset.key || null; ctx.go('week'); },
  'week-step': (el, ctx) => { ctx.state.ui.weekEnd = el.dataset.key || null; ctx.render(); window.scrollTo(0, 0); },
};

export const nightView = { render: renderNight, actions };
export const weekView = { render: renderWeek };
