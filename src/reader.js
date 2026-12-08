import { get, put, uid, settings, getMeta, setMeta } from './db.js';
import { loadDict, lookup, shortMeaning } from './dict.js';
import { TOKEN_RE, sentenceAt, countWords, esc } from './text.js';
import { wordMap, saveWord, markKnown, statusOf } from './words.js';
import { addCard } from './srs.js';
import { openPdf, renderPage } from './pdf.js';
import { $, $$, sheet, closeSheet, modal, closeModal, toast, setTitle, speak, fmtClock, confirmBox } from './ui.js';

import { CLS } from './wordbook.js';
let T = null; // timer state
let tickH = null;

function paraHtml(text, pi, wm, hlNew) {
  let out = '', last = 0;
  for (const m of text.matchAll(TOKEN_RE)) {
    out += esc(text.slice(last, m.index));
    const w = m[0]; const { key: k, st } = statusOf(wm, w);
    let c = 'w';
    if (st?.status === 'learning') c += ' l c' + (st.cls || 'B');
    else if (!st && hlNew && w.length > 1) c += ' n';
    out += `<span class="${c}" data-k="${esc(k)}" data-p="${pi}" data-o="${m.index}">${esc(w)}</span>`;
    last = m.index + w.length;
  }
  return out + esc(text.slice(last));
}

