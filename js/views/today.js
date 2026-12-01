import { LEVELS, levelIndex, streakThreshold } from '../thresholds.js';
import { lastNightKey, addDays, fmtClock, fmtDur, fmtGap, fmtNightLabel, esc, DOW_LETTER, MONTHS, DOW_SHORT, dowMon, dateKey } from '../util.js';
import { streaks, summary, lastDays, advice, bedtimeFor } from '../stats.js';
import { nightTimeline, ring } from '../charts.js';
import { isNative } from '../native.js';
import { nightScore, tonightFilter, MODES } from '../filters.js';
import { sobrietyCard } from './filters.js';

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
    return `<button class="ws-day" data-action="edit" data-key="${d.key}"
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

function empty() {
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
      <div><p class="eyebrow">${DOW_SHORT[dowMon(dateKey(now))]}. ${now.getDate()} ${MONTHS[now.getMonth()]}</p>
      <h1>${greeting()}${settings.name ? `, ${esc(settings.name)}` : ''}</h1></div>
      <button class="icon-btn" data-action="edit" aria-label="Ajouter une nuit"><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>
    </header>`;
  if (!Object.keys(nights).length) return header + empty();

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
    <section class="card hero" style="--c:${lv.color}">
      <div class="hero-top">
        <p class="eyebrow">${stale ? 'Dernière nuit enregistrée' : 'Cette nuit'} · ${fmtNightLabel(key)}</p>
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

    ${sobrietyCard(state, key, { link: true })}

    <section class="card tonight">
      <h2>Ce soir</h2>
      <p class="sub">Pour un réveil à ${settings.targetWake}, pose ton téléphone avant :</p>
      <div class="tonight-row">
        ${[4, 3].map((i) => `<div style="--c:${LEVELS[i].color}"><span class="pill" style="--c:${LEVELS[i].color}">Nuit ${LEVELS[i].adj}</span><b class="num">${bedtimeFor(i, settings)}</b></div>`).join('')}
      </div>
      ${tf ? `<button class="tonight-filter" data-action="go" data-view="filters"><span class="pill sm" style="--c:${tf.f.mode === 'strict' ? '#8B5CF6' : '#2F6BFF'}">${MODES[tf.f.mode].label}</span><span>« ${esc(tf.f.name)} » bloque tes apps à <b class="num">${fmtClock(tf.t)}</b></span></button>`
        : '<button class="tonight-filter" data-action="go" data-view="filters"><span>Aucun filtre ce soir. Créer un couvre-feu →</span></button>'}
    </section>

    <section class="card">
      <div class="card-head"><h2>7 dernières nuits</h2>${weekLv ? `<span class="pill" style="--c:${weekLv.color}">Moy. ${fmtDur(week.avgDur)}</span>` : ''}</div>
      ${weekStrip(nights, end, settings.cuts)}
      ${prevWeek.n && week.n ? `<p class="meta">7 nuits d’avant : ${fmtDur(prevWeek.avgDur)} en moyenne (${LEVELS[prevWeek.level].adj}). Couleur = durée moyenne.</p>` : ''}
    </section>

    <div class="grid2">
      <section class="card stat streak">
        <span class="eyebrow">Série en cours</span>
        <b class="num xl">${st.current}<small> nuit${st.current > 1 ? 's' : ''}</small></b>
        <span class="meta">≥ ${fmtDur(streakThreshold(settings))} · record ${st.best}</span>
      </section>
      <button class="card stat tip-card tone-${tip.tone}" data-action="go" data-view="stats">
        <span class="eyebrow">Conseil</span>
        <b>${tip.title}</b>
        <span class="meta">Voir les stats →</span>
      </button>
    </div>`;
}

export const actions = {};
