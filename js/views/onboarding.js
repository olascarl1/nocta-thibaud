import { esc } from '../util.js';
import { isNative } from '../native.js';
import { scalePreview, presetPicker, cutsEditor, rhythmFields } from './settings.js';

const STEPS = 4;

const logo = `<svg viewBox="0 0 512 512" class="logo" aria-hidden="true">
  <defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2F6BFF"/><stop offset="1" stop-color="#8B5CF6"/></linearGradient>
  <mask id="lm"><rect width="512" height="512" fill="#fff"/><circle cx="318" cy="208" r="132" fill="#000"/></mask></defs>
  <circle cx="246" cy="266" r="150" fill="url(#lg)" mask="url(#lm)"/><circle cx="376" cy="372" r="22" fill="#8CE04A"/></svg>`;

function step0(s) {
  return `
    <div class="ob-hero">${logo}
      <h1>Nocta</h1>
      <p class="lead">Chaque nuit a sa couleur.<br>Suis ton coucher, ton réveil et ta durée de sommeil, sans rien saisir.</p>
    </div>
    <label class="field"><span>Comment t’appelles-tu ?</span>
      <input type="text" value="${esc(s.name)}" placeholder="Prénom" data-input="ob-name" autocomplete="given-name"></label>`;
}

function step1(s) {
  return `
    <h1>Tes objectifs</h1>
    <p class="lead">Choisis comment colorer tes nuits selon leur durée. Tu pourras tout ajuster plus tard.</p>
    ${scalePreview(s.cuts)}
    ${presetPicker(s)}
    <details class="more"><summary>Ajuster les seuils</summary>${cutsEditor(s)}</details>`;
}

function step2(s) {
  return `
    <h1>Ton rythme</h1>
    <p class="lead">Ces horaires servent aux conseils et à l’heure de coucher idéale affichée chaque soir.</p>
    <div class="card flat">${rhythmFields(s)}</div>`;
}

function step3() {
  return `
    <h1>Détection automatique</h1>
    <p class="lead">${isNative ? 'Nocta importe tes nuits depuis Apple Santé et les corrige avec la même logique :' : 'Nocta estime ton sommeil à partir des moments où tu utilises ton téléphone.'}</p>
    <ol class="how">
      <li><span class="how-ic" style="--c:#2F6BFF">1</span><div><b>Dernière utilisation du soir</b><span>= heure de coucher, + ton délai d’endormissement</span></div></li>
      <li><span class="how-ic" style="--c:#8B5CF6">2</span><div><b>Coups d’œil la nuit</b><span>Un pick-up bref après une notification est un micro-réveil, pas un lever</span></div></li>
      <li><span class="how-ic" style="--c:#8CE04A">3</span><div><b>Première vraie session du matin</b><span>= heure de réveil</span></div></li>
    </ol>
    ${isNative ? `
    <p class="hint">Nocta lit tes nuits dans Apple Santé : programme Sommeil de l’iPhone (« Au lit ») ou phases de sommeil de l’Apple Watch. Rien ne quitte ton téléphone.</p>
    <div class="btn-col">
      <button class="btn primary" data-action="ob-finish" data-source="health">Connecter Apple Santé</button>
      <button class="btn" data-action="ob-finish" data-source="manual">Saisir mes nuits à la main</button>
      <button class="btn ghost" data-action="ob-finish" data-source="demo">Explorer avec des nuits simulées</button>
    </div>` : `
    <p class="hint">Dans l’app iPhone, Nocta lira tes nuits dans Apple Santé. Les données restent sur ton appareil. Cette version web n’y a pas accès : explore avec des nuits simulées ou saisis les tiennes.</p>
    <div class="btn-col">
      <button class="btn primary" data-action="ob-finish" data-source="demo">Explorer avec 12 semaines simulées</button>
      <button class="btn" data-action="ob-finish" data-source="manual">Commencer à zéro</button>
    </div>`}`;
}

export function render(ctx) {
  const { settings, ui } = ctx.state;
  const step = ui.ob.step;
  const body = [step0, step1, step2, step3][step](settings);
  return `
    <div class="onboarding">
      <div class="ob-dots" aria-label="Étape ${step + 1} sur ${STEPS}">${Array.from({ length: STEPS }, (_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>
      <div class="ob-body">${body}</div>
      <div class="ob-nav">
        ${step > 0 ? '<button class="btn ghost" data-action="ob-back">Retour</button>' : '<span></span>'}
        ${step < STEPS - 1 ? '<button class="btn primary" data-action="ob-next">Continuer</button>' : ''}
      </div>
    </div>`;
}

export const actions = {
  'ob-name': (el, ctx) => { ctx.state.settings.name = el.value.trim().slice(0, 30); ctx.persist(); },
  'ob-next': (el, ctx) => { ctx.state.ui.ob.step++; ctx.render(); window.scrollTo(0, 0); },
  'ob-back': (el, ctx) => { ctx.state.ui.ob.step--; ctx.render(); window.scrollTo(0, 0); },
  'ob-finish': async (el, ctx) => {
    const s = ctx.state.settings;
    if (el.dataset.source === 'health') {
      el.disabled = true;
      el.textContent = 'Connexion à Santé…';
      try {
        ctx.state.nights = {};
        ctx.state.events = {};
        const r = await ctx.syncHealth(60);
        if (!r.found) alert('Aucune nuit trouvée dans Santé. Vérifie l’accès dans Réglages › Santé › Accès aux données › Nocta, ou active le programme Sommeil. Tu peux aussi saisir tes nuits à la main.');
      } catch (err) {
        alert(`Connexion à Santé impossible : ${err.message}`);
        el.disabled = false;
        el.textContent = 'Connecter Apple Santé';
        return;
      }
    }
    s.source = el.dataset.source;
    s.onboarded = true;
    if (s.source === 'demo') ctx.loadDemo();
    ctx.persist();
    ctx.go('today');
  },
};
