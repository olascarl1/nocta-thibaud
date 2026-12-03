import { LEVELS, PRESETS, rangeLabel, validCuts, streakThreshold } from '../thresholds.js';
import { fmtDur, pad, esc, hhmmToMin, fmtClock, fmtNightLabel, dateKey, setNames } from '../util.js';
import { setLang, lang } from '../i18n.js';
import { isNative, call } from '../native.js';
import { isLocked } from '../filters.js';
import { chooseTheme, effectiveTheme, getSystemScheme } from '../theme.js';
import { reset } from '../storage.js';
import { defaultSettings } from '../storage.js';

const durToTime = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/** Barre d'aperçu du barème (5 couleurs + plages) */
export function scalePreview(cuts) {
  return `<div class="scale">${LEVELS.map((lv, i) => `
    <div class="scale-seg">
      <span class="scale-bar" style="background:${lv.color}"></span>
      <span class="scale-name">${lv.name}</span>
      <span class="scale-range">${rangeLabel(i, cuts, fmtDur)}</span>
    </div>`).join('')}</div>`;
}

export function presetPicker(settings) {
  return `<div class="presets">${PRESETS.map((p) => `
    <button class="preset ${settings.preset === p.id ? 'on' : ''}" data-action="set-preset" data-id="${p.id}">
      <span class="preset-strip">${LEVELS.map((lv) => `<i style="background:${lv.color}"></i>`).join('')}</span>
      <strong>${p.name}</strong>
      <span class="muted">${p.desc}</span>
      <span class="preset-cuts">${p.cuts.map((c) => fmtDur(c)).join(' · ')}</span>
    </button>`).join('')}
    <button class="preset ${settings.preset === 'custom' ? 'on' : ''}" data-action="set-preset" data-id="custom">
      <span class="preset-strip custom"></span>
      <strong>Sur mesure</strong>
      <span class="muted">Règle chaque seuil toi-même, au quart d’heure.</span>
    </button>
  </div>`;
}

export function cutsEditor(settings) {
  return `<div class="cuts">
    ${[0, 1, 2, 3].map((i) => `
      <label class="field row">
        <span><i class="dot" style="background:${LEVELS[i + 1].color}"></i>${LEVELS[i + 1].name} à partir de</span>
        <input type="time" value="${durToTime(settings.cuts[i])}" step="300" data-change="set-cut" data-i="${i}" aria-label="Seuil ${LEVELS[i + 1].name}">
      </label>`).join('')}
    <p class="hint cuts-hint">${cutsHint(settings.cuts)}</p>
  </div>`;
}

const cutsHint = (cuts) => `En dessous de ${fmtDur(cuts[0])}, la nuit est <b style="color:${LEVELS[0].color}">rouge</b>.`;

const streakOptions = (settings) => [2, 3, 4].map((lv) => `<option value="${lv}" ${settings.streakLevel === lv ? 'selected' : ''}>${LEVELS[lv].name}${lv < 4 ? ' ou mieux' : 'es'} (≥ ${fmtDur(settings.cuts[lv - 1])})</option>`).join('');

export function rhythmFields(settings) {
  // niveau 2 = jaune, 3 = vert, 4 = bleu ; seuil = début du niveau
  return `
    <label class="field row"><span>Heure de coucher visée</span>
      <input type="time" value="${settings.targetBed}" data-change="set-field" data-field="targetBed"></label>
    <label class="field row"><span>Heure de réveil visée</span>
      <input type="time" value="${settings.targetWake}" data-change="set-field" data-field="targetWake"></label>
    <label class="field row"><span>Une série compte les nuits</span>
      <select class="streak-sel" data-change="set-field" data-field="streakLevel" data-type="num">${streakOptions(settings)}</select></label>
    <label class="field row"><span>Objectif de temps d’écran par jour</span>
      <select data-change="set-field" data-field="screenGoalMin" data-type="num">${[60, 90, 120, 150, 180, 240, 300, 360].map((m) => `<option value="${m}" ${settings.screenGoalMin === m ? 'selected' : ''}>${m % 60 ? `${Math.floor(m / 60)}h30` : `${m / 60} h`}</option>`).join('')}</select></label>
    <label class="field"><span>Délai d’endormissement après le dernier usage : <b class="latency-v">${settings.latencyMin} min</b></span>
      <input type="range" min="0" max="40" step="1" value="${settings.latencyMin}" data-change="set-field" data-field="latencyMin" data-type="num"></label>`;
}

