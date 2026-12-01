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
