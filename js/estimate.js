// Moteur d'estimation : à partir des activations du téléphone (pick-ups,
// déverrouillages, ouvertures après notification), on déduit l'heure de
// coucher, d'endormissement et de réveil.
//
// Entrée : events = [{ t: timestamp ms, dur: secondes d'utilisation, notif: bool }]
// Idée :
//   1. On regroupe les activations proches en « sessions » d'usage.
//   2. Les trous entre sessions sont des périodes d'inactivité.
//   3. Un bref coup d'œil en pleine nuit (≤ 5 min, entre 00:00 et 06:30,
//      entouré de longues inactivités) est un micro-réveil : on fusionne.
//   4. La plus longue inactivité de la nuit = le sommeil.
//   5. Coucher = fin de la dernière session ; endormissement = coucher + latence ;
//      réveil = début de la première session qui suit.

import { MIN, HOUR, parseKey, clamp } from './util.js';

export const DEFAULT_ENGINE = {
  sessionGapMin: 4,      // deux activations à < 4 min = même session
  microWakeMaxMin: 5,    // durée max d'un coup d'œil nocturne
  microWakeGapMin: 30,   // inactivité minimale de part et d'autre
  deepNightStart: 0,     // 00:00
  deepNightEnd: 6.5,     // 06:30
  minSleepMin: 90,       // en dessous, on ne considère pas que c'est une nuit
  latencyMin: 12,        // délai moyen d'endormissement après le dernier usage
};

export function sessionize(events, gapMin) {
  const sorted = [...events].sort((a, b) => a.t - b.t);
  const sessions = [];
  for (const e of sorted) {
    const end = e.t + (e.dur || 30) * 1000;
    const last = sessions[sessions.length - 1];
    if (last && e.t - last.end <= gapMin * MIN) {
      last.end = Math.max(last.end, end);
      last.count++;
      last.notif = last.notif || !!e.notif;
    } else {
      sessions.push({ start: e.t, end, count: 1, notif: !!e.notif });
    }
  }
  return sessions;
}

function hourOfNight(ts, key) {
  // heures depuis minuit du lendemain (00:00 → 0, 23:00 la veille → -1)
  return (ts - parseKey(key).getTime()) / HOUR - 24;
}

/**
 * @param {Array} events activations du téléphone (fenêtre 18:00 → 15:00 le lendemain)
 * @param {string} key clé de la nuit (date du soir)
 */
export function estimateNight(events, key, opts = {}) {
  const o = { ...DEFAULT_ENGINE, ...opts };
  const winStart = parseKey(key).getTime() + 18 * HOUR;
  const winEnd = winStart + 21 * HOUR;
  const inWin = events.filter((e) => e.t >= winStart && e.t <= winEnd);
  const sessions = sessionize(inWin, o.sessionGapMin);
  if (sessions.length < 2) return null;

  // Blocs d'inactivité entre sessions consécutives
  let blocks = [];
  for (let i = 0; i < sessions.length - 1; i++) {
    blocks.push({ start: sessions[i].end, end: sessions[i + 1].start, wakes: [] });
  }

  // Fusion des micro-réveils
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < blocks.length - 1; i++) {
      const a = blocks[i];
      const b = blocks[i + 1];
      const sStart = a.end;
      const sEnd = b.start;
      const h = hourOfNight(sStart, key);
      const brief = (sEnd - sStart) <= o.microWakeMaxMin * MIN;
      const deep = h >= o.deepNightStart && h <= o.deepNightEnd;
      // au moins une longue inactivité d'un côté, et pas d'usage soutenu de l'autre
      const la = a.end - a.start;
      const lb = b.end - b.start;
      const quietAround = Math.max(la, lb) >= o.microWakeGapMin * MIN && Math.min(la, lb) >= 10 * MIN;
      if (brief && deep && quietAround) {
        blocks.splice(i, 2, {
          start: a.start,
          end: b.end,
          wakes: [...a.wakes, { t: sStart, dur: Math.round((sEnd - sStart) / 1000) }, ...b.wakes],
        });
        merged = true;
        break;
      }
    }
  }

  const best = blocks.reduce((m, b) => (!m || b.end - b.start > m.end - m.start ? b : m), null);
  if (!best || best.end - best.start < o.minSleepMin * MIN) return null;

  const bed = best.start;
  const sleep = bed + o.latencyMin * MIN;
  const wake = best.end;
  const awake = best.wakes.reduce((s, w) => s + w.dur * 1000, 0);
  const duration = Math.round((wake - sleep - awake) / MIN);

  // Fiabilité : baisse avec les interruptions et les nuits atypiques
  let conf = 0.95 - best.wakes.length * 0.07;
  const hBed = hourOfNight(bed, key);
  if (hBed < -3 || hBed > 4) conf -= 0.2; // coucher avant 21h ou après 4h
  if (duration < 240) conf -= 0.15;
  const before = sessions.filter((s) => s.end <= bed && s.end > bed - HOUR).length;
  if (before === 0) conf -= 0.15; // pas d'usage dans l'heure avant : on a pu s'endormir plus tôt

  return {
    key,
    bed,
    sleep,
    wake,
    duration,
    interruptions: best.wakes,
    confidence: clamp(Math.round(conf * 100) / 100, 0.3, 0.98),
    source: 'auto',
  };
}
