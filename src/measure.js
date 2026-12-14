// Progress measurement: yes/no vocabulary size test and monthly reading check.
import { all, put, uid, settings } from './db.js';
import { addCard } from './srs.js';
import { wordMap, saveWord, markKnown } from './words.js';
import { loadCourses } from './learn.js';
import { $, $$, esc, setTitle, fmtDate, fmtClock, speak, toast } from './ui.js';

// made-up words (checked against EJDict and WordNet) used to correct for guessing
const PSEUDO = ['stribble', 'cardulent', 'morphalize', 'plenticate', 'dravish', 'spondulate', 'trenchive', 'quellitude', 'frabble', 'obstrental', 'vexulate', 'grummel', 'blandure', 'corvidate', 'deflunct', 'enfrable', 'frostrate', 'glemmer', 'hastrinous', 'implunder', 'jorbish', 'mallotude', 'nerfidate', 'oblastic', 'plorient', 'quintular', 'rastible', 'unflarish', 'vandulous', 'wistrel', 'abrolate', 'benderous', 'callimate', 'dispunctive', 'expervate', 'gradulent', 'hesperate', 'inclarive', 'jentilate', 'kerbitude', 'lorphant', 'mendacate', 'nobulous', 'pervatile'];
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
async function bands() {
  const cs = await loadCourses(); const c = (id) => cs.find((x) => x.id === id)?.words || [];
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
    <p class="muted small">各レベルから10語ずつと、実在しない語が混ざって出ます。「知らない／見たことはある／なんとなく分かる／意味を知っている／使い方も分かる」の5段階で答え、「なんとなく」以上を選んだ語は意味を見て合っていたかを確かめます。実在しない語への反応で当て推量を補正します。終わったら、知っていた語を既知に、知らなかった語を復習に仕分けられます。月1回が目安です。</p>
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

const LV = [['知らない', 'r1'], ['見たことはある', 'r2'], ['なんとなく分かる', 'ghost'], ['意味を知っている', 'r3'], ['使い方も分かる', 'r4']];
async function runVocabTest(view) {
  const bs = await bands(); const s = await settings();
  const items = shuffle([...bs.flatMap((b) => shuffle(b.words).slice(0, 10).map(([w, m, ipa]) => ({ w, m, ipa, b: b.id }))), ...shuffle(PSEUDO).slice(0, 15).map((w) => ({ w, b: 'x' }))]);
  let k = 0; const ans = []; // {lv, ok}
  view.innerHTML = '<div id="vtb"></div>';
  const box = $('#vtb');
  const step = () => {
    if (!box.isConnected) return;
    if (k >= items.length) return finish();
    const it = items[k];
    box.innerHTML = `<div class="card sortc"><div class="ctag">${k + 1} / ${items.length}</div><p class="cen">${esc(it.w)}</p><div id="vmean"></div></div>
      <div class="ctrl" id="vctl"><div class="stack">${LV.map(([l, c], i) => `<button class="btn ${c}" data-lv="${i}">${l}</button>`).join('')}</div>
      ${k ? '<button class="link" id="vback" style="margin-top:10px">ひとつ戻る</button>' : ''}</div>`;
    $('#vctl').onclick = (e) => {
      if (e.target.id === 'vback') { k--; ans.pop(); step(); return; }
      const b = e.target.closest('[data-lv]'); if (!b) return;
      const lv = +b.dataset.lv;
      if (lv < 2) { ans.push({ lv, ok: false }); k++; step(); return; }
      // show the meaning, then the user confirms
      if (it.b === 'x') {
        $('#vmean').innerHTML = '<p class="ngc">これは実在しない語です（当て推量の補正用）</p>';
        $('#vctl').innerHTML = '<button class="btn wide" id="vnext">次へ</button>';
        $('#vnext').onclick = () => { ans.push({ lv, ok: false, fa: true }); k++; step(); };
        return;
      }
      $('#vmean').innerHTML = `${it.ipa ? `<p class="ipa">/${esc(it.ipa)}/</p>` : ''}<p class="cans">${esc(it.m || '（意味データなし）')}</p><p class="muted small">思っていた意味と合っていましたか？</p>`;
      speak(it.w, s.ttsRate);
      $('#vctl').innerHTML = `<div class="grid3"><button class="btn r1" data-ok="0">違った</button><button class="btn r2" data-ok="1">だいたい合っていた</button><button class="btn r3" data-ok="2">合っていた</button></div>`;
      $('#vctl').onclick = (ev) => {
        const o = ev.target.closest('[data-ok]'); if (!o) return;
        const ok = +o.dataset.ok;
        ans.push({ lv: ok === 0 ? 1 : ok === 1 ? Math.min(lv, 2) : lv, ok: ok > 0, claimed: lv }); k++; step();
      };
    };
  };
  const finish = async () => {
    const rows = items.map((it, i) => ({ ...it, ...ans[i] }));
    const ps = rows.filter((x) => x.b === 'x');
    const fa = ps.filter((x) => x.lv >= 2).length; const f = fa / ps.length;
    const corr = (h) => (f >= 1 ? 0 : Math.max(0, (h - f) / (1 - f)));
    const res = bs.map((b) => {
      const xs = rows.filter((x) => x.b === b.id); const n = xs.length;
      const known = xs.filter((x) => x.ok && x.lv >= 2).length / n; // meaning confirmed
      const use = xs.filter((x) => x.ok && x.lv >= 4).length / n;
      const seen = xs.filter((x) => x.lv >= 1).length / n;
      const adj = corr(known);
      return { id: b.id, name: b.name, size: b.words.length, pct: Math.round(adj * 100), est: Math.round(adj * b.words.length), use: Math.round(Math.min(adj, corr(use)) * 100), seen: Math.round(seen * 100) };
    });
    const real = rows.filter((x) => x.b !== 'x');
    const wrong = real.filter((x) => x.claimed >= 2 && !x.ok).length;
    const t = { id: uid(), type: 'vtest', v: 2, at: Date.now(), bands: res, fa, nPseudo: ps.length, overclaim: wrong };
    await put('notes', t);
    const toKnow = real.filter((x) => x.ok && x.lv >= 3);
    const toLearn = real.filter((x) => !x.ok || x.lv < 3);
    box.innerHTML = `<section class="pad"><h2>結果</h2>
      <table class="tbl"><thead><tr><th>レベル</th><th class="num">意味が分かる</th><th class="num">使える</th><th class="num">見たことはある</th></tr></thead><tbody>${res.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${r.pct}%<br><small class="muted">約${r.est}/${r.size}語</small></td><td class="num">${r.use}%</td><td class="num">${r.seen}%</td></tr>`).join('')}</tbody></table>
      <p class="small">「意味が分かる」は、意味を見て合っていた語の割合です（実在しない語への反応 ${fa}/${ps.length} で補正）。「知っているつもりで違った」語：${wrong}語。</p>
      <p class="muted small">1レベル10語の抜き取りなので、1回の結果は±15%前後ぶれます（10語の正誤を二項分布とみたときの標準誤差。既知率50%で約16%）。同じ方法で月1回続けて、傾向を見てください。</p>
      <h3>仕分け</h3>
      <label class="chk"><input type="checkbox" id="vk" checked> 意味を知っていて合っていた ${toKnow.length}語を「知っている語」にする</label>
      <label class="chk"><input type="checkbox" id="vl" checked> 知らなかった・違った・あいまいな ${toLearn.length}語を復習に入れる</label>
      <details><summary>語の一覧</summary><ul class="list">${real.map((x) => `<li><div class="grow"><b>${esc(x.w)}</b> <span class="small">${esc(x.m || '')}</span></div><span class="tag">${esc(LV[x.lv][0])}${x.claimed >= 2 && !x.ok ? '（違った）' : ''}</span></li>`).join('')}</ul></details>
      <div class="row wrap" style="margin-top:10px"><button class="btn" id="vapply">仕分けて終わる</button><a class="btn ghost" href="#measure">仕分けずに戻る</a></div></section>`;
    $('#vapply').onclick = async () => {
      if ($('#vk').checked) await markKnown(toKnow.map((x) => x.w));
      if ($('#vl').checked) {
        const wm = await wordMap(); const cards = await all('cards'); const have = new Set(cards.map((c) => c.wordKey).filter(Boolean));
        for (const x of toLearn) {
          if (wm.get(x.w)?.status === 'known' && x.ok) continue;
          await saveWord({ ...(wm.get(x.w) || { key: x.w, addedAt: Date.now(), contexts: [] }), w: x.w, status: 'learning', cls: x.b === 'aw' ? 'B' : 'D', meaning: x.m || '' });
          if (!have.has(x.w)) await addCard({ kind: 'en2ja', en: x.w, ja: x.m || '', ipa: x.ipa, wordKey: x.w, deck: 'vtest' });
        }
      }
      toast('仕分けました'); location.hash = '#measure';
    };
  };
  step();
}
