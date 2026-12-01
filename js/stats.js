// Statistiques : qualité, streaks, semaines, régularité, conseils.

import { LEVELS, SUCCESS_LEVEL, levelIndex } from './thresholds.js';
import {
  addDays, dowMon, weekStart, lastNightKey, nightMinutes, hhmmToMin,
  minToClock, fmtDur, mean, std,
} from './util.js';

export const sortedNights = (nights) => Object.values(nights).sort((a, b) => (a.key < b.key ? -1 : 1));

/** Nuits des `n` derniers jours (jusqu'à `endKey` inclus) */
export function lastDays(nights, n, endKey = lastNightKey()) {
  const from = addDays(endKey, -(n - 1));
  return sortedNights(nights).filter((x) => x.key >= from && x.key <= endKey);
}

export function summary(list, settings) {
  const { cuts } = settings;
  const counts = [0, 0, 0, 0, 0];
  for (const n of list) counts[levelIndex(n.duration, cuts)]++;
  const durs = list.map((n) => n.duration);
  const beds = list.map((n) => nightMinutes(n.key, n.bed));
  const wakes = list.map((n) => nightMinutes(n.key, n.wake));
  return {
    n: list.length,
    counts,
    quality: list.length ? Math.round(mean(list.map((n) => LEVELS[levelIndex(n.duration, cuts)].score))) : null,
    success: list.length ? Math.round((100 * (counts[3] + counts[4])) / list.length) : null,
    avgDur: mean(durs),
    avgBed: mean(beds),
    avgWake: mean(wakes),
    bedStd: std(beds),
    wakeStd: std(wakes),
    interruptions: mean(list.map((n) => (n.interruptions || []).length)),
  };
}

/** Série en cours et record : nuits consécutives ≥ seuil (une nuit manquante casse la série). */
export function streaks(nights, thresholdMin, endKey = lastNightKey()) {
  const ok = (k) => nights[k] && nights[k].duration >= thresholdMin;
  let start = endKey;
  if (!nights[start]) start = addDays(start, -1); // nuit pas encore synchronisée
  let current = 0;
  while (ok(addDays(start, -current))) current++;

  let best = 0;
  let run = 0;
  let prev = null;
  let bestEnd = null;
  for (const n of sortedNights(nights)) {
    const good = n.duration >= thresholdMin;
    const contiguous = prev && addDays(prev, 1) === n.key;
    run = good ? (contiguous ? run + 1 : 1) : 0;
    if (!good) run = 0;
    if (run > best) { best = run; bestEnd = n.key; }
    prev = good ? n.key : null;
  }
  return { current, best, bestEnd };
}

/** Les `count` dernières semaines (lundi → dimanche), la plus récente en dernier. */
export function weeks(nights, settings, count = 12, endKey = lastNightKey()) {
  const out = [];
  const lastMonday = weekStart(endKey);
  for (let w = count - 1; w >= 0; w--) {
    const start = addDays(lastMonday, -7 * w);
    const days = Array.from({ length: 7 }, (_, i) => {
      const k = addDays(start, i);
      return { key: k, night: nights[k] || null, future: k > endKey };
    });
    const list = days.map((d) => d.night).filter(Boolean);
    const s = summary(list, settings);
    out.push({
      start,
      days,
      ...s,
      level: list.length ? levelIndex(s.avgDur, settings.cuts) : null,
      partial: days.some((d) => d.future),
    });
  }
  return out;
}

/** Mois calendaires couverts par la période [startKey, endKey], le plus récent en dernier.
 *  Un mois coupé par la période est marqué `partial`. */
