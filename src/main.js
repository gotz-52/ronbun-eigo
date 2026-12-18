import { all, get, put, del, uid, settings, setMeta, getMeta, exportAll, importAll, putMany } from './db.js';
import { loadDict } from './dict.js';
import { countWords, esc } from './text.js';
import { coverage, markKnown, resetWordMap, wordMap } from './words.js';
import { fetchAbstract, pastedToDoc } from './pubmed.js';
import { queue, addCard, dayKey } from './srs.js';
import { PHRASES } from './phrases.js';
import { renderWordbook, addPhrasePack } from './wordbook.js';
import { renderReader, leaveReader } from './reader.js';
import { renderReview, leaveReview } from './review.js';
import { renderTalk, leaveTalk } from './talk.js';
import { renderStats, activity, streak } from './stats.js';
import { clientId, saveClientId, storageCheck, lsLog, signIn, signedIn, sync } from './sync.js';
import { menuGrid, buildPlan, markVisit } from './menu.js';
import { renderHelp } from './help.js';
import { renderLearn, renderCourses, renderCourse, renderGrammar, renderGram, renderIdioms, renderPack, renderEr, renderDictation } from './learn.js';
import { renderRoleplay, renderRp, renderPron, stopListening } from './speak.js';
import { CATS, fetchArticle, fileToDoc } from './importers.js';
import { renderWrite, renderWriteOne } from './write.js';
import { renderMeasure } from './measure.js';
import { renderOneShot } from './oneshot.js';
import { renderListen, renderPod, leaveListen } from './listen.js';
import { $, $$, toast, setTitle, closeSheet, closeModal, confirmBox, download, fmtMin, fmtDate, fmtClock } from './ui.js';

const view = $('#view');
const pct = (x) => `${Math.round(x * 100)}%`;