const streakHint = (settings) => `Série actuelle : nuits ≥ ${fmtDur(streakThreshold(settings))} d’affilée.`;

export function render(ctx) {
  const { settings, nights } = ctx.state;
  const n = Object.keys(nights).length;
  return `
    <header class="top"><h1>Réglages</h1></header>

    <section class="card">
      <h2>Apparence</h2>
      <div class="segmented three">${[['auto', 'Auto'], ['light', 'Jour'], ['dark', 'Nuit']].map(([v, l]) => `
        <button class="${settings.theme === v ? 'on' : ''}" data-action="set-theme" data-theme="${v}" aria-pressed="${settings.theme === v}">${l}</button>`).join('')}</div>
      <p class="hint">${settings.theme === 'auto'
        ? `Nocta suit le mode de l’iPhone (actuellement ${getSystemScheme() === 'light' ? 'clair' : 'sombre'}).`
        : `Ton choix est le réglage par défaut. Si tu changes le mode clair/sombre de l’iPhone (Centre de contrôle › luminosité), Nocta le suit.`}
        ${settings.themeOverride ? `<br><b>Actuellement : mode ${effectiveTheme(settings) === 'light' ? 'jour' : 'nuit'}, suivi de l’iPhone.</b>` : ''}</p>
    </section>

    <section class="card">
      <h2>Langue</h2>
      <label class="field row"><span>Langue de l’app</span>
        <select data-change="set-lang" aria-label="Langue de l’app">
          <option value="auto" ${(settings.lang || 'auto') === 'auto' ? 'selected' : ''}>${isNative ? 'Automatique (langue de l’iPhone)' : 'Automatique (langue du navigateur)'}</option>
          <option value="fr" ${settings.lang === 'fr' ? 'selected' : ''} translate="no">Français</option>
          <option value="en" ${settings.lang === 'en' ? 'selected' : ''} translate="no">English</option>
        </select></label>
      <p class="hint">${isNative ? 'Nocta s’affiche en français ou en anglais. En automatique, il suit la langue de l’iPhone.' : 'Nocta s’affiche en français ou en anglais. En automatique, il suit la langue du navigateur.'}</p>
    </section>

    <section class="card">
      <h2>Profil</h2>
      <label class="field row"><span>Prénom</span>
        <input type="text" value="${esc(settings.name)}" placeholder="Ton prénom" data-change="set-field" data-field="name" autocomplete="given-name"></label>
    </section>

    <section class="card">
      <h2>Barème des couleurs</h2>
      <p class="sub">La couleur d’une nuit dépend de sa durée. Le niveau d’une semaine suit sa durée moyenne.</p>
      ${scalePreview(settings.cuts)}
      ${presetPicker(settings)}
      ${cutsEditor(settings)}
    </section>

    <section class="card">
      <h2>Objectifs et séries</h2>
      ${rhythmFields(settings)}
      <p class="hint streak-hint">${streakHint(settings)}</p>
    </section>

    <section class="card">
      <h2>Données</h2>
      <p class="sub">${n} nuit${n > 1 ? 's' : ''} enregistrée${n > 1 ? 's' : ''}, stockée${n > 1 ? 's' : ''} uniquement sur cet appareil.</p>
      ${isNative ? `<p class="sub">Source : <b>${{ health: 'Apple Santé', manual: 'saisie manuelle', demo: 'démo' }[settings.source] || settings.source}</b>${settings.lastSync ? ` · dernière synchro ${fmtNightLabel(dateKey(settings.lastSync)).replace(/^\S+ /, '')} à ${fmtClock(settings.lastSync)}` : ''}</p>` : ''}
      <div class="btn-col">
        ${isNative ? '<button class="btn primary" data-action="health-sync">Synchroniser avec Apple Santé</button>' : ''}
        <button class="btn" data-action="edit">Ajouter une nuit à la main</button>
        <button class="btn" data-action="reload-demo">Recharger 12 semaines de démo</button>
        <button class="btn" data-action="export">Exporter en JSON</button>
        <label class="btn">Importer un JSON<input type="file" accept="application/json" data-change="import" hidden></label>
        <button class="btn" data-action="replay-onboarding">Revoir l’introduction</button>
        <button class="btn danger" data-action="wipe">Tout effacer</button>
      </div>
    </section>

    <section class="card">
      <h2>Confidentialité</h2>
      <ul class="calc">
        <li>Aucun compte, aucune publicité, aucun traqueur.</li>
        <li>Tes nuits et ton temps d’écran restent sur ton appareil : rien n’est envoyé à un serveur.</li>
        <li>Tu peux tout effacer ci-dessus, et retirer l’accès à Apple Santé dans Réglages › Santé.</li>
      </ul>
      <a class="link" href="privacy.html">Lire la politique de confidentialité ›</a>
      <p class="meta">Nocta Studio · nocta.studio@icloud.com</p>
    </section>

    <section class="card about">
      <h2>Détection automatique</h2>
      <p class="sub">Nocta regroupe les activations du téléphone en sessions. La plus longue période sans activité dans la nuit est ton sommeil. Un coup d’œil de moins de 5 min entre minuit et 6h30 compte comme un micro-réveil, pas comme un lever. ${isNative ? 'Dans cette app, la source principale est Apple Santé : les phases de sommeil de l’Apple Watch, ou à défaut le temps « Au lit » du programme Sommeil, moins ton délai d’endormissement.' : 'Dans l’app iOS, la source principale sera Apple Santé, avec ton autorisation.'}</p>
    </section>`;
}

