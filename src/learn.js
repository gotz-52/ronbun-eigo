import { all, get, put, getMeta, setMeta, settings } from './db.js';
import { addCard } from './srs.js';
import { wordMap, saveWord, markKnown } from './words.js';
import { GRAMMAR } from './grammar.js';
import { GROUPS, menuGrid } from './menu.js';
import { IDIOMS } from './idioms.js';
import { ROOTS } from './medroots.js';
import { ER, ER_SCENES } from './erdata.js';
import { DIALOGUES } from './speakdata.js';
import { canListen, check, compare } from './speak.js';
import { $, $$, esc, setTitle, speak, toast } from './ui.js';

let coursesP = null;
export function loadCourses() {
  if (!coursesP) coursesP = fetch('courses.json').then((r) => r.json()).then((j) => j.courses);
  return coursesP;
}
const back = (href, label = '学ぶ') => `<a class="btn sm ghost topb" href="${href}">‹ ${label}</a>`;
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const SORT_LV = [['知らない', 'r1'], ['見たことはある', 'r2'], ['なんとなく分かる', 'ghost'], ['意味を知っている', 'r3'], ['使い方も分かる', 'r4']];
const CLS_OF = { nawl: 'B', adv: 'D', ngsl: 'D', tsl: 'D', bsl: 'D' };

// ---------- hub ----------
export async function renderLearn(view) {
  setTitle('学ぶ');
  view.innerHTML = menuGrid(GROUPS.map((g) => ({ ...g, items: g.items.filter(([h]) => !['#library', '#review', '#stats'].includes(h)) })).filter((g) => g.items.length));
}

// ---------- word courses ----------
export async function renderCourses(view) {
  setTitle('単語コース', back('#learn'));
  view.innerHTML = '<p class="pad muted">読み込み中…</p>';
  const courses = await loadCourses(); const wm = await wordMap();
  const best = await getMeta('courseBest', {});
  view.innerHTML = `<section class="pad"><p class="muted small">「仕分け」では知っている度合いを5段階で選び、意味を見て確かめます。合っていた語は既知に、知らない・一部だけ・あいまいな語は復習に入ります。4択テストで定着度を測れます。</p>
  <ul class="list">${courses.map((c) => {
    const st = c.words.reduce((a, w) => { const s = wm.get(w[0])?.status; a[s || 'new']++; return a; }, { known: 0, learning: 0, new: 0 });
    const pk = Math.round((st.known / c.words.length) * 100);
    return `<li><a class="grow" href="#course-${c.id}"><div class="dt">${esc(c.name)} <span class="muted small">${esc(c.level)}</span></div>
      <div class="muted small">${esc(c.desc)}</div>
      <div class="bar"><span style="width:${pk}%"></span><i style="width:${Math.round((st.learning / c.words.length) * 100)}%"></i></div>
      <div class="muted small">${c.words.length}語 · 既知 ${st.known} · 学習中 ${st.learning} · 未仕分け ${st.new}${best[c.id] != null ? ` · 4択の最高 ${best[c.id]}%` : ''}</div></a></li>`;
  }).join('')}</ul>
  <p class="muted small">出典：${courses.map((c) => esc(c.license)).filter((v, i, a) => a.indexOf(v) === i).join(' ／ ')} <a href="DATA-LICENSES.txt" target="_blank" rel="noopener">詳細</a></p></section>`;
}

