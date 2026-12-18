// Shared menu of activities (home and the 学ぶ hub) and the daily plan on the home screen.
import { all, get, getMeta, setMeta } from './db.js';
import { queue, dayKey } from './srs.js';
import { esc } from './ui.js';

export const GROUPS = [
  { name: '読む・聞く', items: [
    ['#library', '▤', '読む', '論文・ニュース・記事・字幕'],
    ['#listen', '🎧', '聞く', 'ポッドキャスト・音声'],
    ['#dict', '✎', '書き取り', '聞いて書く'],
    ['#oneshot', '①', '1回聞き', '聞き直さずに分かるか'],
  ] },
  { name: '覚える', items: [
    ['#review', '↻', '復習', '今日のカード'],
    ['#courses', 'A', '単語コース', '基礎〜英検1級'],
    ['#grammar', 'G', '文法', '20単元・4択'],
    ['#roots', '⚕', '医学の語根', 'hypo- -itis など'],
    ['#idioms', '≈', 'イディオム', '句動詞・慣用句'],
    ['#words', '☰', '単語帳', '保存した語・教材'],
  ] },
  { name: '話す・書く', items: [
    ['#er', '✚', '救急の英語', '問診・SBAR・プレゼン'],
    ['#roleplay', '◎', '会話', 'ロールプレイ'],
    ['#pron', '♪', '発音', '聞き分け・チェック'],
    ['#write', '✍', '英作文', '添削を頼む'],
    ['#talk', '…', '独り言', '録音・メモ'],
  ] },
  { name: '測る', items: [
    ['#measure', '⌖', '実力測定', '語彙・読解'],
    ['#stats', '▥', '記録・レポート', 'Claudeに相談'],
  ] },
];
export function menuGrid(groups = GROUPS) {
  return groups.map((g) => `<section class="pad mgroup"><h2>${esc(g.name)}</h2><div class="mgrid">${g.items.map(([h, ic, t, d]) => `<a class="mtile" href="${h}"><span class="mic" aria-hidden="true">${ic}</span><b>${esc(t)}</b><small>${esc(d)}</small></a>`).join('')}</div></section>`).join('');
}

// remember which practice screens were opened today (for the ✓ on the plan)
export async function markVisit(h) {
  const base = h.replace(/-.*$/, '');
  if (!['er', 'courses', 'grammar', 'gram', 'roots', 'idioms', 'dict', 'oneshot', 'roleplay', 'rp', 'pron', 'write', 'measure', 'listen', 'pod', 'course', 'talk'].includes(base)) return;
  const v = await getMeta('visits', {}); v[base] = dayKey(); await setMeta('visits', v);
}

const ROTATE = [
  ['#er', '救急の英語を5個、声に出す', '仕事で使う場面の練習'],
  ['#courses', '単語コースを20語仕分ける', '知らない語だけを復習に回す'],
  ['#dict', '書き取りを5文', '聞き取りの弱点を見つける'],
  ['#oneshot', '1回聞きテストを8文', '実際の会話のように聞き直さずに分かるか'],
  ['#roleplay', '会話を1場面', '自分の役を声に出す'],
  ['#grammar', '文法を1単元', '解説を読んで5問'],
  ['#roots', '医学の語根クイズを10問', '辞書にない医学語を推測できるように'],
];
const visitKey = (h) => h.slice(1).replace(/-.*$/, '');
async function pickPractice(offset) {
  const today = dayKey(); const v = await getMeta('visits', {});
  const notes = await all('notes'); const sessions = await all('sessions');
  const lastMeasure = Math.max(0, ...sessions.filter((x) => x.monthly).map((x) => x.end), ...notes.filter((n) => n.type === 'vtest').map((n) => n.at));
  const gs = await getMeta('gramStat', {});
  const weak = Object.values(gs).some((x) => x.n >= 3 && x.ok / x.n < 0.8);
  const wrote = notes.some((n) => n.type === 'writing' && Date.now() - n.createdAt < 7 * 86400000);
  const cand = [];
  if (Date.now() - lastMeasure > 28 * 86400000 && (await all('words')).length > 30) cand.push(['#measure', '実力測定（約5分）', lastMeasure ? '前回から4週間以上たっています' : '最初に今の実力を測っておくと、伸びが数字で見えます']);
  if (weak) cand.push(['#gram-weak', '文法の苦手を10問', '正答率80%未満の単元から']);
  if (!wrote && [0, 6].includes(new Date().getDay())) cand.push(['#write', '英作文を1本書いて添削を頼む', '今週まだ書いていません']);
  const d = Math.floor(Date.now() / 86400000);
  for (let i = 0; i < ROTATE.length; i++) cand.push(ROTATE[(d + i) % ROTATE.length]);
  const it = cand[offset % cand.length];
  return { href: it[0], title: it[1], sub: it[2], done: v[visitKey(it[0])] === today };
}

// plan for today, sized to the minutes the user has
export async function buildPlan(mins, offset = 0) {
  const { due, fresh } = await queue();
  const today = dayKey();
  const revToday = (await all('revlog')).filter((r) => dayKey(r.at) === today).length;
  const ss = (await all('sessions')).filter((x) => dayKey(x.end) === today);
  const active = await getMeta('activeRead'); const adoc = active ? await get('docs', active.docId) : null;
  const pods = (await all('notes')).some((n) => n.type === 'pod');
  const left = due + fresh;
  const review = left === 0 && !revToday && !(await all('cards')).length
    ? { href: '#library', title: '復習カードはまだありません', sub: '読み物や単語コースで語を保存すると、ここに出ます', done: true }
    : left === 0 && revToday
    ? { href: '#review', title: '復習', sub: `今日の${revToday}枚は終わりました`, done: true }
    : { href: mins <= 5 ? '#quick' : '#review', title: mins <= 5 ? '5分だけ復習' : `復習 ${left}枚`, sub: mins <= 5 ? '時間で区切って、残りは明日へ' : `目安 ${Math.max(2, Math.round(left * 0.25))}分（期日 ${due}・新規 ${fresh}）`, done: left === 0 };
  const readDone = ss.length > 0;
  const read = adoc
    ? { href: `#read-${adoc.id}`, title: '続きを読む', sub: adoc.title.slice(0, 40), done: readDone && !active }
    : pods && new Date().getDay() % 2
      ? { href: '#listen', title: 'ポッドキャストを10分聞く', sub: '字幕があれば一緒に読む', done: ss.some((x) => x.kind === 'listen') }
      : { href: '#library', title: '抄録か記事を1本読む', sub: '時間を測って、分からない語を保存', done: ss.some((x) => x.kind !== 'listen') };
  const prac = await pickPractice(offset);
  const steps = mins <= 5 ? [review] : mins <= 15 ? [review, prac] : [review, read, prac];
  return steps;
}
