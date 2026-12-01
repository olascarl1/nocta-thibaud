import { LEVELS, levelIndex } from '../thresholds.js';
import { MONTHS, DOW_LETTER, lastNightKey, addDays, dowMon, weekStart, parseKey, fmtDur, fmtNightLabel, pad, MONTHS_SHORT } from '../util.js';
import { summary, sortedNights } from '../stats.js';
import { distribution } from '../charts.js';

function monthKeys(ym) {
  const [y, m] = ym.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  return Array.from({ length: days }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`);
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function render(ctx) {
  const { nights, settings, ui } = ctx.state;
  const { cuts } = settings;
  const ym = ui.calMonth;
  const [y, m] = ym.split('-').map(Number);
  const keys = monthKeys(ym);
  const end = lastNightKey();
  const first = sortedNights(nights)[0]?.key;
  const canPrev = first && `${ym}-01` > first;
  const canNext = ym < end.slice(0, 7);

  const lead = dowMon(keys[0]);
  const cells = [
    ...Array.from({ length: lead }, () => '<span class="cal-cell pad"></span>'),
    ...keys.map((k) => {
      const n = nights[k];
      const d = parseKey(k).getDate();
      if (k > end) return `<span class="cal-cell future"><span class="cal-d">${d}</span></span>`;
      if (!n) return `<button class="cal-cell none" data-action="edit" data-key="${k}" aria-label="${fmtNightLabel(k, { long: true })} : pas de données"><span class="cal-d">${d}</span></button>`;
      const lv = LEVELS[levelIndex(n.duration, cuts)];
      return `<button class="cal-cell" style="--c:${lv.color}" data-action="edit" data-key="${k}"
        data-tip="${fmtNightLabel(k, { long: true })}\n${fmtDur(n.duration)} · ${lv.name}">
        <span class="cal-d">${d}</span><span class="cal-v num">${fmtDur(n.duration)}</span></button>`;
    }),
  ].join('');

  const monthNights = keys.map((k) => nights[k]).filter(Boolean);
  const s = summary(monthNights, settings);

  // Semaines touchant ce mois (la plus récente en haut)
  const wStarts = [...new Set(keys.filter((k) => k <= end).map(weekStart))].reverse();
  const rows = wStarts.map((ws) => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const list = days.map((k) => nights[k]).filter(Boolean);
    const ss = summary(list, settings);
    const lv = list.length ? LEVELS[levelIndex(ss.avgDur, cuts)] : null;
    const d = parseKey(ws);
    return `<li class="wk-row">
      <span class="wk-label">${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}</span>
      <span class="wk-days">${days.map((k) => {
        const n = nights[k];
        return `<i style="${n ? `background:${LEVELS[levelIndex(n.duration, cuts)].color}` : ''}" class="${k > end ? 'future' : ''}"></i>`;
      }).join('')}</span>
      <span class="wk-avg num">${list.length ? fmtDur(ss.avgDur) : '—'}</span>
      ${lv ? `<span class="pill sm" style="--c:${lv.color}">${lv.name}</span>` : '<span class="pill sm ghost">—</span>'}
    </li>`;
  }).join('');

  return `
    <header class="top"><h1>Calendrier</h1></header>
    <section class="card">
      <div class="cal-head">
        <button class="icon-btn sm" data-action="cal-move" data-d="-1" ${canPrev ? '' : 'disabled'} aria-label="Mois précédent">‹</button>
        <h2>${MONTHS[m - 1]} ${y}</h2>
        <button class="icon-btn sm" data-action="cal-move" data-d="1" ${canNext ? '' : 'disabled'} aria-label="Mois suivant">›</button>
      </div>
      <div class="cal-grid cal-dow">${DOW_LETTER.map((l) => `<span>${l}</span>`).join('')}</div>
      <div class="cal-grid">${cells}</div>
      <p class="hint">Chaque case = la nuit qui commence ce soir-là. Touche une case pour corriger.</p>
    </section>

    ${monthNights.length ? `<section class="card">
      <div class="card-head"><h2>Bilan du mois</h2><span class="muted">${s.n} nuits · moyenne ${fmtDur(s.avgDur)}</span></div>
      ${distribution(s.counts, settings)}
    </section>` : ''}

    <section class="card">
      <h2>Semaines</h2>
      <p class="sub">Couleur de la semaine = durée moyenne de ses nuits.</p>
      <ul class="wk-list">${rows}</ul>
    </section>`;
}

export const actions = {
  'cal-move': (el, ctx) => {
    ctx.state.ui.calMonth = shiftMonth(ctx.state.ui.calMonth, Number(el.dataset.d));
    ctx.render();
  },
};
