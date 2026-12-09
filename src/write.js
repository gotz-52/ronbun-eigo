// Output practice: write or speak in English, make a correction request to paste into Claude,
// then paste the corrected text back and turn the fixes into review cards.
import { all, get, put, del, uid } from './db.js';
import { addCard } from './srs.js';
import { sentences } from './text.js';
import { canListen, listen } from './speak.js';
import { $, $$, esc, setTitle, toast, confirmBox, fmtDate } from './ui.js';

const back = `<a class="btn sm ghost topb" href="#learn">‹ 学ぶ</a>`;
const TASKS = {
  summary: { name: '読んだ抄録を英語で3行に要約', hint: '目的・方法・結果を1文ずつ。本文の言い回しを写さず、自分の言葉で。', needDoc: true },
  case: { name: '症例を英語でプレゼン', hint: '年齢・性別・主訴・経過・所見・診断・治療を5〜8文で。氏名・日付・施設名など個人が分かる情報は書かないでください（外部のAIに送るため）。' },
  diary: { name: '今日のできごと（日記）', hint: '3〜6文。うまく言えない部分は日本語のまま（ ）に入れてもかまいません。' },
  free: { name: '自由（メール・会話の準備など）', hint: '書きたいことを英語で。目的や相手を1行目に日本語で書くと、添削が的確になります。' },
};
const splitS = (t) => { const out = []; for (const p of t.split(/\n+/)) for (const [a, b] of sentences(p)) { const x = p.slice(a, b).trim(); if (x) out.push(x); } return out; };
const toks = (t) => t.toLowerCase().replace(/[’]/g, "'").match(/[a-z0-9']+/g) || [];
function sim(a, b) {
  const x = toks(a), y = toks(b); if (!x.length || !y.length) return 0;
  const dp = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0));
  for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) dp[i][j] = x[i - 1] === y[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return (2 * dp[x.length][y.length]) / (x.length + y.length);
}
// word diff: returns html of corrected text with inserted words marked, and removed words struck
export function diffHtml(a, b) {
  const x = a.split(/\s+/).filter(Boolean), y = b.split(/\s+/).filter(Boolean);
  const n = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, '');
  const dp = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) dp[i][j] = n(x[i]) === n(y[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && n(x[i]) === n(y[j])) { out.push(esc(y[j])); i++; j++; }
    else if (j < y.length && (i >= x.length || dp[i][j + 1] >= dp[i + 1][j])) { out.push(`<ins>${esc(y[j])}</ins>`); j++; }
    else { out.push(`<del>${esc(x[i])}</del>`); i++; }
  }
  return out.join(' ');
}
// pair each corrected sentence with the most similar original sentence; keep changed pairs
export function fixPairs(orig, corrected) {
  const os = splitS(orig), cs = splitS(corrected);
  const pairs = [];
  for (const c of cs) {
    let best = null, bs = 0;
    for (const o of os) { const v = sim(o, c); if (v > bs) { bs = v; best = o; } }
    if (best && bs >= 0.35 && toks(best).join(' ') !== toks(c).join(' ')) pairs.push([best, c]);
  }
  return pairs;
}
export function extractCorrected(reply) {
  const m = reply.match(/#+\s*修正版[^\n]*\n([\s\S]*?)(?:\n#+\s|\n\d+\.\s|$)/);
  return (m ? m[1] : reply).replace(/^[>\-*\s]+/gm, '').trim();
}
function prompt(w, doc) {
  const T = TASKS[w.task];
  const L = ['次の英文を添削してください。私は日本の救急科の専攻医で、目標は医学論文を楽に読めることと日常会話です。', '', `課題：${T.name}`];
  if (doc) L.push(`元の資料：${doc.title}`, '', doc.paras.map((p) => p.text).join('\n').slice(0, 2500));
  L.push('', '## 私の英文', w.text.trim(), '', '## お願い',
    '1. 「### 修正版」という見出しの下に、自然で正確に直した全文を英語だけで書く',
    '2. 重要な直しを3〜5点、日本語で短く説明する（文法・語法・より自然な言い方）',
    `3. ${w.task === 'summary' ? '要約として内容に誤りや抜けがあれば指摘する' : w.task === 'case' ? '症例プレゼンとして順序や医学用語の使い方を指摘する' : '覚えておくと良い表現を2〜3個挙げる'}`);
  return L.join('\n');
}
async function copyText(t, okMsg) {
  try { await navigator.clipboard.writeText(t); toast(okMsg, 3500); return true; } catch { return false; }
}

export async function renderWrite(view) {
  setTitle('英作文・添削', back);
  const notes = (await all('notes')).filter((n) => n.type === 'writing').sort((a, b) => b.createdAt - a.createdAt);
  view.innerHTML = `<section class="pad"><p class="muted small">英語で書く（または話して書き起こす）→「添削依頼をコピー」→ Claudeのチャットに貼る → 返ってきた添削を「添削結果を貼る」に入れると、直された文が復習カードになります。</p>
    <div class="stack">${Object.entries(TASKS).map(([k, t]) => `<a class="btn ghost" href="#write-new-${k}">${esc(t.name)}</a>`).join('')}</div></section>
    <section class="pad"><h2>これまでの英作文</h2><ul class="list">${notes.map((n) => `<li><a class="grow" href="#write-${n.id}"><div class="dt">${esc(TASKS[n.task]?.name || '')}</div><div class="muted small">${fmtDate(n.createdAt)} · ${n.text.split(/\s+/).length}語 · ${n.corrected ? `添削済み（直し${n.fixes || 0}文）` : '未添削'}</div><div class="small en">${esc(n.text.slice(0, 80))}</div></a></li>`).join('') || '<li class="muted">まだありません</li>'}</ul></section>`;
}

export async function renderWriteOne(view, arg) {
  let w;
  if (arg.startsWith('new-')) w = { id: uid(), type: 'writing', task: arg.slice(4), text: '', createdAt: Date.now() };
  else w = await get('notes', arg);
  if (!w || !TASKS[w.task]) { view.innerHTML = '<p class="pad">見つかりません</p>'; return; }
  const T = TASKS[w.task];
  setTitle(T.name, '<a class="btn sm ghost topb" href="#write">‹ 一覧</a>');
  const docs = T.needDoc ? (await all('docs')).sort((a, b) => (b.lastRead || b.createdAt) - (a.lastRead || a.createdAt)).slice(0, 20) : [];
  view.innerHTML = `<section class="pad stack">
    <p class="muted small">${esc(T.hint)}</p>
    ${T.needDoc ? `<label class="fld">要約する読み物<select id="wdoc">${docs.map((d) => `<option value="${d.id}" ${d.id === w.docId ? 'selected' : ''}>${esc(d.title.slice(0, 60))}</option>`).join('') || '<option value="">（読み物がありません）</option>'}</select></label>` : ''}
    <textarea id="wtx" rows="8" placeholder="ここに英語で書く" autocapitalize="sentences" spellcheck="true">${esc(w.text)}</textarea>
    <div class="row wrap">${canListen() ? '<button class="btn ghost" id="wmic">🎙 話して入力</button>' : ''}<span class="muted small" id="wcnt"></span></div>
    <div class="row wrap"><button class="btn" id="wcopy">添削依頼をコピー</button>${navigator.share ? '<button class="btn ghost" id="wshare">共有…</button>' : ''}<button class="btn ghost" id="wsave">保存</button>${arg.startsWith('new-') ? '' : '<button class="btn ghost" id="wdel">削除</button>'}</div>
    <pre id="wprompt" class="rpt" hidden></pre>
  </section>
  <section class="pad stack"><h2>添削結果を貼る</h2>
    <p class="muted small">Claudeの返事をまるごと貼ってください。「### 修正版」の部分を自動で取り出します。</p>
    <textarea id="wfix" rows="6" placeholder="添削の返事を貼り付け">${esc(w.reply || '')}</textarea>
    <button class="btn" id="wapply">比べて復習に追加</button>
    <div id="wres"></div></section>`;
  const cnt = () => ($('#wcnt').textContent = `${($('#wtx').value.match(/[A-Za-z]+/g) || []).length}語`); cnt();
  $('#wtx').oninput = cnt;
  const save = async () => { w.text = $('#wtx').value; if ($('#wdoc')) w.docId = $('#wdoc').value; if (!w.text.trim()) return false; await put('notes', w); if (arg.startsWith('new-')) history.replaceState(null, '', '#write-' + w.id); return true; };
  const doc = async () => (T.needDoc && $('#wdoc')?.value ? get('docs', $('#wdoc').value) : null);
  if ($('#wmic')) $('#wmic').onclick = async () => {
    $('#wmic').textContent = '🎙 聞いています…';
    try { const [t] = await listen(); const v = $('#wtx').value; $('#wtx').value = (v && !/\s$/.test(v) ? v + ' ' : v) + t.charAt(0).toUpperCase() + t.slice(1) + '. '; cnt(); }
    catch (err) { toast(err.message, 3500); }
    $('#wmic').textContent = '🎙 話して入力';
  };
  $('#wsave').onclick = async () => { if (await save()) toast('保存しました'); };
  $('#wcopy').onclick = async () => {
    if (!(await save())) return toast('英文を書いてください');
    const t = prompt(w, await doc());
    if (!(await copyText(t, 'コピーしました。Claudeのチャットに貼り付けてください'))) { $('#wprompt').textContent = t; $('#wprompt').hidden = false; toast('自動でコピーできませんでした。表示した文章をコピーしてください', 4000); }
  };
  if ($('#wshare')) $('#wshare').onclick = async () => { if (!(await save())) return; try { await navigator.share({ title: '英作文の添削依頼', text: prompt(w, await doc()) }); } catch { /* cancelled */ } };
  if ($('#wdel')) $('#wdel').onclick = async () => { if (await confirmBox('この英作文を削除しますか', '削除')) { await del('notes', w.id); location.hash = '#write'; } };
  const showRes = (pairs, corr) => {
    $('#wres').innerHTML = `<h3>修正版との違い</h3><p class="cmp diff">${diffHtml(w.text, corr)}</p>
      <p class="muted small"><ins>追加・変更</ins>　<del>削除</del></p>
      ${pairs.length ? `<p>直された文 ${pairs.length}文を「直すと？」カードとして復習に入れました。</p>` : '<p>直された文はありませんでした。</p>'}`;
  };
  $('#wapply').onclick = async () => {
    const reply = $('#wfix').value.trim(); if (!reply) return toast('添削の返事を貼ってください');
    await save();
    const corr = extractCorrected(reply); const pairs = fixPairs(w.text, corr);
    const have = new Set((await all('cards')).filter((c) => c.kind === 'fix').map((c) => c.orig));
    for (const [o, c] of pairs) if (!have.has(o)) await addCard({ kind: 'fix', orig: o, fixed: c, deck: 'write' });
    w.reply = reply; w.corrected = corr; w.fixes = pairs.length; await put('notes', w);
    showRes(pairs, corr);
  };
  if (w.corrected) $('#wres').innerHTML = `<h3>修正版との違い</h3><p class="cmp diff">${diffHtml(w.text, w.corrected)}</p>`;
}
