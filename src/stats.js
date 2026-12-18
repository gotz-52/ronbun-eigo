import { all, getMeta, settings } from './db.js';
import { tagOf } from './review.js';
import { loadCourses } from './learn.js';
import { GRAMMAR } from './grammar.js';
import { CATS } from './importers.js';
import { startOfDay, dayKey } from './srs.js';
import { $, esc, setTitle, fmtMin, fmtDate, fmtClock, toast } from './ui.js';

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
  const comp = ss.filter((x) => x.comp != null).slice(-30).map((x) => ({ v: x.comp, l: fmtDate(x.end), m: x.monthly }));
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
  reportBox(view);
}

// ---------- progress report (text to paste into a chat with Claude) ----------
const cardText = (c) => (c.kind === 'cloze' ? `${c.answer}（${c.sent.slice(0, 80)}）` : c.kind === 'sent' ? c.sent.slice(0, 90) : c.kind === 'mcq' ? `${c.q}［正解 ${c.choices[c.ans]}］` : c.kind === 'ja2en' ? `${c.ja} → ${c.en}` : `${c.en}（${c.ja}）`);
export async function buildReport(days, memo = '') {
  const [{ sessions, revs, days: dmap }, words, cards, docs, s] = await Promise.all([activity(), all('words'), all('cards'), all('docs'), settings()]);
  const DAY = 86400000; const t1 = Date.now(); const t0 = startOfDay() - (days - 1) * DAY;
  const cmap = new Map(cards.map((c) => [c.id, c])); const dmap2 = new Map(docs.map((d) => [d.id, d]));
  const inP = (t) => t >= t0 && t <= t1;
  const ssAll = sessions.filter((x) => inP(x.end)).sort((a, b) => a.end - b.end);
  const ss = ssAll.filter((x) => x.kind !== 'listen'); const ls = ssAll.filter((x) => x.kind === 'listen');
  const rv = revs.filter((r) => inP(r.at));
  const readMs = ss.reduce((n, x) => n + (x.ms || 0), 0); const revMs = rv.reduce((n, r) => n + Math.min(r.ms || 0, 120000), 0);
  let studied = 0; for (let i = 0; i < days; i++) if (dmap.has(dayKey(t0 + i * DAY + 3600000))) studied++;
  const pc = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');
  const L = [];
  L.push(`# 英語学習レポート（${dayKey(t0)}〜${dayKey(t1)}、${days}日間）`, '');
  const lisMs = ls.reduce((n, x) => n + (x.ms || 0), 0);
  L.push('## 量', `- 学習時間 ${fmtMin(readMs + revMs + lisMs)}（読む ${fmtMin(readMs)}・聞く ${fmtMin(lisMs)}・復習 ${fmtMin(revMs)}）、学習した日 ${studied}/${days}日、連続 ${streak(dmap)}日`);
  const ok = rv.filter((r) => r.rating >= 3).length;
  L.push(`- 復習 ${rv.length}回（「正解」「簡単」${pc(ok, rv.length)}、新規 ${rv.filter((r) => r.wasNew).length}枚）`);
  const byTag = {}; for (const r of rv) { const c = cmap.get(r.cardId); const k = c ? tagOf(c) : '削除済み'; byTag[k] = byTag[k] || [0, 0]; byTag[k][0]++; if (r.rating >= 3) byTag[k][1]++; }
  if (rv.length) L.push(`- 種類別：${Object.entries(byTag).sort((a, b) => b[1][0] - a[1][0]).map(([k, [n, o]]) => `${k} ${n}回(${pc(o, n)})`).join('、')}`);
  const due = cards.filter((c) => c.dueTs <= t1 && c.fsrs.state !== 0).length;
  L.push(`- 期日切れ・今日期日の復習 ${due}枚、未出題の新規 ${cards.filter((c) => c.fsrs.state === 0).length}枚`, '');
  L.push('## 読む');
  if (!ss.length) L.push('- 期間中の読了記録なし');
  for (const x of ss) {
    const d = dmap2.get(x.docId); const cat = CATS[d?.cat || 'paper'] || '';
    L.push(`- ${dayKey(x.end)}｜${cat}｜${x.title.slice(0, 50)}｜${x.words}語・${fmtClock(x.ms)}${x.wpm ? `・${x.wpm}語/分` : ''}｜理解度(自己) ${x.comp}%｜カバー率 ${x.coverage != null ? Math.round(x.coverage * 100) + '%' : '–'}｜保存 ${x.unknown}語${x.gist ? `｜要点 ${['違った', '一部', '合っていた'][x.gist.score] ?? '未判定'}` : ''}${x.monthly ? '｜月末測定' : ''}`);
  }
  const before = sessions.filter((x) => x.end < t0 && x.wpm).slice(-5); const during = ss.filter((x) => x.wpm);
  const avg = (a) => Math.round(a.reduce((n, x) => n + x.wpm, 0) / a.length);
  if (during.length) L.push(`- 語/分の平均：期間前（直近5回）${before.length ? avg(before) : '–'} → 期間中 ${avg(during)}`);
  if (ls.length) L.push(`- 聞いたもの：${[...new Set(ls.map((x) => x.title.replace(/^🎧 /, '').slice(0, 40)))].slice(0, 8).join('、')}`);
  const notes = await all('notes');
  const wr = notes.filter((n) => n.type === 'writing' && inP(n.createdAt));
  if (wr.length) { L.push(`- 英作文 ${wr.length}本（添削済み ${wr.filter((n) => n.corrected).length}本、直された文 ${wr.reduce((n, x) => n + (x.fixes || 0), 0)}）`); for (const w of wr.filter((n) => n.corrected).slice(-2)) L.push(`  - 例：${w.text.slice(0, 100)} → ${w.corrected.slice(0, 100)}`); }
  const os = notes.filter((n) => n.type === 'oneshot' && inP(n.at));
  const osT = os.filter((n) => n.src === 'tts'), osP = os.filter((n) => n.src === 'pod');
  const oa = (a, k) => Math.round(a.reduce((x, n) => x + n[k], 0) / a.length);
  if (osT.length) L.push(`- 1回聞きテスト ${osT.length}回（読み上げ・${[...new Set(osT.map((n) => n.rate + '倍'))].join('/')}）：1回目で分かった ${oa(osT, 'first')}% → 聞き直し後 ${oa(osT, 'after')}%（差 ${oa(osT, 'after') - oa(osT, 'first')}ポイント）${osT.flatMap((n) => n.missed || []).length ? `、聞き取れなかった語の例：${[...new Set(osT.flatMap((n) => n.missed || []))].slice(0, 12).join(', ')}` : ''}`);
  if (osP.length) L.push(`- ポッドキャストの1回聞き ${osP.reduce((x, n) => x + n.n, 0)}区間（30秒ごと）：1回目で分かった ${oa(osP, 'first')}%`);
  const vt = notes.filter((n) => n.type === 'vtest').sort((a, b) => a.at - b.at);
  if (vt.length) { const a = vt.at(-1), b0 = vt.at(-2); L.push(`- 語彙サイズ測定（${dayKey(a.at)}）：${a.bands.map((x, i) => `${x.name} 意味${x.pct}%${x.use != null ? `・使える${x.use}%` : ''}${b0 ? `(前回${b0.bands[i]?.pct ?? '–'}%)` : ''}`).join('、')}、誤反応 ${a.fa}/${a.nPseudo}${a.overclaim != null ? `、知っているつもりで違った ${a.overclaim}語` : ''}`); }
  L.push('');
  const cnt = (f) => words.filter(f).length; const lc = (c) => cnt((w) => w.status === 'learning' && w.cls === c);
  L.push('## 語彙', `- 学習中 ${cnt((w) => w.status === 'learning')}語（A医学 ${lc('A')}・B学術 ${lc('B')}・C構文 ${lc('C')}・D一般 ${lc('D')}）、既知 ${cnt((w) => w.status === 'known')}語`);
  const newW = words.filter((w) => w.status === 'learning' && inP(w.addedAt || 0));
  L.push(`- 期間中に保存・追加した語 ${newW.length}語${newW.length ? `（例：${newW.slice(-12).map((w) => w.w).join(', ')}）` : ''}`);
  try {
    const courses = await loadCourses(); const wm = new Map(words.map((w) => [w.key, w])); const best = await getMeta('courseBest', {});
    for (const c of courses) {
      const k = c.words.filter((w) => wm.get(w[0])?.status === 'known').length, l = c.words.filter((w) => wm.get(w[0])?.status === 'learning').length;
      if (k + l || best[c.id] != null) L.push(`- 単語コース ${c.name}：既知 ${k}・学習中 ${l}・未仕分け ${c.words.length - k - l}${best[c.id] != null ? `・4択最高 ${best[c.id]}%` : ''}`);
    }
  } catch { /* offline */ }
  L.push('');
  L.push('## 苦手');
  const lapse = {}; for (const r of rv) if (r.rating === 1) lapse[r.cardId] = (lapse[r.cardId] || 0) + 1;
  const top = Object.entries(lapse).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, n]) => [cmap.get(id), n]).filter(([c]) => c);
  L.push(top.length ? '- 「もう一度」が多かったカード：' : '- 「もう一度」を押したカードなし');
  for (const [c, n] of top) L.push(`  - [${tagOf(c)}] ${cardText(c)} ×${n}`);
  const gs = await getMeta('gramStat', {});
  const g = GRAMMAR.filter((u) => gs[u.id]?.n).map((u) => [u.title, Math.round((gs[u.id].ok / gs[u.id].n) * 100), gs[u.id].n]).sort((a, b) => a[1] - b[1]);
  L.push(g.length ? `- 文法の正答率（低い順）：${g.slice(0, 6).map(([t, a, n]) => `${t} ${a}%(${n}問)`).join('、')}${g.length > 6 ? ` ほか${g.length - 6}単元` : ''}` : '- 文法：未挑戦');
  const ds = await getMeta('dictStat', { n: 0, sum: 0 });
  if (ds.n) L.push(`- ディクテーション：累計 ${ds.n}文・平均 ${Math.round(ds.sum / ds.n)}%`);
  L.push('', '## 設定', `- 1日の新規上限 ${s.newPerDay}枚、目標保持率 ${Math.round(s.retention * 100)}%`);
  if (memo.trim()) L.push('', '## 本人メモ', memo.trim());
  L.push('', '上のレポートをもとに、弱点の見立て、来週の学習メニュー（1日15〜30分）、設定の見直しを提案してください。');
  return L.join('\n');
}
function reportBox(view) {
  const sec = document.createElement('section'); sec.className = 'pad';
  sec.innerHTML = `<h2>進捗レポート</h2><p class="muted small">記録をまとめた文章を作ります。コピーしてClaudeとのチャットに貼ると、次にやることの提案を受けられます。データはこの操作では送信されません。</p>
    <div class="row wrap"><label class="fld" style="flex:1">期間<select id="rpd"><option value="7">直近7日</option><option value="14">直近14日</option><option value="30">直近30日</option></select></label></div>
    <label class="fld">メモ（任意：困ったこと・今週の予定など）<textarea id="rpm" rows="2" placeholder="例：当直が2回ある。論文の方法の部分が読みにくい"></textarea></label>
    <div class="row wrap" style="margin-top:8px"><button class="btn" id="rpc">レポートをコピー</button>${navigator.share ? '<button class="btn ghost" id="rps">共有…</button>' : ''}<button class="btn ghost" id="rpv">中身を見る</button></div>
    <pre id="rpt" class="rpt" hidden></pre>`;
  view.prepend(sec);
  const make = () => buildReport(+$('#rpd').value, $('#rpm').value);
  $('#rpc').onclick = async () => {
    const t = await make(); $('#rpt').textContent = t;
    try { await navigator.clipboard.writeText(t); toast('コピーしました。Claudeのチャットに貼り付けてください', 3500); }
    catch { $('#rpt').hidden = false; const r = document.createRange(); r.selectNodeContents($('#rpt')); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); toast('自動でコピーできませんでした。表示した文章を選択してコピーしてください', 4000); }
  };
  if ($('#rps')) $('#rps').onclick = async () => { try { await navigator.share({ title: '英語学習レポート', text: await make() }); } catch { /* cancelled */ } };
  $('#rpv').onclick = async () => { const p = $('#rpt'); if (!p.hidden) { p.hidden = true; return; } p.textContent = await make(); p.hidden = false; };
}