/** Un filtre strict en cours empêche d'effacer les données (sinon ce serait un contournement) */
function strictLocked(ctx) {
  const f = (ctx.state.filters || []).find((x) => isLocked(ctx.state, x));
  if (f) alert(`Impossible pendant le filtre strict « ${f.name} ». Réessaie après ${f.end}.`);
  return !!f;
}

function changed(ctx) {
  ctx.persist();
  ctx.render();
}

/** Enregistre puis met à jour sur place ce qui dépend du barème (réglages et introduction).
 *  On ne redessine pas tout l'écran : cela fermerait le sélecteur d'heure en plein défilement
 *  (valeur validée toute seule) et replierait « Ajuster les seuils ». */
function saved(ctx) {
  ctx.persist();
  const s = ctx.state.settings;
  const swap = (sel, html) => document.querySelectorAll(sel).forEach((e) => { e.outerHTML = html; });
  swap('.scale', scalePreview(s.cuts));
  swap('.presets', presetPicker(s));
  document.querySelectorAll('.cuts-hint').forEach((e) => { e.innerHTML = cutsHint(s.cuts); });
  document.querySelectorAll('.streak-sel').forEach((e) => { e.innerHTML = streakOptions(s); });
  document.querySelectorAll('.streak-hint').forEach((e) => { e.textContent = streakHint(s); });
  document.querySelectorAll('.latency-v').forEach((e) => { e.textContent = `${s.latencyMin} min`; });
  document.querySelectorAll('input[data-change="set-cut"]').forEach((e) => {
    if (e === document.activeElement) return;
    e.value = durToTime(s.cuts[+e.dataset.i]);
    e.setCustomValidity('');
  });
}

