// Graphiques en SVG pur (aucune dépendance). Chaque zone survolable porte
// un attribut data-tip lu par l'infobulle globale (voir app.js).

import { LEVELS, levelIndex, rangeLabel } from './thresholds.js';
import {
  addDays, parseKey, nightMinutes, minToClock, fmtDur, fmtClock, fmtNightLabel,
  esc, HOUR, dowMon, DOW_LETTER,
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

/** Durée par nuit, sur fond de bandes colorées = barème de l'utilisateur */
export function durationChart(nights, settings, days, endKey) {
  const { cuts } = settings;
  const W = 340, H = 190, L = 30, R = 6, T = 8, B = 22;
  const keys = Array.from({ length: days }, (_, i) => addDays(endKey, i - days + 1));
  const vals = keys.map((k) => nights[k]?.duration).filter((v) => v != null);
  const lo = Math.min(cuts[0] - 45, ...vals.map((v) => v - 15));
  const hi = Math.max(cuts[3] + 60, ...vals.map((v) => v + 15));
  const y0 = Math.floor(lo / 60) * 60;
  const y1 = Math.ceil(hi / 60) * 60;
  const y = (m) => T + (H - T - B) * (1 - (m - y0) / (y1 - y0));
  const step = (W - L - R) / days;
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
  keys.forEach((k, i) => {
    const n = nights[k];
    if (!n) return;
    path += `${nights[keys[i - 1]] ? 'L' : 'M'}${x(i).toFixed(1)},${y(n.duration).toFixed(1)}`;
  });
  svg += `<path d="${path}" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5" stroke-linejoin="round"/>`;
  // Points + zones de survol
  const r = days > 40 ? 2.5 : 4;
  keys.forEach((k, i) => {
    const n = nights[k];
    if (n) {
      const c = LEVELS[levelIndex(n.duration, cuts)].color;
      svg += `<circle cx="${x(i)}" cy="${y(n.duration)}" r="${r}" fill="${c}" stroke="${SURFACE}" stroke-width="2"/>`;
    }
    svg += `<rect x="${x(i) - step / 2}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent" class="hit" ${n ? nightTip(n, cuts) : tip([fmtNightLabel(k, { long: true }), 'Pas de données'])}/>`;
  });
  // Axe X
  const every = days <= 7 ? 1 : days <= 14 ? 2 : days <= 31 ? 5 : 14;
  keys.forEach((k, i) => {
    if ((days - 1 - i) % every) return;
    const d = parseKey(k);
    const label = days <= 14 ? `${DOW_LETTER[dowMon(k)]}${d.getDate()}` : `${d.getDate()}/${d.getMonth() + 1}`;
    svg += `<text x="${x(i)}" y="${H - 6}" class="axis" text-anchor="middle">${label}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Durée de sommeil par nuit">${svg}</svg>`;
}

/** Horaires : une barre par nuit, du coucher au réveil */
export function scheduleChart(nights, settings, days, endKey) {
  const { cuts } = settings;
  const W = 340, H = 220, L = 36, R = 6, T = 8, B = 22;
  const keys = Array.from({ length: days }, (_, i) => addDays(endKey, i - days + 1));
  const list = keys.map((k) => nights[k]).filter(Boolean);
  const tBed = toNight(settings.targetBed);
  const tWake = toNight(settings.targetWake);
  const lo = Math.min(tBed - 60, ...list.map((n) => nightMinutes(n.key, n.bed) - 20));
  const hi = Math.max(tWake + 60, ...list.map((n) => nightMinutes(n.key, n.wake) + 20));
  const y0 = Math.floor(lo / 60) * 60, y1 = Math.ceil(hi / 60) * 60;
  const y = (m) => T + (H - T - B) * ((m - y0) / (y1 - y0));
  const step = (W - L - R) / days;
  const bw = Math.max(3, Math.min(14, step - 3));
  const x = (i) => L + step * (i + 0.5);

  let svg = '';
  const hStep = y1 - y0 > 14 * 60 ? 180 : 120;
  for (let m = Math.ceil(y0 / hStep) * hStep; m <= y1; m += hStep) {
    svg += `<line x1="${L}" x2="${W - R}" y1="${y(m)}" y2="${y(m)}" class="grid"/>`;
    svg += `<text x="${L - 6}" y="${y(m) + 3}" class="axis" text-anchor="end">${minToClock(m)}</text>`;
  }
  keys.forEach((k, i) => {
    const n = nights[k];
    if (!n) return;
    const c = LEVELS[levelIndex(n.duration, cuts)].color;
    const a = y(nightMinutes(k, n.bed)), s = y(nightMinutes(k, n.sleep)), b = y(nightMinutes(k, n.wake));
    // latence d'endormissement en trait fin, sommeil en barre pleine
    svg += `<line x1="${x(i)}" x2="${x(i)}" y1="${a}" y2="${s}" stroke="${c}" stroke-width="2" opacity=".5"/>`;
    svg += `<rect x="${x(i) - bw / 2}" y="${s}" width="${bw}" height="${Math.max(2, b - s)}" rx="${Math.min(4, bw / 2)}" fill="${c}"/>`;
    for (const w of n.interruptions || []) {
      const wy = y(nightMinutes(k, w.t));
      svg += `<line x1="${x(i) - bw / 2}" x2="${x(i) + bw / 2}" y1="${wy}" y2="${wy}" stroke="${SURFACE}" stroke-width="2"/>`;
    }
  });
  // Objectifs
  svg += `<line x1="${L}" x2="${W - R}" y1="${y(tBed)}" y2="${y(tBed)}" class="target"/>`;
  svg += `<line x1="${L}" x2="${W - R}" y1="${y(tWake)}" y2="${y(tWake)}" class="target"/>`;
  keys.forEach((k, i) => {
    const n = nights[k];
    svg += `<rect x="${x(i) - step / 2}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent" class="hit" ${n ? nightTip(n, cuts) : tip([fmtNightLabel(k, { long: true }), 'Pas de données'])}/>`;
  });
  const every = days <= 7 ? 1 : days <= 14 ? 2 : days <= 31 ? 5 : 14;
  keys.forEach((k, i) => {
    if ((days - 1 - i) % every) return;
    const d = parseKey(k);
    const label = days <= 14 ? `${DOW_LETTER[dowMon(k)]}${d.getDate()}` : `${d.getDate()}/${d.getMonth() + 1}`;
    svg += `<text x="${x(i)}" y="${H - 6}" class="axis" text-anchor="middle">${label}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Heures de coucher et de réveil">${svg}</svg>`;
}

function toNight(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return (h < 15 ? 1440 : 0) + h * 60 + m;
}

/** Score de qualité par semaine (0–100 %), barre colorée par le niveau moyen de la semaine */
export function weeklyChart(weeks, settings) {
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
    const t = w.n
      ? [`Semaine du ${d.getDate()}/${d.getMonth() + 1}`, `Qualité ${w.quality} % · ${LEVELS[w.level].name}`, `Moyenne ${fmtDur(w.avgDur)} · ${w.n} nuit${w.n > 1 ? 's' : ''}${w.partial ? ' · semaine en cours' : ''}`]
      : [`Semaine du ${d.getDate()}/${d.getMonth() + 1}`, 'Pas de données'];
    svg += `<rect x="${cx - step / 2}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent" class="hit" ${tip(t)}/>`;
    if (i % 2 === weeks.length % 2 || weeks.length <= 6) {
      svg += `<text x="${cx}" y="${H - 6}" class="axis" text-anchor="middle">${d.getDate()}/${d.getMonth() + 1}</text>`;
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

