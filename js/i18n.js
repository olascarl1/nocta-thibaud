// Traduction de l'interface.
//
// Le code écrit les textes en français. En anglais, chaque texte affiché est remplacé
// au moment où il entre dans la page (MutationObserver, avant l'affichage à l'écran) :
//   1. correspondance exacte dans le dictionnaire ;
//   2. sinon, un modèle avec des trous « {} » (nombres, heures, noms…), dont les
//      morceaux capturés sont eux-mêmes traduits ;
//   3. sinon, un texte « A · B · C » est traduit morceau par morceau.
// Un texte absent du dictionnaire reste en français : rien ne casse.
// Les alertes et confirmations passent par la même traduction.
import { EN_EXACT, EN_PATTERNS } from './lang/en.js';

/** Langue choisie : réglage de l'app (auto | fr | en), sinon langue de l'iPhone ou du navigateur */
function detect() {
  let pref = 'auto';
  try { pref = JSON.parse(localStorage.getItem('nocta.v1') || 'null')?.settings?.lang || 'auto'; } catch { /* rien */ }
  if (pref === 'fr' || pref === 'en') return pref;
  const sys = (window.__noctaLang || navigator.language || 'fr').toLowerCase();
  return sys.startsWith('fr') ? 'fr' : 'en';
}

export const lang = detect();
export const isEn = lang === 'en';

const norm = (s) => s.replace(/\s+/g, ' ').trim();
const exact = new Map(Object.entries(EN_EXACT).map(([k, v]) => [norm(k), v]));
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NUM = String.raw`([−+±~≥<]?\s?\d[\d\s.,:/h%]*?)`; // trou « {#} » : nombre ou durée
const patterns = EN_PATTERNS.map(([fr, en]) => {
  const src = norm(fr).split(/(\{#?\})/).map((x) => (x === '{}' ? '(.+?)' : x === '{#}' ? NUM : escapeRe(x))).join('');
  return { re: new RegExp(`^${src}$`), en, dotted: fr.includes(' · ') };
});

function translate(text, depth = 0) {
  const t = norm(text);
  if (!t || depth > 3 || !/[A-Za-zÀ-ÿ]/.test(t)) return null;
  const hit = exact.get(t);
  if (hit != null) return hit;
  const fill = (p, m) => p.en.replace(/\{(\d+)\}/g, (_, i) => translate(m[+i + 1], depth + 1) ?? m[+i + 1]);
  const dotted = t.includes(' · ');
  // Les modèles qui contiennent eux-mêmes « · » passent avant le découpage
  for (const p of patterns) {
    if (dotted && !p.dotted) continue;
    const m = t.match(p.re);
    if (m) return fill(p, m);
  }
  if (dotted) {
    const parts = t.split(' · ');
    const out = parts.map((x) => translate(x, depth + 1));
    return out.some((x) => x != null) ? parts.map((x, i) => out[i] ?? x).join(' · ') : null;
  }
  return null;
}

/** Traduit une chaîne (ou la rend telle quelle en français / si inconnue) */
export function tr(text) {
  if (!isEn || text == null) return text;
  const s = String(text);
  if (s.includes('\n')) return s.split('\n').map((l) => tr(l)).join('\n');
  const out = translate(s);
  if (out == null) return s;
  // garde les espaces autour (texte coupé par des balises)
  const lead = s.match(/^\s*/)[0];
  const trail = s.match(/\s*$/)[0];
  return lead + out + trail;
}

// ---------------------------------------------------------------------------
// Traduction de la page

const ATTRS = ['aria-label', 'data-tip', 'placeholder', 'title'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA']);

function translateNode(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const p = node.parentNode;
    if (!p || SKIP.has(p.nodeName) || p.closest?.('[translate="no"]')) return;
    const v = node.nodeValue;
    const out = tr(v);
    if (out !== v) node.nodeValue = out;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE || SKIP.has(node.nodeName)) return;
  if (node.getAttribute('translate') === 'no') return;
  for (const a of ATTRS) {
    const v = node.getAttribute(a);
    if (v) { const out = tr(v); if (out !== v) node.setAttribute(a, out); }
  }
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let n = walker.nextNode();
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) translateNode(n);
    else if (n.getAttribute('translate') !== 'no') {
      for (const a of ATTRS) {
        const v = n.getAttribute(a);
        if (v) { const out = tr(v); if (out !== v) n.setAttribute(a, out); }
      }
    }
    n = walker.nextNode();
  }
}

if (isEn) {
  document.documentElement.lang = 'en';
  document.title = 'Nocta — sleep tracker';
  const obs = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') translateNode(m.target);
      else if (m.type === 'attributes') translateNode(m.target);
      else m.addedNodes.forEach(translateNode);
    }
  });
  obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  translateNode(document.body);
  // Alertes et confirmations (passent aussi par l'app iPhone)
  const alert0 = window.alert.bind(window);
  const confirm0 = window.confirm.bind(window);
  window.alert = (m) => alert0(tr(m));
  window.confirm = (m) => confirm0(tr(m));
}
