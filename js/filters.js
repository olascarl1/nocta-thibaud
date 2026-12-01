// Filtres de blocage d'apps et score de sobriété numérique.
//
// Un filtre = des apps choisies + une plage horaire + des jours + un mode :
//   - normal : pause de 15 min possible (comptée comme écart)
//   - strict : aucun déblocage, sauf « exceptions » limitées par semaine (0 à 3)
//              et le filtre ne peut être ni modifié ni désactivé pendant sa plage.
// Le blocage réel est fait par l'app iOS (Screen Time / ManagedSettings).

import { MIN, HOUR, DAY, hhmmToMin, minToClock, dateKey, parseKey, addDays, dowMon, weekStart, clamp, mean } from './util.js';

export const PAUSE_MIN = 15; // minimum imposé par iOS pour une plage DeviceActivity

export const MODES = {
  normal: { label: 'Normal', desc: 'Pause de 15 min possible, comptée comme écart.' },
  strict: { label: 'Strict', desc: 'Aucun déblocage, sauf tes exceptions de la semaine. Impossible à modifier pendant la plage.' },
};

export function templates(settings) {
  const bed = hhmmToMin(settings.targetBed);
  return [
    { name: 'Couvre-feu réseaux', start: minToClock(bed - 30), end: settings.targetWake, mode: 'normal', exceptionsPerWeek: 3, hint: 'Réseaux sociaux bloqués 30 min avant ton coucher' },
    { name: 'Nuit sans écran', start: settings.targetBed, end: settings.targetWake, mode: 'strict', exceptionsPerWeek: 1, hint: 'Mode strict, 1 exception par semaine' },
    { name: 'Focus matin', start: settings.targetWake, end: minToClock(hhmmToMin(settings.targetWake) + 60), mode: 'normal', exceptionsPerWeek: 3, hint: 'Pas de réseaux la première heure' },
  ];
}

export function newFilter(settings, tpl = templates(settings)[0]) {
  return {
    id: `f${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`,
    name: tpl.name,
    start: tpl.start,
    end: tpl.end,
    days: [0, 1, 2, 3, 4, 5, 6],
    mode: tpl.mode,
    exceptionsPerWeek: tpl.exceptionsPerWeek,
    enabled: true,
    picked: { apps: 0, categories: 0, domains: 0 },
  };
}

/** Durée de la plage en minutes (passe minuit si fin ≤ début) */
export function windowLength(f) {
  const s = hhmmToMin(f.start);
  const e = hhmmToMin(f.end);
  return e > s ? e - s : 1440 - s + e;
}

/** Plage en cours qui contient `now`, ou null. Les jours sont ceux du DÉBUT de la plage. */
export function activeWindow(f, now = Date.now()) {
  if (!f.enabled) return null;
  const d = new Date(now);
  const mins = d.getHours() * 60 + d.getMinutes();
  const s = hhmmToMin(f.start);
  const e = hhmmToMin(f.end);
  const overnight = e <= s;
  const today = dateKey(d);
  let startKey = null;
  if (!overnight) { if (mins >= s && mins < e) startKey = today; }
  else if (mins >= s) startKey = today;
  else if (mins < e) startKey = addDays(today, -1);
  if (!startKey || !f.days.includes(dowMon(startKey))) return null;
  const start = parseKey(startKey).getTime() + s * MIN;
  return { start, end: start + windowLength(f) * MIN };
}

/** Prochain début de plage (dans les 8 jours) */
export function nextStart(f, now = Date.now()) {
  if (!f.enabled || !f.days.length) return null;
  const s = hhmmToMin(f.start);
  for (let i = 0; i < 8; i++) {
    const k = addDays(dateKey(new Date(now)), i);
    const t = parseKey(k).getTime() + s * MIN;
    if (t > now && f.days.includes(dowMon(k))) return t;
  }
  return null;
}

export const pausedUntil = (state, f, now = Date.now()) => ((state.pauses?.[f.id] || 0) > now ? state.pauses[f.id] : null);

/** 'off' | 'idle' | 'active' | 'paused' */
export function status(state, f, now = Date.now()) {
  if (!f.enabled) return 'off';
  if (!activeWindow(f, now)) return 'idle';
  return pausedUntil(state, f, now) ? 'paused' : 'active';
}

/** Un filtre strict est verrouillé pendant toute sa plage (même en pause d'exception). */
export const isLocked = (state, f, now = Date.now()) => f.mode === 'strict' && !!activeWindow(f, now);

export function exceptionsUsed(state, f, now = Date.now()) {
  const from = parseKey(weekStart(dateKey(new Date(now)))).getTime();
  return (state.breaks || []).filter((b) => b.filterId === f.id && b.kind === 'exception' && b.t >= from).length;
}

export const exceptionsLeft = (state, f, now = Date.now()) => Math.max(0, f.exceptionsPerWeek - exceptionsUsed(state, f, now));

export function pickedLabel(p) {
  if (!p || !(p.apps || p.categories || p.domains)) return 'Aucune app choisie';
  const parts = [];
  if (p.apps) parts.push(`${p.apps} app${p.apps > 1 ? 's' : ''}`);
  if (p.categories) parts.push(`${p.categories} catégorie${p.categories > 1 ? 's' : ''}`);
  if (p.domains) parts.push(`${p.domains} site${p.domains > 1 ? 's' : ''}`);
  return parts.join(' · ');
}

