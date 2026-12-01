// Graphiques en SVG pur (aucune dépendance). Chaque zone survolable porte
// un attribut data-tip lu par l'infobulle globale (voir app.js).

import { LEVELS, levelIndex, rangeLabel } from './thresholds.js';
import {
  addDays, parseKey, nightMinutes, minToClock, fmtDur, fmtClock, fmtNightLabel,
  esc, HOUR, dowMon, DOW_LETTER, weekStart, mean, MONTHS, MONTHS_SHORT,
} from './util.js';

const tip = (lines) => `data-tip="${esc(lines.join('\n'))}"`;
const SURFACE = '#0B0B12';

function nightTip(n, cuts) {
  const lv = LEVELS[levelIndex(n.duration, cuts)];
  return tip([
    fmtNightLabel(n.key, { long: true }),
    `${fmtDur(n.duration)} · ${lv.name} (${lv.label})`,
    `Coucher ${fmtClock(n.bed)} · Réveil ${fmtClock(n.wake)}`,
  ]);
}

/** Au-delà de ~3 mois, une barre par nuit devient illisible : on regroupe par semaine, puis par mois. */
const DAILY_MAX = 92;

/** Mois sur l'axe : « mars », l'année en janvier, et « mars 25 » quand la période dépasse un an. */
function monthLabel(y, mo, multiYear) {
  if (multiYear) return `${MONTHS_SHORT[mo - 1]} ${String(y).slice(2)}`;
  return mo === 1 ? String(y) : MONTHS_SHORT[mo - 1];
}

/** Découpe la période en groupes (nuit, semaine ou mois), chacun avec ses nuits. */
function groupPeriod(nights, days, endKey) {
  const keys = Array.from({ length: days }, (_, i) => addDays(endKey, i - days + 1));
  const unit = days <= DAILY_MAX ? 'day' : days <= 800 ? 'week' : 'month';
  const groups = [];
  let cur = null;
  for (const k of keys) {
    const id = unit === 'day' ? k : unit === 'week' ? weekStart(k) : k.slice(0, 7);
    if (!cur || cur.id !== id) { cur = { id, from: k, to: k, keys: [] }; groups.push(cur); }
    cur.keys.push(k);
    cur.to = k;
  }
  for (const g of groups) g.list = g.keys.map((k) => nights[k]).filter(Boolean);
  return { unit, groups };
}

