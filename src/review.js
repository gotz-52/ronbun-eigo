import { get, settings } from './db.js';
import { queue, preview, answer, Rating, fmtIvl } from './srs.js';
import { wordMap, saveWord } from './words.js';
import { $, esc, setTitle, speak, toast, fmtClock } from './ui.js';
import { DECKS } from './decks.js';
import { diffHtml } from './write.js';
const DECKNAME = { ...Object.fromEntries(DECKS.map((d) => [d.id, d.name])), academic: '学術表現', grammar: '文法', idioms: 'イディオム', roleplay: '会話', roots: '語根', er: '救急の英語', write: '英作文の直し', vtest: '語彙測定', ear: '聞いて分かる',
  'c-ngsl': '基礎語', 'c-tsl': 'TOEIC', 'c-bsl': 'ビジネス', 'c-nawl': '学術語', 'c-adv': '上級語彙' };
export const tagOf = (c) => DECKNAME[c.deck] || (c.kind === 'cloze' ? '穴埋め' : c.kind === 'sent' ? '構文' : c.kind === 'ja2en' ? '和→英' : c.wordKey ? '単語' : '学術表現');

let H = null;
export function leaveReview() { clearInterval(H); H = null; }

function blank(sent, ans) {
  const re = new RegExp(ans.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const hint = ans.split(/(\s+)/).map((p) => (/\s/.test(p) ? p : p[0] + '·'.repeat(Math.max(0, p.length - 1)))).join('');
  return esc(sent).replace(re, `<span class="blank">${esc(hint)}</span>`);
}
function front(c) {
  if (c.kind === 'cloze') return `<p class="cue">空欄に入る語を思い出す</p><p class="csent">${blank(c.sent, c.answer)}</p>`;
  if (c.kind === 'ja2en') return `<p class="cue">英語で言うと？（声に出す）</p><p class="cja">${esc(c.ja)}</p>`;
  if (c.kind === 'ear') return `<p class="cue">音声だけで意味を取る（自動で1回流れます）</p><button class="btn ghost" id="earp">🔊 もう一度聞く</button>`;
  if (c.kind === 'en2ja') return `<p class="cue">意味を思い出す</p><p class="cen">${esc(c.en)}</p>${c.ipa ? `<p class="ipa">/${esc(c.ipa)}/</p>` : ''}${c.ex ? `<p class="csent muted">${esc(c.ex)}</p>` : ''}`;
  if (c.kind === 'fix') return `<p class="cue">自分が書いた文。より自然に直すと？（声に出す）</p><p class="csent">${esc(c.orig)}</p>`;
  if (c.kind === 'mcq') return `<p class="cue">空欄に入るものを選ぶ${c.topic ? `（${esc(c.topic)}）` : ''}</p><p class="csent">${esc(c.q).replace('___', '<span class="blank">　　　</span>')}</p><ol class="mcq">${c.choices.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`;
  return `<p class="cue">文の構造と意味をつかむ</p><p class="csent">${esc(c.sent)}</p>`;
}
function back(c) {
  if (c.kind === 'cloze') {
    const re = new RegExp(c.answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    return `<p class="csent">${esc(c.sent).replace(re, (x) => `<mark>${x}</mark>`)}</p><p class="cans"><b>${esc(c.answer)}</b>　${esc(c.meaning || '')}</p>`;
  }
  if (c.kind === 'ja2en') return `<p class="cans big">${esc(c.en)}</p>`;
  if (c.kind === 'en2ja') return `<p class="cans"><b>${esc(c.ja)}</b></p>`;
  if (c.kind === 'ear') return `<p class="csent">${esc(c.en)}</p>${c.ja ? `<p class="cans">${esc(c.ja)}</p>` : ''}`;
  if (c.kind === 'fix') return `<p class="csent cmp diff">${diffHtml(c.orig, c.fixed)}</p>`;
  if (c.kind === 'mcq') return `<p class="csent">${esc(c.q).replace('___', `<mark>${esc(c.choices[c.ans])}</mark>`)}</p><p class="cans">${esc(c.expl || '')}</p>`;
  return `<p class="cans">${c.note ? esc(c.note) : '<span class="muted">訳メモなし（ここに読み方を書き足せます）</span>'}</p><textarea id="cnote" rows="2" placeholder="主語・動詞・訳のメモ">${esc(c.note || '')}</textarea>`;
}
const sayText = (c) => (c.kind === 'cloze' || c.kind === 'sent' ? c.sent : c.kind === 'ja2en' ? c.en : c.kind === 'mcq' ? c.q.replace('___', c.choices[c.ans]) : c.kind === 'fix' ? c.fixed : c.ex || c.en);

export async function renderReview(view, { minutes } = {}) {
  const s = await settings();
  let { q, due, fresh } = await queue();
  const limitMs = minutes ? minutes * 60000 : 0;
  let elapsed = 0, done = 0, i = 0;
  setTitle(minutes ? `${minutes}分モード` : '復習', `<span class="pill" id="rcount"></span>${minutes ? '' : '<a class="btn sm ghost" style="color:var(--bandink);border-color:#ffffff55" href="#words">単語帳</a>'}`);
  clearInterval(H);
  if (limitMs) H = setInterval(() => { if (document.hidden) return; elapsed += 1000; const r = $('#rcount'); if (r) r.textContent = `残り ${fmtClock(Math.max(0, limitMs - elapsed))}`; if (elapsed >= limitMs) { clearInterval(H); H = null; } }, 1000);
  const upd = () => { if (!limitMs) $('#rcount').textContent = `残り ${q.length - i}`; };
  if (!q.length) {
    view.innerHTML = `<div class="pad empty"><p class="big">今日の復習は終わりです</p><p class="muted">読み物で保存した語や、「学ぶ」で追加した単語・文法・フレーズがここに出題されます。</p><div class="row wrap" style="justify-content:center"><a class="btn" href="#library">読む</a><a class="btn ghost" href="#learn">学ぶ</a></div></div>`;
    return;
  }
  view.innerHTML = `<div class="card" id="card"></div><div id="ctrl" class="ctrl"></div>`;
  let t0;
  async function show() {
    if (i >= q.length || (limitMs && elapsed >= limitMs)) {
      clearInterval(H);
      view.innerHTML = `<div class="pad empty"><p class="big">${limitMs && elapsed >= limitMs ? '5分たちました' : '復習完了'}</p><p>${done}枚を復習しました。</p><a class="btn" href="#home">ホームへ</a></div>`;
      return;
    }
    upd();
    const c = q[i]; t0 = Date.now();
    $('#card').innerHTML = `<div class="ctag">${esc(tagOf(c))}${c.fsrs.state === 0 ? '・新規' : ''}</div>${front(c)}`;
    if (c.kind === 'ear') { const sayE = () => speak(c.en, c.rate || s.ttsRate); sayE(); $('#earp').onclick = sayE; }
    $('#ctrl').innerHTML = `<button class="btn wide" id="flip">答えを見る</button>`;
    $('#flip').onclick = async () => {
      $('#card').insertAdjacentHTML('beforeend', `<hr>${back(c)}<button class="btn sm ghost" id="csay">🔊 読み上げ</button>`);
      $('#csay').onclick = () => speak(sayText(c), s.ttsRate);
      const pv = await preview(c);
      const lab = [[Rating.Again, 'もう一度', 'r1'], [Rating.Hard, '難しい', 'r2'], [Rating.Good, '正解', 'r3'], [Rating.Easy, '簡単', 'r4']];
      $('#ctrl').innerHTML = `<div class="grid4">${lab.map(([r, l, k]) => `<button class="btn ${k}" data-r="${r}">${l}<small>${fmtIvl(pv[r].card.due)}</small></button>`).join('')}</div>`;
      $('#ctrl').onclick = async (e) => {
        const b = e.target.closest('[data-r]'); if (!b) return;
        $('#ctrl').onclick = null;
        const n = $('#cnote'); if (n && n.value.trim() !== (c.note || '')) c.note = n.value.trim();
        await answer(c, +b.dataset.r, Date.now() - t0);
        if (+b.dataset.r === Rating.Again) q.push(c);
        if (c.wordKey && c.fsrs.stability > 60) {
          const wm = await wordMap(); const w = wm.get(c.wordKey);
          if (w && w.status === 'learning') { w.status = 'known'; await saveWord(w); toast(`「${w.w}」が定着しました`); }
        }
        done++; i++; show();
      };
    };
  }
  show();
}
