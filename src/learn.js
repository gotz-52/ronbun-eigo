import { all, get, put, getMeta, setMeta, settings } from './db.js';
import { addCard } from './srs.js';
import { wordMap, saveWord, markKnown } from './words.js';
import { GRAMMAR } from './grammar.js';
import { IDIOMS } from './idioms.js';
import { $, $$, esc, setTitle, speak, toast } from './ui.js';

let coursesP = null;
export function loadCourses() {
  if (!coursesP) coursesP = fetch('courses.json').then((r) => r.json()).then((j) => j.courses);
  return coursesP;
}
const back = (href, label = '学ぶ') => `<a class="btn sm ghost topb" href="${href}">‹ ${label}</a>`;
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const CLS_OF = { nawl: 'B', adv: 'D', ngsl: 'D', tsl: 'D', bsl: 'D' };

// ---------- hub ----------
export async function renderLearn(view) {
  setTitle('学ぶ');
  const items = [
    ['#courses', '単語コース', '基礎2800語・TOEIC・ビジネス・学術・英検1級レベル。知っている語を仕分けて、知らない語だけ復習します。'],
    ['#grammar', '文法', `${GRAMMAR.length}単元・${GRAMMAR.reduce((n, g) => n + g.q.length, 0)}問。時制・仮定法・倒置など入試〜1級頻出の型を4択で。`],
    ['#idioms', 'イディオム・句動詞', `${IDIOMS.length}表現。4択クイズと復習カード。`],
    ['#roleplay', '英会話ロールプレイ', '日常・旅行・ビジネス・医療の会話で、自分の役を声に出して練習します。'],
    ['#pron', '発音', 'L/R・TH などの聞き分けと、音声認識による発音チェック。'],
    ['#talk', '独り言・言えなかった表現', '1分の独り言の録音、言えなかった表現のメモ、シャドーイング。'],
    ['#words', '単語帳・教材', '保存した語の一覧と編集、日常会話フレーズなどの教材、自分で追加。'],
  ];
  view.innerHTML = `<section class="pad hub">${items.map(([h, t, d]) => `<a class="hubc" href="${h}"><b>${t}</b><span>${d}</span></a>`).join('')}</section>`;
}

