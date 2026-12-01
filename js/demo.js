// Génère des activations téléphone réalistes pour tester le moteur
// (en attendant les vraies données Temps d'écran / Santé de l'app iOS).

import { MIN, HOUR, rng, parseKey, addDays, dowMon, lastNightKey } from './util.js';
import { estimateNight } from './estimate.js';
import { newFilter, templates } from './filters.js';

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
/** Filtres, temps d'écran nocturne et écarts simulés (sobriété numérique) */
function demoSobriety(nights, settings, r) {
  const tpl = templates(settings);
  const filters = [
    { ...newFilter(settings, tpl[0]), id: 'demo-reseaux', picked: { apps: 6, categories: 1, domains: 0 } },
    { ...newFilter(settings, tpl[1]), id: 'demo-nuit', picked: { apps: 0, categories: 9, domains: 0 } },
  ];
  const usage = {};
  const breaks = [];
  for (const [key, n] of Object.entries(nights)) {
    // Temps d'écran autour du coucher : souvent court, parfois une longue soirée
    const minutes = Math.min(150, Math.round(r() < 0.25 ? r.exp(45) : r.exp(9)));
    usage[key] = { minutes, last: n.bed };
    if (r() < 0.16) breaks.push({ t: n.bed - 25 * MIN, filterId: 'demo-reseaux', kind: 'pause', minutes: 15 });
    if (r() < 0.05) breaks.push({ t: n.bed + 40 * MIN, filterId: 'demo-nuit', kind: 'exception', minutes: 15 });
  }
  return { filters, usage, breaks, trackingSince: Object.keys(nights).sort()[0] || null };
}

export function generateDemo({ days = 84, latencyMin = 12, seed = 7, settings } = {}) {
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
  const sob = settings ? demoSobriety(nights, settings, r) : { filters: [], usage: {}, breaks: [], trackingSince: null };
  return { nights, events, ...sob };
}