export function daysLabel(days) {
  const sorted = [...days].sort();
  if (sorted.length === 7) return 'tous les jours';
  if (sorted.join() === '0,1,2,3,4') return 'en semaine';
  if (sorted.join() === '5,6') return 'le week-end';
  return sorted.map((d) => ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'][d]).join(', ');
}

// ---------------------------------------------------------------------------
// Sobriété numérique
//
// Pour la nuit du soir D, on regarde la période D 18:00 → D+1 12:00 :
//   - temps d'écran nocturne (apps suivies, autour du coucher) — mesuré par iOS
//   - pauses (mode normal) et exceptions (mode strict) prises sur les filtres
// Apple ne donne pas le nombre de pick-ups aux apps : il n'entre pas dans le score.

export function nightBounds(key) {
  const start = parseKey(key).getTime() + 18 * HOUR;
  return { start, end: start + 18 * HOUR };
}

/** Clé de la nuit à laquelle appartient un instant (avant midi → nuit de la veille) */
export function nightKeyOf(t) {
  const d = new Date(t);
  return d.getHours() < 12 ? addDays(dateKey(d), -1) : dateKey(d);
}

export function sobriety(state, key) {
  const { start, end } = nightBounds(key);
  const breaks = (state.breaks || []).filter((b) => b.t >= start && b.t < end);
  const pauses = breaks.filter((b) => b.kind === 'pause').length;
  const exceptions = breaks.filter((b) => b.kind === 'exception').length;
  const usage = state.usage?.[key];
  const tracked = !!usage || (state.settings.trackingSince && key >= state.settings.trackingSince);
  if (!tracked && !breaks.length) return null;
  const minutes = usage?.minutes ?? 0;
  // 10 premières minutes tolérées, puis −1,2 pt par minute (max −60)
  const usagePenalty = tracked ? clamp((minutes - 10) * 1.2, 0, 60) : 0;
  const score = Math.round(clamp(100 - usagePenalty - pauses * 10 - exceptions * 15, 0, 100));
  return { score, minutes: tracked ? minutes : null, last: usage?.last ?? null, pauses, exceptions };
}

/** Score de sommeil 0–100 : 0 une heure sous le rouge, 100 dès le bleu */
export function sleepScore(duration, cuts) {
  const lo = cuts[0] - 60;
  const hi = cuts[3];
  return Math.round(clamp((duration - lo) / (hi - lo), 0, 1) * 100);
}

/** Score de la nuit : 70 % sommeil, 30 % sobriété numérique (si mesurée) */
export function nightScore(state, key) {
  const n = state.nights[key];
  if (!n) return null;
  const sleep = sleepScore(n.duration, state.settings.cuts);
  const sob = sobriety(state, key);
  return { score: sob ? Math.round(0.7 * sleep + 0.3 * sob.score) : sleep, sleep, sobriety: sob };
}

export function sobrietySummary(state, keys) {
  const list = keys.map((k) => sobriety(state, k)).filter(Boolean);
  if (!list.length) return null;
  const mins = list.map((s) => s.minutes).filter((m) => m != null);
  return {
    n: list.length,
    score: Math.round(mean(list.map((s) => s.score))),
    minutes: mins.length ? Math.round(mean(mins)) : null,
    pauses: list.reduce((a, s) => a + s.pauses, 0),
    exceptions: list.reduce((a, s) => a + s.exceptions, 0),
  };
}

/** Conseils liés aux filtres, sur les 7 dernières nuits */
export function sobrietyTips(state, endKey) {
  const keys = Array.from({ length: 7 }, (_, i) => addDays(endKey, -i));
  const s = sobrietySummary(state, keys);
  const tips = [];
  if (!s) return tips;
  const writes = s.pauses + s.exceptions;
  if (writes >= 3) {
    tips.push({ prio: 9, tone: 'warn', title: `${writes} écarts sur tes filtres cette semaine`, text: 'Chaque pause coûte des points de sobriété. Passe ton filtre du soir en mode strict, avec une seule exception par semaine.' });
  }
  if (s.minutes != null && s.minutes > 30) {
    tips.push({ prio: 8, tone: 'warn', title: `${s.minutes} min d’écran par nuit`, text: 'C’est le temps passé sur tes apps suivies autour du coucher. Avance ton couvre-feu de 30 min pour le réduire.' });
  }
  if (s.score >= 85) tips.push({ prio: 3, tone: 'good', title: `Sobriété ${s.score}/100`, text: 'Tes filtres tiennent. Garde le même couvre-feu.' });
  return tips.map(({ prio, ...t }) => t);
}

/** Prochain filtre qui démarre ce soir (pour la carte « Ce soir ») */
export function tonightFilter(state, now = Date.now()) {
  let best = null;
  for (const f of state.filters || []) {
    const t = nextStart(f, now);
    if (t && t - now < DAY && (!best || t < best.t)) best = { f, t };
  }
  return best;
}
