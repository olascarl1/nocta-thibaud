// Fenêtres du bas (.sheet) : on les ferme en les faisant glisser vers le bas,
// comme sur iOS. La fermeture passe par le fond (.modal-backdrop), qui porte
// déjà l'action « Annuler » de chaque fenêtre ; sans action, la fenêtre revient.

const CLOSE_DIST = 110;   // px parcourus pour fermer
const CLOSE_SPEED = 0.6;  // ou geste rapide (px/ms)…
const MIN_FLICK = 30;     // …d'au moins 30 px
const EASE = 'cubic-bezier(.2, .9, .3, 1)';

let g = null;

const backdropOf = (sheet) => {
  const b = sheet.previousElementSibling;
  return b?.classList.contains('modal-backdrop') ? b : null;
};

document.addEventListener('touchstart', (e) => {
  g = null;
  if (e.touches.length !== 1) return;
  const sheet = e.target.closest?.('.sheet');
  // Les champs gardent leur comportement (sélecteur d'heure, saisie…)
  if (!sheet || e.target.closest('input, select, textarea, [contenteditable="true"]')) return;
  const t = e.touches[0];
  g = { sheet, x: t.clientX, y: t.clientY, dy: 0, vy: 0, lastY: t.clientY, lastT: e.timeStamp, active: false };
}, { passive: true });

document.addEventListener('touchmove', (e) => {
  if (!g) return;
  const t = e.touches[0];
  const dx = t.clientX - g.x;
  const dy = t.clientY - g.y;
  if (!g.active) {
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
    // Seulement vers le bas, et quand le contenu de la fenêtre est déjà tout en haut
    if (dy <= 0 || Math.abs(dx) > dy || g.sheet.scrollTop > 0) { g = null; return; }
    g.active = true;
    g.backdrop = backdropOf(g.sheet);
    g.sheet.style.transition = 'none';
    if (g.backdrop) g.backdrop.style.transition = 'none';
    document.activeElement?.blur?.(); // range le clavier
  }
  e.preventDefault(); // la page ne défile pas pendant le geste
  const dt = e.timeStamp - g.lastT;
  if (dt > 0) g.vy = (t.clientY - g.lastY) / dt;
  g.lastY = t.clientY;
  g.lastT = e.timeStamp;
  g.dy = Math.max(0, dy);
  g.sheet.style.transform = `translate(-50%, ${g.dy}px)`;
  if (g.backdrop) g.backdrop.style.opacity = String(Math.max(0, 1 - g.dy / (g.sheet.offsetHeight || 1)));
}, { passive: false });

function release() {
  if (!g?.active) { g = null; return; }
  const { sheet, backdrop, dy, vy } = g;
  g = null;
  const canClose = !!backdrop?.dataset.action;
  const close = canClose && (dy > CLOSE_DIST || (vy > CLOSE_SPEED && dy > MIN_FLICK));
  sheet.style.transition = `transform .24s ${EASE}`;
  if (backdrop) backdrop.style.transition = 'opacity .24s ease';
  if (close) {
    sheet.style.transform = 'translate(-50%, calc(100% + 40px))';
    if (backdrop) backdrop.style.opacity = '0';
    setTimeout(() => backdrop.click(), 220); // même effet que « Annuler »
    return;
  }
  sheet.style.transform = 'translate(-50%, 0)';
  if (backdrop) backdrop.style.opacity = '';
  setTimeout(() => {
    if (!sheet.isConnected) return;
    sheet.style.transition = '';
    sheet.style.transform = '';
    if (backdrop) backdrop.style.transition = '';
  }, 260);
}
document.addEventListener('touchend', release);
document.addEventListener('touchcancel', release);
