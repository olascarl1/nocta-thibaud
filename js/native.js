// Pont vers l'app iOS (ios/Nocta/NativeBridge.swift).
// Dans un navigateur, isNative = false et rien de tout ça n'est appelé.

const handler = typeof window !== 'undefined' ? window.webkit?.messageHandlers?.nocta : null;

export const isNative = !!handler;

/** Appelle une action Swift ; renvoie une Promise avec la réponse. */
export function call(action, payload = {}) {
  if (!handler) return Promise.reject(new Error('Disponible uniquement dans l’app iPhone'));
  return handler.postMessage({ action, ...payload });
}

/**
 * Importe les nuits d'Apple Santé. Les nuits saisies ou corrigées à la main
 * ne sont jamais écrasées.
 */
export async function syncHealth(state, days = 30) {
  await call('healthAuthorize');
  const list = (await call('healthSleep', { days, latencyMin: state.settings.latencyMin })) || [];
  let added = 0;
  let updated = 0;
  for (const n of list) {
    const cur = state.nights[n.key];
    if (cur && cur.source === 'manual') continue;
    if (cur) updated++;
    else added++;
    state.nights[n.key] = { ...n, interruptions: n.interruptions || [] };
    delete state.events[n.key];
  }
  state.settings.lastSync = new Date().toISOString();
  return { added, updated, found: list.length };
}

/** Envoie les filtres à iOS : planification DeviceActivity + blocage immédiat si besoin */
export function pushFilters(state) {
  const filters = (state.filters || []).map(({ id, type, name, start, end, days, mode, exceptionsPerWeek, enabled, limitMin, maxOpens, durationMin, allApps }) => ({
    id, type: type || 'schedule', name, start: start || '00:00', end: end || '00:00', days: days || [0, 1, 2, 3, 4, 5, 6],
    mode, exceptionsPerWeek: exceptionsPerWeek ?? 0, enabled, limitMin: limitMin || 0, maxOpens: maxOpens || 0,
    durationMin: durationMin || 0, allApps: !!allApps,
  }));
  return call('saveFilters', { json: JSON.stringify(filters), bed: state.settings.targetBed, wake: state.settings.targetWake });
}

/** Récupère l'état Temps d'écran et le temps d'écran nocturne mesuré par l'extension iOS */
export async function syncScreenTime(state) {
  state.settings.screenTime = await call('stStatus');
  if (state.settings.screenTime !== 'approved') return;
  const usage = (await call('usage')) || {};
  state.usage = { ...(state.usage || {}), ...usage };
  // Temps d'écran de la journée (pour la série « jours sous X h »)
  const dayUsage = (await call('dayUsage')) || {};
  state.dayUsage = { ...(state.dayUsage || {}), ...dayUsage };
  // État du jour de chaque règle : minutes utilisées, ouvertures, session en cours…
  state.ruleState = (await call('ruleStates')) || state.ruleState || {};
  // Pauses en cours connues d'iOS (au cas où l'app a été fermée)
  const pauses = (await call('pauses')) || {};
  state.pauses = { ...(state.pauses || {}), ...pauses };
}