export const actions = {
  'set-theme': (el, ctx) => { chooseTheme(ctx.state.settings, el.dataset.theme); changed(ctx); },
  // Changement de langue sur place : pas de rechargement, donc pas de flash ni de saut de mise en page
  'set-lang': (el, ctx) => {
    ctx.state.settings.lang = el.value;
    ctx.persist();
    if (!setLang(el.value)) return;
    setNames();
    if (isNative) call('setLang', { lang }).catch(() => {}); // widget et écran de blocage
    ctx.render();
  },
  'set-preset': (el, ctx) => {
    const s = ctx.state.settings;
    s.preset = el.dataset.id;
    const p = PRESETS.find((x) => x.id === el.dataset.id);
    if (p) s.cuts = [...p.cuts];
    saved(ctx);
  },
  'set-cut': (el, ctx) => {
    const s = ctx.state.settings;
    if (!el.value) return;
    const next = [...s.cuts];
    next[+el.dataset.i] = hhmmToMin(el.value);
    if (!validCuts(next)) {
      // Pas de bulle d'erreur : elle interromprait la sélection en cours sur iPhone
      el.setCustomValidity('Chaque seuil doit être supérieur au précédent');
      el.closest('.cuts')?.querySelector('.cuts-hint')?.replaceChildren('⚠︎ Chaque seuil doit être supérieur au précédent.');
      return;
    }
    el.setCustomValidity('');
    s.cuts = next;
    s.preset = PRESETS.find((p) => p.cuts.join() === next.join())?.id || 'custom';
    saved(ctx);
  },
  'set-field': (el, ctx) => {
    const s = ctx.state.settings;
    const f = el.dataset.field;
    const v = el.dataset.type === 'num' ? Number(el.value) : el.value;
    if (f === 'latencyMin') {
      // On recalcule les nuits détectées automatiquement avec la nouvelle latence
      const delta = v - s.latencyMin;
      for (const n of Object.values(ctx.state.nights)) {
        if (n.source !== 'auto') continue;
        n.sleep += delta * 60_000;
        n.duration -= delta;
      }
    }
    if ((f === 'targetBed' || f === 'targetWake') && !v) return;
    s[f] = v;
    saved(ctx);
  },
  'reload-demo': (el, ctx) => {
    if (strictLocked(ctx)) return;
    if (!confirm('Remplacer les nuits actuelles par 12 semaines de données simulées ?')) return;
    ctx.loadDemo();
    changed(ctx);
  },
  'health-sync': async (el, ctx) => {
    const s = ctx.state.settings;
    const hasDemo = Object.values(ctx.state.nights).some((n) => n.source === 'auto');
    if (s.source === 'demo' && hasDemo && confirm('Retirer les nuits simulées avant d’importer celles de Santé ?')) {
      for (const [k, n] of Object.entries(ctx.state.nights)) if (n.source === 'auto') delete ctx.state.nights[k];
      ctx.state.events = {};
    }
    el.disabled = true;
    el.textContent = 'Synchronisation…';
    try {
      const r = await ctx.syncHealth(90);
      s.source = 'health';
      ctx.persist();
      ctx.render();
      alert(r.found ? `${r.added} nuit${r.added > 1 ? 's' : ''} ajoutée${r.added > 1 ? 's' : ''}, ${r.updated} mise${r.updated > 1 ? 's' : ''} à jour.` : 'Aucune nuit trouvée dans Santé. Vérifie l’accès dans Réglages › Santé › Accès aux données › Nocta.');
    } catch (err) {
      alert(`Synchronisation impossible : ${err.message}`);
      ctx.render();
    }
  },
  export: (el, ctx) => {
    const { settings, nights, filters, breaks, usage } = ctx.state;
    const text = JSON.stringify({ app: 'nocta', version: 2, settings, nights, filters, breaks, usage }, null, 2);
    const name = `nocta-${new Date().toISOString().slice(0, 10)}.json`;
    if (isNative) {
      call('shareFile', { name, text }).catch((err) => alert(err.message));
      return;
    }
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  import: async (el, ctx) => {
    const file = el.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'nocta' || typeof data.nights !== 'object') throw new Error();
      ctx.state.nights = data.nights;
      ctx.state.events = {};
      for (const k of ['filters', 'breaks', 'usage']) if (data[k]) ctx.state[k] = data[k];
      if (data.settings) ctx.state.settings = { ...defaultSettings(), ...data.settings, onboarded: true };
      changed(ctx);
    } catch {
      alert('Ce fichier n’est pas un export Nocta valide.');
    }
  },
  'replay-onboarding': (el, ctx) => {
    ctx.state.settings.onboarded = false;
    ctx.state.ui.ob.step = 0;
    changed(ctx);
  },
  wipe: (el, ctx) => {
    if (strictLocked(ctx)) return;
    if (!confirm('Effacer définitivement toutes les nuits et réglages de cet appareil ? Cette action est irréversible.')) return;
    reset();
    ctx.state.settings = defaultSettings();
    ctx.state.nights = {};
    ctx.state.events = {};
    ctx.state.filters = [];
    ctx.state.breaks = [];
    ctx.state.pauses = {};
    ctx.state.usage = {};
    ctx.state.dayUsage = {};
    ctx.state.ruleState = {};
    ctx.state.ui.ob.step = 0;
    if (isNative) call('saveFilters', { json: '[]', bed: '23:00', wake: '07:00' }).catch(() => {}); // lève tous les blocages
    ctx.render();
  },
};