export async function renderCourse(view, id) {
  const courses = await loadCourses(); const c = courses.find((x) => x.id === id);
  if (!c) { view.innerHTML = '<p class="pad">コースが見つかりません</p>'; return; }
  const s = await settings();
  setTitle(c.name, back('#courses', 'コース'));
  const wm = await wordMap();
  const todo = c.words.filter((w) => !wm.get(w[0]));
  let i = 0, nKnown = 0, nNew = 0;
  view.innerHTML = `<section class="pad"><div class="seg" role="tablist"><label><input type="radio" name="m" value="sort" checked><span>仕分け</span></label><label><input type="radio" name="m" value="quiz"><span>4択テスト</span></label></div></section><div id="cbody"></div>`;
  const body = $('#cbody');
  const sortMode = () => {
    if (i >= todo.length) { body.innerHTML = `<div class="pad empty"><p class="big">このコースは仕分け済みです</p><p>4択テストで定着度を確かめられます。</p></div>`; return; }
    const w = todo[i];
    body.innerHTML = `<div class="card sortc"><div class="ctag">残り ${todo.length - i}語 · 今回 既知${nKnown}・復習へ${nNew}</div>
      <p class="cen">${esc(w[0])}</p><p class="ipa">${esc(w[2] ? `/${w[2]}/` : '')} <button class="btn sm ghost" id="say">🔊</button></p>
      <div id="mean" hidden><p class="cans">${esc(w[1])}</p><p class="muted small" id="mq">思っていた意味と比べてください</p></div></div>
      <div class="ctrl" id="sctl"><div class="stack">${SORT_LV.map(([l, c], k) => `<button class="btn ${c}" data-lv="${k}">${l}</button>`).join('')}</div></div>`;
    speak(w[0], s.ttsRate);
    $('#say').onclick = () => speak(w[0], s.ttsRate);
    const learn = async (lv, note) => {
      await saveWord({ ...(wm.get(w[0]) || { key: w[0], addedAt: Date.now(), contexts: [] }), w: w[0], status: 'learning', cls: CLS_OF[id] || 'D', meaning: w[1], level: lv, note });
      await addCard({ kind: 'en2ja', en: w[0], ja: w[1], ipa: w[2], wordKey: w[0], deck: 'c-' + id }); nNew++;
    };
    const next = () => { i++; sortMode(); };
    $('#sctl').onclick = async (e) => {
      const b = e.target.closest('[data-lv]'); if (!b) return;
      const lv = +b.dataset.lv;
      if (lv === 0 || lv === 1) { $('#mean').hidden = false; $('#mq').textContent = lv ? '見たことはある → 復習に入れます' : '知らない → 復習に入れます'; await learn(lv); $('#sctl').innerHTML = '<button class="btn wide" id="snx">次へ</button>'; $('#snx').onclick = next; return; }
      $('#mean').hidden = false;
      $('#sctl').innerHTML = `<p class="small center" style="margin:0 0 8px">思っていた意味と比べると？</p><div class="grid3"><button class="btn r1" data-ok="0">違った</button><button class="btn r2" data-ok="1">一部だけ合っていた</button><button class="btn r3" data-ok="2">合っていた</button></div>`;
      $('#sctl').onclick = async (ev) => {
        const o = ev.target.closest('[data-ok]'); if (!o) return; const ok = +o.dataset.ok;
        if (ok === 2 && lv >= 3) { await markKnown([w[0]]); const x = (await wordMap()).get(w[0]); if (x) { x.level = lv; await saveWord(x); } nKnown++; }
        else await learn(ok === 0 ? 1 : 2, ok === 1 ? '一部の意味だけ知っていた' : lv === 2 && ok === 2 ? 'なんとなく分かっていた' : '');
        next();
      };
    };
  };
  const quizMode = () => runQuiz(body, shuffle(c.words).slice(0, 10).map((w) => ({ q: w[0], sub: w[2] ? `/${w[2]}/` : '', a: w[1], say: w[0] })),
    c.words.map((w) => w[1]), async (it, why) => {
      const w = c.words.find((x) => x[0] === it.q);
      if (!wm.get(w[0]) || wm.get(w[0]).status !== 'learning') {
        await saveWord({ ...(wm.get(w[0]) || {}), key: w[0], w: w[0], status: 'learning', cls: CLS_OF[id] || 'D', meaning: w[1], addedAt: Date.now(), contexts: wm.get(w[0])?.contexts || [], note: why === 'amb' ? '4択で正解したが意味は浮かばなかった' : '4択で間違えた' });
        await addCard({ kind: 'en2ja', en: w[0], ja: w[1], ipa: w[2], wordKey: w[0], deck: 'c-' + id });
        wm.set(w[0], { ...(wm.get(w[0]) || {}), status: 'learning' });
      }
    }, async (pct) => { const b = await getMeta('courseBest', {}); b[id] = Math.max(b[id] || 0, pct); await setMeta('courseBest', b); }, s);
  $$('input[name=m]').forEach((r) => (r.onchange = () => (r.value === 'sort' ? sortMode() : quizMode())));
  sortMode();
}