function groupTitle(g, unit) {
  if (unit === 'day') return fmtNightLabel(g.from, { long: true });
  const d = parseKey(g.from);
  if (unit === 'month') return `${MONTHS[d.getMonth()][0].toUpperCase()}${MONTHS[d.getMonth()].slice(1)} ${d.getFullYear()}`;
  return `Semaine du ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/** Étiquettes de l'axe X : jours pour une période courte, mois sinon (6 au maximum). */
function xLabels(groups, unit, x, H) {
  const n = groups.length;
  if (unit === 'day') {
    const every = n <= 7 ? 1 : n <= 14 ? 2 : n <= 31 ? 5 : 14;
    return groups.map((g, i) => {
      if ((n - 1 - i) % every) return '';
      const d = parseKey(g.from);
      const label = n <= 14 ? `${DOW_LETTER[dowMon(g.from)]}${d.getDate()}` : `${d.getDate()}/${d.getMonth() + 1}`;
      return `<text x="${x(i)}" y="${H - 6}" class="axis" text-anchor="middle">${label}</text>`;
    }).join('');
  }
  // Premier groupe de chaque mois
  const starts = [];
  groups.forEach((g, i) => {
    const m = g.to.slice(0, 7);
    if (!i || m !== groups[i - 1].to.slice(0, 7)) starts.push({ i, m });
  });
  const multiYear = starts.length > 13;
  const every = Math.ceil(starts.length / (multiYear ? 5 : 6));
  return starts.filter((_, j) => (starts.length - 1 - j) % every === 0).map(({ i, m }) => {
    const [y, mo] = m.split('-').map(Number);
    const label = monthLabel(y, mo, multiYear);
    return `<text x="${x(i)}" y="${H - 6}" class="axis" text-anchor="middle">${label}</text>`;
  }).join('');
}

/** Infobulle d'un groupe de plusieurs nuits */
function groupTip(g, unit, cuts) {
  if (!g.list.length) return tip([groupTitle(g, unit), 'Pas de données']);
  if (unit === 'day') return nightTip(g.list[0], cuts);
  const avg = mean(g.list.map((n) => n.duration));
  const lv = LEVELS[levelIndex(avg, cuts)];
  const bed = mean(g.list.map((n) => nightMinutes(n.key, n.bed)));
  const wake = mean(g.list.map((n) => nightMinutes(n.key, n.wake)));
  return tip([
    groupTitle(g, unit),
    `Moyenne ${fmtDur(avg)} · ${lv.name} · ${g.list.length} nuit${g.list.length > 1 ? 's' : ''}`,
    `Coucher ${minToClock(bed)} · Réveil ${minToClock(wake)}`,
  ]);
}

/** Durée par nuit (ou moyenne par semaine / mois), sur fond de bandes colorées = barème de l'utilisateur */
export function durationChart(nights, settings, days, endKey) {
  const { cuts } = settings;
  const W = 340, H = 190, L = 30, R = 6, T = 8, B = 22;
  const { unit, groups } = groupPeriod(nights, days, endKey);
  const vals = groups.map((g) => (g.list.length ? mean(g.list.map((n) => n.duration)) : null));
  const known = vals.filter((v) => v != null);
  const lo = Math.min(cuts[0] - 45, ...known.map((v) => v - 15));
  const hi = Math.max(cuts[3] + 60, ...known.map((v) => v + 15));
  const y0 = Math.floor(lo / 60) * 60;
  const y1 = Math.ceil(hi / 60) * 60;
  const y = (m) => T + (H - T - B) * (1 - (m - y0) / (y1 - y0));
  const step = (W - L - R) / groups.length;
  const x = (i) => L + step * (i + 0.5);

  // Bandes de niveau
  const edges = [y0, ...cuts, y1];
  let svg = '';
  for (let i = 0; i < 5; i++) {
    const a = Math.max(edges[i], y0), b = Math.min(edges[i + 1], y1);
    if (b <= a) continue;
    svg += `<rect x="${L}" y="${y(b)}" width="${W - L - R}" height="${y(a) - y(b)}" fill="${LEVELS[i].color}" opacity="0.09"/>`;
  }
  // Grille horaire
  for (let m = y0; m <= y1; m += 60) {
    svg += `<line x1="${L}" x2="${W - R}" y1="${y(m)}" y2="${y(m)}" class="grid"/>`;
    svg += `<text x="${L - 6}" y="${y(m) + 3}" class="axis" text-anchor="end">${m / 60}h</text>`;
  }
  // Ligne (coupée quand une nuit manque)
  let path = '';
  vals.forEach((v, i) => {
    if (v == null) return;
    path += `${vals[i - 1] != null && i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
  });
  svg += `<path d="${path}" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5" stroke-linejoin="round"/>`;
  // Points + zones de survol
  const r = groups.length > 40 ? 2.5 : 4;
  groups.forEach((g, i) => {
    const v = vals[i];
    if (v != null) {
      const c = LEVELS[levelIndex(v, cuts)].color;
      svg += `<circle cx="${x(i)}" cy="${y(v)}" r="${r}" fill="${c}" stroke="${SURFACE}" stroke-width="2"/>`;
    }
    svg += `<rect x="${x(i) - step / 2}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent" class="hit" ${groupTip(g, unit, cuts)}/>`;
  });
  svg += xLabels(groups, unit, x, H);
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Durée de sommeil ${unit === 'day' ? 'par nuit' : unit === 'week' ? 'moyenne par semaine' : 'moyenne par mois'}">${svg}</svg>`;
}

