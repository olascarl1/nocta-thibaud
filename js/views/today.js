import { LEVELS, levelIndex, streakThreshold } from '../thresholds.js';
import { lastNightKey, addDays, fmtClock, fmtDur, fmtGap, fmtNightLabel, esc, DOW_LETTER, MONTHS, DOW_SHORT, dowMon, dateKey } from '../util.js';
import { isEn } from '../i18n.js';
import { streaks, summary, lastDays, advice, bedtimeFor } from '../stats.js';
import { nightTimeline, ring } from '../charts.js';
import { isNative } from '../native.js';
import { nightScore, tonightFilter, MODES, TYPES, sobriety, sobrietySummary, screenStreak, fmtGoal, PAUSE_MIN, OPEN_MIN } from '../filters.js';
import { sobrietyCard } from './filters.js';
import { screenCard } from './screen.js';

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Bonne nuit' : h < 18 ? 'Bonjour' : 'Bonsoir';
}

/** 7 cases : les 7 dernières nuits */
export function weekStrip(nights, end, cuts) {
  const days = Array.from({ length: 7 }, (_, i) => { const key = addDays(end, i - 6); return { key, night: nights[key] || null }; });
  return `<div class="week-strip">${days.map((d) => {
    const n = d.night;
    const c = n ? LEVELS[levelIndex(n.duration, cuts)].color : null;
    return `<button class="ws-day" data-action="${n ? 'night-open' : 'edit'}" data-key="${d.key}"
      ${n ? `data-tip="${fmtNightLabel(d.key, { long: true })}\n${fmtDur(n.duration)} · ${LEVELS[levelIndex(n.duration, cuts)].name}"` : ''}>
      <span class="ws-dot" style="${c ? `background:${c}` : ''}"></span>
      <span class="ws-l">${DOW_LETTER[dowMon(d.key)]}</span>
      <span class="ws-v num">${n ? fmtDur(n.duration) : '—'}</span>
    </button>`;
  }).join('')}</div>`;
}

export function sourceLabel(n) {
  const conf = `fiabilité ${Math.round((n.confidence ?? 1) * 100)} %`;
  if (n.source === 'auto') return `Détection auto · ${conf}`;
  if (n.source === 'health') return n.confidence >= 0.9 ? 'Apple Santé · phases mesurées' : 'Apple Santé · temps au lit';
  return n.edited ? 'Corrigée à la main' : 'Saisie manuelle';
}

/** « Séries en cours » : nuits au-dessus du seuil + jours sous l'objectif de temps d'écran */
function streaksCard(state, st) {
  const sc = screenStreak(state);
  const goal = fmtGoal(sc.goal);
  return `<section class="card streaks">
    <span class="eyebrow">Séries en cours</span>
    <div class="streak-grid">
      <div class="streak-item">
        <span class="streak-ic sleep">☾</span>
        <b class="num xl">${st.current}<small> nuit${st.current > 1 ? 's' : ''}</small></b>
        <span class="meta">≥ ${fmtDur(streakThreshold(state.settings))} de sommeil · record ${st.best}</span>
      </div>
      <button class="streak-item" data-action="sobriety-open" data-key="${lastNightKey()}">
        <span class="streak-ic screen">▯</span>
        <b class="num xl">${sc.tracked ? sc.current : '—'}<small> jour${sc.current > 1 ? 's' : ''}</small></b>
        <span class="meta">${sc.tracked ? `sous ${goal} d’écran · record ${sc.best}` : `sous ${goal} d’écran (à mesurer dans l’app iPhone)`}</span>
      </button>
    </div>
  </section>`;
}

