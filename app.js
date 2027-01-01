'use strict';
const VERSION = '1.3.0';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const gbp = n => (n < 0 ? '-£' : '£') + Math.abs(Number(n) || 0).toFixed(2);
const pct = n => n == null ? '—' : (Number(n) * 100).toFixed(1) + '%';
const sign = n => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');
async function getJSON(p) { const r = await fetch(p, {cache: 'no-cache'}); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); }

document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === b.dataset.tab));
  location.hash = b.dataset.tab;
});
if (location.hash) { const b = document.querySelector(`nav button[data-tab="${location.hash.slice(1)}"]`); if (b) b.click(); }

const isVoid = b => b && b.status === 'void';
const tierName = t => t === 'learning' ? 'Learning' : t === 'daily' ? 'Daily floor' : t === 'fun' ? 'Fun pot' : t === 'b2l' ? 'Back-to-lay' : 'Core';
const tierPill = t => t ? `<span class="pill tier-${esc(t)}">${tierName(t)}</span>` : '';
const sgn = (n, d = 2) => n == null ? '—' : (n > 0 ? '+' : '') + Number(n).toFixed(d);

const validClv = b => {
  if (!b || !['won','lost'].includes(b.status) || b.clv == null || !(Number(b.closing_fair) > 1)) return false;
  if (b.clv_status === 'excluded' || !b.fetched_london || !b.kickoff_london) return false;
  const entry = b.fetched_london.slice(0,16), ko = b.kickoff_london.slice(0,16), close = (b.closing_scan_london || '').slice(0,16);
  if (entry >= ko) return false;
  if (b.clv_status === 'closing') return !!b.closing_source;
  return !!close && close > entry && close < ko;
};
function clvStats(bets) {
  const settled = (bets || []).filter(b => b.status === 'won' || b.status === 'lost');
  const vals = settled.filter(validClv).map(b => Number(b.clv));
  const n = vals.length, m = n ? vals.reduce((a,b) => a+b,0)/n : null;
  const se = n > 1 ? Math.sqrt(vals.reduce((a,v) => a+(v-m)*(v-m),0)/(n-1)/n) : null;
  return {n:n, excluded:settled.length-n, avg:m == null ? null : 100*m, se:se == null ? null : 100*se,
    closing:settled.filter(b => validClv(b) && b.clv_status === 'closing').length};
}
function clvText(c) {
  const avg = c.n ? sgn(c.avg) + '%' + (c.se != null ? ' ± ' + c.se.toFixed(2) + '% SE' : '') : 'not available';
  return 'CLV ' + avg + ' · ' + c.n + ' included · ' + c.excluded + ' excluded';
}
function clvDetail(b) {
  if (!b || !['won','lost'].includes(b.status)) return '';
  if (!validClv(b)) return 'CLV excluded: no separate later pre-match price';
  const closing = b.clv_status === 'closing';
  const time = closing
    ? ' · retrieved ' + esc(b.closing_retrieved_london || '—') + ' London (exact closing capture time not published)'
    : ' · captured ' + esc(b.closing_scan_london) + ' London';
  return 'CLV ' + sgn(100*b.clv) + '% vs ' + (closing ? 'closing' : 'later pre-match') + ' fair ' + esc(b.closing_fair)
    + ' · ' + esc(b.closing_source || 'saved later pre-match Betfair Exchange price') + time;
}
function clvCard(w) {
  const bets = w.bets || [], all = clvStats(bets);
  const weeks = {};
  for (const b of bets) {
    if (!['won','lost'].includes(b.status) || !b.date) continue;
    const d = new Date(b.date.slice(0,10) + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay()+6)%7));
    const k = d.toISOString().slice(0,10);
    (weeks[k] ||= []).push(b);
  }
  const rows = Object.keys(weeks).sort().reverse().map(k => {
    const c = clvStats(weeks[k]);
    return '<tr><td>' + esc(k) + '</td><td>' + (c.n ? sgn(c.avg)+'%' : '—') + '</td><td>' +
      (c.se != null ? '±'+c.se.toFixed(2)+'%' : '—') + '</td><td>' + c.n + '</td><td>' + c.excluded + '</td></tr>';
  }).join('');
  return '<h3>Closing line value (all-time)</h3><div class="card"><p><b>' + esc(clvText(all)) + '</b></p>' +
    '<div class="muted">' + all.closing + ' final closing prices from football-data.co.uk; ' + (all.n-all.closing) +
    ' later pre-match scan prices, which are not final closing prices. Both use de-vigged Betfair Exchange odds. Bets without a separate later pre-match price are excluded from the average and standard error. ' +
    (all.n < 200 ? 'Under 200 bets: too early to tell.' : '') + '</div>' +
    (rows ? '<table><tr><th>Week from</th><th>Avg CLV</th><th>SE</th><th>Included</th><th>Excluded</th></tr>' + rows + '</table>' : '') + '</div>';
}
function currentClvTiers(ts, bets) {
  const out = Object.assign({}, ts);
  for (const k of ['core','learning','daily']) {
    if (!ts[k]) continue;
    const c = clvStats(bets.filter(b => (b.tier || 'core') === k));
    out[k] = Object.assign({}, ts[k], {avg_clv_pct:c.avg, clv_n:c.n, clv_excluded:c.excluded, clv_se_pct:c.se});
  }
  return out;
}
function tierTable(ts, title, w) {
  if (!ts) return '';
  const row = (k, s) => s ? `<tr><td><span class="pill tier-${k}">${tierName(k)}</span></td><td>${s.bets}</td><td>${s.won}-${s.lost}${s.open ? ` <span class="muted">(${s.open} open)</span>` : ''}</td>
    <td>${gbp(s.staked)}</td><td class="${sign(s.pnl)}">${gbp(s.pnl)}</td><td>${s.avg_clv_pct == null ? '—' : (s.avg_clv_pct > 0 ? '+' : '') + s.avg_clv_pct.toFixed(2) + '%'}${s.clv_excluded != null ? '<div class="muted">' + (s.clv_n || 0) + ' included · ' + s.clv_excluded + ' excluded</div>' : ''}</td></tr>` : '';
  const fp = w && w.fun_pot;
  const fun = fp ? `<tr><td><span class="pill tier-fun">Fun pot</span></td><td>${(fp.bets || []).length}</td><td>—</td><td>${gbp(fp.staked || 0)}</td><td class="${sign(fp.pnl || 0)}">${gbp(fp.pnl || 0)}</td><td>—</td></tr>` : '';
  return `<h3>${esc(title)}</h3><div class="card"><table><tr><th>Tier</th><th>Bets</th><th>W-L</th><th>Staked</th><th>P&amp;L</th><th>Avg CLV</th></tr>${row('core', ts.core)}${row('learning', ts.learning)}${row('daily', ts.daily)}${fun}</table>
  <div class="muted">From 16 Dec 2026: Core = EV ≥ 3% main / 5% lower leagues, ¼ Kelly 1–3.33% of B (£3–£10). Learning = EV +0.5% to the core bar, flat £3, max 10 a day. Daily floor = if no bet is logged by the last-chance scan of the day, one £3 bet on the closest-to-fair price (EV ≥ −2%, odds ≤ 4.0). Day cap £30 / 10 bets.${fp ? ` Fun pot = ${gbp(fp.amount)} (10% of B), accas / Lucky 15s only, max 1 unit a week${(fp.bets || []).length ? '' : ', no bets yet'}.` : ''} Tracked money; the desk never places bets.</div></div>`;
}
function b2lCard(t, byTier) {
  if (!t) return '';
  const tr = (label, x, cls) => x ? `<tr><td><span class="pill ${cls}">${label}</span></td><td>${x.bets}${x.missing_lay ? ` <span class="muted">(+${x.missing_lay} no lay price)</span>` : ''}</td><td class="${sign(x.total_hedged_pnl)}">${gbp(x.total_hedged_pnl)}</td>
    <td class="${sign(x.avg_hedged_pnl)}">${x.avg_hedged_pnl == null ? '—' : sgn(x.avg_hedged_pnl, 3)}</td><td class="${sign(x.unhedged_pnl_same_bets)}">${gbp(x.unhedged_pnl_same_bets)}</td></tr>` : '';
  const bt = byTier || {};
  return `<h3>Back-to-lay test (paper, no extra stake)</h3><div class="card"><table><tr><th>Tier</th><th>Hedged bets</th><th>Total hedged P&amp;L</th><th>Average</th><th>Actual P&amp;L (same bets)</th></tr>
    <tr><td><span class="pill tier-b2l">Back-to-lay (all)</span></td><td>${t.bets}${t.missing_lay ? ` <span class="muted">(+${t.missing_lay} no lay price)</span>` : ''}</td><td class="${sign(t.total_hedged_pnl)}">${gbp(t.total_hedged_pnl)}</td>
    <td class="${sign(t.avg_hedged_pnl)}">${t.avg_hedged_pnl == null ? '—' : sgn(t.avg_hedged_pnl, 3)}</td><td class="${sign(t.unhedged_pnl_same_bets)}">${gbp(t.unhedged_pnl_same_bets)}</td></tr>${tr('Core', bt.core, 'tier-core')}${tr('Learning', bt.learning, 'tier-learning')}${tr('Daily floor', bt.daily, 'tier-daily')}</table>
    <div class="muted">Each settled bet is also scored as if it had been laid at the last pre-kick-off Betfair lay price we hold (2% commission, equal-profit hedge). That price can be an hour or two before kick-off, and the hedge assumes the lay was matched. If no lay price exists the bet is left out, never guessed. Paper only.</div></div>`;
}
function bankrollCards(w) {
  const br = w.bankroll; if (!br) return '';
  const ss = w.stop_status, ph = w.phase1, fp = w.fun_pot;
  const switched = br.phase === 2;
  let h = `<h3>Bankroll and stake rules</h3><div class="card">
    <div class="kv four"><div><b>${gbp(switched ? br.base : br.monthly_budget)}</b><span>${switched ? 'bankroll B' : 'B from 10 Dec'}</span></div><div><b>${gbp(switched ? br.unit : 3)}</b><span>unit (1% of B)</span></div>
    <div><b>${gbp(br.monthly_budget)}</b><span>monthly budget</span></div><div><b>${esc(switched ? '£300 month' : 'phase 1')}</b><span>${esc(br.phase_label)}</span></div></div>
    <div class="muted" style="margin-top:6px">${switched ? `Switched ${esc(br.switched_london)} London. Month started ${esc(br.month_start_date)}.` : `Right now bets are still sized on the phase-1 £${br.base} base (unit £${br.unit.toFixed(2)}) until tonight's settle; from Thu 10 Dec 2026 B = £300, unit £3.`}</div>
    <ul class="rules">${(br.rules || []).map(r => `<li>${esc(r)}</li>`).join('')}</ul>${(br.rule_changes || []).length ? `<div class="muted" style="margin-top:6px">Rule changes: ${(br.rule_changes || []).map(x => esc(typeof x === 'string' ? x : x.change)).join(' · ')}</div>` : ''}</div>`;
  if (ss) {
    const bar = (label, v, lim) => `<div><b class="${sign(v)}">${gbp(v)}</b><span>${label} (limit ${gbp(lim)})</span></div>`;
    h += `<h3>Stop-rule status <span class="pill ${ss.blocked ? 'bad' : 'ok'}">${ss.blocked ? 'STOP' : 'clear'}</span></h3><div class="card">
      <div class="kv">${bar('today', ss.day_pnl, ss.day_limit)}${bar('this week', ss.week_pnl, ss.week_limit)}<div><b>${ss.month_drawdown_pct}%</b><span>month drawdown (limit ${ss.month_limit_pct}%)</span></div></div>
      ${ss.blocked ? ss.reasons.map(r => `<div class="note">${esc(r)}</div>`).join('') : '<div class="muted">All three rules clear (settled results only). Checked ' + esc(ss.as_of) + '.</div>'}</div>`;
  }
  if (ph) {
    const closed = ph.status === 'closed';
    h += `<h3>Phase 1 history (£100 practice)</h3><div class="card"><div class="kv"><div><b>${esc(ph.start_date)}${closed ? ' → ' + esc(ph.end_date) : ''}</b><span>${closed ? 'period' : 'started'}</span></div>
      <div><b>${closed ? gbp(ph.final_balance) : gbp(w.balance)}</b><span>${closed ? 'final balance' : 'balance so far'}</span></div><div><b class="${sign(closed ? ph.profit : w.balance - ph.start_balance)}">${gbp(closed ? ph.profit : w.balance - ph.start_balance)}</b><span>profit</span></div></div>
      <div class="muted">${closed ? `Closed ${esc(ph.closed_london)} London; ${ph.bets} bets${ph.open ? ', ' + ph.open + ' still open' : ''}.` : 'In progress: closes after tonight\'s settle (9 Dec).'} Started at ${gbp(ph.start_balance)}.</div></div>`;
  }
  if ((w.topups || []).length) {
    h += `<h3>Monthly budget top-ups</h3><div class="card"><table><tr><th>Date</th><th>Added</th><th>Before</th><th>After</th></tr>${w.topups.map(t => `<tr><td>${esc(t.date)}<div class="muted">${esc(t.type)}</div></td><td class="pos">${gbp(t.amount)}</td><td>${gbp(t.balance_before)}</td><td>${gbp(t.balance_after)}</td></tr>`).join('')}</table></div>`;
  }
  if (fp) {
    h += `<h3>Fun pot</h3><div class="card"><div class="kv"><div><b>${gbp(fp.balance)}</b><span>pot (10% of B)</span></div><div><b>${(fp.bets || []).length}</b><span>bets</span></div><div><b>1 unit</b><span>max per week</span></div></div>
      <div class="muted">${esc(fp.instruments)}. ${esc(fp.note || '')}</div></div>`;
  }
  return h;
}

function src(x) { return `<div class="muted">Source: ${esc(x.source || '—')} · fetched ${esc(x.fetched_london || '—')} London</div>`; }

function renderPlan(p) {
  const st = p.status === 'settled' ? 'ok' : p.status === 'pending' ? 'warn' : '';
  let h = `<h2>${esc(p.day)} ${esc(p.date)} <span class="pill ${st}">${esc(p.status)}</span></h2>
  <div class="card"><b>${esc(p.headline)}</b><div>${esc(p.summary)}</div><div class="muted">Updated ${esc(p.updated_london)} London</div></div>
  <div class="note">Re-check the live price before staking. If it's below the min odds, skip the bet.</div>`;
  h += '<h3>1 · Matched betting</h3>';
  h += p.matched_betting?.length ? p.matched_betting.map(m => `<div class="card"><b>${esc(m.offer)}</b> · ${esc(m.book)}
    <ol>${(m.steps||[]).map(s => `<li>${esc(s)}</li>`).join('')}</ol>
    ${m.est_profit != null ? `<div>Est. profit: <b>${gbp(m.est_profit)}</b></div>` : ''}${src(m)}</div>`).join('') : '<div class="card muted">None listed.</div>';
  h += '<h3>2 · Extra-place offers</h3>';
  h += p.extra_place?.length ? p.extra_place.map(e => `<div class="card"><b>${esc(e.time)} ${esc(e.race)}</b> · ${esc(e.book)} · ${esc(e.places)} places
    <div>${esc(e.note)}</div>${src(e)}</div>`).join('') : '<div class="card muted">None listed.</div>';
  h += '<h3>3 · Value picks</h3>';
  h += p.value_picks?.length ? p.value_picks.map(v => `<div class="card">
    <b>${esc(v.event)}</b> · ${esc(v.selection)} @ <b>${esc(v.odds)}</b> (${esc(v.book)})
    <div class="kv"><div><b>${esc(v.fair)}</b><span>fair</span></div><div><b>${pct(v.p_est)}</b><span>p est (model)</span></div><div><b class="${sign(v.ev)}">${pct(v.ev)}</b><span>EV</span></div>
    <div><b>${esc(v.stake)}</b><span>stake</span></div><div><b>${esc(v.min_odds)}</b><span>min odds</span></div><div><b>${esc(v.recheck_by)}</b><span>re-check by</span></div></div>
    ${src(v)}</div>`).join('') : '<div class="card muted">No value picks.</div>';
  if (p.paper_bets) {
    const pb = p.paper_bets;
    h += '<h3>4 · Paper bets (core, learning, daily floor)</h3>';
    h += pb.length ? pb.map(b => `<div class="card">${tierPill(b.tier)} <b>${esc(b.event)}</b> · ${esc(b.selection_label || b.selection)} @ <b>${esc(b.odds)}</b> (${esc(b.book)})
      <div class="kv"><div><b>${esc(b.fair)}</b><span>fair (Betfair, de-vig)</span></div><div><b class="${sign(b.ev)}">${b.ev_pct != null ? (b.ev_pct > 0 ? '+' : '') + Number(b.ev_pct).toFixed(2) + '%' : '—'}</b><span>EV (model)</span></div>
      <div><b>${gbp(b.stake)}</b><span>paper stake</span></div><div><b>${esc((b.kickoff_london || '').slice(11))}</b><span>kick-off</span></div>
      <div><b>${b.status === 'open' ? 'open' : esc(b.status) + (b.score && !isVoid(b) ? ' ' + esc(b.score) : '')}</b><span>status</span></div><div><b class="${isVoid(b) ? '' : sign(b.pnl)}">${b.status === 'open' ? '—' : isVoid(b) ? '£0.00' : gbp(b.pnl)}</b><span>P&amp;L</span></div></div>
      ${isVoid(b) && b.void_reason ? `<div class="muted">Void: ${esc(b.void_reason)}</div>` : ''}
      <div class="muted">Fetched ${esc(b.fetched_london || '—')} London${clvDetail(b) ? ' · ' + clvDetail(b) : ''}${b.result_source ? ` · result: ${esc(b.result_source)}` : ''}</div></div>`).join('')
      : '<div class="card muted">No paper bets: no candidate reached +0.5% EV against the de-vigged Betfair price.</div>';
  }
  if (p.settlement?.tiers) {
    h += tierTable(p.paper_bets ? currentClvTiers(p.settlement.tiers, p.paper_bets) : p.settlement.tiers, 'Day result by tier');
    if (p.paper_bets?.length) h += '<div class="muted">' + esc(clvText(clvStats(p.paper_bets))) + '. Excluded bets have no separate later pre-match price.</div>';
  }
  if (p.closest_candidates?.length) {
    h += '<h3>Closest candidates (best bookie price vs Betfair fair)</h3><div class="card"><table><tr><th>Kick-off</th><th>Event · selection</th><th>Odds</th><th>Fair</th><th>EV</th></tr>' +
      p.closest_candidates.map(c => c.best_ev_pct == null ? '' : `<tr><td>${esc((c.kickoff_london || '').slice(11))}</td><td>${esc(c.event)}<div class="muted">${esc(c.market)} · ${esc(c.selection)} (${esc(c.book)})</div></td><td>${esc(c.odds)}</td><td>${esc(c.fair)}</td>
      <td class="${c.best_ev_pct >= 1 ? 'pos' : ''}">${c.best_ev_pct > 0 ? '+' : ''}${Number(c.best_ev_pct).toFixed(2)}%<div class="muted">bar ${esc(c.core_bar_pct)}%</div></td></tr>`).join('') +
      '</table><div class="muted">Learning tier needs EV ≥ +0.5%; core needs ≥ 3% (main) / 5% (lower leagues). Model estimates.</div></div>';
  }
  if (p.scans?.length) {
    h += '<h3>Scans</h3><div class="card"><table>' + p.scans.map(s => `<tr><td>${esc(s.scan_london)}</td><td>${s.event_markets ?? '—'} markets</td><td>best EV ${s.best_ev_pct == null ? '—' : (s.best_ev_pct > 0 ? '+' : '') + Number(s.best_ev_pct).toFixed(2) + '%'}</td><td class="muted">${s.credits_spent ?? 0} credits</td></tr>`).join('') + '</table></div>';
  }
  if (p.checks?.length) {
    h += '<h3>Checks run</h3>' + p.checks.map(c => `<div class="card"><b>${esc(c.area)}</b>
      <div class="muted">${(c.events||[]).map(esc).join(' · ')}</div><div>${esc(c.result)}</div>${src(c)}</div>`).join('');
  }
  if (p.notes?.length) h += p.notes.map(n => `<div class="muted">• ${esc(n)}</div>`).join('');
  return h;
}

