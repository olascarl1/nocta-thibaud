import { esc, fmtClock, fmtNightLabel, lastNightKey, dateKey, dowMon, DOW_LETTER, DOW_SHORT } from '../util.js';
import {
  MODES, PAUSE_MIN, templates, newFilter, windowLength, activeWindow, nextStart, pausedUntil, status,
  isLocked, exceptionsLeft, pickedLabel, daysLabel, sobriety, nightKeyOf,
} from '../filters.js';
import { isNative, call, pushFilters } from '../native.js';

const LOCK = '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';

function statusLine(state, f) {
  const st = status(state, f);
  if (st === 'off') return '<span class="fl-status off">Désactivé</span>';
  if (st === 'active') return `<span class="fl-status on"><i></i>Actif jusqu’à ${fmtClock(activeWindow(f).end)}</span>`;
  if (st === 'paused') return `<span class="fl-status paused"><i></i>En pause jusqu’à ${fmtClock(pausedUntil(state, f))}</span>`;
  const t = nextStart(f);
  if (!t) return '<span class="fl-status idle">Aucun jour choisi</span>';
  const sameDay = dateKey(new Date(t)) === dateKey(new Date());
  return `<span class="fl-status idle">Commence ${sameDay ? '' : `${DOW_SHORT[dowMon(dateKey(new Date(t)))]}. `}à ${fmtClock(t)}</span>`;
}

function filterCard(state, f) {
  const st = status(state, f);
  const locked = isLocked(state, f);
  const strict = f.mode === 'strict';
  const left = exceptionsLeft(state, f);
  const noApps = !(f.picked?.apps || f.picked?.categories || f.picked?.domains);
  let action = '';
  if (st === 'active' && !strict) action = `<button class="btn sm" data-action="filter-pause" data-id="${f.id}">Pause ${PAUSE_MIN} min</button>`;
  if (st === 'active' && strict) action = `<button class="btn sm" data-action="filter-exception" data-id="${f.id}" ${left ? '' : 'disabled'}>Exception · ${left}/${f.exceptionsPerWeek}</button>`;
  return `<article class="card filter ${st}">
    <div class="fl-head">
      <div><h3>${esc(f.name)}</h3>
        <p class="fl-when num">${f.start} → ${f.end} · ${daysLabel(f.days)}</p></div>
      <label class="switch" ${locked ? 'title="Verrouillé pendant la plage (mode strict)"' : ''}>
        <input type="checkbox" ${f.enabled ? 'checked' : ''} ${locked ? 'disabled' : ''} data-change="filter-toggle" data-id="${f.id}" aria-label="Activer ${esc(f.name)}"><span></span>
      </label>
    </div>
    <div class="fl-meta">
      <span class="pill sm" style="--c:${strict ? '#8B5CF6' : '#2F6BFF'}">${MODES[f.mode].label}</span>
      <span class="${noApps ? 'warn' : 'muted'}">${pickedLabel(f.picked)}</span>
      ${strict ? `<span class="muted">Exceptions cette semaine : ${left}/${f.exceptionsPerWeek}</span>` : ''}
    </div>
    <div class="fl-foot">
      ${statusLine(state, f)}
      <div class="fl-actions">
        ${action}
        ${locked ? `<span class="locked">${LOCK}Verrouillé</span>` : `<button class="link" data-action="filter-edit" data-id="${f.id}">Modifier</button>`}
      </div>
    </div>
  </article>`;
}

export function sobrietyCard(state, key, { link = false } = {}) {
  const s = sobriety(state, key);
  if (!s) {
    return `<section class="card sobriety empty-sob">
      <div class="card-head"><h2>Sobriété numérique</h2></div>
      <p class="sub">${isNative ? 'Choisis les apps à suivre la nuit dans l’onglet Filtres pour mesurer ton temps d’écran nocturne.' : 'Mesurée dans l’app iPhone (Temps d’écran). Les pauses et exceptions prises sur tes filtres comptent déjà.'}</p>
      ${link ? '<button class="link" data-action="go" data-view="filters">Gérer les filtres →</button>' : ''}
    </section>`;
  }
  const tone = s.score >= 80 ? '#8CE04A' : s.score >= 55 ? '#FFD84D' : '#FF9F43';
  return `<section class="card sobriety" style="--c:${tone}">
    <div class="card-head"><h2>Sobriété numérique</h2><span class="muted">${fmtNightLabel(key)}</span></div>
    <div class="sob-main">
      <b class="num xl">${s.score}<small>/100</small></b>
      <div class="sob-bar"><i style="width:${s.score}%"></i></div>
    </div>
    <div class="triple">
      <div><span>Écran la nuit</span><b class="num">${s.minutes == null ? '—' : `${s.minutes} min`}</b></div>
      <div><span>Pauses</span><b class="num">${s.pauses}</b></div>
      <div><span>Exceptions</span><b class="num">${s.exceptions}</b></div>
    </div>
    ${s.last ? `<p class="meta">Dernière utilisation détectée vers ${fmtClock(s.last)}.</p>` : ''}
    ${link ? '<button class="link" data-action="go" data-view="filters">Gérer les filtres →</button>' : ''}
  </section>`;
}

