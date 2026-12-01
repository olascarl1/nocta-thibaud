import { esc, fmtClock, fmtNightLabel, lastNightKey, dateKey, dowMon, DOW_LETTER, DOW_SHORT } from '../util.js';
import {
  MODES, TYPES, PAUSE_MIN, OPEN_MIN, MAX_EXCEPTIONS, templates, newRule, ruleType, nextStart,
  pausedUntil, status, ruleState, blockEnd, isLocked, exceptionsLeft, unlockLabel, ruleSummary, pickedLabel, hasApps,
  validate, sobriety, nightKeyOf,
} from '../filters.js';
import { isNative, call, pushFilters } from '../native.js';

const LOCK = '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const typeIcon = (t) => `<svg viewBox="0 0 24 24" class="type-ic" aria-hidden="true"><path d="${TYPES[t].icon}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const minsLeft = (t) => Math.max(1, Math.ceil((t - Date.now()) / 60000));

function statusLine(state, f) {
  const st = status(state, f);
  const rs = ruleState(state, f);
  const t = ruleType(f);
  const end = blockEnd(state, f);
  const until = end ? fmtClock(end) : '';
  switch (st) {
    case 'off': return '<span class="fl-status off">Désactivée</span>';
    case 'paused': return `<span class="fl-status paused"><i></i>Débloquée jusqu’à ${fmtClock(pausedUntil(state, f))}</span>`;
    case 'counting': return `<span class="fl-status on-soft"><i></i>${rs.usedMin}/${f.limitMin} min utilisées aujourd’hui</span>`;
    case 'armed': return `<span class="fl-status on"><i></i>${f.maxOpens - rs.opens}/${f.maxOpens} ouvertures restantes</span>`;
    case 'open': return `<span class="fl-status paused"><i></i>Ouverture en cours · ${minsLeft(rs.grantUntil)} min</span>`;
    case 'active':
      if (t === 'session') return `<span class="fl-status on"><i></i>Session en cours · ${minsLeft(end)} min restantes</span>`;
      if (t === 'limit') return `<span class="fl-status on"><i></i>Limite atteinte · bloqué jusqu’à minuit</span>`;
      if (t === 'opens') return `<span class="fl-status on"><i></i>Plus d’ouvertures · bloqué jusqu’à minuit</span>`;
      return `<span class="fl-status on"><i></i>Bloqué jusqu’à ${until}</span>`;
    default: {
      if (t === 'session') return '<span class="fl-status idle">Prête à démarrer</span>';
      if (t !== 'schedule') return '<span class="fl-status idle">Pas aujourd’hui</span>';
      const n = nextStart(f);
      if (!n) return '<span class="fl-status idle">Aucun jour choisi</span>';
      const sameDay = dateKey(new Date(n)) === dateKey(new Date());
      return `<span class="fl-status idle">Commence ${sameDay ? '' : `${DOW_SHORT[dowMon(dateKey(new Date(n)))]}. `}à ${fmtClock(n)}</span>`;
    }
  }
}

function ruleAction(state, f) {
  const st = status(state, f);
  const t = ruleType(f);
  const strict = f.mode === 'strict';
  const left = exceptionsLeft(state, f);
  if (t === 'session' && st === 'idle') {
    return `<button class="btn sm mint" data-action="session-start" data-id="${f.id}" ${hasApps(f) ? '' : 'disabled'}>Démarrer · ${f.durationMin} min</button>`;
  }
  if (st !== 'active') return '';
  if (strict) return `<button class="btn sm" data-action="rule-exception" data-id="${f.id}" ${left ? '' : 'disabled'}>Exception · ${left}/${f.exceptionsPerWeek}</button>`;
  return `<button class="btn sm" data-action="rule-unlock" data-id="${f.id}">${unlockLabel(f)}</button>`;
}