// generic 4-choice quiz. items: {q, sub, a, say}; pool: all answers for distractors
// 勘・消去法での正解を「分かった」にしないため、選択肢を見る前に意味を思い浮かべたかを自己申告してもらう。
// 思い浮かんだ＋正解＝分かった / 浮かばない＋正解＝あいまい（復習へ・得点に入れない） / 不正解・わからない＝間違い（復習へ）
export function runQuiz(body, items, pool, onWrong, onDone, s) {
  let k = 0, ok = 0, amb = 0, ng = 0;
  const next = () => {
    if (!body.isConnected) return;
    if (k >= items.length) {
      const pct = Math.round((ok / items.length) * 100); onDone && onDone(pct);
      body.innerHTML = `<div class="pad empty"><p class="big">分かった ${ok} / ${items.length} 問（${pct}%）</p><p>あいまい ${amb} · 間違い ${ng}</p><p class="muted small">「分かった」は、選択肢を見る前に意味が浮かび、かつ正解した問題だけです。あいまい・間違いの問題は復習に追加しました。</p><button class="btn" id="again">もう一度</button></div>`;
      $('#again', body).onclick = () => { k = 0; ok = 0; amb = 0; ng = 0; items = shuffle(items); next(); };
      return;
    }
    const it = items[k];
    const opts = shuffle([it.a, ...shuffle(pool.filter((x) => x !== it.a)).slice(0, 3)]);
    const head = `<div class="card"><div class="ctag">${k + 1} / ${items.length}</div><p class="cen">${esc(it.q)}</p>${it.sub ? `<p class="ipa">${esc(it.sub)}</p>` : ''}${it.ex ? `<p class="csent muted">${esc(it.ex)}</p>` : ''}</div>`;
    body.innerHTML = `${head}<p class="muted small pad">選択肢を見る前に、意味を頭の中で思い浮かべてください。</p>
      <div class="ctrl"><button class="btn ghost" data-rc="0">浮かばない・自信なし</button><button class="btn" data-rc="1">意味が浮かんだ</button></div>`;
    if (it.say && s) speak(it.say, s.ttsRate);
    $('.ctrl', body).onclick = (e) => {
      const r = e.target.closest('[data-rc]'); if (!r) return;
      const recalled = r.dataset.rc === '1';
      body.innerHTML = `${head}<div class="ctrl stack">${opts.map((o) => `<button class="btn ghost opt" data-o="${esc(o)}">${esc(o)}</button>`).join('')}<button class="btn ghost opt" data-o="" data-dk="1">わからない</button></div><div id="qres" class="pad muted small"></div>`;
      $('.ctrl', body).onclick = async (e2) => {
        const b = e2.target.closest('.opt'); if (!b || body.dataset.lock) return;
        body.dataset.lock = 1;
        const right = b.dataset.o === it.a;
        $$('.opt', body).forEach((x) => { if (x.dataset.o === it.a) x.classList.add('right'); else if (x === b) x.classList.add('wrong'); });
        let msg, wait;
        if (right && recalled) { ok++; msg = '分かった'; wait = 600; }
        else if (right) { amb++; msg = '正解ですが、意味が浮かばなかったので「あいまい」として復習に入れます'; wait = 1800; await onWrong(it, 'amb'); }
        else { ng++; msg = recalled ? '思い浮かべた意味が違っていました。復習に入れます' : '復習に入れます'; wait = 1600; await onWrong(it, 'ng'); }
        const q = $('#qres', body); if (q) q.textContent = msg;
        setTimeout(() => { delete body.dataset.lock; k++; next(); }, wait);
      };
    };
  };
  next();
}

