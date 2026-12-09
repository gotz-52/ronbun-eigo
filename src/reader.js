import { get, put, uid, settings, getMeta, setMeta } from './db.js';
import { loadDict, lookup, shortMeaning, candidates } from './dict.js';
import { enDefs, enDefsHtml } from './wordnet.js';
import { TOKEN_RE, sentenceAt, countWords, esc, chunkBreaks } from './text.js';
import { wordMap, saveWord, markKnown, statusOf } from './words.js';
import { addCard } from './srs.js';
import { openPdf, renderPage } from './pdf.js';
import { $, $$, sheet, closeSheet, modal, closeModal, toast, setTitle, speak, fmtClock, confirmBox } from './ui.js';

import { CLS } from './wordbook.js';
let T = null; // timer state
let tickH = null;

function paraHtml(text, pi, wm, hlNew) {
  let out = '', last = 0; const br = chunkBreaks(text);
  for (const m of text.matchAll(TOKEN_RE)) {
    out += esc(text.slice(last, m.index));
    if (br.has(m.index)) out += '<span class="sl" aria-hidden="true">/ </span>';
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
  const s = await settings(); const wm = await wordMap(); const slashOn = await getMeta('slashOn', false);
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
    <div class="legend"><span class="w n">新出</span><span class="w l cA">A 医学</span><span class="w l cB">B 学術</span><span class="w l cC">C 構文</span><span class="w l cD">D 一般</span><span class="muted">語をタップで辞書</span><button class="chip ${slashOn ? 'on' : ''}" id="slt" aria-pressed="${slashOn}">／ 区切り表示</button></div>
    <div id="rtext" class="${slashOn ? 'slashes' : ''}">${body}</div><div id="rpdf" hidden></div>
    <div class="pad center"><button class="btn" id="tend2">読み終えた</button></div>
  </article>`;
  $('#slt').onclick = async (e) => { const on = !$('#rtext').classList.contains('slashes'); $('#rtext').classList.toggle('slashes', on); e.target.classList.toggle('on', on); e.target.setAttribute('aria-pressed', on); await setMeta('slashOn', on);
    if (on && !(await getMeta('slashHint'))) { await setMeta('slashHint', 1); toast('前置詞・関係詞・接続詞などの前で機械的に区切った目安です', 4000); } };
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
      <details class="enen" ${meaning ? '' : 'open'}><summary>英英辞典</summary><div id="enen" class="small">読み込み中…</div></details>
      <label class="fld">自分用の意味・メモ<input id="mymean" value="${esc(w?.meaning && w.custom ? w.meaning : '')}" placeholder="例：晶質液"></label>
      <p class="sent">${hl}</p>
      ${w?.status === 'learning' ? `<p class="saved">保存済み（${esc(w.cls)} ${CLS[w.cls] || ''}）</p>` : ''}
      <div class="grid4 cls">
        <button class="btn cA" data-a="A">A<small>医学用語</small></button><button class="btn cB" data-a="B">B<small>学術語</small></button><button class="btn cC" data-a="C">C<small>構文</small></button><button class="btn cD" data-a="D">D<small>一般語句</small></button>
      </div>
      <div class="row wrap">
        ${isPhrase ? '' : `<button class="btn ghost" data-a="known">${w?.status === 'learning' ? '覚えた（既知にする）' : '知っている'}</button>`}
        <button class="btn ghost" data-a="ssay">文を読み上げ</button>
        <button class="btn ghost" data-a="slash">文の区切り練習</button>
        ${isPhrase ? '' : '<button class="btn ghost" data-a="phrase">連語を選ぶ</button>'}
        <a class="btn ghost" target="_blank" rel="noopener" href="https://ejje.weblio.jp/content/${encodeURIComponent(isPhrase ? surface : key)}">Weblio</a>
        <a class="btn ghost" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent((isPhrase ? surface : key) + ' 意味 医学')}">検索</a>
      </div>`);
    enDefs(isPhrase ? [surface.toLowerCase()] : [...new Set([key, ...candidates(surface)])]).then((r) => { const el = $('#enen', sh); if (el) el.innerHTML = enDefsHtml(r, esc); });
    sh.onclick = async (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'say') speak(surface, s.ttsRate);
      else if (a === 'ssay') speak(sent, s.ttsRate);
      else if (a === 'slash') slashPractice(sent, id, s);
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
    <details id="gist"><summary>要点を書いて答え合わせする（任意・抄録向け）</summary>
      <div class="stack">${[['g1', '目的（何を調べた？）'], ['g2', '対象（誰を？）'], ['g3', '介入と比較（何と何を比べた？）'], ['g4', '主要な結果']].map(([k, l]) => `<label class="fld">${l}<input id="${k}" placeholder="日本語で一言"></label>`).join('')}</div></details>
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
    const gist = ['g1', 'g2', 'g3', 'g4'].map((k) => $('#' + k, b).value.trim());
    if (gist.some(Boolean)) sess.gist = { notes: gist };
    await put('sessions', sess);
    if ($('#ak', b).checked) {
      const keys = new Set($$('#rtext .w.n').filter((x) => chosen.includes(x.closest('.para').dataset.sec)).map((x) => x.dataset.k));
      const n = await markKnown([...keys]);
      if (n) toast(`${n}語を既知にしました`);
    }
    doc.reads = (doc.reads || 0) + 1; doc.lastRead = Date.now(); await put('docs', doc);
    await setMeta('activeRead', null); T = null; clearInterval(tickH);
    closeModal();
    if (sess.gist) gistCheck(doc, sess); else location.hash = '#stats';
  };
}
function gistCheck(doc, sess) {
  const pick = (re) => doc.paras.filter((p) => re.test(p.sec) || re.test(p.label || '')).map((p) => p.text);
  let ref = [...pick(/目的|背景|importance|objective/i).slice(0, 1), ...pick(/方法|design|participants|intervention/i).slice(0, 2), ...pick(/結果|結論|results|conclusion/i)];
  if (!ref.length) ref = doc.paras.slice(-2).map((p) => p.text);
  const L = ['目的', '対象', '介入と比較', '主要な結果'];
  const b = modal(`<h3>要点の答え合わせ</h3>
    <table class="tbl">${sess.gist.notes.map((n, i) => `<tr><th>${L[i]}</th><td>${n ? esc(n) : '<span class="muted">（未記入）</span>'}</td></tr>`).join('')}</table>
    <p class="muted small">本文の該当部分</p><div class="gref">${ref.map((t) => `<p>${esc(t)}</p>`).join('')}</div>
    <p>自分の要点は合っていましたか？</p>
    <div class="grid3"><button class="btn r1" data-g="0">違った</button><button class="btn r2" data-g="1">一部</button><button class="btn r3" data-g="2">合っていた</button></div>`);
  b.onclick = async (e) => {
    const g = e.target.closest('[data-g]'); if (!g) return;
    sess.gist.score = +g.dataset.g; await put('sessions', sess); closeModal(); location.hash = '#stats';
  };
}