function ruleCard(state, f) {
  const st = status(state, f);
  const t = ruleType(f);
  const locked = isLocked(state, f);
  const strict = f.mode === 'strict';
  const rs = ruleState(state, f);
  const progress = t === 'limit' && f.enabled ? Math.min(100, (100 * rs.usedMin) / f.limitMin)
    : t === 'opens' && f.enabled ? Math.min(100, (100 * rs.opens) / f.maxOpens) : null;
  return `<article class="card filter ${st}">
    <div class="fl-head">
      <span class="type-badge">${typeIcon(t)}</span>
      <div class="fl-title"><h3>${esc(f.name)}</h3>
        <p class="fl-when num">${ruleSummary(f)}</p></div>
      <label class="switch" ${locked ? 'title="Verrouillée tant qu’elle agit (mode strict)"' : ''}>
        <input type="checkbox" ${f.enabled ? 'checked' : ''} ${locked ? 'disabled' : ''} data-change="filter-toggle" data-id="${f.id}" aria-label="Activer ${esc(f.name)}"><span></span>
      </label>
    </div>
    ${progress != null ? `<div class="fl-progress"><i style="width:${progress}%"></i></div>` : ''}
    <div class="fl-meta">
      <span class="pill sm" style="--c:${strict ? '#8B5CF6' : '#00C7BE'}">${TYPES[t].label} · ${MODES[f.mode].label}</span>
      <span class="${hasApps(f) ? 'muted' : 'warn'}">${t === 'session' && f.allApps ? 'Toutes les apps' : pickedLabel(f.picked)}</span>
      ${strict ? `<span class="muted">Exceptions : ${exceptionsLeft(state, f)}/${f.exceptionsPerWeek}</span>` : ''}
    </div>
    <div class="fl-foot">
      ${statusLine(state, f)}
      <div class="fl-actions">
        ${ruleAction(state, f)}
        ${locked ? `<span class="locked">${LOCK}Verrouillée</span>` : `<button class="link" data-action="filter-edit" data-id="${f.id}">Modifier</button>`}
      </div>
    </div>
  </article>`;
}

/** Carte sobriété (pages Nuit et Filtres) : un tap ouvre la fiche détaillée */
export function sobrietyCard(state, key) {
  const s = sobriety(state, key);
  if (!s) {
    return `<button class="card sobriety empty-sob" data-action="sobriety-open" data-key="${key}">
      <div class="card-head"><h2>Sobriété numérique</h2><span class="chev">›</span></div>
      <p class="sub">${isNative ? 'Choisis les apps suivies dans Filtres pour mesurer ton temps d’écran.' : 'Mesurée dans l’app iPhone (Temps d’écran). Les pauses et exceptions comptent déjà.'}</p>
    </button>`;
  }
  const tone = s.score >= 80 ? '#00C7BE' : s.score >= 55 ? '#FFD84D' : '#FF9F43';
  return `<button class="card sobriety" style="--c:${tone}" data-action="sobriety-open" data-key="${key}" aria-label="Sobriété numérique : ${s.score} sur 100, voir le détail">
    <div class="card-head"><h2>Sobriété numérique</h2><span class="muted">${fmtNightLabel(key)} <span class="chev">›</span></span></div>
    <div class="sob-main">
      <b class="num xl">${s.score}<small>/100</small></b>
      <div class="sob-bar"><i style="width:${s.score}%"></i></div>
    </div>
    <div class="triple">
      <div><span>Écran la nuit</span><b class="num">${s.minutes == null ? '—' : `${s.minutes} min`}</b></div>
      <div><span>Pauses</span><b class="num">${s.pauses}</b></div>
      <div><span>Exceptions</span><b class="num">${s.exceptions}</b></div>
    </div>
  </button>`;
}

function permissionCard(state) {
  if (!isNative) {
    return `<section class="card note">
      <p class="sub">Le blocage fonctionne dans l’app iPhone, avec Temps d’écran. Ici, tu peux préparer tes règles.</p>
    </section>`;
  }
  if (state.settings.screenTime === 'approved') return '';
  return `<section class="card note strong">
    <h2>Autoriser Temps d’écran</h2>
    <p class="sub">Pour bloquer des apps et mesurer ton temps d’écran. Rien ne quitte ton iPhone.</p>
    <div class="btn-col"><button class="btn primary" data-action="st-authorize">Autoriser</button></div>
  </section>`;
}