async function home() {
  const cid = await clientId();
  setTitle('論文で英語', `${cid ? '<button class="icon-btn" id="syncb" aria-label="同期">⟳</button>' : ''}<a class="icon-btn" href="#help" aria-label="使い方・ヘルプ">?</a><a class="icon-btn" href="#settings" aria-label="設定">⚙</a>`);
  $('#syncb') && ($('#syncb').onclick = () => doSync(true));
  const { due, fresh, total } = await queue();
  const { days } = await activity();
  const active = await getMeta('activeRead');
  const adoc = active ? await get('docs', active.docId) : null;
  const lastBackup = await getMeta('lastBackup', 0);
  const total2 = (await all('words')).length;
  const needBackup = total2 > 20 && Date.now() - lastBackup > 7 * 86400000;
  const lastMeasure = Math.max(0, ...(await all('sessions')).filter((x) => x.monthly).map((x) => x.end), ...(await all('notes')).filter((n) => n.type === 'vtest').map((n) => n.at));
  const needMeasure = total2 > 30 && Date.now() - lastMeasure > 28 * 86400000;
  const mins = await getMeta('homeMins', 15); const lastSync0 = await getMeta('lastSync', 0);
  const po = await getMeta('planOffset', {}); let offset = po.day === dayKey() ? po.n : 0;
  view.innerHTML = `
  <section class="hero hero2">
    <div class="today"><b>${streak(days)}</b><span>日連続</span></div>
    <div class="today"><b>${fmtMin(days.get(dayKey()) || 0)}</b><span>今日の学習</span></div>
    <div class="today"><b>${due + fresh}</b><span>復習（期日${due}・新規${fresh}）</span></div>
  </section>
  <section class="pad plan">
    <div class="planh"><h2>今日のメニュー</h2><div class="seg mins" role="radiogroup" aria-label="使える時間">${[5, 15, 30].map((m) => `<label><input type="radio" name="mins" value="${m}" ${m === mins ? 'checked' : ''}><span>${m}分</span></label>`).join('')}</div></div>
    <ol class="steps" id="steps"></ol>
    <a class="btn big wide" id="go" href="#review">すぐ始める</a>
  </section>
  ${cid && total > 0 && Date.now() - lastSync0 > 24 * 3600000 ? `<div class="note warn">最後の同期から${lastSync0 ? Math.floor((Date.now() - lastSync0) / 86400000) + '日' : 'まだ一度も'}たっています。<button class="link" id="syncnow2">今すぐ同期</button></div>` : ''}
  ${total === 0 && cid ? `<div class="note warn">データが空です。以前このアプリを使っていて同期を設定していた場合は、<button class="link" id="syncnow">今すぐ同期</button>で戻せます。<a href="#help-trouble">データが見えないとき</a></div>` : ''}
  ${needBackup ? `<div class="note warn">前回のバックアップから7日以上たっています。<a href="#settings">設定</a>から書き出してください。</div>` : ''}
  ${menuGrid()}
  ${total === 0 ? `<section class="pad"><details class="note" open style="margin:0"><summary><b>はじめに</b></summary><ol>
    <li>まず下のボタンで、基本2000語を「知っている語」に登録します（本文で知らない語だけが目立つようになります）。</li>
    <li>「読む」で論文（PMID・PDF）やニュース・記事（URL・貼り付け）を取り込み、分からない語をタップして保存します。保存した語は「復習」に出ます。</li>
    <li>毎日ホームの「すぐ始める」を押せば、使える時間に合わせて順番に進めます。</li>
    <li>データは端末の中に保存されます。<a href="#settings">設定</a>でGoogleドライブ同期を使うか、週1回バックアップを書き出してください。</li></ol>
    <p><button class="btn ghost" id="seed">基本2000語を既知語に登録</button> <button class="btn ghost" id="pack">学術表現${PHRASES.length}個を復習に追加</button></p></details></section>` : ''}`;
  const draw = async () => {
    const m = +$('input[name=mins]:checked').value;
    const steps = await buildPlan(m, offset);
    $('#steps').innerHTML = steps.map((st, i) => `<li class="${st.done ? 'done' : ''}"><a href="${st.href}"><span class="sn">${st.done ? '✓' : i + 1}</span><span class="st"><b>${esc(st.title)}</b><small>${esc(st.sub)}</small></span><span class="sa" aria-hidden="true">›</span></a>${i === steps.length - 1 && m > 5 ? '<button class="link swap" id="swap">別の練習</button>' : ''}</li>`).join('');
    const next = steps.find((st) => !st.done);
    $('#go').href = next ? next.href : '#learn';
    $('#go').innerHTML = next ? `すぐ始める<small>${esc(next.title)}</small>` : '今日のメニューは完了<small>ほかの練習を選ぶ</small>';
    $('#go').classList.toggle('ghost', !next);
    $('#swap') && ($('#swap').onclick = async () => { offset++; await setMeta('planOffset', { day: dayKey(), n: offset }); draw(); });
  };
  $('#syncnow') && ($('#syncnow').onclick = () => doSync(true));
  $('#syncnow2') && ($('#syncnow2').onclick = () => doSync(true));
  const lastSync = await getMeta('lastSync', 0);
  view.insertAdjacentHTML('beforeend', `<p class="pad muted small center">データの保護：${cid ? `同期 ${lastSync ? fmtDate(lastSync) : '未実行'}` : '同期なし'}・バックアップ ${lastBackup ? fmtDate(lastBackup) : 'なし'}　<a href="#help-data">データの守り方</a></p>`);
  $$('input[name=mins]').forEach((r) => (r.onchange = async () => { await setMeta('homeMins', +r.value); draw(); }));
  await draw();
  $('#seed') && ($('#seed').onclick = seedBasic);
  $('#pack') && ($('#pack').onclick = addPack);
}
async function seedBasic() {
  const list = await (await fetch('basic2000.json')).json();
  await loadDict(); const n = await markKnown(list);
  await setMeta('seeded', true); toast(`${n}語を既知語に登録しました`);
}
async function addPack() {
  const n = await addPhrasePack();
  toast(n ? `${n}個を追加しました（1日の新規上限ずつ出題）` : 'すでに追加済みです');
}

