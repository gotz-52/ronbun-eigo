import { all, put, del, settings } from './db.js';
import { addCard } from './srs.js';
import { wordMap, saveWord, resetWordMap } from './words.js';
import { DECKS } from './decks.js';
import { PHRASES } from './phrases.js';
import { $, $$, esc, setTitle, sheet, closeSheet, toast, confirmBox, speak } from './ui.js';

export const CLS = { A: '医学用語', B: '学術語', C: '構文', D: '一般語句' };
let filter = 'learning', query = '';

export async function addPhrasePack() {
  const cards = await all('cards'); const have = new Set(cards.filter((c) => c.deck === 'academic' || (c.kind === 'en2ja' && !c.wordKey && !c.deck)).map((c) => c.en));
  let n = 0;
  for (const [i, [en, ja, ex]] of PHRASES.entries()) if (!have.has(en)) { await addCard({ kind: 'en2ja', en, ja, ex, deck: 'academic', ord: i }); n++; }
  return n;
}

export async function renderWordbook(view) {
  setTitle('単語帳', '<a class="btn sm ghost topb" href="#review">復習へ</a><a class="btn sm ghost topb" href="#learn">‹ 学ぶ</a>');
  const s = await settings();
  const cards = await all('cards');
  const wm = await wordMap();
  const words = [...wm.values()];
  const deckInfo = [...DECKS.map((d) => ({ id: d.id, name: d.name, desc: d.desc, total: d.items.length })),
    { id: 'academic', name: '論文の学術表現', desc: '論文で頻出する一般学術語と定型表現。英語を見て意味を思い出します。', total: PHRASES.length }];
  for (const d of deckInfo) {
    const cs = cards.filter((c) => c.deck === d.id || (d.id === 'academic' && c.kind === 'en2ja' && !c.wordKey && !c.deck));
    d.added = cs.length; d.started = cs.filter((c) => c.fsrs.state !== 0).length;
  }
  const list = words.filter((w) => (filter === 'learning' ? w.status === 'learning' : filter === 'known' ? w.status === 'known' : w.status === 'learning' && w.cls === filter))
    .filter((w) => !query || (w.w || w.key).toLowerCase().includes(query) || (w.meaning || '').includes(query))
    .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  const cnt = (f) => words.filter(f).length;
  view.innerHTML = `
  <section class="pad">
    <h2>自分で追加</h2>
    <form id="addf" class="stack">
      <div class="seg" role="radiogroup">${[['word', '単語・語句'], ['sent', '文']].map(([v, l], i) => `<label><input type="radio" name="typ" value="${v}" ${i ? '' : 'checked'}><span>${l}</span></label>`).join('')}</div>
      <input id="aen" placeholder="英語（例：figure out）" required autocomplete="off">
      <input id="aja" placeholder="日本語の意味（例：理解する）" required autocomplete="off">
      <input id="aex" placeholder="例文（任意）" autocomplete="off">
      <label class="chk"><input type="checkbox" id="a2"> 日本語→英語でも練習する</label>
      <button class="btn">追加して復習に入れる</button>
    </form>
  </section>
  <section class="pad">
    <h2>教材</h2>
    <p class="muted small">追加した教材は、1日の新規上限（${s.newPerDay}枚）の範囲で少しずつ出題されます。論文で保存した語が優先されます。</p>
    <ul class="list decks">${deckInfo.map((d) => `<li data-id="${d.id}"><div class="grow"><div class="dt">${esc(d.name)}</div><div class="muted small">${esc(d.desc)}</div>
      <div class="muted small">${d.total}項目 · ${d.added ? `追加済み・学習開始 ${d.started}` : '未追加'}</div></div>
      ${d.added ? `<button class="btn sm ghost" data-a="rm">外す</button>` : `<button class="btn sm" data-a="add">追加</button>`}</li>`).join('')}</ul>
  </section>
  <section class="pad">
    <h2>保存した語</h2>
    <div class="chips">${[['learning', `学習中 ${cnt((w) => w.status === 'learning')}`], ...Object.entries(CLS).map(([k, v]) => [k, `${k} ${v} ${cnt((w) => w.status === 'learning' && w.cls === k)}`]), ['known', `既知 ${cnt((w) => w.status === 'known')}`]]
      .map(([k, l]) => `<button class="chip ${filter === k ? 'on' : ''}" data-f="${k}">${esc(l)}</button>`).join('')}</div>
    <input id="wq" type="search" placeholder="英語・日本語で検索" value="${esc(query)}">
    <ul class="list words">${list.slice(0, 300).map((w) => `<li data-k="${esc(w.key)}"><span class="tag c${esc(w.cls || 'K')}">${w.status === 'known' ? '既知' : esc(w.cls || '')}</span>
      <div class="grow"><div class="dt">${esc(w.w || w.key)}</div>${w.meaning ? `<div class="muted small">${esc(w.meaning)}</div>` : ''}</div></li>`).join('') || '<li class="muted">該当する語はありません</li>'}</ul>
    ${list.length > 300 ? `<p class="muted small">ほか${list.length - 300}語。検索で絞り込んでください。</p>` : ''}
  </section>`;

  $('#addf').onsubmit = async (e) => {
    e.preventDefault();
    const typ = $('input[name=typ]:checked').value; const en = $('#aen').value.trim(); const ja = $('#aja').value.trim(); const ex = $('#aex').value.trim();
    if (typ === 'word') {
      const key = en.toLowerCase(); const old = wm.get(key);
      await saveWord({ ...(old || { key, addedAt: Date.now(), contexts: [] }), w: en, status: 'learning', cls: old?.cls || 'D', meaning: ja, custom: true, phrase: /\s/.test(en), contexts: ex ? [...(old?.contexts || []), { sent: ex }].slice(-5) : old?.contexts || [] });
      await addCard({ kind: 'en2ja', en, ja, ex, wordKey: key });
    } else await addCard({ kind: 'ja2en', ja, en });
    if ($('#a2').checked && typ === 'word') await addCard({ kind: 'ja2en', ja, en: ex ? `${en}（例：${ex}）` : en });
    toast('追加しました'); renderWordbook(view);
  };
  $('.decks').onclick = async (e) => {
    const a = e.target.dataset.a; const li = e.target.closest('li[data-id]'); if (!a || !li) return;
    const id = li.dataset.id;
    if (a === 'add') {
      let n = 0;
      if (id === 'academic') n = await addPhrasePack();
      else { const d = DECKS.find((x) => x.id === id); for (const [i, it] of d.items.entries()) {
        if (d.kind === 'ja2en') await addCard({ kind: 'ja2en', en: it[0], ja: it[1], deck: id, ord: i });
        else await addCard({ kind: 'en2ja', en: it[0], ja: it[1], ex: it[2], deck: id, ord: i });
        n++; } }
      toast(`${n}項目を追加しました`);
    } else if (await confirmBox('まだ出題されていないカードを外します。学習を始めたカードは残ります。', '外す')) {
      const rm = cards.filter((c) => (c.deck === id || (id === 'academic' && c.kind === 'en2ja' && !c.wordKey && !c.deck)) && c.fsrs.state === 0);
      for (const c of rm) await del('cards', c.id);
      toast(`${rm.length}枚を外しました`);
    }
    renderWordbook(view);
  };
  $$('.chip').forEach((b) => (b.onclick = () => { filter = b.dataset.f; renderWordbook(view); }));
  $('#wq').onchange = (e) => { query = e.target.value.trim().toLowerCase(); renderWordbook(view); };
  $('.words').onclick = (e) => {
    const li = e.target.closest('li[data-k]'); if (!li) return;
    const w = wm.get(li.dataset.k); if (!w) return;
    const sh = sheet(`<div class="wh"><b class="big">${esc(w.w || w.key)}</b><button class="btn sm ghost" data-a="say">🔊</button></div>
      <label class="fld">意味・メモ<input id="em" value="${esc(w.meaning || '')}"></label>
      ${(w.contexts || []).map((c) => `<p class="sent">${esc(c.sent)}</p>`).join('')}
      <p class="muted small">分類</p>
      <div class="grid4">${Object.entries(CLS).map(([k, v]) => `<button class="btn c${k} ${w.cls === k && w.status === 'learning' ? 'sel' : ''}" data-c="${k}">${k} ${v}</button>`).join('')}</div>
      <div class="row wrap">
        <button class="btn" data-a="save">保存</button>
        ${w.status === 'learning' ? '<button class="btn ghost" data-a="known">既知にする</button>' : ''}
        <button class="btn ghost" data-a="del">削除</button>
      </div>`);
    sh.onclick = async (ev) => {
      const c = ev.target.closest('[data-c]')?.dataset.c; const a = ev.target.closest('[data-a]')?.dataset.a;
      if (c) { $$('[data-c]', sh).forEach((b) => b.classList.toggle('sel', b.dataset.c === c)); sh.dataset.cls = c; return; }
      if (a === 'say') return speak(w.w || w.key, s.ttsRate);
      if (a === 'save') {
        w.meaning = $('#em', sh).value.trim(); w.custom = true;
        if (sh.dataset.cls) { w.cls = sh.dataset.cls; w.status = 'learning'; }
        await saveWord(w);
        for (const cd of cards.filter((x) => x.wordKey === w.key)) { if (cd.kind === 'cloze') cd.meaning = w.meaning; if (cd.kind === 'en2ja') cd.ja = w.meaning; await put('cards', cd); }
        toast('保存しました');
      }
      if (a === 'known') { w.status = 'known'; await saveWord(w); toast('既知にしました'); }
      if (a === 'del') {
        if (!(await confirmBox(`「${w.w || w.key}」と、その復習カードを削除しますか`, '削除'))) return;
        await del('words', w.key); for (const cd of cards.filter((x) => x.wordKey === w.key)) await del('cards', cd.id);
        resetWordMap(); toast('削除しました');
      }
      closeSheet(); renderWordbook(view);
    };
  };
}
