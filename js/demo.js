// Génère des activations téléphone réalistes pour tester le moteur
// (en attendant les vraies données Temps d'écran / Santé de l'app iOS).

import { MIN, HOUR, rng, parseKey, addDays, dowMon, lastNightKey } from './util.js';
import { estimateNight } from './estimate.js';

function eventsForNight(key, r) {
  const evening = parseKey(key).getTime();
  const dow = dowMon(key);
  const weekendNight = dow === 4 || dow === 5; // ven. et sam. soir

  // Heures « vraies » simulées (minutes depuis minuit du soir)
  const bedMin = weekendNight ? r.normal(24 * 60 + 35, 45) : r.normal(23 * 60 + 42, 35);
  const alarm = r.normal(24 * 60 + 7 * 60 + 2, 14);
  const wakeMin = weekendNight
    ? bedMin + r.normal(8 * 60 + 5, 45) // réveil naturel le week-end
    : Math.max(alarm, bedMin + 4 * 60); // réveil sur alarme en semaine

  const bed = evening + bedMin * MIN;
  const wake = evening + wakeMin * MIN;
  const events = [];

  // Soirée : sessions d'usage régulières de 19:00 jusqu'au coucher
  let t = evening + 19 * HOUR + r() * 20 * MIN;
  while (t < bed) {
    const n = 1 + Math.floor(r() * 4);
    for (let i = 0; i < n && t < bed; i++) {
      const dur = 20 + r() * 240;
      events.push({ t, dur: Math.round(dur) });
      t += dur * 1000 + r() * 90 * 1000;
    }
    t += r.exp(16) * MIN;
  }
  // Dernier coup d'œil au lit
  events.push({ t: bed - 2 * MIN, dur: 100 });

  // Nuit : 0 à 2 coups d'œil après une notification
  const nWakes = r() < 0.33 ? (r() < 0.25 ? 2 : 1) : 0;
  for (let i = 0; i < nWakes; i++) {
    const at = bed + HOUR + r() * Math.max(0, wake - bed - 2.5 * HOUR);
    events.push({ t: at, dur: Math.round(30 + r() * 120), notif: true });
  }

  // Matin : réveil puis usage jusqu'à midi
  t = wake;
  const morningEnd = evening + 36 * HOUR;
  while (t < morningEnd) {
    events.push({ t, dur: Math.round(30 + r() * 300) });
    t += r.exp(18) * MIN + 60 * 1000;
  }
  return events;
}

/** Simule `days` nuits jusqu'à hier soir, et les passe dans le moteur d'estimation. */
export function generateDemo({ days = 84, latencyMin = 12, seed = 7 } = {}) {
  const r = rng(seed);
  const last = lastNightKey();
  const nights = {};
  const events = {};
  for (let i = days - 1; i >= 0; i--) {
    const key = addDays(last, -i);
    // ~4 % de nuits sans données (téléphone oublié, batterie vide…)
    if (r() < 0.04) continue;
    const ev = eventsForNight(key, r);
    const n = estimateNight(ev, key, { latencyMin });
    if (!n) continue;
    nights[key] = n;
    if (i < 14) events[key] = ev; // on garde le détail des 14 dernières nuits
  }
  return { nights, events };
}