let libCat = 'all';
let shared = null; // pending data from the share menu (Web Share Target)
function takeShare() {
  const p = new URLSearchParams(location.search);
  if (!p.has('url') && !p.has('text') && !p.has('title')) return;
  shared = { title: p.get('title') || '', text: p.get('text') || '', url: p.get('url') || '' };
  history.replaceState(null, '', location.pathname + '#library');
}
async function library() {
  setTitle('読む');
  await loadDict();
  const all0 = (await all('docs')).sort((a, b) => (b.lastRead || b.createdAt) - (a.lastRead || a.createdAt));
  const catOf = (d) => d.cat || 'paper';
  const docs = libCat === 'all' ? all0 : all0.filter((d) => catOf(d) === libCat);
  const sessions = await all('sessions');
  const covs = await Promise.all(docs.map((d) => coverage(d.paras)));
  const lastCat = await getMeta('lastCat', 'paper'); const useReader = await getMeta('useReader', false);
  const counts = all0.reduce((m, d) => ((m[catOf(d)] = (m[catOf(d)] || 0) + 1), m), {});
  view.innerHTML = `
  <section class="pad">
    <div class="row wrap" style="margin-bottom:12px"><a class="btn ghost" href="#listen">🎧 聞く（ポッドキャスト・音声）</a></div>
    <h2>取り込む</h2>
    <label class="fld">取り込む読み物の種類<select id="cat">${Object.entries(CATS).map(([k, v]) => `<option value="${k}" ${k === lastCat ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <div class="stack" style="margin-top:10px">
    <form id="pm" class="row"><input id="pmid" inputmode="text" placeholder="PMID または DOI（論文）" required><button class="btn">抄録を取得</button></form>
    <form id="uf" class="row"><input id="url" type="url" inputmode="url" placeholder="記事のURL（ニュース・ブログなど）" required><button class="btn">記事を取得</button></form>
    <label class="chk small"><input type="checkbox" id="rdr" ${useReader ? 'checked' : ''}> 直接読めないサイトは読み取りサービス（r.jina.ai）を使う</label>
    <p class="muted small" style="margin:0">オンにすると、そのURLが外部サービスに送られます。有料記事やログインが必要なページは取り込めません。</p>
    </div>
    <label class="btn ghost file">PDFを選ぶ<small>論文・資料など</small><input type="file" id="pdf" accept="application/pdf" hidden></label>
    <label class="btn ghost file">字幕・テキストファイルを選ぶ<small>映画・ドラマの字幕（.srt .vtt）、.txt</small><input type="file" id="tf" accept=".srt,.vtt,.txt,text/plain,text/vtt" hidden></label>
    <details id="ptd"><summary>英文を貼り付ける（記事・SNS・歌詞・映画のセリフなど）</summary><form id="pt" class="stack"><input id="ptt" placeholder="題名（任意）"><textarea id="ptx" rows="6" placeholder="本文を貼り付け。空行で段落を分けます" required></textarea><button class="btn">取り込む</button></form></details>
    <p class="muted small">スマホでは、ブラウザやニュースアプリの「共有」から「論文で英語」を選ぶと、このページに送られます（ホーム画面に追加したアプリのみ）。</p>
    <p id="imsg" class="muted small" role="status"></p>
  </section>
  <section class="pad">
    <h2>読み物一覧</h2>
    <div class="chips" id="catf"><button class="chip ${libCat === 'all' ? 'on' : ''}" data-c="all">すべて ${all0.length}</button>${Object.entries(CATS).filter(([k]) => counts[k]).map(([k, v]) => `<button class="chip ${libCat === k ? 'on' : ''}" data-c="${k}">${v} ${counts[k]}</button>`).join('')}</div>
    <ul class="list docs">${docs.map((d, i) => {
      const ss = sessions.filter((s) => s.docId === d.id).sort((a, b) => b.end - a.end);
      const c = covs[i]; const lvl = c.known >= 0.95 ? 'ok' : c.known >= 0.85 ? 'mid' : 'hard';
      return `<li data-id="${d.id}"><a class="grow" href="#read-${d.id}"><div class="dt">${esc(d.title)}</div>
        <div class="muted small"><span class="ktag">${CATS[catOf(d)]}</span> ${esc(d.source || '')} · ${d.wordCount}語 · 新出${c.newTypes}語${ss[0] ? ` · 前回${ss[0].wpm ?? '–'}語/分` : ''}</div></a>
        <span class="cov ${lvl}" title="既知語カバー率">${pct(c.known)}</span><button class="x" data-a="del" aria-label="削除">×</button></li>`;
    }).join('') || '<li class="muted">まだありません</li>'}</ul>
    <p class="muted small">右の数字は既知語カバー率です。95%以上は辞書なしで読みやすく、85%未満は負荷が高めです（目安）。</p>
  </section>`;
  const msg = (t) => ($('#imsg').textContent = t);
  const cat = () => $('#cat').value;
  $('#cat').onchange = () => setMeta('lastCat', cat());
  $('#rdr').onchange = (e) => setMeta('useReader', e.target.checked);
  $('#catf').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) { libCat = b.dataset.c; library(); } };
  $('#pm').onsubmit = async (e) => {
    e.preventDefault(); msg('PubMedから取得中…');
    try { const r = await fetchAbstract($('#pmid').value); await saveDoc({ ...r, kind: 'abstract', cat: 'paper' }); }
    catch (err) { msg(`取得できませんでした：${err.message || err}。オフラインの場合は「英文を貼り付ける」を使ってください。`); }
  };
  const getUrl = async (url) => {
    msg('記事を取得中…');
    try {
      const r = await fetchArticle(url, { useReader: $('#rdr').checked });
      if (countWords(r.paras) < 30) throw new Error('本文が短すぎるか、取り出せませんでした。本文をコピーして貼り付けてください');
      const c0 = cat(); await saveDoc({ ...r, source: new URL(url).hostname.replace(/^www\./, ''), url, kind: 'web', cat: c0 === 'paper' ? 'news' : c0 });
    } catch (err) { msg(`${err.message || err}`); }
  };
  $('#uf').onsubmit = (e) => { e.preventDefault(); getUrl($('#url').value.trim()); };
  $('#pt').onsubmit = async (e) => { e.preventDefault(); await saveDoc({ ...pastedToDoc($('#ptt').value.trim(), $('#ptx').value), ...($('#ptx').dataset.url ? { url: $('#ptx').dataset.url } : {}), kind: 'text', cat: cat() }); };
  $('#tf').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = fileToDoc(f.name, await f.text());
      if (countWords(d.paras) < 10) throw new Error('英文を取り出せませんでした');
      await saveDoc({ ...d, kind: 'file', cat: d.cat === 'movie' ? 'movie' : cat() });
    } catch (err) { msg(`${err.message || err}`); }
  };
  $('#pdf').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    msg('PDFから文字を取り出しています…');
    try {
      const { extractPdf } = await import('./pdf.js');
      const r = await extractPdf(f, (p, n) => msg(`PDFを解析中… ${p}/${n}ページ`));
      if (countWords(r.paras) < 50) throw new Error('文字を取り出せませんでした（スキャン画像のPDFの可能性があります）');
      await saveDoc({ title: r.title || f.name.replace(/\.pdf$/i, ''), source: `PDF · ${r.numPages}ページ`, paras: r.paras, pdf: f, kind: 'pdf', cat: cat() });
    } catch (err) { msg(`${err.message || err}`); }
  };
  $('.docs').onclick = async (e) => {
    if (e.target.dataset.a !== 'del') return;
    const li = e.target.closest('li'); const d = docs.find((x) => x.id === li.dataset.id);
    if (await confirmBox(`「${d.title.slice(0, 40)}」を削除しますか（保存した語は残ります）`, '削除')) { await del('docs', d.id); library(); }
  };
  if (shared) {
    const sh = shared; shared = null;
    const url = sh.url || (sh.text.match(/https?:\/\/\S+/) || [])[0] || '';
    const body = sh.text.replace(/https?:\/\/\S+/g, '').trim();
    if (countWords([{ text: body }]) >= 25) {
      $('#ptd').open = true; $('#ptt').value = sh.title; $('#ptx').value = body; if (url) $('#ptx').dataset.url = url;
      msg('共有された英文を下に入れました。種類を選んで「取り込む」を押してください。'); $('#ptd').scrollIntoView({ block: 'center' });
    } else if (url) { $('#url').value = url; if ($('#cat').value === 'paper') $('#cat').value = 'news'; getUrl(url); }
    else msg('共有された内容から英文やURLを見つけられませんでした');
  }
}
async function saveDoc(d) {
  const doc = { id: uid(), createdAt: Date.now(), ...d, wordCount: countWords(d.paras) };
  doc.coverage = (await coverage(doc.paras)).known;
  await put('docs', doc);
  location.hash = `#read-${doc.id}`;
}

async function settingsView() {
  setTitle('設定');
  const s = await settings();
  let persisted = false; try { persisted = await navigator.storage?.persisted?.(); } catch {}
  const lastBackup = await getMeta('lastBackup', 0);
  const lastSync = await getMeta('lastSync', 0); const cid = await clientId();
  view.innerHTML = `
  <section class="pad stack">
    <h2>復習</h2>
    <label class="fld">1日の新規カード上限 <input type="number" id="npd" min="0" max="100" value="${s.newPerDay}"></label>
    <label class="fld">目標の記憶保持率（FSRS） <select id="ret">${[0.85, 0.9, 0.95].map((v) => `<option value="${v}" ${v === s.retention ? 'selected' : ''}>${v * 100}%${v === 0.9 ? '（標準）' : ''}</option>`).join('')}</select></label>
    <label class="fld">読み上げの速さ <input type="range" id="tts" min="0.6" max="1.2" step="0.05" value="${s.ttsRate}"></label>
    <label class="chk"><input type="checkbox" id="hln" ${s.hlNew ? 'checked' : ''}> 本文で新出語に下線を引く</label>
    <label class="chk"><input type="checkbox" id="ak" ${s.autoKnown ? 'checked' : ''}> 読了時、タップしなかった新出語を既知にする（初期値）</label>
    <div class="row wrap"><button class="btn ghost" id="seed2">基本2000語を既知語に登録</button><button class="btn ghost" id="pack2">学術表現を復習に追加</button></div>
  </section>
  <section class="pad stack">
    <h2>同期（Googleドライブ）</h2>
    <p class="muted">スマホとPCで同じデータを使えます。自分のGoogleドライブの、このアプリ専用の非公開領域に保存します。論文PDFと録音は同期しません。前回の同期：${lastSync ? fmtDate(lastSync) + ' ' + new Date(lastSync).toTimeString().slice(0, 5) : 'なし'}</p>
    <label class="fld">GoogleのクライアントID<input id="gcid" value="${esc(cid)}" placeholder="xxxx.apps.googleusercontent.com" autocomplete="off"></label>
    <label class="chk"><input type="checkbox" id="asy" ${s.autoSync !== false ? 'checked' : ''}> 自動で同期する（Googleのログインは約1時間で切れます。切れていたら次のタップでログインし直して同期します。ログイン画面が一瞬出ることがあります。開いている間は10分ごと・閉じるときにも同期）</label>
    <button class="btn" id="syncs">今すぐ同期する</button>
    ${cid ? `<button class="btn ghost" id="cidlink">クライアントIDの復元用リンクをコピー</button><p class="muted small">IDが消えたときは、このリンクを開くだけで入れ直せます。IDは「#」の後ろに入るので、リンクを開いてもGitHubのサーバーには送られません。リンクは自分だけが見られる所に保存してください。</p>` : ''}
    ${(() => { const r = lsLog('eigo.cidRestored'), w = lsLog('eigo.idbLost'); return r.length || w.length ? `<p class="muted small">この端末の記録：クライアントIDを自動で戻した ${r.length}回${r.length ? `（最終 ${fmtDate(r.at(-1))}）` : ''}・ブラウザ内のデータベースが消えていた ${w.length}回${w.length ? `（最終 ${fmtDate(w.at(-1))}）` : ''}</p>` : ''; })()}
  </section>
  <section class="pad stack">
    <h2>バックアップ</h2>
    <p class="muted">データはこの端末のブラウザ内だけに保存されています。前回の書き出し：${lastBackup ? fmtDate(lastBackup) : 'なし'}。保存領域の保護：${persisted ? '有効' : '未設定'}</p>
    <label class="chk"><input type="checkbox" id="wpdf"> PDFも含める（ファイルが大きくなります）</label>
    <div class="row wrap"><button class="btn" id="exp">バックアップを書き出す</button><label class="btn ghost file">復元する<input type="file" id="imp" accept="application/json" hidden></label></div>
    <button class="btn ghost" id="anki">Anki用CSVを書き出す</button>
    ${persisted ? '' : '<button class="btn ghost" id="pers">保存領域の保護を申請する</button>'}
    <h2 style="margin-top:12px">オフライン</h2>
    <p class="muted small">英英辞典（WordNet）と医学用語の定義（MeSH）は、調べた文字の分だけ端末に保存されます。電波のない所でも全部使いたいときはダウンロードしてください（約37MB）。</p>
    <button class="btn ghost" id="dlall">辞書をオフライン用にダウンロード</button><p class="muted small" id="dlmsg"></p>
    <p><a href="#help">使い方・ヘルプ</a></p>
    <p class="muted small">録音はバックアップに含まれません。辞書データ：EJDict（パブリックドメイン）、WordNet 3.1（Princeton）、MeSH 2026（NLM）。<a href="DATA-LICENSES.txt" target="_blank" rel="noopener">データの出典とライセンス</a></p>
  </section>`;
  const save = async () => setMeta('settings', { newPerDay: +$('#npd').value, retention: +$('#ret').value, ttsRate: +$('#tts').value, hlNew: $('#hln').checked, autoKnown: $('#ak').checked, autoSync: $('#asy').checked });
  $('#gcid').onchange = async (e) => { await saveClientId(e.target.value); toast('クライアントIDを保存しました'); };
  $('#syncs').onclick = async () => { await saveClientId($('#gcid').value); await doSync(true); };
  $('#cidlink') && ($('#cidlink').onclick = async () => {
    const url = location.href.split('#')[0] + '#cid=' + encodeURIComponent(await clientId());
    try { await navigator.clipboard.writeText(url); toast('復元用リンクをコピーしました。自分だけが見られる所（Googleキープ等）に保存してください', 5000); }
    catch { prompt('このリンクをコピーして保存してください', url); }
  });
  $$('#view input, #view select').forEach((el) => !['imp', 'wpdf', 'gcid', 'pcat'].includes(el.id) && (el.onchange = () => save().then(() => toast('保存しました'))));
  $('#seed2').onclick = seedBasic; $('#pack2').onclick = addPack;
  $('#exp').onclick = async () => {
    const data = await exportAll({ withPdf: $('#wpdf').checked });
    download(`eigo-backup-${dayKey()}.json`, JSON.stringify(data), 'application/json');
    await setMeta('lastBackup', Date.now()); toast('書き出しました');
  };
  $('#imp').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (!(await confirmBox('今のデータを消して、バックアップの内容に置き換えます。よろしいですか', '復元'))) return;
    try { await importAll(JSON.parse(await f.text())); resetWordMap(); toast('復元しました'); location.hash = '#home'; }
    catch (err) { toast(`復元できませんでした：${err.message}`); }
  };
  $('#anki').onclick = async () => {
    const cards = await all('cards');
    const q = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
    const rows = cards.map((c) => c.kind === 'cloze' ? [c.sent.replace(new RegExp(c.answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '_____'), `${c.answer} ${c.meaning || ''}`]
      : c.kind === 'ja2en' ? [c.ja, c.en] : c.kind === 'en2ja' ? [c.en, `${c.ja}<br>${c.ex || ''}`] : c.kind === 'mcq' ? [`${c.q}<br>${c.choices.join(' / ')}`, `${c.choices[c.ans]}<br>${c.expl || ''}`] : c.kind === 'fix' ? [c.orig, c.fixed] : [c.sent, c.note || '']);
    download(`eigo-anki-${dayKey()}.csv`, '﻿' + rows.map((r) => r.map(q).join(',')).join('\n'), 'text/csv');
  };
  $('#dlall').onclick = async () => {
    if (!('caches' in window)) return toast('このブラウザはオフライン保存に対応していません');
    if (!navigator.onLine) return toast('オフラインです。電波のある所で行ってください');
    const files = ['wn', 'mesh'].flatMap((d) => [...'abcdefghijklmnopqrstuvwxyz_'].map((c) => `${d}/${c}.json`));
    const cache = await caches.open('dict-shards'); let n = 0, fail = 0;
    for (const f of files) {
      const url = new URL(f, location.href).href;
      try { if (!(await cache.match(url))) { const r = await fetch(url); if (r.ok) await cache.put(url, r); else if (r.status !== 404) fail++; } } catch { fail++; }
      $('#dlmsg').textContent = `ダウンロード中… ${++n}/${files.length}`;
    }
    $('#dlmsg').textContent = fail ? `${fail}個のファイルを保存できませんでした。もう一度押すと続きから保存します` : '辞書をオフライン用に保存しました';
  };
  $('#pers') && ($('#pers').onclick = async () => { const ok = await navigator.storage?.persist?.(); toast(ok ? '保護が有効になりました' : 'ブラウザに許可されませんでした。ホーム画面に追加すると許可されやすくなります'); settingsView(); });
}

let syncing = false;
async function doSync(interactive, auto = false) {
  if (syncing) return; syncing = true;
  try {
    if (!signedIn()) { if (!interactive && !auto) return; await signIn(); }
    if (interactive) toast('同期中…', 8000);
    const r = await sync();
    if (interactive || r.pulled) toast(r.pulled ? `同期しました（${r.pulled}件を取り込み）` : '同期しました');
    if (r.pulled && ['', '#home', '#library', '#stats', '#learn', '#words', '#settings'].includes(location.hash)) route();
  } catch (err) { if (interactive || auto) toast(auto ? `自動同期できませんでした：${err.message || err}` : err.message || String(err), 5000); console.warn(err); }
  finally { syncing = false; }
}
// Google's sign-in lasts about an hour (kept across reloads). When it has run out, the next tap signs in again
// (a popup may flash; it needs a tap because browsers block popups otherwise). At most once every 30 minutes.
let tapTry = 0;
document.addEventListener('pointerdown', async () => {
  if (Date.now() - tapTry < 30 * 60000 || !navigator.onLine || signedIn()) return;
  tapTry = Date.now();
  const [cid, s, last] = await Promise.all([clientId(), settings(), getMeta('lastSync', 0)]);
  if (!cid || s.autoSync === false || Date.now() - last < 30 * 60000) return;
  doSync(false, true);
}, { capture: true });
setInterval(() => { if (signedIn() && !document.hidden && navigator.onLine) doSync(false); }, 10 * 60000);
document.addEventListener('visibilitychange', () => { if (document.hidden && signedIn()) doSync(false); });

let leave = null;
async function route() {
  closeSheet(); closeModal();
  if (leave) { leave(); leave = null; }
  const h = location.hash.slice(1) || 'home';
  const LEARN = ['learn', 'talk', 'words', 'courses', 'grammar', 'idioms', 'roots', 'er', 'dict', 'oneshot', 'roleplay', 'pron', 'write', 'measure', 'listen'];
  const tab = h.startsWith('read-') ? 'library' : h === 'quick' ? 'review' : h === 'settings' || h.startsWith('help') ? 'home' : LEARN.includes(h) || /^(course|gram|rp|write|pod)-/.test(h) ? 'learn' : h;
  $$('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.t === tab));
  document.body.classList.toggle('reading', h.startsWith('read-'));
  window.scrollTo(0, 0);
  try {
    if (h === 'home') await home();
    else if (h === 'library') await library();
    else if (h.startsWith('read-')) { await renderReader(view, h.slice(5)); leave = leaveReader; }
    else if (h === 'review') { await renderReview(view); leave = leaveReview; }
    else if (h === 'quick') { await renderReview(view, { minutes: 5 }); leave = leaveReview; }
    else if (h === 'talk') { await renderTalk(view); leave = leaveTalk; }
    else if (h === 'stats') await renderStats(view);
    else if (h === 'words') await renderWordbook(view);
    else if (h === 'learn') await renderLearn(view);
    else if (h === 'courses') await renderCourses(view);
    else if (h.startsWith('course-')) await renderCourse(view, h.slice(7));
    else if (h === 'grammar') await renderGrammar(view);
    else if (h.startsWith('gram-')) await renderGram(view, h.slice(5));
    else if (h === 'idioms') await renderIdioms(view);
    else if (h === 'roots') await renderPack(view, 'roots');
    else if (h === 'er') { await renderEr(view); leave = stopListening; }
    else if (h === 'dict') await renderDictation(view);
    else if (h === 'oneshot') await renderOneShot(view);
    else if (h === 'write') await renderWrite(view);
    else if (h.startsWith('write-')) { await renderWriteOne(view, h.slice(6)); leave = stopListening; }
    else if (h === 'measure') await renderMeasure(view);
    else if (h === 'listen') { await renderListen(view); leave = leaveListen; }
    else if (h.startsWith('pod-')) { await renderPod(view, h.slice(4)); leave = leaveListen; }
    else if (h === 'roleplay') await renderRoleplay(view);
    else if (h.startsWith('rp-')) { await renderRp(view, h.slice(3)); leave = stopListening; }
    else if (h === 'pron') { await renderPron(view); leave = stopListening; }
    else if (h === 'settings') await settingsView();
    else if (h === 'help' || h.startsWith('help-')) await renderHelp(view, h.slice(5));
    else await home();
    markVisit(h);
  } catch (err) {
    console.error(err);
    view.innerHTML = `<p class="pad">エラーが起きました：${esc(err.message || String(err))}</p>`;
  }
}
window.addEventListener('hashchange', route);
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeSheet(); closeModal(); } });
document.addEventListener('click', (e) => { const s = $('#sheet'); if (!s.hidden && !s.contains(e.target) && !e.target.closest('.w')) closeSheet(); }, true);
// a recovery link (#cid=...) puts the client ID back; the part after # never leaves the device
if (location.hash.startsWith('#cid=')) {
  const v = decodeURIComponent(location.hash.slice(5));
  history.replaceState(null, '', location.pathname + location.search + '#settings');
  saveClientId(v).then(() => { toast('クライアントIDを入れ直しました。「今すぐ同期する」でデータを戻せます', 5000); route(); });
}
storageCheck();
takeShare();
// offline indicator
const netUi = () => { $('#net').hidden = navigator.onLine; document.body.classList.toggle('offline', !navigator.onLine); };
window.addEventListener('online', netUi); window.addEventListener('offline', netUi); netUi();
// ask the browser not to evict our data (Chrome grants this silently for installed / engaged sites)
(async () => { try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch {} })();
loadDict();
route();