function permissionCard(state) {
  if (!isNative) {
    return `<section class="card note">
      <p class="sub">Le blocage des apps fonctionne dans l’app iPhone, avec Temps d’écran. Ici tu peux préparer tes filtres : ils seront prêts quand tu ouvriras l’app.</p>
    </section>`;
  }
  if (state.settings.screenTime === 'approved') return '';
  return `<section class="card note strong">
    <h2>Autoriser Temps d’écran</h2>
    <p class="sub">Nocta a besoin de ton accord pour bloquer des apps et mesurer ton temps d’écran nocturne. Rien ne quitte ton iPhone.</p>
    <div class="btn-col"><button class="btn primary" data-action="st-authorize">Autoriser</button></div>
  </section>`;
}

export function render(ctx) {
  const { state } = ctx;
  const filters = state.filters || [];
  const key = lastNightKey();
  const nightPicked = state.settings.nightPicked;
  return `
    <header class="top"><h1>Filtres</h1>
      <button class="icon-btn" data-action="filter-new" aria-label="Nouveau filtre"><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>
    </header>
    ${permissionCard(state)}
    ${sobrietyCard(state, state.nights[key] || sobriety(state, key) ? key : nightKeyOf(Date.now()))}

    ${filters.length ? filters.map((f) => filterCard(state, f)).join('') : `
      <section class="card">
        <h2>Crée ton premier filtre</h2>
        <p class="sub">Choisis des apps à bloquer et une plage horaire. Pars d’un modèle :</p>
        <div class="tpl-list">${templates(state.settings).map((t, i) => `
          <button class="tpl" data-action="filter-template" data-i="${i}">
            <b>${t.name}</b><span class="num">${t.start} → ${t.end}</span><span class="muted">${t.hint}</span>
          </button>`).join('')}</div>
      </section>`}

    <section class="card">
      <h2>Suivi de la nuit</h2>
      <p class="sub">Apps comptées dans ton temps d’écran nocturne, d’une heure avant ${state.settings.targetBed} jusqu’à ${state.settings.targetWake}. Conseil : sélectionne toutes les catégories.</p>
      <p class="meta">${pickedLabel(nightPicked)}</p>
      <div class="btn-col"><button class="btn" data-action="night-pick">${isNative ? 'Choisir les apps suivies' : 'Disponible dans l’app iPhone'}</button></div>
    </section>

    <section class="card about">
      <h2>Comment ça marche</h2>
      <p class="sub"><b>Normal</b> : ${MODES.normal.desc}<br><b>Strict</b> : ${MODES.strict.desc}<br>Le score de la nuit combine ton sommeil (70 %) et ta sobriété numérique (30 %) : temps d’écran nocturne, pauses et exceptions.</p>
    </section>`;
}

// ---------------------------------------------------------------------------
// Éditeur (fenêtre du bas)

const draftValid = (d) => windowLength(d) >= 15 && d.days.length > 0;

function draftHint(d) {
  const len = windowLength(d);
  if (len < 15) return '⚠︎ La plage doit durer au moins 15 minutes.';
  if (!d.days.length) return '⚠︎ Choisis au moins un jour.';
  return `Plage de ${Math.floor(len / 60)}h${String(len % 60).padStart(2, '0')}.`;
}

/** Met à jour l'aide et le bouton sans redessiner la fenêtre :
 *  un nouveau rendu détruirait le sélecteur d'heure pendant qu'on le fait défiler. */
function refreshDraftStatus(d) {
  const hint = document.getElementById('fd-error');
  const save = document.getElementById('fd-save');
  if (hint) hint.textContent = draftHint(d);
  if (save) save.disabled = !draftValid(d);
}