export async function renderReader(view, id) {
  const doc = await get('docs', id);
  if (!doc) { view.innerHTML = '<p class="pad">読み物が見つかりません。</p>'; return; }
  await loadDict();
  const s = await settings(); const wm = await wordMap();
  const saved = await getMeta('activeRead');
  T = saved && saved.docId === id ? { ...saved, running: false } : { docId: id, ms: 0, secMs: {}, start: null, unknown: [] };
  setTitle('', `<div class="timer"><span id="tclock">${fmtClock(T.ms)}</span><button class="btn sm" id="tgo">${T.ms ? '再開' : '開始'}</button><button class="btn sm ghost" id="tend">読了</button></div>`);
  let lastSec = null;
  const body = doc.paras.map((p, i) => {
    let h = '';
    const head = p.label || p.sec;
    if (head !== lastSec) { h += `<h3 class="sec">${esc(head)}</h3>`; lastSec = head; }
    return h + `<p class="para" data-sec="${esc(p.sec)}">${paraHtml(p.text, i, wm, s.hlNew)}</p>`;
  }).join('');
  view.innerHTML = `<article class="reader">
    <h2 class="dtitle">${esc(doc.title)}</h2>
    <div class="dmeta">${esc(doc.source || '')}${doc.url ? ` · <a href="${esc(doc.url)}" target="_blank" rel="noopener">元のページ</a>` : ''} · ${doc.wordCount}語${doc.pdf ? ' · <button class="link" id="pdfv">PDF原寸表示</button>' : doc.hasPdf ? ' · PDFは取り込んだ端末で表示できます' : ''}</div>
    <div class="legend"><span class="w n">新出</span><span class="w l cA">A 医学</span><span class="w l cB">B 学術</span><span class="w l cC">C 構文</span><span class="w l cD">D 一般</span><span class="muted">語をタップで辞書</span></div>
    <div id="rtext">${body}</div><div id="rpdf" hidden></div>
    <div class="pad center"><button class="btn" id="tend2">読み終えた</button></div>
  </article>`;
  let phraseStart = null;
  $('#rtext').onclick = (e) => {
    const sp = e.target.closest('.w'); if (!sp) return;
    if (!T.running && T.ms === 0 && !T.hinted) { T.hinted = true; toast('時間を測るなら上の「開始」を押してください'); }
    if (phraseStart) {
      const a = phraseStart; phraseStart = null; $$('.w.ps').forEach((x) => x.classList.remove('ps'));
      if (a.dataset.p !== sp.dataset.p) return toast('連語は同じ段落内で選んでください');
      const p = doc.paras[+sp.dataset.p].text;
      const [x, y] = +a.dataset.o <= +sp.dataset.o ? [a, sp] : [sp, a];
      const o1 = +x.dataset.o, end = +y.dataset.o + y.textContent.length;
      const phrase = p.slice(o1, end).replace(/\s+/g, ' ');
      return openWord(phrase, phrase.toLowerCase(), p, o1, true);
    }
    const p = doc.paras[+sp.dataset.p].text;
    openWord(sp.textContent, sp.dataset.k, p, +sp.dataset.o, false, sp);
  };

  async function openWord(surface, key, ptext, off, isPhrase, span) {
    const sent = sentenceAt(ptext, off);
    const { meaning } = isPhrase ? { meaning: '' } : lookup(surface);
    const w = wm.get(key);
    const hl = esc(sent).replace(new RegExp(`\\b${surface.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`), (x) => `<mark>${x}</mark>`);
    const sh = sheet(`<div class="wh"><b class="big">${esc(surface)}</b>${!isPhrase && key !== surface.toLowerCase() ? `<span class="muted">（${esc(key)}）</span>` : ''}
      <button class="btn sm ghost" data-a="say">🔊</button></div>
      <div class="mean">${meaning ? esc(shortMeaning(meaning)) : '<span class="muted">内蔵辞書にありません。下の外部辞書で調べて意味を書き込めます。</span>'}</div>
      ${meaning && meaning.split(' / ').length > 4 ? '<button class="link" data-a="more">すべての意味</button><div class="mean full" hidden>' + esc(meaning.replace(/『|』/g, '')) + '</div>' : ''}
      <label class="fld">自分用の意味・メモ<input id="mymean" value="${esc(w?.meaning && w.custom ? w.meaning : '')}" placeholder="例：晶質液"></label>
      <p class="sent">${hl}</p>
      ${w?.status === 'learning' ? `<p class="saved">保存済み（${esc(w.cls)} ${CLS[w.cls] || ''}）</p>` : ''}
      <div class="grid4 cls">
        <button class="btn cA" data-a="A">A<small>医学用語</small></button><button class="btn cB" data-a="B">B<small>学術語</small></button><button class="btn cC" data-a="C">C<small>構文</small></button><button class="btn cD" data-a="D">D<small>一般語句</small></button>
      </div>
      <div class="row wrap">
        ${isPhrase ? '' : `<button class="btn ghost" data-a="known">${w?.status === 'learning' ? '覚えた（既知にする）' : '知っている'}</button>`}
        <button class="btn ghost" data-a="ssay">文を読み上げ</button>
        ${isPhrase ? '' : '<button class="btn ghost" data-a="phrase">連語を選ぶ</button>'}
        <a class="btn ghost" target="_blank" rel="noopener" href="https://ejje.weblio.jp/content/${encodeURIComponent(isPhrase ? surface : key)}">Weblio</a>
        <a class="btn ghost" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent((isPhrase ? surface : key) + ' 意味 医学')}">検索</a>
      </div>`);
    sh.onclick = async (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'say') speak(surface, s.ttsRate);
      else if (a === 'ssay') speak(sent, s.ttsRate);
      else if (a === 'more') { $('.mean.full', sh).hidden = false; e.target.remove(); }
      else if (a === 'phrase') { closeSheet(); phraseStart = span; span.classList.add('ps'); toast('連語の最後の語をタップしてください'); }
      else if (a === 'known') {
        if (w?.status === 'learning') { w.status = 'known'; await saveWord(w); } else await markKnown([key]);
        recolor(key); closeSheet(); toast('既知にしました');
      } else if ('ABCD'.includes(a)) {
        const my = $('#mymean', sh).value.trim();
        const word = { ...(w || { key, addedAt: Date.now(), contexts: [] }), w: surface, status: 'learning', cls: a, phrase: isPhrase,
          meaning: my || w?.meaning || shortMeaning(meaning, 3), custom: !!my || !!w?.custom };
        word.contexts = [...(word.contexts || []), { sent, docId: id }].slice(-5);
        await saveWord(word);
        if (!w || w.status !== 'learning') {
          if (a === 'C') await addCard({ kind: 'sent', sent, note: my, wordKey: key, docId: id });
          else await addCard({ kind: 'cloze', sent, answer: surface, meaning: word.meaning, wordKey: key, docId: id });
          T.unknown = [...new Set([...(T.unknown || []), key])]; persist();
        }
        recolor(key); closeSheet(); toast(`${CLS[a]}として保存し、復習に追加しました`);
      }
    };
  }
  function recolor(key) {
    const st = wm.get(key);
    for (const sp of $$(`#rtext .w[data-k="${CSS.escape(key)}"]`)) {
      sp.className = 'w' + (st?.status === 'learning' ? ' l c' + (st.cls || 'B') : '');
    }
  }

  // timer
  const persist = () => setMeta('activeRead', { ...T, running: false });
  const go = $('#tgo');
  go.onclick = () => { T.running = !T.running; if (T.running && !T.start) T.start = Date.now(); go.textContent = T.running ? '一時停止' : '再開'; go.classList.toggle('ghost', T.running); persist(); };
  clearInterval(tickH);
  tickH = setInterval(() => {
    if (!T || !T.running || document.hidden) return;
    T.ms += 1000;
    const el = document.elementFromPoint(window.innerWidth / 2, 140);
    const sec = el?.closest?.('.para')?.dataset.sec || (el?.closest?.('.sec') ? el.closest('.sec').nextElementSibling?.dataset.sec : null) || '本文';
    T.secMs[sec] = (T.secMs[sec] || 0) + 1000;
    const c = $('#tclock'); if (c) c.textContent = fmtClock(T.ms);
    if (T.ms % 15000 === 0) persist();
  }, 1000);
  $('#tend').onclick = $('#tend2').onclick = () => finish(doc, wm, s);

  const pv = $('#pdfv');
  if (pv) pv.onclick = async () => {
    const box = $('#rpdf'), txt = $('#rtext');
    if (!box.hidden) { box.hidden = true; txt.hidden = false; pv.textContent = 'PDF原寸表示'; return; }
    box.hidden = false; txt.hidden = true; pv.textContent = 'テキスト表示に戻る';
    if (box.dataset.done) return;
    box.dataset.done = 1; box.innerHTML = '<p class="muted">PDFを表示中…</p>';
    const pdf = await openPdf(doc.pdf); box.innerHTML = '';
    const width = Math.min(box.clientWidth || 360, 900);
    const io = new IntersectionObserver((ents) => { for (const en of ents) if (en.isIntersecting && !en.target.dataset.r) { en.target.dataset.r = 1; renderPage(pdf, +en.target.dataset.n, en.target, width); } }, { rootMargin: '600px' });
    for (let n = 1; n <= pdf.numPages; n++) { const c = document.createElement('canvas'); c.dataset.n = n; c.className = 'pg'; c.style.width = width + 'px'; c.style.height = width * 1.3 + 'px'; box.appendChild(c); io.observe(c); }
  };
}