export function render(ctx) {
  const { state } = ctx;
  const rules = state.filters || [];
  const key = lastNightKey();
  const sobKey = state.nights[key] || sobriety(state, key) ? key : nightKeyOf(Date.now());
  const activeCount = rules.filter((f) => ['active', 'armed'].includes(status(state, f))).length;
  return `
    <header class="top filters-top">
      <div><p class="eyebrow">${activeCount ? `${activeCount} règle${activeCount > 1 ? 's' : ''} active${activeCount > 1 ? 's' : ''}` : 'Contrôle du temps d’écran'}</p><h1>Filtres</h1></div>
      <button class="icon-btn mint" data-action="filter-new" aria-label="Nouvelle règle"><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>
    </header>
    ${permissionCard(state)}
    ${sobrietyCard(state, sobKey)}

    ${rules.length ? rules.map((f) => ruleCard(state, f)).join('') : `
      <section class="card">
        <h2>Crée ta première règle</h2>
        <div class="tpl-list">${templates(state.settings).map((t, i) => `
          <button class="tpl" data-action="filter-template" data-i="${i}">
            <span class="type-badge">${typeIcon(t.type)}</span>
            <span><b>${t.name}</b><span class="muted">${t.hint}</span></span>
          </button>`).join('')}</div>
      </section>`}

    <section class="card">
      <div class="card-head"><h2>Apps suivies</h2><span class="muted">${pickedLabel(state.settings.nightPicked)}</span></div>
      <p class="sub">Comptées dans ton temps d’écran (journée et nuit). Conseil : toutes les catégories.</p>
      <div class="btn-col"><button class="btn" data-action="night-pick">${isNative ? 'Choisir les apps suivies' : 'Disponible dans l’app iPhone'}</button></div>
    </section>`;
}

// ---------------------------------------------------------------------------
// Éditeur (fenêtre du bas) : choix du type, puis formulaire adapté

function slider(field, value, min, max, step, label) {
  const plain = label.replace(/<[^>]+>/g, '');
  return `<label class="field slider-field"><span>${label}</span>
    <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-input="fd-range" data-field="${field}" aria-label="${esc(plain)}"></label>`;
}

function typeChooser() {
  return `<p class="sub">Quel type de règle ?</p>
    <div class="type-grid">${Object.entries(TYPES).map(([k, t]) => `
      <button class="type-card" data-action="fd-type" data-type="${k}">
        <span class="type-badge big">${typeIcon(k)}</span><b>${t.label}</b><span class="muted">${t.desc}</span>
      </button>`).join('')}</div>`;
}

function typeFields(d) {
  const t = ruleType(d);
  const days = `<div class="field"><span>Jours</span>
    <div class="chips">${DOW_LETTER.map((l, i) => `<button class="chip ${d.days.includes(i) ? 'on' : ''}" data-action="fd-day" data-i="${i}" aria-pressed="${d.days.includes(i)}">${l}</button>`).join('')}</div></div>`;
  if (t === 'schedule') {
    return `<label class="field row"><span>Début</span><input type="time" value="${d.start}" data-change="fd-field" data-field="start"></label>
      <label class="field row"><span>Fin</span><input type="time" value="${d.end}" data-change="fd-field" data-field="end"></label>${days}`;
  }
  if (t === 'limit') return `${slider('limitMin', d.limitMin, 5, 240, 5, `Limite : <b class="num" id="v-limitMin">${d.limitMin} min</b> par jour`)}${days}`;
  if (t === 'opens') return `${slider('maxOpens', d.maxOpens, 1, 20, 1, `Maximum : <b class="num" id="v-maxOpens">${d.maxOpens}</b> ouverture${d.maxOpens > 1 ? 's' : ''} par jour`)}
    <p class="hint">Chaque ouverture débloque l’app ${OPEN_MIN} min, depuis l’écran de blocage.</p>${days}`;
  return `${slider('durationMin', d.durationMin, 5, 180, 5, `Durée : <b class="num" id="v-durationMin">${d.durationMin} min</b>`)}
    <div class="field"><span>Apps bloquées pendant la session</span>
      <div class="segmented two">
        <button class="${d.allApps ? '' : 'on'}" data-action="fd-allapps" data-v="0">Apps choisies</button>
        <button class="${d.allApps ? 'on' : ''}" data-action="fd-allapps" data-v="1">Toutes les apps</button>
      </div></div>`;
}

