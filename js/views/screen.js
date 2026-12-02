// Temps d'écran par app.
// Dans l'app iPhone, les chiffres par app ne sont lisibles que par l'extension
// DeviceActivityReport (ils ne peuvent pas en sortir) : la page réserve un
// emplacement où iOS dessine le top 5, et l'analyse est un écran natif.
// Dans le navigateur, on affiche des données de démonstration.
import { esc, dateKey, rng, addDays } from '../util.js';
import { isNative, call } from '../native.js';

const APPS = [
  ['Instagram', '#C13584'], ['TikTok', '#111118'], ['YouTube', '#FF3B30'], ['Safari', '#2F6BFF'], ['WhatsApp', '#25D366'],
  ['Messages', '#34C759'], ['Snapchat', '#FFD60A'], ['Mail', '#0A84FF'], ['Spotify', '#1DB954'], ['Plans', '#64D2FF'],
];

/** Données de démo stables pour une journée : minutes, ouvertures, notifications par app */
function demoDay(key) {
  const r = rng([...key].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0);
  return APPS.map(([name, color], i) => {
    const weight = Math.max(0.05, 1 - i * 0.11 + (r() - 0.5) * 0.35);
    return {
      name, color,
      minutes: Math.round(weight * (40 + r() * 75)),
      pickups: Math.round(weight * (8 + r() * 30)),
      notifications: Math.round((0.2 + r()) * (i < 6 ? 30 : 8)),
    };
  });
}

export function demoUsage(days = 1, now = new Date()) {
  const today = dateKey(now);
  const sum = new Map();
  for (let d = 0; d < days; d++) {
    for (const a of demoDay(addDays(today, -d))) {
      const cur = sum.get(a.name) || { ...a, minutes: 0, pickups: 0, notifications: 0 };
      cur.minutes += a.minutes; cur.pickups += a.pickups; cur.notifications += a.notifications;
      sum.set(a.name, cur);
    }
  }
  const apps = [...sum.values()];
  return {
    apps,
    days,
    total: apps.reduce((s, a) => s + a.minutes, 0),
    pickups: apps.reduce((s, a) => s + a.pickups, 0),
    notifications: apps.reduce((s, a) => s + a.notifications, 0),
  };
}

export const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')}` : `${Math.round(m)} min`);
/** Couleur d'une app selon son temps d'écran du jour : orange > 1 h, rouge > 1 h 30 */
export const usageColor = (min) => (min > 90 ? '#FF4D5E' : min > 60 ? '#FF9F43' : '#00C7BE');

function appRow(a, value, max, label, color) {
  return `<div class="ua-row">
    <div class="ua-top"><span class="ua-ic" style="background:${a.color}">${esc(a.name[0])}</span><span class="ua-name">${esc(a.name)}</span><b class="num">${label}</b></div>
    <div class="ua-track"><i style="width:${Math.max(3, (100 * value) / (max || 1))}%;--c:${color}"></i></div>
  </div>`;
}

export const SLOT_ROWS = 5;

/** Contenu de la carte « Temps d'écran » de la page Nuit */
export function screenCardBody(state) {
  if (isNative) {
    if (state.settings.screenTime !== 'approved') {
      return `<p class="sub">Autorise Temps d’écran pour voir tes apps les plus utilisées.</p>
        <div class="btn-col"><button class="btn mint" data-action="st-authorize">Autoriser Temps d’écran</button></div>`;
    }
    // Emplacement où iOS dessine le top 5 (extension DeviceActivityReport)
    return `<div class="native-slot" data-native-slot="top5" style="height:${SLOT_ROWS * 49}px" aria-label="Top 5 des apps aujourd’hui"></div>`;
  }
  const u = demoUsage(1);
  const top = [...u.apps].sort((a, b) => b.minutes - a.minutes).slice(0, SLOT_ROWS);
  return `<div class="ua-list">${top.map((a) => appRow(a, a.minutes, top[0].minutes, fmtMin(a.minutes), usageColor(a.minutes))).join('')}</div>
    <p class="hint">Données de démonstration : les vraies viennent de Temps d’écran dans l’app iPhone.</p>`;
}