/** Horaires : une barre par nuit (ou horaires moyens par semaine / mois), du coucher au réveil */
export function scheduleChart(nights, settings, days, endKey) {
  const { cuts } = settings;
  const W = 340, H = 220, L = 36, R = 6, T = 8, B = 22;
  const { unit, groups } = groupPeriod(nights, days, endKey);
  const avg = (list, f) => mean(list.map((n) => nightMinutes(n.key, n[f])));
  const bars = groups.map((g) => (g.list.length ? {
    bed: avg(g.list, 'bed'), sleep: avg(g.list, 'sleep'), wake: avg(g.list, 'wake'),
    dur: mean(g.list.map((n) => n.duration)),
    interruptions: unit === 'day' ? g.list[0].interruptions || [] : [],
    key: g.from,
  } : null));
  const known = bars.filter(Boolean);
  const tBed = toNight(settings.targetBed);
  const tWake = toNight(settings.targetWake);
  const lo = Math.min(tBed - 60, ...known.map((b) => b.bed - 20));
  const hi = Math.max(tWake + 60, ...known.map((b) => b.wake + 20));
  const y0 = Math.floor(lo / 60) * 60, y1 = Math.ceil(hi / 60) * 60;
  const y = (m) => T + (H - T - B) * ((m - y0) / (y1 - y0));
  const step = (W - L - R) / groups.length;
  const bw = Math.max(2, Math.min(14, step - 2));
  const x = (i) => L + step * (i + 0.5);

  let svg = '';
  const hStep = y1 - y0 > 14 * 60 ? 180 : 120;
  for (let m = Math.ceil(y0 / hStep) * hStep; m <= y1; m += hStep) {
    svg += `<line x1="${L}" x2="${W - R}" y1="${y(m)}" y2="${y(m)}" class="grid"/>`;
    svg += `<text x="${L - 6}" y="${y(m) + 3}" class="axis" text-anchor="end">${minToClock(m)}</text>`;
  }
  bars.forEach((n, i) => {
    if (!n) return;
    const c = LEVELS[levelIndex(n.dur, cuts)].color;
    const a = y(n.bed), s = y(n.sleep), b = y(n.wake);
    // latence d'endormissement en trait fin, sommeil en barre pleine
    svg += `<line x1="${x(i)}" x2="${x(i)}" y1="${a}" y2="${s}" stroke="${c}" stroke-width="2" opacity=".5"/>`;
    svg += `<rect x="${x(i) - bw / 2}" y="${s}" width="${bw}" height="${Math.max(2, b - s)}" rx="${Math.min(4, bw / 2)}" fill="${c}"/>`;
    for (const w of n.interruptions) {
      const wy = y(nightMinutes(n.key, w.t));
      svg += `<line x1="${x(i) - bw / 2}" x2="${x(i) + bw / 2}" y1="${wy}" y2="${wy}" stroke="${SURFACE}" stroke-width="2"/>`;
    }
  });
  // Objectifs
  svg += `<line x1="${L}" x2="${W - R}" y1="${y(tBed)}" y2="${y(tBed)}" class="target"/>`;
  svg += `<line x1="${L}" x2="${W - R}" y1="${y(tWake)}" y2="${y(tWake)}" class="target"/>`;
  groups.forEach((g, i) => {
    svg += `<rect x="${x(i) - step / 2}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent" class="hit" ${groupTip(g, unit, cuts)}/>`;
  });
  svg += xLabels(groups, unit, x, H);
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Heures de coucher et de réveil">${svg}</svg>`;
}

function toNight(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return (h < 15 ? 1440 : 0) + h * 60 + m;
}