export function renderEditor(ctx) {
  const d = ctx.state.ui.filterDraft;
  if (!d) return '';
  const isNew = !(ctx.state.filters || []).some((f) => f.id === d.id);
  if (!d.type) {
    return `<div class="modal-backdrop" data-action="filter-close"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="fl-title">
        <div class="sheet-grip"></div><h2 id="fl-title">Nouvelle règle</h2>
        ${typeChooser()}
        <div class="btn-row"><button class="btn ghost" data-action="filter-close">Annuler</button></div>
      </div>`;
  }
  const t = ruleType(d);
  const err = validate(d);
  const showApps = !(t === 'session' && d.allApps);
  if (d.step === 'when') {
    // Création, étape 1 : quand la règle s'applique ; le bouton ouvre ensuite le choix des apps
    return `<div class="modal-backdrop" data-action="filter-close"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="fl-title">
        <div class="sheet-grip"></div>
        <div class="sheet-title"><span class="type-badge">${typeIcon(t)}</span><h2 id="fl-title">${TYPES[t].label}</h2></div>
        <p class="sub">${t === 'session' ? 'Durée de la session' : 'Quand la règle s’applique'}, puis ${showApps ? 'les apps concernées' : 'les derniers réglages'}.</p>
        ${typeFields(d)}
        ${err ? `<p class="hint warn">⚠︎ ${err}</p>` : ''}
        <div class="btn-row">
          <button class="btn ghost" data-action="filter-close">Annuler</button>
          <button class="btn primary mint" data-action="fd-next" ${err ? 'disabled' : ''}>${showApps ? 'Choisir les apps' : 'Continuer'}</button>
        </div>
      </div>`;
  }
  return `
    <div class="modal-backdrop" data-action="filter-close"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="fl-title">
      <div class="sheet-grip"></div>
      <div class="sheet-title"><span class="type-badge">${typeIcon(t)}</span><h2 id="fl-title">${isNew ? TYPES[t].label : 'Modifier la règle'}</h2></div>
      <label class="field"><span>Nom</span><input type="text" value="${esc(d.name)}" maxlength="30" data-input="fd-field" data-field="name"></label>
      ${typeFields(d)}
      ${showApps ? `<div class="field"><span>Apps concernées</span>
        <div class="row-between"><span class="${hasApps(d) ? '' : 'warn'}">${pickedLabel(d.picked)}</span>
        <button class="btn sm" data-action="fd-pick">${isNative ? 'Choisir' : 'Démo'}</button></div></div>` : ''}
      <div class="field"><span>Mode</span>
        <div class="segmented two">${Object.entries(MODES).map(([k, m]) => `<button class="${d.mode === k ? 'on' : ''}" data-action="fd-mode" data-mode="${k}">${m.label}</button>`).join('')}</div>
        <p class="hint">${MODES[d.mode].desc}</p>
      </div>
      ${d.mode === 'strict' ? slider('exceptionsPerWeek', d.exceptionsPerWeek, 0, MAX_EXCEPTIONS, 1, `Exceptions par semaine : <b class="num" id="v-exceptionsPerWeek">${d.exceptionsPerWeek}</b>`) : ''}
      ${err ? `<p class="hint warn">⚠︎ ${err}</p>` : ''}
      <div class="btn-row">
        ${isNew ? '' : '<button class="btn danger" data-action="fd-delete">Supprimer</button>'}
        <button class="btn ghost" data-action="filter-close">Annuler</button>
        <button class="btn primary mint" data-action="fd-save" ${err ? 'disabled' : ''}>Enregistrer</button>
      </div>
    </div>`;
}

function openDraft(ctx, draft) {
  ctx.state.ui.filterDraft = JSON.parse(JSON.stringify(draft));
  ctx.state.ui.modal = { type: 'filter' };
  ctx.renderModal();
}

/** Enregistre et transmet les règles à iOS (planification + blocage) */
async function commit(ctx) {
  ctx.persist();
  ctx.render();
  if (isNative) {
    try { await pushFilters(ctx.state); } catch (err) { alert(`Règles non appliquées : ${err.message}`); }
  }
}

function recordBreak(ctx, f, kind) {
  ctx.state.breaks = [...(ctx.state.breaks || []), { t: Date.now(), filterId: f.id, kind, minutes: PAUSE_MIN }];
}

