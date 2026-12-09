// Progress measurement: yes/no vocabulary size test and monthly reading check.
import { all, put, uid } from './db.js';
import { loadCourses } from './learn.js';
import { $, $$, esc, setTitle, fmtDate, fmtClock } from './ui.js';

// made-up words (checked against EJDict and WordNet) used to correct for guessing
const PSEUDO = ['stribble', 'cardulent', 'morphalize', 'plenticate', 'dravish', 'spondulate', 'trenchive', 'quellitude', 'frabble', 'obstrental', 'vexulate', 'grummel', 'blandure', 'corvidate', 'deflunct', 'enfrable', 'frostrate', 'glemmer', 'hastrinous', 'implunder', 'jorbish', 'mallotude', 'nerfidate', 'oblastic', 'plorient', 'quintular', 'rastible', 'unflarish', 'vandulous', 'wistrel', 'abrolate', 'benderous', 'callimate', 'dispunctive', 'expervate', 'gradulent', 'hesperate', 'inclarive', 'jentilate', 'kerbitude', 'lorphant', 'mendacate', 'nobulous', 'pervatile'];
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
async function bands() {
  const cs = await loadCourses(); const c = (id) => cs.find((x) => x.id === id)?.words.map((w) => w[0]) || [];
  const ngsl = c('ngsl');
  return [
    { id: 'b1', name: '基礎 1〜1000位', words: ngsl.slice(0, 1000) },
    { id: 'b2', name: '基礎 1001〜2000位', words: ngsl.slice(1000, 2000) },
    { id: 'b3', name: '基礎 2001位〜', words: ngsl.slice(2000) },
    { id: 'aw', name: '学術語（NAWL）', words: c('nawl') },
    { id: 'tw', name: 'TOEIC・ビジネス', words: [...c('tsl'), ...c('bsl')] },
    { id: 'ad', name: '上級（英検1級・難関大）', words: c('adv') },
  ];
}
export const lastTests = async () => (await all('notes')).filter((n) => n.type === 'vtest').sort((a, b) => a.at - b.at);

export async function renderMeasure(view) {
  setTitle('実力測定', '<a class="btn sm ghost topb" href="#learn">‹ 学ぶ</a>');
  const tests = await lastTests();
  const mon = (await all('sessions')).filter((x) => x.monthly).sort((a, b) => b.end - a.end);
  const last = mon[0]; const dueMon = !last || Date.now() - last.end > 28 * 86400000;
  view.innerHTML = `<section class="pad"><h2>語彙サイズ測定（約5分）</h2>
    <p class="muted small">各レベルから10語ずつと、実在しない語が混ざって出ます。「知っている（意味が言える）」か「知らない」かを直感で答えます。実在しない語に「知っている」と答えた割合で、当て推量を差し引いて推定します（Yes/No形式の語彙テストの一般的な補正）。月1回が目安です。</p>
    <button class="btn wide" id="vt">測定を始める</button>
    ${tests.length ? `<table class="tbl" style="margin-top:12px"><thead><tr><th>日付</th>${tests.at(-1).bands.map((b) => `<th class="num">${esc(b.name.replace(/（.*/, ''))}</th>`).join('')}<th class="num">誤反応</th></tr></thead><tbody>${tests.slice(-6).reverse().map((t) => `<tr><td>${fmtDate(t.at)}</td>${t.bands.map((b) => `<td class="num">${b.pct}%</td>`).join('')}<td class="num">${t.fa}/${t.nPseudo}</td></tr>`).join('')}</tbody></table>` : ''}
  </section>
  <section class="pad"><h2>月1回の読解測定</h2>
    ${dueMon ? `<div class="note warn" style="margin:0 0 10px">${last ? `前回（${fmtDate(last.end)}）から4週間以上たっています。` : 'まだ測定していません。'}</div>` : ''}
    <ol class="small"><li>毎回同じ条件の抄録を選ぶ：ランダム化比較試験、250〜350語、構造化抄録（Background/Methods/Results/Conclusions）。PMIDで取り込むと条件をそろえやすいです。</li>
    <li>「読む」で取り込み、上の「開始」を押してから辞書を使わずに1回通して読む。</li>
    <li>「読了」で「月末測定として記録する」にチェックし、「要点を書いて答え合わせ」で4項目を書く。</li></ol>
    <p class="muted small">語/分・理解度・要点の一致が記録され、進捗レポートにも載ります。</p>
    ${mon.length ? `<table class="tbl"><thead><tr><th>日付</th><th>読み物</th><th class="num">語/分</th><th class="num">理解度</th><th>要点</th></tr></thead><tbody>${mon.slice(0, 12).map((x) => `<tr><td>${fmtDate(x.end)}</td><td>${esc(x.title.slice(0, 30))}</td><td class="num">${x.wpm ?? '–'}</td><td class="num">${x.comp}%</td><td>${x.gist ? ['違った', '一部', '合っていた'][x.gist.score] ?? '–' : '–'}</td></tr>`).join('')}</tbody></table>` : ''}
  </section>`;
  $('#vt').onclick = () => runVocabTest(view);
}