function chart(days, start) {
  const pts = [start, ...days.map(d => d.balance)];
  if (pts.length < 2) return '<div class="muted">Chart starts after the first settled day.</div>';
  const W = 320, H = 140, pad = 10, mn = Math.min(...pts) - 1, mx = Math.max(...pts) + 1;
  const xy = pts.map((v, i) => [pad + i * (W - 2 * pad) / (pts.length - 1), H - pad - (v - mn) * (H - 2 * pad) / (mx - mn)]);
  const y0 = H - pad - (start - mn) * (H - 2 * pad) / (mx - mn);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${y0}" y2="${y0}" stroke="#1f2b45" stroke-dasharray="4"/>
    <polyline fill="none" stroke="#22c55e" stroke-width="2" points="${xy.map(p => p.join(',')).join(' ')}"/></svg>`;
}

function renderWallet(w) {
  const topped = (w.topups || []).reduce((a, t) => a + t.amount, 0);
  const pnl = w.balance - w.start_balance - topped;
  const open = w.bets.filter(b => b.status === 'open');
  const voided = w.bets.filter(isVoid);            // void: not open, not settled, £0 P&L
  const settled = w.bets.filter(b => b.status !== 'open' && !isVoid(b));
  let h = `<h2>Main pot · £${w.bankroll ? w.bankroll.monthly_budget : 300} a month</h2><div class="note">${esc(w.note)}</div>
  <div class="card"><div class="muted">Balance</div><div class="big">${gbp(w.balance)}</div>
  <div class="${sign(pnl)}">${pnl >= 0 ? '+' : ''}${gbp(pnl)} profit since ${esc(w.start_date)} (started ${gbp(w.start_balance)}${topped ? `, plus ${gbp(topped)} budget top-up` : ''})</div>
  <div class="muted">Updated ${esc(w.updated_london)} London</div></div>
  <div class="card">${chart(w.days, w.start_balance)}</div>`;
  const row = b => `<tr><td>${esc(b.date)}<div>${tierPill(b.tier)}</div></td><td>${esc(b.event)}<div class="muted">${esc(b.selection_label || b.selection)} @ ${esc(b.odds)} (${esc(b.book)})</div><div class="muted">fair ${esc(b.fair ?? '—')} · EV ${b.ev_pct != null ? (b.ev_pct > 0 ? '+' : '') + Number(b.ev_pct).toFixed(2) + '%' : '—'}${b.phase === 1 ? ' · phase 1' : ''}</div>
    ${clvDetail(b) ? '<div class="muted">' + clvDetail(b) + '</div>' : ''}
    ${b.status !== 'open' && !isVoid(b) ? `<div class="muted">back-to-lay: ${b.hedge_pnl == null ? 'no lay price' : `<span class="${sign(b.hedge_pnl)}">${sgn(b.hedge_pnl, 3)}</span> @ lay ${esc(b.hedge_lay_odds)} (${esc(b.hedge_mins_before_ko)} min before KO)`}</div>` : ''}</td><td>${gbp(b.stake)}</td>
    <td>${b.status === 'open' ? '<span class="pill warn">open</span>' : isVoid(b) ? `<span class="pill">void</span><div>£0.00</div>` : `<span class="pill ${b.status === 'won' ? 'ok' : b.status === 'lost' ? 'bad' : ''}">${esc(b.status)}</span><div class="${sign(b.pnl)}">${gbp(b.pnl)}</div>`}</td></tr>`;
  h += '<h3>Open paper bets</h3>' + (open.length ? `<div class="card"><table>${open.map(row).join('')}</table></div>` : '<div class="card muted">None.</div>');
  h += '<h3>Settled</h3>' + (settled.length ? `<div class="card"><table>${settled.map(row).join('')}</table></div>` : '<div class="card muted">No settled paper bets yet.</div>');
  if (voided.length) h += '<h3>Void (not counted, £0 P&amp;L)</h3><div class="card"><table>' + voided.map(row).join('') + '</table>' +
    voided.filter(b => b.void_reason).map(b => `<div class="muted">${esc(b.id)}: ${esc(b.void_reason)}</div>`).join('') + '</div>';
  const tiers = w.tiers || (() => { const o = {}; for (const k of ['core', 'learning']) { const tb = w.bets.filter(b => (b.tier || 'core') === k && !isVoid(b)); const st = tb.filter(b => b.status === 'won' || b.status === 'lost');
      const stk = st.reduce((a, b) => a + b.stake, 0), pnl = st.reduce((a, b) => a + (b.pnl || 0), 0); const cl = tb.filter(validClv).map(b => b.clv);
      o[k] = {bets: tb.length, settled: st.length, open: tb.filter(b => b.status === 'open').length, won: st.filter(b => b.status === 'won').length, lost: st.filter(b => b.status === 'lost').length,
        staked: stk, pnl, roi_pct: stk ? 100 * pnl / stk : 0, avg_clv_pct: cl.length ? 100 * cl.reduce((a, b) => a + b, 0) / cl.length : null, clv_n: cl.length}; } return o; })();
  h += bankrollCards(w);
  h += clvCard(w);
  h += tierTable(currentClvTiers(tiers, w.bets || []), 'By tier (all-time)', w);
  h += b2lCard((w.tiers || {}).back_to_lay, (w.tiers || {}).back_to_lay_by_tier);
  h += '<h3>Daily P&amp;L</h3>' + (w.days.length ? `<div class="card"><table><tr><th>Date</th><th>Bets</th><th>P&amp;L</th><th>Core</th><th>Learning</th><th>Daily</th><th>Balance</th></tr>${w.days.map(d => `<tr><td>${esc(d.date)}</td><td>${d.bets}</td><td class="${sign(d.pnl)}">${gbp(d.pnl)}</td><td>${d.core ? `${d.core.bets} · <span class="${sign(d.core.pnl)}">${gbp(d.core.pnl)}</span>` : '—'}</td><td>${d.learning ? `${d.learning.bets} · <span class="${sign(d.learning.pnl)}">${gbp(d.learning.pnl)}</span>` : '—'}</td><td>${d.daily && d.daily.bets ? `${d.daily.bets} · <span class="${sign(d.daily.pnl)}">${gbp(d.daily.pnl)}</span>` : '—'}</td><td>${gbp(d.balance)}</td></tr>`).join('')}</table></div>` : '<div class="card muted">No settled days yet.</div>');
  return h;
}

async function showDay(date) {
  try { $('#today').innerHTML = renderPlan(await getJSON(`data/plan-${date}.json`)); }
  catch (e) { $('#today').innerHTML = `<div class="card">Couldn't load plan for ${esc(date)}. ${navigator.onLine ? '' : 'You are offline.'}</div>`; }
  document.querySelector('nav button[data-tab="today"]').click();
}

