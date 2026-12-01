// Apparence : mode jour (clair) / nuit (sombre).
//
// settings.theme      = choix dans Réglages : 'auto' | 'light' | 'dark' (réglage par défaut)
// settings.themeOverride = mode imposé par un changement d'apparence de l'iPhone
//                       (Centre de contrôle › luminosité › mode sombre). Effacé quand
//                       on refait un choix dans Réglages.
// Le mode effectif suit donc ton choix… jusqu'à ce que tu changes le mode de l'iPhone.

import { isNative, call } from './native.js';

const mq = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: dark)') : null;
let systemScheme = mq?.matches === false ? 'light' : 'dark';

export const getSystemScheme = () => systemScheme;

export function effectiveTheme(settings) {
  if (settings.themeOverride) return settings.themeOverride;
  if (settings.theme === 'light' || settings.theme === 'dark') return settings.theme;
  return systemScheme;
}

export function applyTheme(settings) {
  const t = effectiveTheme(settings);
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#F2F2F7' : '#000000');
  // App iOS : la barre d'état et les écrans natifs suivent le même mode
  if (isNative) call('setTheme', { theme: t }).catch(() => {});
}

/** L'apparence de l'iPhone vient de changer : Nocta la suit (sauf en mode Auto, où c'est déjà le cas). */
function onSystemChange(settings, scheme, persist) {
  if (scheme === systemScheme) return;
  systemScheme = scheme;
  settings.lastSystemScheme = scheme;
  if (settings.theme !== 'auto') settings.themeOverride = scheme;
  applyTheme(settings);
  persist();
}

export async function initTheme(state, persist) {
  const s = state.settings;
  if (!s.theme) s.theme = 'auto';
  if (isNative) {
    // Dans l'app, la page ne voit pas le vrai réglage de l'iPhone (l'app impose son mode) :
    // c'est Swift qui le lit et nous prévient des changements.
    window.__noctaSystemScheme = (scheme) => onSystemChange(s, scheme, persist);
    try { systemScheme = (await call('systemScheme')) || systemScheme; } catch { /* ancienne version */ }
  } else {
    mq?.addEventListener('change', (e) => onSystemChange(s, e.matches ? 'dark' : 'light', persist));
  }
  // Changement d'apparence pendant que Nocta était fermée → on le suit aussi
  if (s.lastSystemScheme && s.lastSystemScheme !== systemScheme && s.theme !== 'auto') s.themeOverride = systemScheme;
  s.lastSystemScheme = systemScheme;
  applyTheme(s);
}

/** Choix explicite dans Réglages : devient le réglage par défaut */
export function chooseTheme(settings, theme) {
  settings.theme = theme;
  settings.themeOverride = null;
  applyTheme(settings);
}
