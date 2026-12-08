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
import { clientId, signIn, signedIn, sync } from './sync.js';
import { $, $$, toast, setTitle, closeSheet, closeModal, confirmBox, download, fmtMin, fmtDate, fmtClock } from './ui.js';

const view = $('#view');
const pct = (x) => `${Math.round(x * 100)}%`;

async function home() {
  const cid = await clientId();
  setTitle('論文で英語', `${cid ? '<button class="icon-btn" id="syncb" aria-label="同期">⟳</button>' : ''}<a class="icon-btn" href="#settings" aria-label="設定">⚙</a>`);
  $('#syncb') && ($('#syncb').onclick = () => doSync(true));
  const { due, fresh, total } = await queue();
  const { days } = await activity();
  const active = await getMeta('activeRead');
  const adoc = active ? await get('docs', active.docId) : null;
  const lastBackup = await getMeta('lastBackup', 0);
  const total2 = (await all('words')).length;
  const needBackup = total2 > 20 && Date.now() - lastBackup > 7 * 86400000;
  view.innerHTML = `
  <section class="hero">
    <div class="today"><b>${due + fresh}</b><span>今日の復習（期日 ${due}・新規 ${fresh}）</span></div>
    <div class="today"><b>${streak(days)}</b><span>日連続</span></div>
    <div class="today"><b>${fmtMin(days.get(dayKey()) || 0)}</b><span>今日の学習</span></div>
  </section>
  ${needBackup ? `<div class="note warn">前回のバックアップから7日以上たっています。<a href="#settings">設定</a>から書き出してください。</div>` : ''}
  <section class="pad actions">
    <a class="btn big" href="#review">復習する</a>
    <a class="btn big alt" href="#quick">5分モード<small>当直明け・忙しい日</small></a>
    ${adoc ? `<a class="btn big ghost" href="#read-${adoc.id}">続きを読む<small>${esc(adoc.title.slice(0, 40))}・${fmtClock(active.ms)}</small></a>` : ''}
    <a class="btn big ghost" href="#library">論文・抄録を読む</a>
    <a class="btn big ghost" href="#words">単語帳・教材<small>一般単語・会話フレーズ・自分で追加</small></a>
  </section>
  ${total === 0 ? `<section class="pad note"><b>はじめに</b><ol>
    <li>「読む」でPMIDを入れて抄録を取り込むか、論文PDFを選びます。</li>
    <li>時間を測りながら読み、分からない語をタップしてA（医学用語）・B（学術語）・C（構文）・D（一般語句）に分けて保存します。</li>
    <li>保存した語は文ごと「復習」に出ます。毎日数分ずつ解きます。</li>
    <li>一般的な単語や会話フレーズは「単語帳・教材」から追加できます。</li>
    <li>データは端末の中に保存されます。<a href="#settings">設定</a>でGoogleドライブ同期を使うか、週1回バックアップを書き出してください。</li></ol>
    <p><button class="btn ghost" id="seed">基本2000語を既知語に登録</button> <button class="btn ghost" id="pack">学術表現${PHRASES.length}個を復習に追加</button></p></section>` : ''}`;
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

async function library() {
  setTitle('読む');
  await loadDict();
  const docs = (await all('docs')).sort((a, b) => (b.lastRead || b.createdAt) - (a.lastRead || a.createdAt));
  const sessions = await all('sessions');
  const covs = await Promise.all(docs.map((d) => coverage(d.paras)));
  view.innerHTML = `
  <section class="pad">
    <h2>取り込む</h2>
    <form id="pm" class="row"><input id="pmid" inputmode="text" placeholder="PMID または DOI" required><button class="btn">抄録を取得</button></form>
    <label class="btn ghost file">論文PDFを選ぶ<input type="file" id="pdf" accept="application/pdf" hidden></label>
    <details><summary>英文を貼り付ける</summary><form id="pt" class="stack"><input id="ptt" placeholder="題名（任意）"><textarea id="ptx" rows="6" placeholder="抄録や本文を貼り付け。空行で段落を分けます" required></textarea><button class="btn">取り込む</button></form></details>
    <p id="imsg" class="muted small"></p>
  </section>
  <section class="pad">
    <h2>論文一覧</h2>
    <ul class="list docs">${docs.map((d, i) => {
      const ss = sessions.filter((s) => s.docId === d.id).sort((a, b) => b.end - a.end);
      const c = covs[i]; const lvl = c.known >= 0.95 ? 'ok' : c.known >= 0.85 ? 'mid' : 'hard';
      return `<li data-id="${d.id}"><a class="grow" href="#read-${d.id}"><div class="dt">${esc(d.title)}</div>
        <div class="muted small">${esc(d.source || '')} · ${d.wordCount}語 · 新出${c.newTypes}語${ss[0] ? ` · 前回${ss[0].wpm ?? '–'}語/分` : ''}</div></a>
        <span class="cov ${lvl}" title="既知語カバー率">${pct(c.known)}</span><button class="x" data-a="del" aria-label="削除">×</button></li>`;
    }).join('') || '<li class="muted">まだありません</li>'}</ul>
    <p class="muted small">右の数字は既知語カバー率です。95%以上は辞書なしで読みやすく、85%未満は負荷が高めです（目安）。</p>
  </section>`;
  const msg = (t) => ($('#imsg').textContent = t);
  $('#pm').onsubmit = async (e) => {
    e.preventDefault(); msg('PubMedから取得中…');
    try { const r = await fetchAbstract($('#pmid').value); await saveDoc({ ...r, kind: 'abstract' }); }
    catch (err) { msg(`取得できませんでした：${err.message || err}。オフラインの場合は「英文を貼り付ける」を使ってください。`); }
  };
  $('#pt').onsubmit = async (e) => { e.preventDefault(); await saveDoc({ ...pastedToDoc($('#ptt').value.trim(), $('#ptx').value), kind: 'text' }); };
  $('#pdf').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    msg('PDFから文字を取り出しています…');
    try {
      const { extractPdf } = await import('./pdf.js');
      const r = await extractPdf(f, (p, n) => msg(`PDFを解析中… ${p}/${n}ページ`));
      if (countWords(r.paras) < 50) throw new Error('文字を取り出せませんでした（スキャン画像のPDFの可能性があります）');
      await saveDoc({ title: r.title || f.name.replace(/\.pdf$/i, ''), source: `PDF · ${r.numPages}ページ`, paras: r.paras, pdf: f, kind: 'pdf' });
    } catch (err) { msg(`${err.message || err}`); }
  };
  $('.docs').onclick = async (e) => {
    if (e.target.dataset.a !== 'del') return;
    const li = e.target.closest('li'); const d = docs.find((x) => x.id === li.dataset.id);
    if (await confirmBox(`「${d.title.slice(0, 40)}」を削除しますか（保存した語は残ります）`, '削除')) { await del('docs', d.id); library(); }
  };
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
    <button class="btn" id="syncs">今すぐ同期する</button>
  </section>
  <section class="pad stack">
    <h2>バックアップ</h2>
    <p class="muted">データはこの端末のブラウザ内だけに保存されています。前回の書き出し：${lastBackup ? fmtDate(lastBackup) : 'なし'}。保存領域の保護：${persisted ? '有効' : '未設定'}</p>
    <label class="chk"><input type="checkbox" id="wpdf"> PDFも含める（ファイルが大きくなります）</label>
    <div class="row wrap"><button class="btn" id="exp">バックアップを書き出す</button><label class="btn ghost file">復元する<input type="file" id="imp" accept="application/json" hidden></label></div>
    <button class="btn ghost" id="anki">Anki用CSVを書き出す</button>
    ${persisted ? '' : '<button class="btn ghost" id="pers">保存領域の保護を申請する</button>'}
    <p class="muted small">録音はバックアップに含まれません。辞書データ：EJDict（パブリックドメイン）。</p>
  </section>`;
  const save = async () => setMeta('settings', { newPerDay: +$('#npd').value, retention: +$('#ret').value, ttsRate: +$('#tts').value, hlNew: $('#hln').checked, autoKnown: $('#ak').checked });
  $('#gcid').onchange = async (e) => { await setMeta('gClientId', e.target.value.trim()); toast('クライアントIDを保存しました'); };
  $('#syncs').onclick = async () => { await setMeta('gClientId', $('#gcid').value.trim()); await doSync(true); };
  $$('#view input, #view select').forEach((el) => !['imp', 'wpdf', 'gcid'].includes(el.id) && (el.onchange = () => save().then(() => toast('保存しました'))));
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
      : c.kind === 'ja2en' ? [c.ja, c.en] : c.kind === 'en2ja' ? [c.en, `${c.ja}<br>${c.ex || ''}`] : [c.sent, c.note || '']);
    download(`eigo-anki-${dayKey()}.csv`, '﻿' + rows.map((r) => r.map(q).join(',')).join('\n'), 'text/csv');
  };
  $('#pers') && ($('#pers').onclick = async () => { const ok = await navigator.storage?.persist?.(); toast(ok ? '保護が有効になりました' : 'ブラウザに許可されませんでした。ホーム画面に追加すると許可されやすくなります'); settingsView(); });
}

let syncing = false;
async function doSync(interactive) {
  if (syncing) return; syncing = true;
  try {
    if (!signedIn()) { if (!interactive) return; await signIn(); }
    if (interactive) toast('同期中…', 8000);
    const r = await sync();
    if (interactive || r.pulled) toast(r.pulled ? `同期しました（${r.pulled}件を取り込み）` : '同期しました');
    if (r.pulled && !location.hash.startsWith('#read-') && location.hash !== '#review' && location.hash !== '#quick') route();
  } catch (err) { if (interactive) toast(err.message || String(err), 5000); console.warn(err); }
  finally { syncing = false; }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && signedIn()) doSync(false); });

let leave = null;
async function route() {
  closeSheet(); closeModal();
  if (leave) { leave(); leave = null; }
  const h = location.hash.slice(1) || 'home';
  const tab = h.startsWith('read-') ? 'library' : h === 'quick' || h === 'words' ? 'review' : h === 'settings' ? 'home' : h;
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
    else if (h === 'settings') await settingsView();
    else await home();
  } catch (err) {
    console.error(err);
    view.innerHTML = `<p class="pad">エラーが起きました：${esc(err.message || String(err))}</p>`;
  }
}
window.addEventListener('hashchange', route);
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeSheet(); closeModal(); } });
document.addEventListener('click', (e) => { const s = $('#sheet'); if (!s.hidden && !s.contains(e.target) && !e.target.closest('.w')) closeSheet(); }, true);
loadDict();
route();