// ---------- grammar ----------
const accOf = (st) => (st && st.n ? Math.round((st.ok / st.n) * 100) : null);
export async function renderGrammar(view) {
  setTitle('文法', back('#learn'));
  const best = await getMeta('gramBest', {}); const stat = await getMeta('gramStat', {});
  const weak = GRAMMAR.filter((g) => accOf(stat[g.id]) != null && accOf(stat[g.id]) < 80);
  view.innerHTML = `<section class="pad"><p class="muted small">各単元は短い解説と4択5問。間違えた問題は解説つきで復習に入ります。正答率はこれまでの全解答の割合です。</p>
  <a class="btn wide ${weak.length ? '' : 'ghost'}" href="#gram-weak">苦手な単元から10問${weak.length ? `（${weak.length}単元）` : ''}</a>
  <ul class="list">${GRAMMAR.map((g, i) => { const a = accOf(stat[g.id]);
    return `<li><a class="grow" href="#gram-${g.id}"><div class="dt">${i + 1}. ${esc(g.title)}</div><div class="muted small">${a != null ? `正答率 ${a}%（${stat[g.id].n}問）· 最高 ${best[g.id] ?? '–'}%` : '未挑戦'}</div></a>${a != null ? `<span class="cov ${a >= 80 ? 'ok' : a >= 60 ? 'mid' : 'hard'}">${a}%</span>` : ''}</li>`; }).join('')}</ul></section>`;
}
export async function renderGram(view, id) {
  const stat = await getMeta('gramStat', {});
  let qs, g = null;
  if (id === 'weak') {
    const units = GRAMMAR.filter((x) => accOf(stat[x.id]) != null).sort((a, b) => accOf(stat[a.id]) - accOf(stat[b.id])).filter((x) => accOf(stat[x.id]) < 80);
    setTitle('苦手な単元', back('#grammar', '文法'));
    if (!units.length) { view.innerHTML = `<div class="pad empty"><p class="big">苦手な単元はまだありません</p><p class="muted">正答率80%未満の単元がここに集まります。まず各単元を解いてください。</p><a class="btn" href="#grammar">単元一覧</a></div>`; return; }
    qs = shuffle(units.flatMap((u) => u.q.map((q) => ({ q, g: u })))).slice(0, 10);
  } else {
    g = GRAMMAR.find((x) => x.id === id); if (!g) return;
    setTitle(g.title, back('#grammar', '文法'));
    qs = shuffle(g.q).map((q) => ({ q, g }));
  }
  const have = new Set((await all('cards')).filter((c) => c.kind === 'mcq').map((c) => c.q));
  let k = 0, ok = 0;
  view.innerHTML = `${g ? `<section class="pad"><div class="note">${esc(g.point)}</div></section>` : ''}<div id="gq"></div>`;
  const box = $('#gq');
  const next = async () => {
    if (!box.isConnected) return;
    if (k >= qs.length) {
      const pct = Math.round((ok / qs.length) * 100);
      if (g) { const b = await getMeta('gramBest', {}); b[id] = Math.max(b[id] || 0, pct); await setMeta('gramBest', b); }
      const ix = g ? GRAMMAR.findIndex((x) => x.id === id) : -1; const nx = g ? GRAMMAR[ix + 1] : null;
      box.innerHTML = `<div class="pad empty"><p class="big">${ok} / ${qs.length} 問正解</p><div class="row wrap" style="justify-content:center"><a class="btn ghost" href="#grammar">単元一覧</a>${nx ? `<a class="btn" href="#gram-${nx.id}">次の単元へ</a>` : ''}</div></div>`;
      return;
    }
    const { q: [q, ch, ans, ex], g: u } = qs[k];
    box.innerHTML = `<div class="card"><div class="ctag">${k + 1} / ${qs.length}${g ? '' : ` · ${esc(u.title)}`}</div><p class="csent">${esc(q).replace('___', '<span class="blank">　　　</span>')}</p></div>
      <div class="ctrl stack">${ch.map((c, i) => `<button class="btn ghost opt" data-i="${i}">${esc(c)}</button>`).join('')}</div><div id="gex"></div>`;
    $('.ctrl', box).onclick = async (e) => {
      const b = e.target.closest('.opt'); if (!b || box.dataset.lock) return; box.dataset.lock = 1;
      const right = +b.dataset.i === ans;
      $$('.opt', box).forEach((x) => { if (+x.dataset.i === ans) x.classList.add('right'); else if (x === b) x.classList.add('wrong'); });
      const st = await getMeta('gramStat', {}); st[u.id] = { n: (st[u.id]?.n || 0) + 1, ok: (st[u.id]?.ok || 0) + (right ? 1 : 0), at: Date.now() }; await setMeta('gramStat', st);
      if (right) ok++; else if (!have.has(q)) { await addCard({ kind: 'mcq', q, choices: ch, ans, expl: ex, deck: 'grammar', topic: u.title }); have.add(q); }
      $('#gex').innerHTML = `<div class="pad"><p class="${right ? 'okc' : 'ngc'}">${right ? '正解' : '不正解（復習に入ります）'}</p><p>${esc(ex)}</p><button class="btn wide" id="gn">次へ</button></div>`;
      $('#gn').onclick = () => { delete box.dataset.lock; k++; next(); };
    };
  };
  next();
}

