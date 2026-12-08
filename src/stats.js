import { all } from './db.js';
import { startOfDay, dayKey } from './srs.js';
import { $, esc, setTitle, fmtMin, fmtDate, fmtClock } from './ui.js';

export async function activity() {
  const sessions = await all('sessions'); const revs = await all('revlog');
  const days = new Map();
  const add = (t, ms) => { const k = dayKey(t); days.set(k, (days.get(k) || 0) + ms); };
  sessions.forEach((x) => add(x.end, x.ms || 0)); revs.forEach((r) => add(r.at, Math.min(r.ms || 0, 120000)));
  return { sessions, revs, days };
}
// streak allowing up to 2 rest days in any 7-day window
export function streak(days) {
  const DAY = 86400000; let t = startOfDay() + 12 * 3600000; let count = 0; const misses = [];
  if (!days.has(dayKey(t))) t -= DAY; // today not yet done doesn't break
  for (let i = 0; i < 3650; i++, t -= DAY) {
    if (days.has(dayKey(t))) { count++; continue; }
    misses.push(i);
    if (misses.filter((m) => m > i - 7).length > 2) break;
    if (count === 0 && i > 7) break;
  }
  return count;
}
function line(pts, { w = 340, h = 140, fmt = (v) => v, color = 'var(--acc)' } = {}) {
  if (pts.length < 2) return '<p class="muted">記録が2回以上たまると表示されます</p>';
  const vs = pts.map((p) => p.v); const mn = Math.min(...vs) * 0.9, mx = Math.max(...vs) * 1.05 || 1;
  const x = (i) => 30 + (i * (w - 44)) / (pts.length - 1); const y = (v) => h - 22 - ((v - mn) / (mx - mn || 1)) * (h - 36);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  return `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img">
    <line x1="30" x2="${w - 14}" y1="${h - 22}" y2="${h - 22}" class="ax"/>
    <text x="26" y="${y(mx) + 4}" class="tk" text-anchor="end">${fmt(Math.round(mx))}</text><text x="26" y="${h - 22}" class="tk" text-anchor="end">${fmt(Math.round(mn))}</text>
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round"/>
    ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="${p.m ? 4.5 : 2.6}" fill="${p.m ? 'var(--warm)' : color}"/>`).join('')}
    <text x="30" y="${h - 6}" class="tk">${esc(pts[0].l)}</text><text x="${w - 14}" y="${h - 6}" class="tk" text-anchor="end">${esc(last.l)}</text>
    <text x="${x(pts.length - 1) - 6}" y="${y(last.v) - 8}" class="val" text-anchor="end">${fmt(last.v)}</text></svg>`;
}
function bars(vals, { w = 340, h = 110 } = {}) {
  const mx = Math.max(1, ...vals.map((v) => v.v)); const bw = (w - 20) / vals.length;
  return `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img">${vals.map((v, i) => `<rect x="${10 + i * bw + 1}" y="${h - 20 - (v.v / mx) * (h - 34)}" width="${bw - 2}" height="${(v.v / mx) * (h - 34)}" rx="1.5" fill="${v.v ? 'var(--acc)' : 'var(--line)'}"/>`).join('')}
    <text x="10" y="${h - 5}" class="tk">${esc(vals[0].l)}</text><text x="${w - 10}" y="${h - 5}" class="tk" text-anchor="end">今日</text><text x="${w - 10}" y="12" class="tk" text-anchor="end">最大${mx}</text></svg>`;
}

export async function renderStats(view) {
  setTitle('記録');
  const { sessions, revs, days } = await activity();
  const words = await all('words');
  const ss = sessions.sort((a, b) => a.end - b.end);
  const today = startOfDay();
  const todayMs = days.get(dayKey()) || 0;
  const wk = [...Array(7)].reduce((n, _, i) => n + (days.get(dayKey(today - i * 86400000 + 3600000)) || 0), 0);
  const wpm = ss.filter((x) => x.wpm).slice(-30).map((x) => ({ v: x.wpm, l: fmtDate(x.end), m: x.monthly }));
  const cov = ss.filter((x) => x.coverage != null).slice(-30).map((x) => ({ v: Math.round(x.coverage * 100), l: fmtDate(x.end), m: x.monthly }));
  const comp = ss.slice(-30).map((x) => ({ v: x.comp, l: fmtDate(x.end), m: x.monthly }));
  const daily = [...Array(30)].map((_, i) => { const t0 = today - (29 - i) * 86400000; return { v: revs.filter((r) => r.at >= t0 && r.at < t0 + 86400000).length, l: fmtDate(t0 + 3600000) }; });
  const cnt = (f) => words.filter(f).length;
  const monthly = ss.filter((x) => x.monthly).reverse();
  view.innerHTML = `
  <section class="pad kpis">
    <div><b>${streak(days)}</b><span>日連続（週2日まで休み可）</span></div>
    <div><b>${fmtMin(todayMs)}</b><span>今日の学習</span></div>
    <div><b>${fmtMin(wk)}</b><span>直近7日</span></div>
    <div><b>${cnt((w) => w.status === 'learning')}</b><span>学習中の語（A ${cnt((w) => w.status === 'learning' && w.cls === 'A')}・B ${cnt((w) => w.status === 'learning' && w.cls === 'B')}・C ${cnt((w) => w.status === 'learning' && w.cls === 'C')}・D ${cnt((w) => w.status === 'learning' && w.cls === 'D')}）</span></div>
    <div><b>${cnt((w) => w.status === 'known')}</b><span>既知語</span></div>
  </section>
  <section class="pad"><h2>読む速さ（1分あたり語数）</h2>${line(wpm)}<p class="muted small">大きい点は月末測定。自分の過去の値と比べてください。</p></section>
  <section class="pad"><h2>既知語カバー率（%）</h2>${line(cov, { color: 'var(--ok)' })}<p class="muted small">読む前の時点で知っている語の割合。読解の目安は95〜98%とする研究があります。</p></section>
  <section class="pad"><h2>理解度（自己評価 %）</h2>${line(comp, { color: 'var(--warm)' })}</section>
  <section class="pad"><h2>復習枚数（30日）</h2>${bars(daily)}</section>
  <section class="pad"><h2>月末測定</h2>${monthly.length ? `<table class="tbl"><thead><tr><th>日付</th><th>論文</th><th>語/分</th><th>理解度</th><th>保存語</th></tr></thead><tbody>${monthly.map((x) => `<tr><td>${fmtDate(x.end)}</td><td>${esc(x.title.slice(0, 40))}</td><td class="num">${x.wpm ?? '–'}</td><td class="num">${x.comp}%</td><td class="num">${x.unknown}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">読了時に「月末測定として記録する」を選ぶとここに並びます。毎月、同じ形式の抄録で測ると比較できます。</p>'}</section>
  <section class="pad"><h2>読書の履歴</h2>${ss.length ? `<ul class="list">${ss.slice().reverse().slice(0, 30).map((x) => `<li><div class="grow"><div>${esc(x.title.slice(0, 70))}</div><div class="muted small">${fmtDate(x.end)} · ${fmtClock(x.ms)} · ${x.words}語${x.wpm ? ` · ${x.wpm}語/分` : ''} · 理解度${x.comp}% · 保存${x.unknown}語</div>
    <div class="secbar">${Object.entries(x.secMs || {}).map(([k, v]) => `<span style="flex:${v}" title="${esc(k)}">${esc(k)} ${fmtClock(v)}</span>`).join('')}</div></div></li>`).join('')}</ul>` : '<p class="muted">まだ記録がありません</p>'}</section>`;
}