/** Fiche détaillée de la sobriété numérique (ouverte depuis la carte avec la note) */
export function renderSobrietySheet(ctx) {
  const state = ctx.state;
  const key = state.ui.modal?.key || lastNightKey();
  const s = sobriety(state, key);
  const week = Array.from({ length: 7 }, (_, i) => addDays(key, i - 6));
  const prev = week.map((k) => addDays(k, -7));
  const sw = sobrietySummary(state, week);
  const sp = sobrietySummary(state, prev);
  const sc = screenStreak(state);
  const du = week.map((k) => state.dayUsage?.[addDays(k, 1)]).filter((v) => v != null);
  const dayAvg = du.length ? Math.round(du.reduce((a, b) => a + b, 0) / du.length) : null;
  const tone = (v) => (v >= 80 ? '#00C7BE' : v >= 55 ? '#FFD84D' : '#FF9F43');
  const bars = week.map((k) => {
    const x = sobriety(state, k);
    return `<div class="sb-col" ${x ? `data-tip="${fmtNightLabel(k, { long: true })}
Sobriété ${x.score}/100${x.minutes != null ? ` · ${x.minutes} min d’écran` : ''}"` : ''}>
      <div class="sb-track"><i style="height:${x ? Math.max(6, x.score) : 0}%;background:${x ? tone(x.score) : 'transparent'}"></i></div>
      <span>${DOW_LETTER[dowMon(k)]}</span></div>`;
  }).join('');
  const delta = sw && sp ? sw.score - sp.score : null;
  return `
    <div class="modal-backdrop" data-action="close-modal"></div>
    <div class="sheet sob-sheet" role="dialog" aria-modal="true" aria-labelledby="sob-title">
      <div class="sheet-grip"></div>
      <h2 id="sob-title">Sobriété numérique</h2>
      <p class="sub">${fmtNightLabel(key, { long: true })}</p>
      <div class="sob-hero" style="--c:${s ? tone(s.score) : '#8B5CF6'}">
        <b class="num">${s ? s.score : '—'}<small>/100</small></b>
        <span>${s ? (s.score >= 80 ? 'Très sobre' : s.score >= 55 ? 'Correct' : 'Écran trop présent') : 'Pas encore mesurée'}</span>
      </div>

      <h3 class="sheet-h3">Les 7 dernières nuits</h3>
      <div class="sb-bars">${bars}</div>
      <div class="kpis compact">
        <div class="kpi"><span class="eyebrow">Moyenne</span><b class="num">${sw ? sw.score : '—'}<small>/100</small></b><span class="meta">${delta == null ? '' : `${delta >= 0 ? '+' : '−'}${Math.abs(delta)} pts vs semaine d’avant`}</span></div>
        <div class="kpi"><span class="eyebrow">Écran la nuit</span><b class="num">${sw?.minutes ?? '—'}<small> min</small></b><span class="meta">moyenne autour du coucher</span></div>
        <div class="kpi"><span class="eyebrow">Écran par jour</span><b class="num">${dayAvg == null ? '—' : fmtGoal(Math.round(dayAvg / 5) * 5)}</b><span class="meta">objectif ${fmtGoal(sc.goal)}</span></div>
        <div class="kpi"><span class="eyebrow">Écarts</span><b class="num">${sw ? sw.pauses + sw.exceptions : 0}</b><span class="meta">${sw ? `${sw.pauses} pause${sw.pauses > 1 ? 's' : ''} · ${sw.exceptions} exception${sw.exceptions > 1 ? 's' : ''}` : 'aucun'}</span></div>
      </div>

      <h3 class="sheet-h3">Comment est calculée la note</h3>
      <ul class="calc">
        <li><b>100 points</b> au départ, pour la nuit de 18:00 à midi.</li>
        <li><b>Temps d’écran nocturne</b> (apps suivies, d’une heure avant ${state.settings.targetBed} jusqu’à ${state.settings.targetWake}) : les 10 premières minutes sont tolérées, puis −1,2 pt par minute (−60 max).</li>
        <li><b>−10 par écart</b> en mode normal (pause, +${PAUSE_MIN} min, ouverture en plus, session arrêtée).</li>
        <li><b>−15 par exception</b> utilisée en mode strict.</li>
        <li>Le <b>score de la nuit</b> combine sommeil (70 %) et sobriété (30 %). La couleur de la nuit reste celle de la durée.</li>
      </ul>

      <h3 class="sheet-h3">Tes règles</h3>
      <ul class="calc">${Object.entries(TYPES).map(([k, t]) => `<li><b>${t.label}</b> : ${t.desc}</li>`).join('')}
        <li><b>${MODES.normal.label}</b> : ${MODES.normal.desc}</li>
        <li><b>${MODES.strict.label}</b> : ${MODES.strict.desc} Jusqu’à 5 exceptions par semaine.</li>
      </ul>
      <p class="hint">Apple ne donne pas le nombre de déverrouillages aux apps : il n’entre pas dans la note.</p>
      <div class="btn-row">
        <button class="btn ghost" data-action="close-modal">Fermer</button>
        <button class="btn primary mint" data-action="sobriety-filters">Gérer les filtres</button>
      </div>
    </div>`;
}

function empty(settings) {
  if (isNative && settings.source === 'health') {
    return `<section class="card empty">
    <h2>Aucune nuit trouvée dans Apple Santé</h2>
    <p class="sub">Vérifie que Nocta peut lire ton sommeil (Réglages › Santé › Accès aux données › Nocta), puis que le programme Sommeil est activé ou que tu portes ton Apple Watch la nuit. Ta prochaine nuit apparaîtra ici automatiquement.</p>
    <div class="btn-col">
      <button class="btn primary" data-action="health-sync">Réessayer</button>
      <button class="btn" data-action="edit">Saisir ma nuit</button>
    </div></section>`;
  }
  return `<section class="card empty">
    <h2>Aucune nuit pour l’instant</h2>
    <p class="sub">${isNative ? 'Connecte Apple Santé pour importer tes nuits, ou saisis-les à la main.' : 'La détection automatique arrivera avec l’app iPhone. En attendant, saisis tes nuits ou charge des données simulées.'}</p>
    <div class="btn-col">
      ${isNative ? '<button class="btn primary" data-action="health-sync">Importer depuis Apple Santé</button>' : ''}
      <button class="btn ${isNative ? '' : 'primary'}" data-action="edit">Saisir ma nuit</button>
      <button class="btn" data-action="reload-demo">Charger 12 semaines de démo</button>
    </div></section>`;
}

export function render(ctx) {
  const { nights, settings, events } = ctx.state;
  const state = ctx.state;
  const now = new Date();
  const header = `<header class="top">
      <div><p class="eyebrow">${DOW_SHORT[dowMon(dateKey(now))]}${isEn ? '' : '.'} ${now.getDate()} ${MONTHS[now.getMonth()]}</p>
      <h1>${greeting()}${settings.name ? `, ${esc(settings.name)}` : ''}</h1></div>
      <button class="icon-btn" data-action="edit" aria-label="Ajouter une nuit"><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>
    </header>`;
  if (!Object.keys(nights).length) return header + empty(settings);

  const end = lastNightKey();
  const key = nights[end] ? end : Object.keys(nights).sort().pop();
  const n = nights[key];
  const li = levelIndex(n.duration, settings.cuts);
  const lv = LEVELS[li];
  const st = streaks(nights, streakThreshold(settings), end);
  const week = summary(lastDays(nights, 7, end), settings);
  const prevWeek = summary(lastDays(nights, 7, addDays(end, -7)), settings);
  week.level = week.n ? levelIndex(week.avgDur, settings.cuts) : null;
  prevWeek.level = prevWeek.n ? levelIndex(prevWeek.avgDur, settings.cuts) : null;
  const tip = advice(nights, settings, end)[0];
  const stale = key !== end;

  const weekLv = week.n ? LEVELS[week.level] : null;
  const next = li < 4 ? LEVELS[li + 1] : null;
  const ns = nightScore(state, key);
  const tf = tonightFilter(state);

  return `${header}
    <section class="card hero tappable" style="--c:${lv.color}" data-action="night-open" data-key="${key}" aria-label="Voir le détail de la nuit">
      <div class="hero-top">
        <p class="eyebrow">${stale ? 'Dernière nuit enregistrée' : 'Cette nuit'} · ${fmtNightLabel(key)} <span class="chev">›</span></p>
        <button class="link" data-action="edit" data-key="${key}">Corriger</button>
      </div>
      <div class="hero-main">
        <div class="ring-wrap">${ring(n.duration, settings.cuts[3] + 30, lv.color)}
          <div class="ring-center"><b class="num">${fmtDur(n.duration)}</b><span>de sommeil</span></div></div>
        <div class="hero-side">
          <span class="pill big" style="--c:${lv.color}">${lv.name} · ${lv.label}</span>
          <p class="score-line"><b class="num">${ns.score}</b><span>score de la nuit</span></p>
          <p class="meta">${ns.sobriety ? `Sommeil ${ns.sleep} · sobriété ${ns.sobriety.score}` : `Sommeil ${ns.sleep} · sobriété non mesurée`}</p>
          <p class="sub">${next ? `Encore ${fmtGap(settings.cuts[li] - n.duration)} pour une nuit ${next.adj}.` : 'Nuit au top niveau. Bravo.'}</p>
          <p class="meta">${sourceLabel(n)}</p>
        </div>
      </div>
      <div class="triple">
        <div><span>Coucher</span><b class="num">${fmtClock(n.bed)}</b></div>
        <div><span>Endormi·e vers</span><b class="num">${fmtClock(n.sleep)}</b></div>
        <div><span>Réveil</span><b class="num">${fmtClock(n.wake)}</b></div>
      </div>
    </section>

    ${n.source !== 'manual' ? `<section class="card">
      <div class="card-head"><h2>${n.source === 'health' ? 'Déroulé de la nuit' : 'Activations du téléphone'}</h2><span class="muted">${(n.interruptions || []).length} micro-réveil${(n.interruptions || []).length > 1 ? 's' : ''}</span></div>
      ${nightTimeline(n, events[key])}
      <div class="key">${n.source === 'health' ? '' : '<span><i class="k-tick"></i>Utilisation</span>'}<span><i class="k-lat"></i>Endormissement</span><span><i class="k-sleep"></i>Sommeil</span><span><i class="k-wake"></i>${n.source === 'health' ? 'Réveil nocturne' : 'Coup d’œil'}</span></div>
    </section>` : ''}

    ${screenCard(state)}

    <section class="card">
      <button class="card-head as-link" data-action="week-open"><h2>7 dernières nuits</h2><span class="muted">${weekLv ? `<span class="pill" style="--c:${weekLv.color}">Moy. ${fmtDur(week.avgDur)}</span>` : ''} <span class="chev">›</span></span></button>
      ${weekStrip(nights, end, settings.cuts)}
      ${prevWeek.n && week.n ? `<p class="meta">7 nuits d’avant : ${fmtDur(prevWeek.avgDur)} en moyenne (${LEVELS[prevWeek.level].adj}). Couleur = durée moyenne.</p>` : ''}
      <button class="link more" data-action="week-open">Voir le détail des 7 nuits ›</button>
    </section>

    ${streaksCard(state, st)}
    <button class="card stat tip-card tone-${tip.tone}" data-action="go" data-view="stats">
      <span class="eyebrow">Conseil</span>
      <b>${tip.title}</b>
      <span class="meta">Voir les stats →</span>
    </button>
    ${sobrietyCard(state, key)}`;
}

export const actions = {
  'sobriety-open': (el, ctx) => {
    ctx.state.ui.modal = { type: 'sobriety', key: el.dataset.key || lastNightKey() };
    ctx.renderModal();
  },
  'sobriety-filters': (el, ctx) => { ctx.closeModal(); ctx.go('filters'); },
};