export function months(nights, settings, startKey, endKey) {
  const out = [];
  let [y, m] = startKey.split('-').map(Number);
  const [ey, em] = endKey.split('-').map(Number);
  while (y < ey || (y === ey && m <= em)) {
    const first = `${y}-${String(m).padStart(2, '0')}-01`;
    const last = addDays(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, -1);
    const from = first < startKey ? startKey : first;
    const to = last > endKey ? endKey : last;
    const list = sortedNights(nights).filter((n) => n.key >= from && n.key <= to);
    const s = summary(list, settings);
    out.push({
      start: first,
      ...s,
      level: list.length ? levelIndex(s.avgDur, settings.cuts) : null,
      partial: from !== first || to !== last,
    });
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

const round5 = (x) => Math.max(5, Math.round(x / 5) * 5);

/** Heure de coucher conseillée pour une nuit d'un niveau donné, selon l'heure de réveil visée */
export function bedtimeFor(levelIdx, settings) {
  const need = levelIdx === 0 ? 0 : settings.cuts[levelIdx - 1];
  return minToClock(hhmmToMin(settings.targetWake) + 1440 - need - settings.latencyMin);
}

/** Conseils de la semaine, du plus important au moins important. */
export function advice(nights, settings, endKey = lastNightKey()) {
  const week = lastDays(nights, 7, endKey);
  const prev = lastDays(nights, 7, addDays(endKey, -7));
  if (week.length < 3) {
    return [{ tone: 'info', title: 'Encore quelques nuits', text: 'Il faut au moins 3 nuits sur les 7 derniers jours pour générer des conseils fiables.' }];
  }
  const s = summary(week, settings);
  const p = prev.length >= 3 ? summary(prev, settings) : null;
  const { cuts } = settings;
  const tips = [];
  const greenAt = cuts[2];

  // 1. Dette de sommeil
  if (s.avgDur < greenAt) {
    const gap = round5(greenAt - s.avgDur);
    tips.push({
      prio: 10, tone: 'warn', title: `Il te manque ~${gap} min par nuit`,
      text: `Moyenne de ${fmtDur(s.avgDur)} cette semaine, le vert commence à ${fmtDur(greenAt)}. Avance ton coucher de ${gap} min : vise ${bedtimeFor(3, settings)} pour un réveil à ${settings.targetWake}.`,
    });
  }

  // 2. Régularité du coucher
  if (s.bedStd > 40) {
    tips.push({
      prio: 8, tone: 'warn', title: 'Coucher irrégulier',
      text: `Ton heure de coucher varie de ±${Math.round(s.bedStd)} min. Fixe-toi une fenêtre de 30 min autour de ${settings.targetBed} : un rythme stable rend l’endormissement plus rapide.`,
    });
  }

  // 3. Décalage du week-end (« jet-lag social »)
  const mid = (n) => (nightMinutes(n.key, n.sleep) + nightMinutes(n.key, n.wake)) / 2;
  const we = week.filter((n) => dowMon(n.key) >= 4 && dowMon(n.key) <= 5);
  const wd = week.filter((n) => !(dowMon(n.key) >= 4 && dowMon(n.key) <= 5));
  if (we.length && wd.length) {
    const lag = mean(we.map(mid)) - mean(wd.map(mid));
    if (lag > 60) {
      tips.push({
        prio: 7, tone: 'info', title: `Décalage du week-end : ${fmtDur(lag)}`,
        text: 'Le milieu de tes nuits glisse nettement le vendredi et le samedi. Limite l’écart à 1 h pour éviter le « lundi difficile ».',
      });
    }
  }

  // 4. Couchers tardifs par rapport à l'objectif
  const limit = hhmmToMin(settings.targetBed) + (hhmmToMin(settings.targetBed) < 15 * 60 ? 1440 : 0) + 30;
  const late = week.filter((n) => nightMinutes(n.key, n.bed) > limit).length;
  if (late >= 3) {
    tips.push({
      prio: 6, tone: 'warn', title: `${late} couchers tardifs sur ${week.length}`,
      text: `Tu as posé ton téléphone après ${minToClock(limit)} ${late} fois. Programme le mode Sommeil 30 min avant ${settings.targetBed} pour couper les notifications.`,
    });
  }

  // 5. Interruptions nocturnes
  if (s.interruptions >= 0.5) {
    tips.push({
      prio: 5, tone: 'info', title: 'Réveils par notifications',
      text: `${(s.interruptions).toFixed(1).replace('.', ',')} coup d’œil par nuit en moyenne. Active « Ne pas déranger » la nuit et laisse passer uniquement les favoris.`,
    });
  }

  // 6. Réveil irrégulier
  if (s.wakeStd > 50) {
    tips.push({
      prio: 4, tone: 'info', title: 'Heure de réveil variable',
      text: `±${Math.round(s.wakeStd)} min d’écart. Se lever à la même heure, même le week-end, est le levier le plus efficace pour stabiliser l’horloge interne.`,
    });
  }

  // 7. Tendance et encouragements
  if (p) {
    const diff = s.avgDur - p.avgDur;
    if (diff >= 10) tips.push({ prio: 3, tone: 'good', title: `+${Math.round(diff)} min vs semaine dernière`, text: 'Tu dors davantage que la semaine précédente. Garde le même rythme de coucher.' });
    if (diff <= -15) tips.push({ prio: 6, tone: 'warn', title: `${Math.round(diff)} min vs semaine dernière`, text: 'Tes nuits raccourcissent. Repère le soir où ça a décroché et protège-le cette semaine.' });
  }
  if (s.success >= 70) {
    tips.push({ prio: 2, tone: 'good', title: `${s.success} % de nuits vertes ou bleues`, text: 'Très bonne semaine. Pour passer au bleu, ajoute 15 min de sommeil sur tes nuits vertes.' });
  }
  if (!tips.length) {
    tips.push({ prio: 1, tone: 'good', title: 'Rythme équilibré', text: 'Rien à signaler : continue avec les mêmes horaires de coucher et de réveil.' });
  }
  return tips.sort((a, b) => b.prio - a.prio).slice(0, 4);
}
