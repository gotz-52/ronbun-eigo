import { all, put, del, uid, settings } from './db.js';
import { addCard } from './srs.js';
import { $, $$, esc, setTitle, speak, toast, confirmBox, fmtDate, fmtClock } from './ui.js';

let rec = null;
export function leaveTalk() { if (rec && rec.state === 'recording') rec.stop(); }

const TOPICS = ['今日の当直で一番大変だったこと', '週末にしたいこと', '最近食べておいしかったもの', '自分の仕事を英語で説明する', '好きな場所と理由', '最近読んだ論文の内容を一言で', '休みの日の過ごし方', '子どもの頃の思い出', '最近買ってよかったもの', '今いちばん行きたい国'];

export async function renderTalk(view) {
  const s = await settings();
  setTitle('独り言・メモ', '<a class="btn sm ghost topb" href="#learn">‹ 学ぶ</a>');
  const memos = (await all('talk')).sort((a, b) => b.createdAt - a.createdAt);
  const recs = (await all('recs')).sort((a, b) => b.createdAt - a.createdAt);
  const cards = await all('cards');
  const sents = cards.filter((c) => c.kind === 'cloze' || c.kind === 'ja2en').map((c) => c.sent || c.en).filter(Boolean);
  const topic = TOPICS[new Date().getDate() % TOPICS.length];
  view.innerHTML = `
  <section class="pad">
    <h2>言えなかった表現</h2>
    <p class="muted">言いたかったのに英語にできなかった日本語を書き留め、英語が分かったら復習に入れます。英語はこのプロジェクトのチャットで聞けます。</p>
    <form id="mform" class="stack"><input id="mja" placeholder="例：当直明けで眠い" required><input id="men" placeholder="英語（後からでも可）"><button class="btn">追加</button></form>
    <ul class="list">${memos.map((m) => `<li data-id="${m.id}">
      <div class="grow"><div>${esc(m.ja)}</div>${m.en ? `<div class="en">${esc(m.en)}</div>` : `<input class="fillen" placeholder="英語を入力">`}</div>
      ${m.cardId ? '<span class="pill">復習中</span>' : `<button class="btn sm" data-a="card">復習へ</button>`}
      ${m.en ? '<button class="btn sm ghost" data-a="say">🔊</button>' : ''}<button class="x" data-a="del" aria-label="削除">×</button></li>`).join('') || '<li class="muted">まだありません</li>'}</ul>
  </section>
  <section class="pad">
    <h2>独り言の録音</h2>
    <p>今日のお題：<b>${esc(topic)}</b>（1分を目安に）</p>
    <div class="row"><button class="btn" id="recb">● 録音開始</button><span id="rect" class="muted"></span></div>
    <ul class="list">${recs.map((r) => `<li data-id="${r.id}"><div class="grow"><div>${fmtDate(r.createdAt)} ${esc(r.note || '')} <span class="muted">${fmtClock(r.ms || 0)}</span></div><audio controls preload="none" src="${URL.createObjectURL(r.blob)}"></audio></div><button class="x" data-a="rdel" aria-label="削除">×</button></li>`).join('') || '<li class="muted">まだありません（録音は端末内のみに保存され、バックアップには含まれません）</li>'}</ul>
  </section>
  <section class="pad">
    <h2>シャドーイング</h2>
    <p class="muted">保存した文を読み上げます。聞いたあとに続けて声に出してください。</p>
    <p class="csent" id="shs">${sents.length ? esc(sents[Math.floor(Math.random() * sents.length)]) : 'まだ文がありません。論文で語を保存すると使えます。'}</p>
    <div class="row wrap"><button class="btn" id="shp">🔊 再生</button><button class="btn ghost" id="shslow">ゆっくり</button><button class="btn ghost" id="shn">次の文</button></div>
  </section>`;
  $('#mform').onsubmit = async (e) => {
    e.preventDefault();
    await put('talk', { id: uid(), ja: $('#mja').value.trim(), en: $('#men').value.trim(), createdAt: Date.now() });
    renderTalk(view);
  };
  view.querySelector('.list').onclick = async (e) => {
    const li = e.target.closest('li[data-id]'); const a = e.target.dataset.a; if (!li || !a) return;
    const m = memos.find((x) => x.id === li.dataset.id);
    if (a === 'del') { if (await confirmBox('このメモを削除しますか')) { await del('talk', m.id); renderTalk(view); } }
    if (a === 'say') speak(m.en, s.ttsRate);
    if (a === 'card') {
      const inp = $('.fillen', li); if (inp && inp.value.trim()) m.en = inp.value.trim();
      if (!m.en) return toast('先に英語を入力してください');
      const c = await addCard({ kind: 'ja2en', ja: m.ja, en: m.en });
      m.cardId = c.id; await put('talk', m); toast('和→英カードを追加しました'); renderTalk(view);
    }
  };
  $$('.fillen').forEach((inp) => (inp.onchange = async () => { const m = memos.find((x) => x.id === inp.closest('li').dataset.id); m.en = inp.value.trim(); await put('talk', m); }));
  view.querySelectorAll('.list')[1].onclick = async (e) => {
    const li = e.target.closest('li[data-id]'); if (!li || e.target.dataset.a !== 'rdel') return;
    if (await confirmBox('この録音を削除しますか')) { await del('recs', li.dataset.id); renderTalk(view); }
  };
  $('#recb').onclick = async () => {
    if (rec && rec.state === 'recording') { rec.stop(); return; }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('この環境では録音できません');
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return toast('マイクの使用が許可されませんでした'); }
    const chunks = []; const t0 = Date.now();
    rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => chunks.push(e.data);
    const h = setInterval(() => { const t = $('#rect'); if (t) t.textContent = `録音中 ${fmtClock(Date.now() - t0)}`; }, 500);
    rec.onstop = async () => {
      clearInterval(h); stream.getTracks().forEach((t) => t.stop());
      await put('recs', { id: uid(), blob: new Blob(chunks, { type: rec.mimeType }), createdAt: Date.now(), ms: Date.now() - t0, note: topic });
      toast('録音を保存しました'); renderTalk(view);
    };
    rec.start(); $('#recb').textContent = '■ 停止';
  };
  const pick = () => { if (sents.length) $('#shs').textContent = sents[Math.floor(Math.random() * sents.length)]; };
  $('#shp').onclick = () => speak($('#shs').textContent, s.ttsRate);
  $('#shslow').onclick = () => speak($('#shs').textContent, 0.7);
  $('#shn').onclick = pick;
}