async function init() {
  $('#ver').textContent = 'v' + VERSION;
  try {
    const idx = await getJSON('data/index.json');
    await showDay(idx.latest);
    if (location.hash && location.hash !== '#today') { const b = document.querySelector(`nav button[data-tab="${location.hash.slice(1)}"]`); if (b) b.click(); }
    $('#history').innerHTML = '<h2>History</h2>' + idx.days.map(d => `<div class="card" style="cursor:pointer" data-date="${esc(d.date)}">
      <b>${esc(d.date)}</b> <span class="pill ${d.status === 'settled' ? 'ok' : 'warn'}">${esc(d.status)}</span>
      <div>${esc(d.headline)}</div><div class="muted">${d.bets} paper bets${d.core_bets != null ? ` (${d.core_bets} core, ${d.learning_bets} learning${d.daily_bets ? `, ${d.daily_bets} daily` : ''})` : ''} · P&amp;L <span class="${sign(d.pnl)}">${gbp(d.pnl)}</span></div></div>`).join('');
    document.querySelectorAll('#history [data-date]').forEach(c => c.onclick = () => showDay(c.dataset.date));
  } catch (e) { $('#today').innerHTML = '<div class="card">Couldn\'t load data.</div>'; }
  try { $('#wallet').innerHTML = renderWallet(await getJSON('data/wallet.json')); }
  catch (e) { $('#wallet').innerHTML = '<div class="card">Couldn\'t load wallet.</div>'; }
}
init();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
let deferred;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#installBtn').hidden = false; });
$('#installBtn').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBtn').hidden = true; };