export function screenCard(state) {
  const total = isNative ? null : demoUsage(1).total;
  return `<section class="card screen-card glass">
    <button class="card-head as-link" data-action="screen-open">
      <h2>Temps d’écran</h2><span class="muted">Aujourd’hui${total ? ` · ${fmtMin(total)}` : ''} <span class="chev">›</span></span>
    </button>
    ${screenCardBody(state)}
    <div class="ua-legend"><span><i style="background:#00C7BE"></i>&lt; 1 h</span><span><i style="background:#FF9F43"></i>&gt; 1 h</span><span><i style="background:#FF4D5E"></i>&gt; 1 h 30</span>
      <button class="link" data-action="screen-open">Voir l’analyse ›</button></div>
  </section>`;
}

// ---------------------------------------------------------------------------
// Page « Temps d'écran » (navigateur ; dans l'app iPhone c'est un écran natif)

function ranking(title, icon, apps, key, label, color) {
  const top = [...apps].filter((a) => a[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, 5);
  return `<section class="card glass">
    <div class="card-head"><h2><span class="rk-ic">${icon}</span>${title}</h2></div>
    <div class="ua-list">${top.map((a) => appRow(a, a[key], top[0][key], label(a), color(a))).join('')}</div>
  </section>`;
}

export function render(ctx) {
  const days = ctx.state.ui.screenRange || 1;
  const u = demoUsage(days);
  const per = (v) => Math.round(v / days);
  const sub = days > 1 ? 'par jour' : 'aujourd’hui';
  return `
    <header class="top screen-top">
      <div><button class="link back" data-action="go" data-view="today">‹ Nuit</button><h1>Temps d’écran</h1></div>
    </header>
    <div class="segmented two glass-seg" role="tablist">
      <button class="${days === 1 ? 'on' : ''}" data-action="screen-range" data-d="1">Aujourd’hui</button>
      <button class="${days === 7 ? 'on' : ''}" data-action="screen-range" data-d="7">7 jours</button>
    </div>
    <div class="kpis three">
      <div class="kpi glass tint-mint"><span class="eyebrow">Temps</span><b class="num">${fmtMin(per(u.total))}</b><span class="meta">${sub}</span></div>
      <div class="kpi glass tint-blue"><span class="eyebrow">Ouvertures</span><b class="num">${per(u.pickups)}</b><span class="meta">${sub}</span></div>
      <div class="kpi glass tint-violet"><span class="eyebrow">Notifs</span><b class="num">${per(u.notifications)}</b><span class="meta">${sub}</span></div>
    </div>
    ${ranking('Les plus chronophages', '⏳', u.apps, 'minutes', (a) => fmtMin(a.minutes), (a) => usageColor(a.minutes / days))}
    ${ranking('Le plus de notifications', '🔔', u.apps, 'notifications', (a) => `${a.notifications}`, () => 'rgba(139, 92, 246, .6)')}
    ${ranking('Les plus ouvertes', '👆', u.apps, 'pickups', (a) => `${a.pickups}×`, () => '#2F6BFF')}
    <p class="hint pad">${isNative ? '' : 'Données de démonstration. Dans l’app iPhone, ces chiffres viennent de Temps d’écran et ne quittent jamais l’appareil.'}</p>`;
}

export const actions = {
  'screen-open': (el, ctx) => {
    if (isNative && ctx.state.settings.screenTime === 'approved') { call('openScreenTime').catch(() => {}); return; }
    if (isNative) return; // pas encore autorisé : la carte propose l'autorisation
    ctx.go('screen');
  },
  'screen-range': (el, ctx) => { ctx.state.ui.screenRange = Number(el.dataset.d); ctx.render(); },
};