// ---------- word courses ----------
export async function renderCourses(view) {
  setTitle('単語コース', back('#learn'));
  view.innerHTML = '<p class="pad muted">読み込み中…</p>';
  const courses = await loadCourses(); const wm = await wordMap();
  const best = await getMeta('courseBest', {});
  view.innerHTML = `<section class="pad"><p class="muted small">「仕分け」で知っている語と知らない語を分け、知らない語だけを復習に入れます。4択テストで定着度を測れます。</p>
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
    body.innerHTML = `<div class="card sortc"><div class="ctag">残り ${todo.length - i}語 · 今回 知ってる${nKnown}・知らない${nNew}</div>
      <p class="cen">${esc(w[0])}</p><p class="ipa">${esc(w[2] ? `/${w[2]}/` : '')} <button class="btn sm ghost" id="say">🔊</button></p>
      <p class="cans" id="mean" hidden>${esc(w[1])}</p></div>
      <div class="ctrl"><div class="grid3"><button class="btn r1" data-a="no">知らない</button><button class="btn ghost" data-a="peek">意味を見る</button><button class="btn r3" data-a="yes">知ってる</button></div></div>`;
    speak(w[0], s.ttsRate);
    $('#say').onclick = () => speak(w[0], s.ttsRate);
    $('.ctrl', body).onclick = async (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'peek') { $('#mean').hidden = false; return; }
      if (a === 'yes') { await markKnown([w[0]]); nKnown++; }
      else { await saveWord({ key: w[0], w: w[0], status: 'learning', cls: CLS_OF[id] || 'D', meaning: w[1], addedAt: Date.now(), contexts: [] });
        await addCard({ kind: 'en2ja', en: w[0], ja: w[1], ipa: w[2], wordKey: w[0], deck: 'c-' + id }); nNew++; }
      i++; sortMode();
    };
  };
  const quizMode = () => runQuiz(body, shuffle(c.words).slice(0, 10).map((w) => ({ q: w[0], sub: w[2] ? `/${w[2]}/` : '', a: w[1], say: w[0] })),
    c.words.map((w) => w[1]), async (it) => {
      const w = c.words.find((x) => x[0] === it.q);
      if (!wm.get(w[0]) || wm.get(w[0]).status !== 'learning') {
        await saveWord({ key: w[0], w: w[0], status: 'learning', cls: CLS_OF[id] || 'D', meaning: w[1], addedAt: Date.now(), contexts: [] });
        await addCard({ kind: 'en2ja', en: w[0], ja: w[1], ipa: w[2], wordKey: w[0], deck: 'c-' + id });
      }
    }, async (pct) => { const b = await getMeta('courseBest', {}); b[id] = Math.max(b[id] || 0, pct); await setMeta('courseBest', b); }, s);
  $$('input[name=m]').forEach((r) => (r.onchange = () => (r.value === 'sort' ? sortMode() : quizMode())));
  sortMode();
}

// generic 4-choice quiz. items: {q, sub, a, say}; pool: all answers for distractors
export function runQuiz(body, items, pool, onWrong, onDone, s) {
  let k = 0, ok = 0;
  const next = () => {
    if (k >= items.length) {
      const pct = Math.round((ok / items.length) * 100); onDone && onDone(pct);
      body.innerHTML = `<div class="pad empty"><p class="big">${ok} / ${items.length} 問正解（${pct}%）</p><p class="muted">間違えた問題は復習に追加しました。</p><button class="btn" id="again">もう一度</button></div>`;
      $('#again', body).onclick = () => { k = 0; ok = 0; items = shuffle(items); next(); };
      return;
    }
    if (!body.isConnected) return;
    const it = items[k];
    const opts = shuffle([it.a, ...shuffle(pool.filter((x) => x !== it.a)).slice(0, 3)]);
    body.innerHTML = `<div class="card"><div class="ctag">${k + 1} / ${items.length}</div><p class="cen">${esc(it.q)}</p>${it.sub ? `<p class="ipa">${esc(it.sub)}</p>` : ''}${it.ex ? `<p class="csent muted">${esc(it.ex)}</p>` : ''}</div>
      <div class="ctrl stack">${opts.map((o) => `<button class="btn ghost opt" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
    if (it.say && s) speak(it.say, s.ttsRate);
    $('.ctrl', body).onclick = async (e) => {
      const b = e.target.closest('.opt'); if (!b || body.dataset.lock) return;
      body.dataset.lock = 1;
      const right = b.dataset.o === it.a;
      $$('.opt', body).forEach((x) => { if (x.dataset.o === it.a) x.classList.add('right'); else if (x === b) x.classList.add('wrong'); });
      if (right) ok++; else await onWrong(it);
      setTimeout(() => { delete body.dataset.lock; k++; next(); }, right ? 600 : 1600);
    };
  };
  next();
}

// ---------- grammar ----------
export async function renderGrammar(view) {
  setTitle('文法', back('#learn'));
  const best = await getMeta('gramBest', {});
  view.innerHTML = `<section class="pad"><p class="muted small">各単元は短い解説と4択5問。間違えた問題は解説つきで復習に入ります。</p><ul class="list">${GRAMMAR.map((g, i) => `<li><a class="grow" href="#gram-${g.id}"><div class="dt">${i + 1}. ${esc(g.title)}</div><div class="muted small">${best[g.id] != null ? `最高 ${best[g.id]}%` : '未挑戦'}</div></a></li>`).join('')}</ul></section>`;
}
export async function renderGram(view, id) {
  const g = GRAMMAR.find((x) => x.id === id); if (!g) return;
  setTitle(g.title, back('#grammar', '文法'));
  let k = 0, ok = 0;
  const qs = shuffle(g.q);
  view.innerHTML = `<section class="pad"><div class="note">${esc(g.point)}</div></section><div id="gq"></div>`;
  const box = $('#gq');
  const next = async () => {
    if (!box.isConnected) return;
    if (k >= qs.length) {
      const pct = Math.round((ok / qs.length) * 100); const b = await getMeta('gramBest', {}); b[id] = Math.max(b[id] || 0, pct); await setMeta('gramBest', b);
      const ix = GRAMMAR.findIndex((x) => x.id === id); const nx = GRAMMAR[ix + 1];
      box.innerHTML = `<div class="pad empty"><p class="big">${ok} / ${qs.length} 問正解</p><div class="row wrap" style="justify-content:center"><a class="btn ghost" href="#grammar">単元一覧</a>${nx ? `<a class="btn" href="#gram-${nx.id}">次の単元へ</a>` : ''}</div></div>`;
      return;
    }
    const [q, ch, ans, ex] = qs[k];
    box.innerHTML = `<div class="card"><div class="ctag">${k + 1} / ${qs.length}</div><p class="csent">${esc(q).replace('___', '<span class="blank">　　　</span>')}</p></div>
      <div class="ctrl stack">${ch.map((c, i) => `<button class="btn ghost opt" data-i="${i}">${esc(c)}</button>`).join('')}</div><div id="gex"></div>`;
    $('.ctrl', box).onclick = async (e) => {
      const b = e.target.closest('.opt'); if (!b || box.dataset.lock) return; box.dataset.lock = 1;
      const right = +b.dataset.i === ans;
      $$('.opt', box).forEach((x) => { if (+x.dataset.i === ans) x.classList.add('right'); else if (x === b) x.classList.add('wrong'); });
      if (right) ok++; else await addCard({ kind: 'mcq', q, choices: ch, ans, expl: ex, deck: 'grammar', topic: g.title });
      $('#gex').innerHTML = `<div class="pad"><p class="${right ? 'okc' : 'ngc'}">${right ? '正解' : '不正解（復習に追加しました）'}</p><p>${esc(ex)}</p><button class="btn wide" id="gn">次へ</button></div>`;
      $('#gn').onclick = () => { delete box.dataset.lock; k++; next(); };
    };
  };
  next();
}

// ---------- idioms ----------
export async function renderIdioms(view) {
  const s = await settings();
  setTitle('イディオム', back('#learn'));
  const cards = await all('cards'); const added = new Set(cards.filter((c) => c.deck === 'idioms').map((c) => c.en)).size; const allIn = added >= IDIOMS.length;
  view.innerHTML = `<section class="pad"><div class="row wrap"><button class="btn" id="iq">4択クイズ（10問）</button><button class="btn ghost" id="ia" ${allIn ? 'disabled' : ''}>${allIn ? `全${IDIOMS.length}表現を復習に追加済み` : `残り${IDIOMS.length - added}表現を復習に追加`}</button></div></section>
    <div id="ibody"><section class="pad"><ul class="list">${IDIOMS.map(([en, ja, ex]) => `<li><div class="grow"><div class="dt">${esc(en)}</div><div class="small">${esc(ja)}</div><div class="muted small en">${esc(ex)}</div></div><button class="btn sm ghost" data-say="${esc(ex)}">🔊</button></li>`).join('')}</ul></section></div>`;
  $('#ibody').onclick = (e) => { const b = e.target.closest('[data-say]'); if (b) speak(b.dataset.say, s.ttsRate); };
  $('#ia').onclick = async () => { const have = new Set(cards.filter((c) => c.deck === 'idioms').map((c) => c.en)); for (const [i, [en, ja, ex]] of IDIOMS.entries()) if (!have.has(en)) await addCard({ kind: 'en2ja', en, ja, ex, deck: 'idioms', ord: i }); toast('復習に追加しました（1日の新規上限ずつ出題）'); renderIdioms(view); };
  $('#iq').onclick = () => {
    const have = new Set(cards.filter((c) => c.deck === 'idioms').map((c) => c.en));
    runQuiz($('#ibody'), shuffle(IDIOMS).slice(0, 10).map(([en, ja, ex]) => ({ q: en, a: ja, ex })), IDIOMS.map((x) => x[1]),
      async (it) => { if (!have.has(it.q)) { const [en, ja, ex] = IDIOMS.find((x) => x[0] === it.q); await addCard({ kind: 'en2ja', en, ja, ex, deck: 'idioms' }); have.add(en); } }, null, null);
  };
}
