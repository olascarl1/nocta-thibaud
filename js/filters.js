// Règles de contrôle du temps d'écran et score de sobriété numérique.
//
// 4 types de règles (comme les apps de bien-être numérique) :
//   - schedule : Planning — apps bloquées sur une plage horaire, certains jours
//   - limit    : Limite de temps — X min par jour sur des apps/catégories, puis blocage
//   - opens    : Limite d'ouvertures — X ouvertures par jour (chacune donne OPEN_MIN min)
//   - session  : Session de focus — minuteur qui bloque une sélection ou toutes les apps
// Deux modes :
//   - normal : on peut se débloquer (pause, +15 min, +1 ouverture, arrêt) → compté comme écart
//   - strict : uniquement via les exceptions de la semaine (0 à 5) ; règle verrouillée pendant qu'elle agit
// Le blocage réel est fait par l'app iOS (Screen Time / ManagedSettings / DeviceActivity).

import { tr } from './i18n.js';
import { MIN, HOUR, DAY, hhmmToMin, minToClock, dateKey, parseKey, addDays, dowMon, weekStart, clamp, mean, DOW_SHORT } from './util.js';

export const PAUSE_MIN = 15;   // pause / +15 min / exception
export const OPEN_MIN = 10;    // durée d'accès accordée par une ouverture
export const MAX_EXCEPTIONS = 5;
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export const MODES = {
  normal: { label: 'Normal', desc: 'Tu peux te débloquer (pause, temps ou ouverture en plus). Chaque déblocage compte comme un écart.' },
  strict: { label: 'Strict', desc: 'Aucun déblocage, sauf tes exceptions de la semaine. La règle est verrouillée tant qu’elle agit.' },
};

