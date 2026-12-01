// Fenêtre de saisie / correction d'une nuit
import { LEVELS, levelIndex } from '../thresholds.js';
import { lastNightKey, nightClockToTs, fmtClock, fmtDur, fmtNightLabel, MIN } from '../util.js';

function compute(key, bedStr, wakeStr, latency) {
  const bed = nightClockToTs(key, bedStr);
  let wake = nightClockToTs(key, wakeStr);
  if (wake <= bed) wake += 24 * 60 * MIN;
  const sleep = bed + latency * MIN;
  return { bed, sleep, wake, duration: Math.round((wake - sleep) / MIN) };
}

function preview(r, cuts) {
  if (!r || r.duration <= 0 || r.duration > 16 * 60) return '<span class="muted">Horaires incohérents</span>';
  const lv = LEVELS[levelIndex(r.duration, cuts)];
  return `<span class="pill" style="--c:${lv.color}">${lv.name}</span> <b class="num">${fmtDur(r.duration)}</b> <span class="muted">de sommeil estimé</span>`;
}

export function render(ctx, key) {
  const { nights, settings } = ctx.state;
  const k = key || lastNightKey();
  const n = nights[k];
  const isNew = !key;
  const bed = n ? fmtClock(n.bed) : settings.targetBed;
  const wake = n ? fmtClock(n.wake) : settings.targetWake;
  const r = compute(k, bed, wake, settings.latencyMin);
  return `
    <div class="modal-backdrop" data-action="close-modal"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="ed-title">
      <div class="sheet-grip"></div>
      <h2 id="ed-title">${isNew ? 'Ajouter une nuit' : n ? 'Corriger la nuit' : 'Saisir la nuit'}</h2>
      ${isNew ? `<label class="field row"><span>Nuit du</span><input type="date" id="ed-key" value="${k}" max="${lastNightKey()}" data-input="ed-update"></label>` : `<p class="sub">${fmtNightLabel(k, { long: true })}${n?.source === 'auto' ? ' · détectée automatiquement' : n?.source === 'health' ? ' · importée d’Apple Santé' : ''}</p><input type="hidden" id="ed-key" value="${k}">`}
      <label class="field row"><span>Coucher (téléphone posé)</span><input type="time" id="ed-bed" value="${bed}" data-input="ed-update"></label>
      <label class="field row"><span>Réveil</span><input type="time" id="ed-wake" value="${wake}" data-input="ed-update"></label>
      <p class="hint">Endormissement estimé ${settings.latencyMin} min après le coucher (réglable).</p>
      <div class="ed-preview" id="ed-preview">${preview(r, settings.cuts)}</div>
      <div class="btn-row">
        ${n ? `<button class="btn danger" data-action="ed-delete" data-key="${k}">Supprimer</button>` : ''}
        <button class="btn ghost" data-action="close-modal">Annuler</button>
        <button class="btn primary" data-action="ed-save">Enregistrer</button>
      </div>
    </div>`;
}

function read(ctx) {
  const key = document.getElementById('ed-key').value;
  const bed = document.getElementById('ed-bed').value;
  const wake = document.getElementById('ed-wake').value;
  if (!key || !bed || !wake) return null;
  return { key, ...compute(key, bed, wake, ctx.state.settings.latencyMin) };
}

export const actions = {
  'ed-update': (el, ctx) => {
    const r = read(ctx);
    document.getElementById('ed-preview').innerHTML = preview(r, ctx.state.settings.cuts);
  },
  'ed-save': (el, ctx) => {
    const r = read(ctx);
    if (!r || r.duration <= 0 || r.duration > 16 * 60) return;
    const prev = ctx.state.nights[r.key];
    ctx.state.nights[r.key] = { ...r, interruptions: [], confidence: 1, source: 'manual', edited: !!prev };
    delete ctx.state.events[r.key];
    ctx.persist();
    ctx.closeModal();
    ctx.render();
  },
  'ed-delete': (el, ctx) => {
    if (!confirm('Supprimer cette nuit ?')) return;
    delete ctx.state.nights[el.dataset.key];
    delete ctx.state.events[el.dataset.key];
    ctx.persist();
    ctx.closeModal();
    ctx.render();
  },
};
