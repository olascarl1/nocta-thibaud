// Seuils de durée → couleur de la nuit.
// 4 seuils (en minutes) découpent 5 niveaux : rouge < s1 ≤ orange < s2 ≤ jaune < s3 ≤ vert < s4 ≤ bleu

export const LEVELS = [
  { id: 'red', name: 'Rouge', adj: 'rouge', label: 'Insuffisante', color: '#FF4D5E', score: 0 },
  { id: 'orange', name: 'Orange', adj: 'orange', label: 'Courte', color: '#FF9F43', score: 25 },
  { id: 'yellow', name: 'Jaune', adj: 'jaune', label: 'Moyenne', color: '#FFD84D', score: 50 },
  { id: 'green', name: 'Vert', adj: 'verte', label: 'Bonne', color: '#8CE04A', score: 75 },
  { id: 'blue', name: 'Bleu', adj: 'bleue', label: 'Excellente', color: '#2F6BFF', score: 100 },
];

/** Index à partir duquel une nuit compte comme « réussie » (vert ou bleu) */
export const SUCCESS_LEVEL = 3;

export const PRESETS = [
  {
    id: 'couleurs',
    name: 'Méthode couleurs',
    desc: 'Le barème serré de ton ami, au quart d’heure près.',
    cuts: [390, 405, 420, 435],
  },
  {
    id: 'huit',
    name: 'Objectif 8 h',
    desc: '8 h = très bonne nuit, moins de 6 h = insuffisant.',
    cuts: [360, 420, 450, 480],
  },
  {
    id: 'court',
    name: 'Petit dormeur',
    desc: 'Pour qui se sent bien autour de 7 h.',
    cuts: [330, 360, 390, 420],
  },
];

export function levelIndex(min, cuts) {
  let i = 0;
  while (i < 4 && min >= cuts[i]) i++;
  return i;
}

export const levelOf = (min, cuts) => LEVELS[levelIndex(min, cuts)];

/** Texte du barème : « < 6h30 », « 6h30 – 6h45 », … « ≥ 7h15 » */
export function rangeLabel(i, cuts, fmt) {
  if (i === 0) return `< ${fmt(cuts[0])}`;
  if (i === 4) return `≥ ${fmt(cuts[3])}`;
  return `${fmt(cuts[i - 1])} – ${fmt(cuts[i])}`;
}

export function validCuts(cuts) {
  return cuts.length === 4 && cuts.every((c, i) => i === 0 || c > cuts[i - 1]);
}

/** Seuil de la série (streak) : nuits du niveau choisi ou mieux */
export const streakThreshold = (settings) => settings.cuts[settings.streakLevel - 1];