export const TYPES = {
  schedule: { label: 'Planning', icon: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', desc: 'Bloque des apps sur une plage horaire, les jours choisis.' },
  limit: { label: 'Limite de temps', icon: 'M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9', desc: 'X minutes par jour sur des apps ou catégories, puis blocage jusqu’à minuit.' },
  opens: { label: 'Limite d’ouvertures', icon: 'M4 12h16M12 4v16M5 5l14 14', desc: `X ouvertures par jour. Chaque ouverture donne ${OPEN_MIN} min.` },
  session: { label: 'Session', icon: 'M9 2h6M12 14l3-3M12 6a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z', desc: 'Minuteur de focus : bloque une sélection ou toutes les apps.' },
};

export function templates(settings) {
  const bed = hhmmToMin(settings.targetBed);
  return [
    { type: 'schedule', name: tr('Couvre-feu réseaux'), start: minToClock(bed - 30), end: settings.targetWake, mode: 'normal', exceptionsPerWeek: 3, hint: 'Réseaux sociaux bloqués 30 min avant ton coucher' },
    { type: 'limit', name: tr('Réseaux 45 min/jour'), limitMin: 45, mode: 'normal', exceptionsPerWeek: 3, hint: 'Au-delà de 45 min, bloqué jusqu’à minuit' },
    { type: 'opens', name: tr('Ouvertures limitées'), maxOpens: 5, mode: 'normal', exceptionsPerWeek: 3, hint: `5 ouvertures de ${OPEN_MIN} min par jour` },
    { type: 'session', name: tr('Focus 25 min'), durationMin: 25, allApps: true, mode: 'strict', exceptionsPerWeek: 1, hint: 'Toutes les apps bloquées pendant 25 min' },
  ];
}

const DEFAULTS = (settings) => ({
  schedule: { start: minToClock(hhmmToMin(settings.targetBed) - 30), end: settings.targetWake },
  limit: { limitMin: 45 },
  opens: { maxOpens: 5 },
  session: { durationMin: 25, allApps: false },
});

export function newRule(settings, type = 'schedule', tpl = null) {
  const base = tpl || templates(settings).find((t) => t.type === type);
  const { hint, ...rest } = base;
  return {
    id: `f${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`,
    days: [...ALL_DAYS],
    enabled: true,
    picked: { apps: 0, categories: 0, domains: 0 },
    ...DEFAULTS(settings)[rest.type],
    ...rest,
  };
}
/** Compatibilité : anciens filtres sans type = Planning */
export const ruleType = (f) => f.type || 'schedule';

export function windowLength(f) {
  const s = hhmmToMin(f.start);
  const e = hhmmToMin(f.end);
  return e > s ? e - s : 1440 - s + e;
}

/** Plage Planning en cours qui contient `now`, ou null. Les jours sont ceux du DÉBUT de la plage. */
export function activeWindow(f, now = Date.now()) {
  if (!f.enabled || ruleType(f) !== 'schedule') return null;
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

/** Prochain début de plage Planning (dans les 8 jours) */
export function nextStart(f, now = Date.now()) {
  if (!f.enabled || ruleType(f) !== 'schedule' || !f.days.length) return null;
  const s = hhmmToMin(f.start);
  for (let i = 0; i < 8; i++) {
    const k = addDays(dateKey(new Date(now)), i);
    const t = parseKey(k).getTime() + s * MIN;
    if (t > now && f.days.includes(dowMon(k))) return t;
  }
  return null;
}

/** Règle journalière (limite, ouvertures) active aujourd'hui ? */
export const dayActive = (f, now = Date.now()) => f.enabled && f.days.includes(dowMon(dateKey(new Date(now))));

const midnight = (now) => parseKey(addDays(dateKey(new Date(now)), 1)).getTime();

export const pausedUntil = (state, f, now = Date.now()) => ((state.pauses?.[f.id] || 0) > now ? state.pauses[f.id] : null);

/** État du jour d'une règle (fourni par iOS ; remis à zéro chaque jour) */
export function ruleState(state, f, now = Date.now()) {
  const rs = state.ruleState?.[f.id] || {};
  const today = dateKey(new Date(now));
  return {
    usedMin: rs.day === today ? rs.usedMin || 0 : 0,
    limitReached: rs.day === today && !!rs.limitReached,
    opens: rs.day === today ? rs.opens || 0 : 0,
    grantUntil: (rs.grantUntil || 0) > now ? rs.grantUntil : null,
    sessionUntil: (rs.sessionUntil || 0) > now ? rs.sessionUntil : null,
  };
}

/**
 * Statut affiché :
 *  'off'      désactivée
 *  'idle'     pas de blocage prévu maintenant (hors plage / pas aujourd'hui / session prête)
 *  'counting' limite de temps : en cours de décompte
 *  'armed'    limite d'ouvertures : apps bloquées, ouvertures restantes (via l'écran de blocage)
 *  'open'     limite d'ouvertures : accès en cours
 *  'active'   blocage en cours, sans déblocage gratuit
 *  'paused'   déblocage temporaire (pause, +15 min, exception)
 */
export function status(state, f, now = Date.now()) {
  if (!f.enabled) return 'off';
  const t = ruleType(f);
  const rs = ruleState(state, f, now);
  const paused = !!pausedUntil(state, f, now);
  if (t === 'schedule') {
    if (!activeWindow(f, now)) return 'idle';
    return paused ? 'paused' : 'active';
  }
  if (t === 'session') return rs.sessionUntil ? (paused ? 'paused' : 'active') : 'idle';
  if (!dayActive(f, now)) return 'idle';
  if (t === 'limit') return rs.limitReached ? (paused ? 'paused' : 'active') : 'counting';
  // opens
  if (rs.grantUntil) return 'open';
  if (rs.opens >= f.maxOpens) return paused ? 'paused' : 'active';
  return 'armed';
}

/** Quand le blocage actuel se termine (pour l'affichage) */
export function blockEnd(state, f, now = Date.now()) {
  const t = ruleType(f);
  if (t === 'schedule') return activeWindow(f, now)?.end ?? null;
  if (t === 'session') return ruleState(state, f, now).sessionUntil;
  return midnight(now);
}

/** Une règle stricte est verrouillée (ni modifiable, ni désactivable, ni supprimable) tant qu'elle agit. */
export function isLocked(state, f, now = Date.now()) {
  if (f.mode !== 'strict' || !f.enabled) return false;
  const t = ruleType(f);
  if (t === 'schedule') return !!activeWindow(f, now);
  if (t === 'session') return !!ruleState(state, f, now).sessionUntil;
  return dayActive(f, now);
}

export function exceptionsUsed(state, f, now = Date.now()) {
  const from = parseKey(weekStart(dateKey(new Date(now)))).getTime();
  return (state.breaks || []).filter((b) => b.filterId === f.id && b.kind === 'exception' && b.t >= from).length;
}

export const exceptionsLeft = (state, f, now = Date.now()) => Math.max(0, (f.exceptionsPerWeek ?? 0) - exceptionsUsed(state, f, now));

/** Texte du déblocage proposé dans Nocta (mode normal), selon le type */
export function unlockLabel(f) {
  return { schedule: `Pause ${PAUSE_MIN} min`, limit: `+${PAUSE_MIN} min`, opens: '+1 ouverture', session: 'Arrêter' }[ruleType(f)];
}

/** Résumé d'une règle : « 22:30 → 07:00 · tous les jours », « 45 min/jour · en semaine »… */
export function ruleSummary(f) {
  const t = ruleType(f);
  if (t === 'schedule') return `${f.start} → ${f.end} · ${daysLabel(f.days)}`;
  if (t === 'limit') return `${f.limitMin} min par jour · ${daysLabel(f.days)}`;
  if (t === 'opens') return `${f.maxOpens} ouverture${f.maxOpens > 1 ? 's' : ''} par jour · ${daysLabel(f.days)}`;
  return `${f.durationMin} min · ${f.allApps ? 'toutes les apps' : 'apps choisies'}`;
}

export function pickedLabel(p) {
  if (!p || !(p.apps || p.categories || p.domains)) return 'Aucune app choisie';
  const parts = [];
  if (p.apps) parts.push(`${p.apps} app${p.apps > 1 ? 's' : ''}`);
  if (p.categories) parts.push(`${p.categories} catégorie${p.categories > 1 ? 's' : ''}`);
  if (p.domains) parts.push(`${p.domains} site${p.domains > 1 ? 's' : ''}`);
  return parts.join(' · ');
}

export const hasApps = (f) => (ruleType(f) === 'session' && f.allApps) || !!(f.picked?.apps || f.picked?.categories || f.picked?.domains);

export function daysLabel(days) {
  const sorted = [...days].sort();
  if (sorted.length === 7) return 'tous les jours';
  if (sorted.join() === '0,1,2,3,4') return 'en semaine';
  if (sorted.join() === '5,6') return 'le week-end';
  return sorted.map((d) => DOW_SHORT[d]).join(', ');
}

/** Contrôle avant enregistrement ; renvoie un message d'erreur ou null */
export function validate(f) {
  const t = ruleType(f);
  if (t !== 'session' && !f.days.length) return 'Choisis au moins un jour.';
  if (t === 'schedule' && windowLength(f) < 15) return 'La plage doit durer au moins 15 minutes.';
  return null;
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
    const t = nextStart(f, now); // Planning uniquement
    if (t && t - now < DAY && (!best || t < best.t)) best = { f, t };
  }
  return best;
}

/** Temps d'écran quotidien : série de jours (jusqu'à hier) sous l'objectif, et record */
export function screenStreak(state, now = Date.now()) {
  const goal = state.settings.screenGoalMin || 180;
  const du = state.dayUsage || {};
  const ok = (k) => du[k] != null && du[k] < goal;
  const yesterday = addDays(dateKey(new Date(now)), -1);
  let current = 0;
  while (ok(addDays(yesterday, -current))) current++;
  let best = 0;
  let run = 0;
  let prev = null;
  for (const k of Object.keys(du).sort()) {
    run = ok(k) ? (prev && addDays(prev, 1) === k ? run + 1 : 1) : 0;
    prev = ok(k) ? k : null;
    best = Math.max(best, run);
  }
  const today = du[dateKey(new Date(now))];
  return { current, best, goal, today: today ?? null, tracked: Object.keys(du).length > 0 };
}

export const fmtGoal = (min) => (min % 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}` : `${min / 60} h`);