async function runVocabTest(view) {
  const bs = await bands();
  const items = shuffle([...bs.flatMap((b) => shuffle(b.words).slice(0, 10).map((w) => ({ w, b: b.id }))), ...shuffle(PSEUDO).slice(0, 15).map((w) => ({ w, b: 'x' }))]);
  let k = 0; const ans = [];
  view.innerHTML = '<div id="vtb"></div>';
  const box = $('#vtb');
  const step = async () => {
    if (!box.isConnected) return;
    if (k >= items.length) return finish();
    box.innerHTML = `<div class="card sortc"><div class="ctag">${k + 1} / ${items.length}</div><p class="cen">${esc(items[k].w)}</p></div>
      <div class="ctrl"><div class="grid2" style="margin-top:0"><button class="btn r1" data-y="0">知らない</button><button class="btn r3" data-y="1">知っている</button></div>
      ${k ? '<button class="link" id="vback" style="margin-top:10px">ひとつ戻る</button>' : ''}</div>`;
    $('.ctrl', box).onclick = (e) => {
      if (e.target.id === 'vback') { k--; ans.pop(); step(); return; }
      const b = e.target.closest('[data-y]'); if (!b) return;
      ans.push(+b.dataset.y); k++; step();
    };
  };
  const finish = async () => {
    const ps = items.map((it, i) => ({ ...it, y: ans[i] })).filter((x) => x.b === 'x');
    const fa = ps.filter((x) => x.y).length; const f = fa / ps.length;
    const res = bs.map((b) => {
      const xs = items.map((it, i) => ({ ...it, y: ans[i] })).filter((x) => x.b === b.id);
      const h = xs.filter((x) => x.y).length / xs.length;
      const adj = f >= 1 ? 0 : Math.max(0, (h - f) / (1 - f));
      return { id: b.id, name: b.name, size: b.words.length, pct: Math.round(adj * 100), est: Math.round(adj * b.words.length) };
    });
    const t = { id: uid(), type: 'vtest', at: Date.now(), bands: res, fa, nPseudo: ps.length };
    await put('notes', t);
    box.innerHTML = `<section class="pad"><h2>結果</h2>
      <table class="tbl"><thead><tr><th>レベル</th><th class="num">推定の既知率</th><th class="num">推定語数</th></tr></thead><tbody>${res.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${r.pct}%</td><td class="num">${r.est} / ${r.size}</td></tr>`).join('')}</tbody></table>
      <p class="small">実在しない語に「知っている」と答えた数：${fa} / ${ps.length}${fa >= 4 ? '（多めです。迷ったら「知らない」を選ぶと推定が正確になります）' : ''}</p>
      <p class="muted small">1レベル10語の抜き取りなので、1回の結果は±15%前後ぶれます（10語の正誤を二項分布とみたときの標準誤差。既知率50%で約16%）。同じ方法で月1回続けて、傾向を見てください。既知率が80%未満のレベルが、単語コースで優先して仕分けるところです。</p>
      <a class="btn" href="#measure">戻る</a></section>`;
  };
  step();
}