/** Déblocage temporaire (pause, +15 min, +1 ouverture, exception) */
async function unlock(ctx, f, kind) {
  recordBreak(ctx, f, kind);
  const t = ruleType(f);
  if (t === 'session') {
    // Arrêter une session (normal) ou exception (strict) : la session se termine
    ctx.state.ruleState = { ...(ctx.state.ruleState || {}), [f.id]: { ...(ctx.state.ruleState?.[f.id] || {}), sessionUntil: 0 } };
    ctx.persist();
    ctx.render();
    if (isNative) call('stopSession', { id: f.id }).catch((err) => alert(err.message));
    return;
  }
  const minutes = t === 'opens' && kind === 'pause' ? OPEN_MIN : PAUSE_MIN;
  ctx.state.pauses = { ...(ctx.state.pauses || {}), [f.id]: Date.now() + minutes * 60_000 };
  ctx.persist();
  ctx.render();
  if (isNative) {
    try { await call('pauseFilter', { id: f.id, minutes }); } catch (err) { alert(`Déblocage impossible : ${err.message}`); }
  }
  setTimeout(() => ctx.render(), minutes * 60_000 + 1000);
}

const byId = (ctx, id) => (ctx.state.filters || []).find((f) => f.id === id);
const draft = (ctx) => ctx.state.ui.filterDraft;

