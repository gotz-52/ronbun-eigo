// 1回聞きテスト: 実際の会話のように、聞き直さずに1回で分かったかを測る。
// 1回目の理解と、何度か聞き直したあとの理解を分けて記録し、その差（実会話で落とす分）を見えるようにする。
import { all, put, uid, getMeta, setMeta } from './db.js';
import { addCard } from './srs.js';
import { ER } from './erdata.js';
import { DIALOGUES } from './speakdata.js';
import { IDIOMS } from './idioms.js';
import { $, $$, esc, setTitle, toast } from './ui.js';

const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const SRC = { talk: '会話の文', er: '救急の英語', idioms: 'イディオムの例文', mine: '自分の復習カードの文' };
const RATES = [[1, 'ふつう'], [1.15, 'やや速い'], [1.3, '速い']];
let src = 'talk';

async function pool() {
  if (src === 'er') return ER.map(([, ja, en]) => [en, ja]);
  if (src === 'talk') return DIALOGUES.flatMap((d) => d.lines.map(([, en, ja]) => [en, ja]));
  if (src === 'idioms') return IDIOMS.map(([, , ex]) => [ex.replace(/[（(].*$/, '').trim(), '']);
  const cs = await all('cards');
  return [...new Set(cs.flatMap((c) => (c.kind === 'cloze' || c.kind === 'sent' ? [c.sent] : c.kind === 'ja2en' ? [c.en] : c.ex ? [c.ex] : [])))]
    .filter((t) => t && t.split(/\s+/).length >= 4 && t.split(/\s+/).length <= 30).map((t) => [t, '']);
}

// speak once; resolves when the voice finishes (or after a time limit if the engine never says so)
function sayOnce(text, rate) {
  return new Promise((res) => {
    if (!('speechSynthesis' in window)) { toast('この端末は読み上げに対応していません'); return res(); }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = rate;
    const v = speechSynthesis.getVoices().find((x) => /^en[-_]US/i.test(x.lang)) || speechSynthesis.getVoices().find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    let done = false; const fin = () => { if (!done) { done = true; res(); } };
    u.onend = fin; u.onerror = fin;
    setTimeout(fin, 1500 + text.length * 90 / rate);
    speechSynthesis.speak(u);
  });
}

export const osTrend = (notes, kind) => notes.filter((n) => n.type === 'oneshot' && n.src === kind).sort((a, b) => a.at - b.at);

export async function renderOneShot(view) {
  setTitle('1回聞きテスト', '<a class="btn sm ghost topb" href="#learn">‹ 学ぶ</a>');
  const rate = await getMeta('osRate', 1);
  const hist = osTrend(await all('notes'), 'tts');
  const pod = osTrend(await all('notes'), 'pod');
  const last = hist.slice(-6);
  view.innerHTML = `<section class="pad"><p class="muted small">実際の会話では聞き直せません。英文を<b>1回だけ</b>流すので、聞き終えたらどのくらい分かったかを答え、意味を確かめます。そのあと何度でも聞き直せます。「1回目で分かった割合」と「聞き直したあとの割合」の差が、実際の会話で落としている分です。</p>
    ${last.length ? `<div class="note"><b>これまで（新しい順）</b><ul class="small">${[...last].reverse().map((n) => `<li>${new Date(n.at).toLocaleDateString('ja-JP')}　1回目 <b>${n.first}%</b> → 聞き直し後 ${n.after}%（${esc(SRC[n.srcSet] || '')}・${n.rate}倍）</li>`).join('')}</ul></div>` : ''}
    ${pod.length ? `<p class="muted small">ポッドキャストの1回聞き（直近5回の平均）：${Math.round(pod.slice(-5).reduce((a, n) => a + n.first, 0) / Math.min(5, pod.length))}%</p>` : '<p class="muted small">本物の音声で試すときは、「聞く」でポッドキャストの字幕を読み込み、「1回聞きチェック」をオンにします。</p>'}
    <div class="chips" id="ossrc">${Object.entries(SRC).map(([k, v]) => `<button class="chip ${k === src ? 'on' : ''}" data-s="${k}">${v}</button>`).join('')}</div>
    <div class="chips" id="osrate">${RATES.map(([r, l]) => `<button class="chip ${r === rate ? 'on' : ''}" data-r="${r}">${l}（${r}倍）</button>`).join('')}</div>
    <button class="btn wide" id="osgo">8文で始める</button></section><div id="osb"></div>`;
  $('#ossrc').onclick = (e) => { const b = e.target.closest('[data-s]'); if (b) { src = b.dataset.s; renderOneShot(view); } };
  $('#osrate').onclick = async (e) => { const b = e.target.closest('[data-r]'); if (b) { await setMeta('osRate', +b.dataset.r); renderOneShot(view); } };
  $('#osgo').onclick = async () => {
    const p = await pool();
    if (p.length < 4) return toast('この素材にはまだ文がありません');
    run(view, shuffle(p).slice(0, 8), p.map((x) => x[1]).filter(Boolean), +(await getMeta('osRate', 1)));
  };
}

function run(view, items, jaPool, rate) {
  const res = []; let k = 0;
  const body = $('#osb'); $('#osgo').closest('section').hidden = true;
  const step = () => {
    if (!body.isConnected) return;
    if (k >= items.length) return finish();
    const [en, ja] = items[k]; const r = { en, ja, first: 0, after: 0, missed: [] };
    body.innerHTML = `<div class="card"><div class="ctag">${k + 1} / ${items.length}</div><p class="muted small">準備ができたら押してください。<b>1回しか流れません。</b></p><div class="row" style="justify-content:center"><button class="btn big" id="osplay">🔊 1回だけ聞く</button></div></div>`;
    $('#osplay').onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = '再生中…';
      await sayOnce(en, rate);
      if (!body.isConnected) return;
      body.innerHTML = `<div class="card"><div class="ctag">${k + 1} / ${items.length}</div><p>1回目で、どのくらい分かりましたか？</p></div>
        <div class="ctrl stack"><button class="btn r4" data-u="2">ほぼ分かった</button><button class="btn r2" data-u="1">一部だけ分かった</button><button class="btn r1" data-u="0">ほとんど分からなかった</button></div>`;
      $('.ctrl', body).onclick = (ev) => {
        const b = ev.target.closest('[data-u]'); if (!b) return;
        const u = +b.dataset.u;
        if (u === 0) { r.first = 0; return reveal(r); }
        if (ja && jaPool.length >= 4) {
          const opts = shuffle([ja, ...shuffle(jaPool.filter((x) => x !== ja)).slice(0, 2)]);
          body.innerHTML = `<div class="card"><p>聞き取った意味に近いものは？</p></div><div class="ctrl stack">${opts.map((o) => `<button class="btn ghost opt" data-o="${esc(o)}">${esc(o)}</button>`).join('')}<button class="btn ghost opt" data-o="">分からない</button></div>`;
          $('.ctrl', body).onclick = (e2) => {
            const o = e2.target.closest('.opt'); if (!o) return;
            r.first = o.dataset.o === ja ? (u === 2 ? 100 : 50) : 0; r.checked = o.dataset.o === ja ? 'ok' : 'ng';
            reveal(r);
          };
        } else {
          reveal(r, u);
        }
      };
    };
  };
  // show the text; tap the words that were not caught; replay freely; then say whether it became clear
  const reveal = (r, selfU) => {
    const words = r.en.split(/\s+/);
    const head = r.checked === 'ng' ? '<p class="ngc small">意味の確認で違うものを選びました。</p>' : r.checked === 'ok' ? '<p class="okc small">意味の確認は合っていました。</p>' : '';
    body.innerHTML = `<div class="card">${head}<p class="muted small">1回目で聞き取れなかった語をタップ（任意）</p><p class="csent oswords">${words.map((w, i) => `<span class="osw" data-i="${i}">${esc(w)}</span>`).join(' ')}</p>${r.ja ? `<p class="muted small">${esc(r.ja)}</p>` : ''}
      <div class="row wrap"><button class="btn sm ghost" id="osre">🔊 もう一度</button><button class="btn sm ghost" id="osslow">🔊 ゆっくり</button></div></div>
      <div class="ctrl" id="osq"></div>`;
    $('.oswords', body).onclick = (e) => { const s = e.target.closest('.osw'); if (s) s.classList.toggle('miss'); };
    $('#osre').onclick = () => sayOnce(r.en, rate);
    $('#osslow').onclick = () => sayOnce(r.en, Math.max(0.6, rate - 0.35));
    const done = () => { r.missed = $$('.osw.miss', body).map((x) => x.textContent); res.push(r); k++; step(); };
    if (selfU != null) {
      $('#osq').innerHTML = `<p class="small">1回目に思った意味と合っていましたか？</p><div class="grid3"><button class="btn r1" data-a="0">違った</button><button class="btn r2" data-a="1">一部だけ</button><button class="btn r3" data-a="2">合っていた</button></div>`;
      $('#osq').onclick = (e) => {
        const b = e.target.closest('[data-a]'); if (!b) return; const a = +b.dataset.a;
        r.first = a === 2 ? (selfU === 2 ? 100 : 50) : a === 1 ? 50 * (selfU === 2 ? 1 : 0.5) : 0; r.first = Math.round(r.first);
        afterQ(r, done);
      };
    } else afterQ(r, done);
  };
  const afterQ = (r, done) => {
    if (r.first === 100) { r.after = 100; $('#osq').innerHTML = '<button class="btn wide" id="osn">次へ</button>'; $('#osn').onclick = done; return; }
    $('#osq').innerHTML = `<p class="small">文字を見ずに聞き直したら分かりましたか？（何度聞いてもかまいません）</p><div class="grid2"><button class="btn r1" data-f="0">それでも分からない</button><button class="btn r3" data-f="1">聞き直せば分かった</button></div>`;
    $('#osq').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; r.after = b.dataset.f === '1' ? 100 : Math.max(r.first, 0); done(); };
  };
  const finish = async () => {
    const avg = (f) => Math.round(res.reduce((a, r) => a + f(r), 0) / res.length);
    const first = avg((r) => r.first), after = avg((r) => Math.max(r.first, r.after));
    await put('notes', { id: uid(), type: 'oneshot', src: 'tts', srcSet: src, rate, at: Date.now(), n: res.length, first, after, missed: res.flatMap((r) => r.missed).slice(0, 40) });
    const lost = res.filter((r) => r.first < 100);
    body.innerHTML = `<div class="pad empty"><p class="big">1回目 ${first}% → 聞き直し後 ${after}%</p>
      <p>${after - first >= 20 ? `差は${after - first}ポイント。聞けば分かる英語でも、1回では処理が追いついていません。速さを上げずに、この練習を続けるのが近道です。` : first >= 80 ? 'この速さなら1回でほぼ分かっています。次は速さを1段上げてみてください。' : 'まず聞き直して分かる文を増やす段階です。書き取り（ディクテーション）も併用してください。'}</p>
      ${lost.length ? `<button class="btn" id="osadd">1回で分からなかった${lost.length}文を「聞いて分かる」カードで復習に入れる</button>` : ''}
      <div class="row" style="justify-content:center;margin-top:10px"><a class="btn ghost" href="#oneshot">もう一度</a></div></div>`;
    $('#osadd') && ($('#osadd').onclick = async (e) => {
      const have = new Set((await all('cards')).filter((c) => c.kind === 'ear').map((c) => c.en));
      for (const r of lost) if (!have.has(r.en)) await addCard({ kind: 'ear', en: r.en, ja: r.ja, rate, deck: 'ear' });
      e.target.disabled = true; e.target.textContent = '復習に追加しました';
    });
  };
  step();
}