// ---------- phrase packs: idioms, medical roots ----------
const PACKS = {
  idioms: { title: 'イディオム', items: () => IDIOMS, note: '' },
  roots: { title: '医学用語の語根', items: () => ROOTS, note: '語根・接頭辞・接尾辞の意味を覚えると、辞書にない医学用語も分解して推測できます。例：hypo（低い）+ kal（カリウム）+ emia（血液の状態）= 低カリウム血症。' },
};
const enOnly = (t) => t.replace(/[^\x00-\x7F]+/g, ' ').replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim();
export const renderIdioms = (view) => renderPack(view, 'idioms');
export async function renderPack(view, id) {
  const P = PACKS[id]; if (!P) return; const items = P.items();
  const s = await settings();
  setTitle(P.title, back('#learn'));
  const cards = await all('cards'); const mine = cards.filter((c) => c.deck === id); const added = new Set(mine.map((c) => c.en)).size; const allIn = added >= items.length;
  view.innerHTML = `<section class="pad">${P.note ? `<p class="muted small">${esc(P.note)}</p>` : ''}<div class="row wrap"><button class="btn" id="iq">4択クイズ（10問）</button><button class="btn ghost" id="ia" ${allIn ? 'disabled' : ''}>${allIn ? `全${items.length}個を復習に追加済み` : `残り${items.length - added}個を復習に追加`}</button></div></section>
    <div id="ibody"><section class="pad"><ul class="list">${items.map(([en, ja, ex]) => `<li><div class="grow"><div class="dt">${esc(en)}</div><div class="small">${esc(ja)}</div><div class="muted small en">${esc(ex)}</div></div><button class="btn sm ghost" data-say="${esc(enOnly(ex))}">🔊</button></li>`).join('')}</ul></section></div>`;
  $('#ibody').onclick = (e) => { const b = e.target.closest('[data-say]'); if (b) speak(b.dataset.say, s.ttsRate); };
  $('#ia').onclick = async () => { const have = new Set(mine.map((c) => c.en)); for (const [i, [en, ja, ex]] of items.entries()) if (!have.has(en)) await addCard({ kind: 'en2ja', en, ja, ex, deck: id, ord: i }); toast('復習に追加しました（1日の新規上限ずつ出題）'); renderPack(view, id); };
  $('#iq').onclick = () => {
    const have = new Set(mine.map((c) => c.en));
    runQuiz($('#ibody'), shuffle(items).slice(0, 10).map(([en, ja, ex]) => ({ q: en, a: ja, ex })), items.map((x) => x[1]),
      async (it) => { if (!have.has(it.q)) { const [en, ja, ex] = items.find((x) => x[0] === it.q); await addCard({ kind: 'en2ja', en, ja, ex, deck: id }); have.add(en); } }, null, null);
  };
}