export const actions = {
  'filter-new': (el, ctx) => openDraft(ctx, { id: newRule(ctx.state.settings).id, type: null }),
  'filter-template': (el, ctx) => {
    const tpl = templates(ctx.state.settings)[+el.dataset.i];
    openDraft(ctx, { ...newRule(ctx.state.settings, tpl.type, tpl), step: 'when' });
  },
  'filter-edit': (el, ctx) => {
    const f = byId(ctx, el.dataset.id);
    if (f && !isLocked(ctx.state, f)) openDraft(ctx, { type: ruleType(f), exceptionsPerWeek: 0, ...f });
  },
  'filter-close': (el, ctx) => { ctx.state.ui.filterDraft = null; ctx.closeModal(); },
  'filter-toggle': (el, ctx) => {
    const f = byId(ctx, el.dataset.id);
    if (!f) return;
    if (isLocked(ctx.state, f)) { el.checked = true; return; }
    f.enabled = el.checked;
    commit(ctx);
  },
  'rule-unlock': (el, ctx) => {
    const f = byId(ctx, el.dataset.id);
    if (!f || f.mode === 'strict' || status(ctx.state, f) !== 'active') return;
    const what = { schedule: `une pause de ${PAUSE_MIN} min`, limit: `${PAUSE_MIN} min de plus`, opens: `une ouverture de ${OPEN_MIN} min`, session: 'arrêter la session' }[ruleType(f)];
    if (!confirm(`« ${f.name} » : ${what} ? Ça compte comme un écart dans ta sobriété.`)) return;
    unlock(ctx, f, 'pause');
  },
  'rule-exception': (el, ctx) => {
    const f = byId(ctx, el.dataset.id);
    if (!f || f.mode !== 'strict' || status(ctx.state, f) !== 'active') return;
    const left = exceptionsLeft(ctx.state, f);
    if (!left) return;
    const what = ruleType(f) === 'session' ? 'arrête la session' : `débloque ${PAUSE_MIN} min`;
    if (!confirm(`Utiliser une exception sur « ${f.name} » ? Elle ${what}. Il t’en restera ${left - 1} cette semaine.`)) return;
    unlock(ctx, f, 'exception');
  },
  'session-start': async (el, ctx) => {
    const f = byId(ctx, el.dataset.id);
    if (!f || !hasApps(f)) return;
    const until = Date.now() + f.durationMin * 60_000;
    ctx.state.ruleState = { ...(ctx.state.ruleState || {}), [f.id]: { ...(ctx.state.ruleState?.[f.id] || {}), sessionUntil: until } };
    ctx.persist();
    ctx.render();
    if (isNative) {
      try { await call('startSession', { id: f.id, minutes: f.durationMin, allApps: !!f.allApps }); } catch (err) { alert(`Session impossible : ${err.message}`); }
    }
    setTimeout(() => ctx.render(), f.durationMin * 60_000 + 1000);
  },
  // Éditeur
  'fd-type': (el, ctx) => {
    const d = draft(ctx);
    Object.assign(d, newRule(ctx.state.settings, el.dataset.type), { id: d.id, step: 'when' });
    ctx.renderModal();
  },
  // Étape 1 validée : formulaire complet, et le sélecteur d'apps s'ouvre aussitôt
  'fd-next': async (el, ctx) => {
    const d = draft(ctx);
    if (validate(d)) return;
    delete d.step;
    ctx.renderModal();
    if (!hasApps(d)) await actions['fd-pick'](null, ctx);
  },
  'fd-field': (el, ctx) => {
    const d = draft(ctx);
    const v = el.value;
    if ((el.dataset.field === 'start' || el.dataset.field === 'end') && !v) return;
    d[el.dataset.field] = el.dataset.field === 'name' ? v.slice(0, 30) : v;
    if (el.dataset.field !== 'name') ctx.renderModal();
  },
  // Curseur : on met à jour la valeur affichée sans redessiner (sinon le curseur « saute »)
  'fd-range': (el, ctx) => {
    const d = draft(ctx);
    const v = Number(el.value);
    d[el.dataset.field] = v;
    const out = document.getElementById(`v-${el.dataset.field}`);
    if (out) out.textContent = el.dataset.field === 'limitMin' || el.dataset.field === 'durationMin' ? `${v} min` : String(v);
  },
  'fd-day': (el, ctx) => {
    const d = draft(ctx);
    const i = +el.dataset.i;
    d.days = d.days.includes(i) ? d.days.filter((x) => x !== i) : [...d.days, i].sort();
    ctx.renderModal();
  },
  'fd-mode': (el, ctx) => { draft(ctx).mode = el.dataset.mode; ctx.renderModal(); },
  'fd-allapps': (el, ctx) => { draft(ctx).allApps = el.dataset.v === '1'; ctx.renderModal(); },
  'fd-pick': async (el, ctx) => {
    const d = draft(ctx);
    if (!isNative) {
      d.picked = { apps: 4 + Math.floor(Math.random() * 4), categories: 1, domains: 0 };
      ctx.renderModal();
      return;
    }
    try {
      if (ctx.state.settings.screenTime !== 'approved') await actions['st-authorize'](null, ctx);
      const r = await call('pickApps', { id: d.id, title: d.name || 'Apps' });
      if (r) { d.picked = r; ctx.renderModal(); }
    } catch (err) { alert(err.message); }
  },
  'fd-save': (el, ctx) => {
    const d = draft(ctx);
    delete d.step;
    if (!d.name.trim()) d.name = TYPES[ruleType(d)].label;
    if (validate(d)) return;
    const list = ctx.state.filters || [];
    const i = list.findIndex((f) => f.id === d.id);
    if (i >= 0 && isLocked(ctx.state, list[i])) { alert('Cette règle stricte est verrouillée tant qu’elle agit.'); return; }
    ctx.state.filters = i >= 0 ? list.map((f) => (f.id === d.id ? d : f)) : [...list, d];
    ctx.state.ui.filterDraft = null;
    ctx.closeModal();
    commit(ctx);
  },
  'fd-delete': (el, ctx) => {
    const d = draft(ctx);
    const f = byId(ctx, d.id);
    if (f && isLocked(ctx.state, f)) return;
    if (!confirm(`Supprimer la règle « ${d.name} » ?`)) return;
    ctx.state.filters = (ctx.state.filters || []).filter((x) => x.id !== d.id);
    ctx.state.ui.filterDraft = null;
    ctx.closeModal();
    commit(ctx);
  },
  // Temps d'écran (app iOS)
  'st-authorize': async (el, ctx) => {
    try {
      ctx.state.settings.screenTime = await call('stAuthorize');
      ctx.persist();
      ctx.render();
      if (ctx.state.settings.screenTime !== 'approved') alert('Autorisation refusée. Tu peux la réactiver dans Réglages › Temps d’écran.');
    } catch (err) { alert(`Temps d’écran : ${err.message}`); }
  },
  'night-pick': async (el, ctx) => {
    if (!isNative) return;
    try {
      if (ctx.state.settings.screenTime !== 'approved') await actions['st-authorize'](null, ctx);
      const r = await call('pickApps', { id: 'night', title: 'Apps suivies' });
      if (r) {
        ctx.state.settings.nightPicked = r;
        if (!ctx.state.settings.trackingSince) ctx.state.settings.trackingSince = lastNightKey();
        await commit(ctx);
      }
    } catch (err) { alert(err.message); }
  },
};