export function renderEditor(ctx) {
  const d = ctx.state.ui.filterDraft;
  if (!d) return '';
  const isNew = !(ctx.state.filters || []).some((f) => f.id === d.id);
  return `
    <div class="modal-backdrop" data-action="filter-close"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="fl-title">
      <div class="sheet-grip"></div>
      <h2 id="fl-title">${isNew ? 'Nouveau filtre' : 'Modifier le filtre'}</h2>
      <label class="field"><span>Nom</span><input type="text" value="${esc(d.name)}" maxlength="30" data-input="fd-field" data-field="name"></label>
      <label class="field row"><span>Début</span><input type="time" value="${d.start}" data-input="fd-field" data-change="fd-field" data-field="start"></label>
      <label class="field row"><span>Fin</span><input type="time" value="${d.end}" data-input="fd-field" data-change="fd-field" data-field="end"></label>
      <div class="field"><span>Jours</span>
        <div class="chips">${DOW_LETTER.map((l, i) => `<button class="chip ${d.days.includes(i) ? 'on' : ''}" data-action="fd-day" data-i="${i}" aria-pressed="${d.days.includes(i)}">${l}</button>`).join('')}</div>
      </div>
      <div class="field"><span>Apps bloquées</span>
        <div class="row-between"><span class="${d.picked?.apps || d.picked?.categories || d.picked?.domains ? '' : 'warn'}">${pickedLabel(d.picked)}</span>
        <button class="btn sm" data-action="fd-pick">${isNative ? 'Choisir' : 'Démo'}</button></div>
      </div>
      <div class="field"><span>Mode</span>
        <div class="segmented two">${Object.entries(MODES).map(([k, m]) => `<button class="${d.mode === k ? 'on' : ''}" data-action="fd-mode" data-mode="${k}">${m.label}</button>`).join('')}</div>
        <p class="hint">${MODES[d.mode].desc}</p>
      </div>
      ${d.mode === 'strict' ? `<label class="field row"><span>Exceptions par semaine</span>
        <select data-change="fd-field" data-field="exceptionsPerWeek" data-type="num">${[0, 1, 2, 3].map((n) => `<option value="${n}" ${d.exceptionsPerWeek === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
      <p class="hint" id="fd-error">${draftHint(d)}</p>
      <div class="btn-row">
        ${isNew ? '' : `<button class="btn danger" data-action="fd-delete">Supprimer</button>`}
        <button class="btn ghost" data-action="filter-close">Annuler</button>
        <button class="btn primary" id="fd-save" data-action="fd-save" ${draftValid(d) ? '' : 'disabled'}>Enregistrer</button>
      </div>
    </div>`;
}

function openDraft(ctx, draft) {
  ctx.state.ui.filterDraft = JSON.parse(JSON.stringify(draft));
  ctx.state.ui.modal = { type: 'filter' };
  ctx.renderModal();
}

/** Enregistre et transmet les filtres à iOS (planification + blocage) */
async function commit(ctx) {
  ctx.persist();
  ctx.render();
  if (isNative) {
    try { await pushFilters(ctx.state); } catch (err) { alert(`Filtres non appliqués : ${err.message}`); }
  }
}

function recordBreak(ctx, f, kind) {
  const now = Date.now();
  ctx.state.breaks = [...(ctx.state.breaks || []), { t: now, filterId: f.id, kind, minutes: PAUSE_MIN }];
  ctx.state.pauses = { ...(ctx.state.pauses || {}), [f.id]: now + PAUSE_MIN * 60_000 };
}

async function pauseFilter(ctx, f, kind) {
  recordBreak(ctx, f, kind);
  ctx.persist();
  ctx.render();
  if (isNative) {
    try { await call('pauseFilter', { id: f.id, minutes: PAUSE_MIN }); } catch (err) { alert(`Pause impossible : ${err.message}`); }
  }
  // Fin de pause : on rafraîchit l'affichage
  setTimeout(() => ctx.render(), PAUSE_MIN * 60_000 + 1000);
}

const byId = (ctx, id) => (ctx.state.filters || []).find((f) => f.id === id);

export const actions = {
  'filter-new': (el, ctx) => openDraft(ctx, newFilter(ctx.state.settings)),
  'filter-template': (el, ctx) => openDraft(ctx, newFilter(ctx.state.settings, templates(ctx.state.settings)[+el.dataset.i])),
  'filter-edit': (el, ctx) => {
    const f = byId(ctx, el.dataset.id);
    if (f && !isLocked(ctx.state, f)) openDraft(ctx, f);
  },
  'filter-close': (el, ctx) => { ctx.state.ui.filterDraft = null; ctx.closeModal(); },
  'filter-toggle': (el, ctx) => {
    const f = byId(ctx, el.dataset.id);
    if (!f) return;
    if (isLocked(ctx.state, f)) { el.checked = true; return; }
    f.enabled = el.checked;
    commit(ctx);
  },
  'filter-pause': (el, ctx) => {
    const f = byId(ctx, el.dataset.id);
    if (!f || f.mode === 'strict' || status(ctx.state, f) !== 'active') return;
    if (!confirm(`Mettre « ${f.name} » en pause ${PAUSE_MIN} min ? La pause compte dans ta sobriété de la nuit.`)) return;
    pauseFilter(ctx, f, 'pause');
  },
  'filter-exception': (el, ctx) => {
    const f = byId(ctx, el.dataset.id);
    if (!f || f.mode !== 'strict' || status(ctx.state, f) !== 'active') return;
    const left = exceptionsLeft(ctx.state, f);
    if (!left) return;
    if (!confirm(`Utiliser une exception sur « ${f.name} » ? Débloque ${PAUSE_MIN} min. Il t’en restera ${left - 1} cette semaine.`)) return;
    pauseFilter(ctx, f, 'exception');
  },
  // Éditeur
  'fd-field': (el, ctx) => {
    const d = ctx.state.ui.filterDraft;
    const v = el.dataset.type === 'num' ? Number(el.value) : el.value;
    if ((el.dataset.field === 'start' || el.dataset.field === 'end') && !v) return;
    d[el.dataset.field] = el.dataset.field === 'name' ? v.slice(0, 30) : v;
    refreshDraftStatus(d);
  },
  'fd-day': (el, ctx) => {
    const d = ctx.state.ui.filterDraft;
    const i = +el.dataset.i;
    d.days = d.days.includes(i) ? d.days.filter((x) => x !== i) : [...d.days, i].sort();
    ctx.renderModal();
  },
  'fd-mode': (el, ctx) => { ctx.state.ui.filterDraft.mode = el.dataset.mode; ctx.renderModal(); },
  'fd-pick': async (el, ctx) => {
    const d = ctx.state.ui.filterDraft;
    if (!isNative) {
      // Navigateur : sélection fictive pour tester l'interface
      d.picked = { apps: 4 + Math.floor(Math.random() * 4), categories: 1, domains: 0 };
      ctx.renderModal();
      return;
    }
    try {
      if (ctx.state.settings.screenTime !== 'approved') await actions['st-authorize'](null, ctx);
      const r = await call('pickApps', { id: d.id, title: d.name || 'Apps à bloquer' });
      if (r) { d.picked = r; ctx.renderModal(); }
    } catch (err) { alert(err.message); }
  },
  'fd-save': (el, ctx) => {
    const d = ctx.state.ui.filterDraft;
    if (!d.name.trim()) d.name = 'Filtre';
    if (!draftValid(d)) return;
    const list = ctx.state.filters || [];
    const i = list.findIndex((f) => f.id === d.id);
    if (i >= 0 && isLocked(ctx.state, list[i])) { alert('Ce filtre strict est verrouillé jusqu’à la fin de sa plage.'); return; }
    ctx.state.filters = i >= 0 ? list.map((f) => (f.id === d.id ? d : f)) : [...list, d];
    ctx.state.ui.filterDraft = null;
    ctx.closeModal();
    commit(ctx);
  },
  'fd-delete': (el, ctx) => {
    const d = ctx.state.ui.filterDraft;
    const f = byId(ctx, d.id);
    if (f && isLocked(ctx.state, f)) return;
    if (!confirm(`Supprimer le filtre « ${d.name} » ?`)) return;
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
      const r = await call('pickApps', { id: 'night', title: 'Apps suivies la nuit' });
      if (r) {
        ctx.state.settings.nightPicked = r;
        if (!ctx.state.settings.trackingSince) ctx.state.settings.trackingSince = lastNightKey();
        await commit(ctx);
      }
    } catch (err) { alert(err.message); }
  },
};