// ---------- emergency English ----------
let erScene = ER_SCENES[0];
export async function renderEr(view) {
  const s = await settings();
  setTitle('救急の英語', back('#learn'));
  const cards = await all('cards'); const have = new Set(cards.filter((c) => c.deck === 'er').map((c) => c.ja));
  const list = ER.filter((x) => x[0] === erScene);
  view.innerHTML = `<section class="pad"><p class="muted small">救急外来の定型表現${ER.length}個。日本語を見て英語で言えるかを練習します。会話形式の練習は「英会話ロールプレイ」の「救急」の場面で。数値（用量・エネルギーなど）は英語表現の例です。実際の値は添付文書・施設プロトコルで確認してください。</p>
    <div class="chips" id="ers">${ER_SCENES.map((x) => `<button class="chip ${x === erScene ? 'on' : ''}" data-s="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <div class="row wrap"><button class="btn" id="erp">この場面を練習</button><button class="btn ghost" id="era" ${list.every((x) => have.has(x[1])) ? 'disabled' : ''}>${list.every((x) => have.has(x[1])) ? '復習に追加済み' : 'この場面を復習に追加'}</button></div></section>
    <div id="erb"><section class="pad"><ul class="list">${list.map(([, ja, en]) => `<li><div class="grow"><div>${esc(ja)}</div><div class="en">${esc(en)}</div></div><button class="btn sm ghost" data-say="${esc(en)}">🔊</button></li>`).join('')}</ul></section></div>`;
  $('#ers').onclick = (e) => { const b = e.target.closest('[data-s]'); if (b) { erScene = b.dataset.s; renderEr(view); } };
  $('#erb').onclick = (e) => { const b = e.target.closest('[data-say]'); if (b) speak(b.dataset.say, s.ttsRate); };
  $('#era').onclick = async () => { for (const [i, [, ja, en]] of list.entries()) if (!have.has(ja)) await addCard({ kind: 'ja2en', ja, en, deck: 'er', ord: ER.indexOf(list[i]) }); toast('復習に追加しました'); renderEr(view); };
  $('#erp').onclick = () => {
    const box = $('#erb'); let k = 0; const qs = shuffle(list);
    const step = () => {
      if (!box.isConnected) return;
      if (k >= qs.length) { box.innerHTML = `<div class="pad empty"><p class="big">この場面は終わりです</p><button class="btn" id="erx">一覧に戻る</button></div>`; $('#erx').onclick = () => renderEr(view); return; }
      const [, ja, en] = qs[k];
      box.innerHTML = `<div class="card"><div class="ctag">${k + 1} / ${qs.length} · ${esc(erScene)}</div><p class="cue">英語で言うと？（声に出す）</p><p class="cja">${esc(ja)}</p><p class="cans en" id="ere" hidden>${esc(en)}</p><div id="err"></div></div>
        <div class="ctrl"><div class="grid3">${canListen() ? '<button class="btn" data-a="mic">🎙 話す</button>' : ''}<button class="btn ghost" data-a="show">お手本</button><button class="btn ghost" data-a="next">次へ</button></div></div>`;
      $('.ctrl', box).onclick = async (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
        if (a === 'mic') { await check(en, $('#err')); $('#ere').hidden = false; }
        if (a === 'show') { $('#ere').hidden = false; speak(en, s.ttsRate); }
        if (a === 'next') { k++; step(); }
      };
    };
    step();
  };
}

// ---------- dictation ----------
let dictSrc = 'er';
async function dictPool() {
  if (dictSrc === 'mine') {
    const cs = await all('cards');
    return [...new Set(cs.flatMap((c) => (c.kind === 'cloze' || c.kind === 'sent' ? [c.sent] : c.kind === 'ja2en' ? [c.en] : c.ex ? [c.ex] : [])))]
      .filter((t) => t && t.split(/\s+/).length >= 4 && t.split(/\s+/).length <= 40).map((t) => [t, '']);
  }
  if (dictSrc === 'er') return ER.map(([, ja, en]) => [en, ja]);
  if (dictSrc === 'talk') return DIALOGUES.flatMap((d) => d.lines.map(([, en, ja]) => [en, ja]));
  return IDIOMS.map(([, , ex]) => [ex, '']);
}
export async function renderDictation(view) {
  const s = await settings();
  setTitle('ディクテーション', back('#learn'));
  const SRC = { er: '救急の英語', talk: '会話の文', idioms: 'イディオムの例文', mine: '自分の復習カードの文' };
  const st = await getMeta('dictStat', { n: 0, sum: 0 });
  view.innerHTML = `<section class="pad"><p class="muted small">読み上げを聞いて、聞こえた英語を書きます。綴りの細かい違いより、語が聞き取れたかを見ます。これまで ${st.n}文・平均 ${st.n ? Math.round(st.sum / st.n) : '–'}%</p>
    <div class="chips" id="dsrc">${Object.entries(SRC).map(([k, v]) => `<button class="chip ${k === dictSrc ? 'on' : ''}" data-s="${k}">${v}</button>`).join('')}</div>
    <label class="chk"><input type="checkbox" id="dslow"> ゆっくり読む</label></section><div id="dbody"></div>`;
  $('#dsrc').onclick = (e) => { const b = e.target.closest('[data-s]'); if (b) { dictSrc = b.dataset.s; renderDictation(view); } };
  const pool = shuffle(await dictPool()); let k = 0;
  const body = $('#dbody');
  const rate = () => ($('#dslow').checked ? Math.max(0.6, s.ttsRate - 0.25) : s.ttsRate);
  const step = () => {
    if (!body.isConnected) return;
    if (!pool.length) { body.innerHTML = '<p class="pad muted">この素材にはまだ文がありません。論文で語を保存すると、その文が使えます。</p>'; return; }
    const [en, ja] = pool[k % pool.length];
    body.innerHTML = `<div class="card"><div class="ctag">${k + 1}文目</div><div class="row" style="justify-content:center"><button class="btn" id="dplay">🔊 聞く</button></div>
      <textarea id="dtx" rows="3" placeholder="聞こえた英語を書く" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea><div id="dres"></div></div>
      <div class="ctrl"><div class="grid2" style="margin-top:0"><button class="btn" id="dchk">答え合わせ</button><button class="btn ghost" id="dnext">次へ</button></div></div>`;
    $('#dplay').onclick = () => speak(en, rate());
    speak(en, rate());
    $('#dchk').onclick = async () => {
      const r = compare(en, $('#dtx').value);
      $('#dres').innerHTML = `<p class="score ${r.score >= 90 ? 'okc' : r.score >= 60 ? 'midc' : 'ngc'}">${r.score}%</p><p class="cmp">${r.html}</p>${ja ? `<p class="muted small">${esc(ja)}</p>` : ''}`;
      if (!$('#dchk').dataset.done) { $('#dchk').dataset.done = 1; const x = await getMeta('dictStat', { n: 0, sum: 0 }); x.n++; x.sum += r.score; x.at = Date.now(); await setMeta('dictStat', x); }
    };
    $('#dnext').onclick = () => { k++; step(); };
  };
  step();
}