export function leaveReader() {
  clearInterval(tickH); tickH = null;
  if (T) { T.running = false; setMeta('activeRead', T.ms > 0 || (T.unknown || []).length ? { ...T } : null); }
}

function finish(doc, wm, s) {
  T.running = false;
  const secs = [...new Set(doc.paras.map((p) => p.sec))];
  const wc = (sec) => countWords(doc.paras.filter((p) => p.sec === sec));
  const b = modal(`<h3>読了の記録</h3>
    <p>時間 <b>${fmtClock(T.ms)}</b>　保存した語 <b>${(T.unknown || []).length}</b></p>
    <p class="muted">読んだ部分（語数を1分あたり語数の計算に使います）</p>
    <div class="checks">${secs.map((x) => `<label><input type="checkbox" value="${esc(x)}" ${T.ms === 0 || doc.wordCount < 700 || T.secMs[x] ? 'checked' : ''}> ${esc(x)}（${wc(x)}語${T.secMs[x] ? '・' + fmtClock(T.secMs[x]) : ''}）</label>`).join('')}</div>
    <label class="fld"><span>理解度の自己評価 <b id="cv">50</b>%</span><input type="range" id="comp" min="0" max="100" step="5" value="50"></label>
    <label class="chk"><input type="checkbox" id="mon"> 月末測定として記録する</label>
    <label class="chk"><input type="checkbox" id="ak" ${s.autoKnown ? 'checked' : ''}> タップしなかった新出語を既知にする</label>
    <div class="row end"><button class="btn ghost" data-a="n">戻る</button><button class="btn" data-a="y">記録する</button></div>`);
  $('#comp', b).oninput = (e) => ($('#cv', b).textContent = e.target.value);
  b.onclick = async (e) => {
    const a = e.target.dataset.a; if (!a) return;
    if (a === 'n') { closeModal(); return; }
    const chosen = $$('.checks input:checked', b).map((x) => x.value);
    const words = chosen.reduce((n, x) => n + wc(x), 0);
    const sess = { id: uid(), docId: doc.id, title: doc.title, start: T.start || Date.now() - T.ms, end: Date.now(), ms: T.ms, secMs: T.secMs,
      words, wpm: T.ms > 30000 ? Math.round(words / (T.ms / 60000)) : null, comp: +$('#comp', b).value,
      unknown: (T.unknown || []).length, coverage: doc.coverage, monthly: $('#mon', b).checked, kind: doc.kind };
    await put('sessions', sess);
    if ($('#ak', b).checked) {
      const keys = new Set($$('#rtext .w.n').filter((x) => chosen.includes(x.closest('.para').dataset.sec)).map((x) => x.dataset.k));
      const n = await markKnown([...keys]);
      if (n) toast(`${n}語を既知にしました`);
    }
    doc.reads = (doc.reads || 0) + 1; doc.lastRead = Date.now(); await put('docs', doc);
    await setMeta('activeRead', null); T = null; clearInterval(tickH);
    closeModal(); location.hash = '#stats';
  };
}