/** Score de qualité par semaine (ou par mois), barre colorée par le niveau moyen de la période */
export function weeklyChart(weeks, settings, { unit = 'week' } = {}) {
  const W = 340, H = 170, L = 30, R = 6, T = 10, B = 22;
  const step = (W - L - R) / weeks.length;
  const bw = Math.min(18, step - 6);
  const y = (v) => T + (H - T - B) * (1 - v / 100);
  let svg = '';
  for (const v of [0, 50, 100]) {
    svg += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`;
    svg += `<text x="${L - 6}" y="${y(v) + 3}" class="axis" text-anchor="end">${v}%</text>`;
  }
  weeks.forEach((w, i) => {
    const cx = L + step * (i + 0.5);
    if (w.n) {
      const c = LEVELS[w.level].color;
      const top = y(Math.max(w.quality, 3));
      svg += `<path d="${roundedTop(cx - bw / 2, top, bw, y(0) - top, 4)}" fill="${c}" opacity="${w.partial ? 0.4 : 1}"/>`;
    }
    const d = parseKey(w.start);
    const title = unit === 'month'
      ? `${MONTHS[d.getMonth()][0].toUpperCase()}${MONTHS[d.getMonth()].slice(1)} ${d.getFullYear()}`
      : `Semaine du ${d.getDate()}/${d.getMonth() + 1}`;
    const t = w.n
      ? [title, `Qualité ${w.quality} % · ${LEVELS[w.level].name}`, `Moyenne ${fmtDur(w.avgDur)} · ${w.n} nuit${w.n > 1 ? 's' : ''}${w.partial ? (unit === 'month' ? ' · mois incomplet' : ' · semaine en cours') : ''}`]
      : [title, 'Pas de données'];
    svg += `<rect x="${cx - step / 2}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent" class="hit" ${tip(t)}/>`;
    const multiYear = weeks.length > 13;
    const every = Math.ceil(weeks.length / (multiYear ? 5 : 7));
    if (unit === 'month' ? (weeks.length - 1 - i) % every === 0 : (i % 2 === weeks.length % 2 || weeks.length <= 6)) {
      const label = unit === 'month' ? monthLabel(d.getFullYear(), d.getMonth() + 1, multiYear) : `${d.getDate()}/${d.getMonth() + 1}`;
      svg += `<text x="${cx}" y="${H - 6}" class="axis" text-anchor="middle">${label}</text>`;
    }
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Qualité par semaine">${svg}</svg>`;
}

function roundedTop(x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** Répartition des nuits par couleur : barre empilée + légende */
export function distribution(counts, settings) {
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  const segs = counts
    .map((c, i) => (c ? `<div class="seg" style="flex:${c};background:${LEVELS[i].color}" ${tip([`${LEVELS[i].name} · ${LEVELS[i].label}`, `${c} nuit${c > 1 ? 's' : ''} (${Math.round((100 * c) / total)} %)`])}></div>` : ''))
    .join('');
  const legend = LEVELS.map((lv, i) => `
    <li><span class="sw" style="background:${lv.color}"></span><span class="lg-name">${lv.name}</span>
    <span class="lg-range">${rangeLabel(i, settings.cuts, fmtDur)}</span><span class="lg-val">${counts[i]}</span></li>`).join('');
  return `<div class="stack">${segs}</div><ul class="legend">${legend}</ul>`;
}

/** Détail d'une nuit : activations du téléphone et sommeil détecté */
export function nightTimeline(night, events) {
  const W = 340, H = 92, L = 8, R = 8;
  const ev0 = parseKey(night.key).getTime();
  const from = Math.min(night.bed - 1.5 * HOUR, ev0 + 22 * HOUR);
  const to = Math.max(night.wake + 1.5 * HOUR, ev0 + 32 * HOUR);
  const t0 = Math.floor(from / HOUR) * HOUR, t1 = Math.ceil(to / HOUR) * HOUR;
  const x = (t) => L + (W - L - R) * ((t - t0) / (t1 - t0));
  let svg = `<defs><linearGradient id="sl" x1="0" x2="1"><stop offset="0" stop-color="#8B5CF6"/><stop offset="1" stop-color="#2F6BFF"/></linearGradient>
    <pattern id="hatch" width="5" height="5" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><line x1="0" y1="0" x2="0" y2="5" stroke="#8B5CF6" stroke-width="2" opacity=".6"/></pattern></defs>`;
  // sommeil
  svg += `<rect x="${x(night.bed)}" y="30" width="${x(night.sleep) - x(night.bed)}" height="26" fill="url(#hatch)" ${tip(['Endormissement estimé', `${fmtClock(night.bed)} → ${fmtClock(night.sleep)}`])} class="hit"/>`;
  svg += `<rect x="${x(night.sleep)}" y="30" width="${x(night.wake) - x(night.sleep)}" height="26" rx="6" fill="url(#sl)" opacity=".9" ${tip(['Sommeil détecté', `${fmtClock(night.sleep)} → ${fmtClock(night.wake)} · ${fmtDur(night.duration)}`])} class="hit"/>`;
  // activations
  for (const e of events || []) {
    if (e.t < t0 || e.t > t1) continue;
    const inNight = e.t > night.bed && e.t < night.wake;
    svg += `<line x1="${x(e.t)}" x2="${x(e.t)}" y1="${inNight ? 22 : 12}" y2="${inNight ? 64 : 24}" stroke="${inNight ? '#8CE04A' : 'rgba(255,255,255,.55)'}" stroke-width="${inNight ? 2 : 1}"/>`;
    if (inNight) svg += `<circle cx="${x(e.t)}" cy="20" r="3" fill="#8CE04A" ${tip(['Coup d’œil nocturne', `${fmtClock(e.t)} · ${Math.round(e.dur)} s`])} class="hit"/>`;
  }
  if (!events) {
    for (const w of night.interruptions || []) svg += `<line x1="${x(w.t)}" x2="${x(w.t)}" y1="22" y2="64" stroke="#8CE04A" stroke-width="2"/>`;
  }
  // axe
  for (let t = t0; t <= t1; t += 2 * HOUR) {
    svg += `<text x="${x(t)}" y="${H - 6}" class="axis" text-anchor="middle">${fmtClock(t).slice(0, 2)}h</text>`;
    svg += `<line x1="${x(t)}" x2="${x(t)}" y1="66" y2="70" class="grid"/>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Activations du téléphone pendant la nuit">${svg}</svg>`;
}

/** Anneau de progression (durée / objectif bleu) */
export function ring(value, max, color, size = 132) {
  const r = size / 2 - 9;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, value / max));
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="ring">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="rgba(255,255,255,.08)" stroke-width="10" fill="none"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="10" fill="none" stroke-linecap="round"
      stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
  </svg>`;
}

