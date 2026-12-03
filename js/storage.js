// Persistance locale (localStorage). Dans l'app iOS, ce même format sera
// écrit dans un App Group partagé avec le widget WidgetKit.

import { lastNightKey, addDays } from './util.js';
import { levelIndex, LEVELS, streakThreshold } from './thresholds.js';
import { streaks, lastDays, summary } from './stats.js';
import { isNative, call } from './native.js';

const KEY = 'nocta.v1';
const WIDGET_KEY = 'nocta.widget';

export function defaultSettings() {
  return {
    name: '',
    preset: 'couleurs',
    cuts: [390, 405, 420, 435],
    targetBed: '23:00',
    targetWake: '07:00',
    streakLevel: 3, // série = nuits vertes ou mieux
    latencyMin: 12,
    source: 'demo', // demo | manual | health
    lastSync: null,
    screenTime: null,     // approved | denied | notDetermined (app iOS)
    nightPicked: null,    // apps suivies la nuit (compteurs)
    trackingSince: null,  // première nuit où le temps d'écran est mesuré
    screenGoalMin: 180,   // objectif de temps d'écran quotidien (série « jours sous X h »)
    widgetDismissals: 0,  // « Plus tard » sur la proposition de widget (3 → carte en bas de Stats)
    widgetInstalled: false,
    widgetCount: 0,       // nombre de widgets Nocta installés (iOS)
    lang: 'auto',         // auto | fr | en — langue de l'app (auto = langue de l'iPhone)
    theme: 'auto',        // auto | light | dark — réglage par défaut de l'apparence
    themeOverride: null,  // mode imposé par un changement d'apparence de l'iPhone
    lastSystemScheme: null,
    onboarded: false,
  };
}

export function load() {
  try {
    // Dans l'app iOS, une copie native est injectée si le stockage web a été vidé
    const raw = JSON.parse(localStorage.getItem(KEY)) || window.__noctaState || null;
    if (!raw) return null;
    return {
      settings: { ...defaultSettings(), ...raw.settings },
      nights: raw.nights || {},
      events: raw.events || {},
      filters: raw.filters || [],
      breaks: raw.breaks || [],
      pauses: raw.pauses || {},
      usage: raw.usage || {},
      dayUsage: raw.dayUsage || {},
      ruleState: raw.ruleState || {},
    };
  } catch {
    return null;
  }
}

export function save(state) {
  const { settings, nights, events, filters, breaks, pauses, usage, dayUsage, ruleState } = state;
  const full = JSON.stringify({ settings, nights, events, filters, breaks, pauses, usage, dayUsage, ruleState });
  const snap = JSON.stringify(widgetSnapshot(state));
  localStorage.setItem(KEY, full);
  localStorage.setItem(WIDGET_KEY, snap);
  if (isNative) {
    // Sauvegarde native + mise à jour du widget iPhone
    call('saveState', { state: full }).catch(() => {});
    call('widgetSnapshot', { json: snap }).catch(() => {});
  }
}

export function reset() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(WIDGET_KEY);
  window.__noctaState = null;
  if (isNative) call('saveState', { state: '{}' }).catch(() => {});
}

/** Données compactes lues par les widgets (format prévu pour WidgetKit). */
export function widgetSnapshot({ nights, settings }) {
  const end = lastNightKey();
  const last = nights[end] || nights[addDays(end, -1)] || null;
  const week = Array.from({ length: 7 }, (_, i) => {
    const k = addDays(end, i - 6);
    const n = nights[k];
    return { key: k, min: n ? n.duration : null, level: n ? LEVELS[levelIndex(n.duration, settings.cuts)].id : null };
  });
  const s7 = summary(lastDays(nights, 7, end), settings);
  return {
    updatedAt: new Date().toISOString(),
    last: last && { key: last.key, min: last.duration, bed: last.bed, wake: last.wake, level: LEVELS[levelIndex(last.duration, settings.cuts)].id },
    week,
    avg7: Math.round(s7.avgDur) || null,
    quality7: s7.quality,
    streak: streaks(nights, streakThreshold(settings), end).current,
    streakMin: streakThreshold(settings),
  };
}
