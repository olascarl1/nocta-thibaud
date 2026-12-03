// Petites fonctions de dates / formats partagées par toute l'app.
// Convention : une nuit est identifiée par la date du SOIR où elle commence
// (« nuit du lundi 30 » = coucher lundi soir, réveil mardi matin).

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

import { isEn } from './i18n.js';

export const pad = (n) => String(n).padStart(2, '0');

// Noms des jours et des mois dans la langue de l'app
// (tableaux remplis sur place : ils suivent un changement de langue sans recharger)
export const DOW_SHORT = [];
export const DOW_LETTER = [];
export const MONTHS = [];
export const MONTHS_SHORT = [];
export function setNames() {
  const fill = (arr, en, fr) => arr.splice(0, arr.length, ...(isEn ? en : fr));
  fill(DOW_SHORT, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim']);
  fill(DOW_LETTER, ['M', 'T', 'W', 'T', 'F', 'S', 'S'], ['L', 'M', 'M', 'J', 'V', 'S', 'D']);
  fill(MONTHS, ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']);
  fill(MONTHS_SHORT, ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']);
}
setNames();

/** 'YYYY-MM-DD' en heure locale */
export function dateKey(d) {
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

/** Date locale à minuit pour une clé 'YYYY-MM-DD' */
export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

/** 0 = lundi … 6 = dimanche */
export function dowMon(key) {
  return (parseKey(key).getDay() + 6) % 7;
}

/** Lundi de la semaine qui contient la nuit `key` */
export function weekStart(key) {
  return addDays(key, -dowMon(key));
}

/** Clé de la nuit la plus récente terminée (la nuit d'hier soir) */
export function lastNightKey(now = new Date()) {
  return addDays(dateKey(now), -1);
}

/** Timestamp à partir d'une clé de nuit + 'HH:MM'. Les heures < 15h sont placées le lendemain. */
export function nightClockToTs(key, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = parseKey(key);
  if (h < 15) d.setDate(d.getDate() + 1);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

/** Minutes écoulées depuis minuit du soir de la nuit (23:30 → 1410, 07:00 → 1860). Utile pour moyenner autour de minuit. */
export function nightMinutes(key, ts) {
  return Math.round((ts - parseKey(key).getTime()) / MIN);
}

export function hhmmToMin(s) {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

/** 1410 → '23:30', 1860 → '07:00' */
export function minToClock(m) {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`;
}

export function fmtClock(ts) {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 437 → '7h17' */
export function fmtDur(min, { compact = false } = {}) {
  if (min == null || Number.isNaN(min)) return '—';
  let h = Math.floor(min / 60);
  let m = Math.round(min - h * 60);
  if (m === 60) { h += 1; m = 0; }
  if (compact && m === 0) return `${h}h`;
  return `${h}h${pad(m)}`;
}

/** 15 → '15 min', 75 → '1h15' */
export const fmtGap = (min) => (Math.round(min) < 60 ? `${Math.round(min)} min` : fmtDur(min));

/** ±min : écart signé lisible */
export function fmtDelta(min) {
  const s = min > 0 ? '+' : min < 0 ? '−' : '±';
  return `${s}${fmtDur(Math.abs(min)).replace(/^0h/, '')}`.replace(/h00$/, 'h');
}

export function fmtNightLabel(key, { long = false } = {}) {
  const d = parseKey(key);
  const dow = DOW_SHORT[dowMon(key)];
  if (isEn) return long ? `Night of ${dow} ${d.getDate()} ${MONTHS[d.getMonth()]}` : `${dow} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
  if (long) return `Nuit du ${dow}. ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return `${dow}. ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

export const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
export function std(a) {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
}

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** PRNG déterministe (pour des données de démo stables) */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.normal = (mu = 0, sigma = 1) => {
    const u = 1 - next();
    const v = next();
    return mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  next.exp = (meanVal) => -Math.log(1 - next()) * meanVal;
  return next;
}