// slash-reading practice on one sentence
export function slashPractice(sent, docId, s) {
  const toks = [...sent.matchAll(TOKEN_RE)];
  const ref = chunkBreaks(sent);
  const html = toks.map((m, i) => (i ? `<button class="gap" data-i="${i}" aria-label="${i}語目の前で区切る">｜</button>` : '') + `<span class="tw">${esc(m[0])}${esc(sent.slice(m.index + m[0].length, toks[i + 1]?.index ?? sent.length).trim())}</span>`).join('');
  const sh = sheet(`<h3>文の区切り練習</h3><p class="muted small">意味のまとまりの切れ目をタップして「／」を入れます。主語と動詞を見つけてから、前置詞・関係詞・接続詞の前で切るのが基本です。</p>
    <div class="slp">${html}</div>
    <div class="row wrap"><button class="btn" data-a="chk">答え合わせ</button><button class="btn ghost" data-a="say">🔊</button><button class="btn ghost" data-a="card">構文カードにする</button></div>
    <div id="slr"></div>`);
  sh.onclick = async (e) => {
    const g = e.target.closest('.gap'); if (g && !sh.dataset.done) { g.classList.toggle('on'); return; }
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'say') speak(sent, s.ttsRate);
    if (a === 'chk') {
      sh.dataset.done = 1; let hit = 0, extra = 0, miss = 0;
      $$('.gap', sh).forEach((x) => { const r = ref.has(toks[+x.dataset.i].index), u = x.classList.contains('on');
        x.classList.add(r && u ? 'hit' : u ? 'ext' : r ? 'miss' : 'none'); if (r && u) hit++; else if (u) extra++; else if (r) miss++; });
      $('#slr', sh).innerHTML = `<p>目安と一致 <b>${hit}</b>・目安にない区切り ${extra}・目安にあって入れなかった区切り ${miss}</p>
        <p class="muted small"><span class="gap hit">｜</span>一致 <span class="gap ext">｜</span>自分だけ <span class="gap miss">｜</span>目安だけ。目安は機械的に作ったもので、正解ではありません。意味のまとまりで切れていれば十分です。</p>`;
    }
    if (a === 'card') {
      const slashed = toks.map((m, i) => (i && $(`.gap[data-i="${i}"]`, sh)?.classList.contains('on') ? '/ ' : '') + m[0] + sent.slice(m.index + m[0].length, toks[i + 1]?.index ?? sent.length)).join('').replace(/\s+/g, ' ');
      await addCard({ kind: 'sent', sent, note: slashed.includes('/') ? slashed : '', docId });
      e.target.replaceWith(Object.assign(document.createElement('span'), { className: 'muted small', textContent: '構文カードに追加しました' }));
    }
  };
}
