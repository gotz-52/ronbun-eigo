import { settings } from './db.js';
import { addCard } from './srs.js';
import { DIALOGUES, PAIRS, SHADOW } from './speakdata.js';
import { $, $$, esc, setTitle, speak, toast } from './ui.js';

const back = (href, label = '学ぶ') => `<a class="btn sm ghost topb" href="${href}">‹ ${label}</a>`;
const norm = (t) => t.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
export const canListen = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);
let rec = null;
export function stopListening() { try { rec && rec.abort(); } catch {} rec = null; }

// recognize speech once; resolves with array of alternatives
export function listen() {
  return new Promise((res, rej) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return rej(new Error('この端末・ブラウザは音声認識に対応していません（AndroidやPCのChromeで使えます）'));
    stopListening();
    rec = new SR(); rec.lang = 'en-US'; rec.interimResults = false; rec.maxAlternatives = 3;
    let done = false;
    rec.onresult = (e) => { done = true; res([...e.results[0]].map((a) => a.transcript)); };
    rec.onerror = (e) => { done = true; rej(new Error(e.error === 'not-allowed' ? 'マイクの使用が許可されていません' : e.error === 'no-speech' ? '声が聞き取れませんでした' : `音声認識エラー（${e.error}）`)); };
    rec.onend = () => { if (!done) rej(new Error('声が聞き取れませんでした')); };
    rec.start();
  });
}
// word-level LCS: returns {score, html}
export function compare(target, heard) {
  const t = target.split(/\s+/); const tn = t.map((w) => norm(w).join(' ')); const h = norm(heard);
  const m = tn.length, n = h.length; const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) dp[i][j] = tn[i] && tn[i] === h[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const hit = new Set(); let i = 0, j = 0;
  while (i < m && j < n) { if (tn[i] && tn[i] === h[j]) { hit.add(i); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  const words = tn.filter(Boolean).length || 1;
  return { score: Math.round((hit.size / words) * 100), html: t.map((w, k) => `<span class="${hit.has(k) || !tn[k] ? 'hit' : 'miss'}">${esc(w)}</span>`).join(' ') };
}
export async function check(target, out) {
  out.innerHTML = '<p class="muted">🎙 聞いています… 英語で言ってください</p>';
  try {
    const alts = await listen();
    const best = alts.map((a) => ({ a, ...compare(target, a) })).sort((x, y) => y.score - x.score)[0];
    out.innerHTML = `<p class="score ${best.score >= 90 ? 'okc' : best.score >= 60 ? 'midc' : 'ngc'}">${best.score}%</p><p class="cmp">${best.html}</p><p class="muted small">聞き取り結果：${esc(best.a)}</p>`;
    return best.score;
  } catch (err) { out.innerHTML = `<p class="ngc">${esc(err.message)}</p>`; return null; }
}

// ---------- role play ----------
export async function renderRoleplay(view) {
  setTitle('英会話ロールプレイ', back('#learn'));
  view.innerHTML = `<section class="pad"><p class="muted small">相手（A）のセリフは自動で読み上げます。あなた（B）の番では日本語を見て英語で言い、🎙で発音を確認するか「お手本」で答えを見ます。${canListen() ? '' : '<br>この環境は音声認識に対応していないため、お手本と読み上げのみ使えます。'}</p>
  <ul class="list">${DIALOGUES.map((d) => `<li><a class="grow" href="#rp-${d.id}"><div class="dt">${esc(d.title)}</div><div class="muted small">${esc(d.level)} · ${d.lines.length}行</div></a></li>`).join('')}</ul></section>`;
}
export async function renderRp(view, id) {
  const d = DIALOGUES.find((x) => x.id === id); if (!d) return;
  const s = await settings();
  setTitle(d.title, back('#roleplay', '会話一覧'));
  let k = 0;
  view.innerHTML = `<section class="pad chat" id="chat"></section><div class="ctrl" id="rpc"></div>`;
  const chat = $('#chat'), ctl = $('#rpc');
  const step = () => {
    if (!chat.isConnected) return;
    if (k >= d.lines.length) { ctl.innerHTML = `<div class="row wrap"><button class="btn" id="again">もう一度</button><a class="btn ghost" href="#roleplay">ほかの会話</a></div>`; $('#again').onclick = () => renderRp(view, id); return; }
    const [who, en, ja] = d.lines[k];
    if (who === 'A') {
      chat.insertAdjacentHTML('beforeend', `<div class="bub a"><div>${esc(en)}</div><div class="muted small">${esc(ja)}</div><button class="link" data-say="${esc(en)}">🔊</button></div>`);
      speak(en, s.ttsRate); k++; setTimeout(step, 400); scroll(); return;
    }
    chat.insertAdjacentHTML('beforeend', `<div class="bub b pending"><div class="muted">あなた：${esc(ja)}</div><div class="ans" hidden>${esc(en)}</div><div class="res"></div></div>`);
    const bub = chat.lastElementChild; scroll();
    ctl.innerHTML = `<div class="grid3">${canListen() ? '<button class="btn" data-a="mic">🎙 話す</button>' : ''}<button class="btn ghost" data-a="show">お手本</button><button class="btn ghost" data-a="next">次へ</button></div>`;
    ctl.onclick = async (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'mic') { await check(en, $('.res', bub)); $('.ans', bub).hidden = false; }
      if (a === 'show') { $('.ans', bub).hidden = false; speak(en, s.ttsRate); if (!$('.addc', bub)) $('.res', bub).insertAdjacentHTML('afterend', '<button class="link addc">この文を復習に追加</button>'); }
      if (a === 'next') { $('.ans', bub).hidden = false; bub.classList.remove('pending'); ctl.onclick = null; k++; step(); }
    };
  };
  chat.onclick = async (e) => {
    const sb = e.target.closest('[data-say]'); if (sb) speak(sb.dataset.say, s.ttsRate);
    if (e.target.classList.contains('addc')) { const bub = e.target.closest('.bub'); await addCard({ kind: 'ja2en', ja: bub.firstElementChild.textContent.replace(/^あなた：/, ''), en: $('.ans', bub).textContent, deck: 'roleplay' }); e.target.replaceWith(Object.assign(document.createElement('span'), { className: 'muted small', textContent: '追加しました' })); }
  };
  const scroll = () => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  step();
}

// ---------- pronunciation ----------
export async function renderPron(view) {
  const s = await settings();
  setTitle('発音', back('#learn'));
  const groups = [...new Set(PAIRS.map((p) => p[2]))];
  let cur = null, n = 0, ok = 0, grp = 'all';
  view.innerHTML = `
  <section class="pad"><h2>聞き分け（ミニマルペア）</h2>
    <p class="muted small">読み上げた語がどちらかを選びます。端末の音声合成を使うため、声は端末によって違います。</p>
    <div class="chips">${['all', ...groups].map((g) => `<button class="chip ${g === 'all' ? 'on' : ''}" data-g="${esc(g)}">${g === 'all' ? 'すべて' : esc(g)}</button>`).join('')}</div>
    <div class="card"><p class="ctag" id="mpinfo">0 / 0</p><div class="row" style="justify-content:center"><button class="btn" id="mpplay">🔊 もう一度聞く</button></div><div class="grid2" id="mpopt"></div><p id="mpres" class="center"></p></div>
  </section>
  <section class="pad"><h2>発音チェック</h2>
    <p class="muted small">文を声に出して読み、音声認識がどれだけ正しく聞き取れたかで確認します。${canListen() ? '' : '<b>この環境は音声認識に対応していません。</b>'}</p>
    <select id="shsel">${[...SHADOW, ...PAIRS.flatMap((p) => [p[0], p[1]])].map((t) => `<option>${esc(t)}</option>`).join('')}</select>
    <p class="csent" id="shtxt"></p>
    <div class="row wrap"><button class="btn ghost" id="shp">🔊 お手本</button><button class="btn" id="shm" ${canListen() ? '' : 'disabled'}>🎙 話す</button></div>
    <div id="shres"></div>
  </section>`;
  const nextPair = () => {
    if (!$('#mpopt')) return; // left the page
    const pool = PAIRS.filter((p) => grp === 'all' || p[2] === grp);
    const p = pool[Math.floor(Math.random() * pool.length)]; const pick = p[Math.random() < 0.5 ? 0 : 1];
    cur = { p, pick };
    $('#mpopt').innerHTML = [p[0], p[1]].map((w) => `<button class="btn ghost opt" data-w="${esc(w)}">${esc(w)}</button>`).join('');
    $('#mpres').textContent = ''; $('#mpinfo').textContent = `${ok} / ${n} 正解 · ${p[2]}`;
    speak(pick, s.ttsRate);
  };
  $('#mpplay').onclick = () => cur ? speak(cur.pick, s.ttsRate) : nextPair();
  $('#mpopt').onclick = (e) => {
    const b = e.target.closest('.opt'); if (!b || !cur || cur.done) return; cur.done = true; n++;
    const right = b.dataset.w === cur.pick; if (right) ok++;
    $$('#mpopt .opt').forEach((x) => x.classList.add(x.dataset.w === cur.pick ? 'right' : 'wrong'));
    $('#mpres').textContent = right ? '正解' : `正解は ${cur.pick}`;
    $('#mpinfo').textContent = `${ok} / ${n} 正解 · ${cur.p[2]}`;
    setTimeout(nextPair, right ? 900 : 1800);
  };
  $$('.chip[data-g]').forEach((c) => (c.onclick = () => { grp = c.dataset.g; $$('.chip[data-g]').forEach((x) => x.classList.toggle('on', x === c)); n = ok = 0; nextPair(); }));
  const setTxt = () => { $('#shtxt').textContent = $('#shsel').value; $('#shres').innerHTML = ''; };
  $('#shsel').onchange = setTxt; setTxt();
  $('#shp').onclick = () => speak($('#shsel').value, s.ttsRate);
  $('#shm').onclick = () => check($('#shsel').value, $('#shres'));
  $('#mpopt').innerHTML = '<p class="muted center" style="grid-column:span 2">「もう一度聞く」を押すと始まります</p>';
}
