import { fsrs, generatorParameters, createEmptyCard, Rating, State } from 'ts-fsrs';
import { all, put, uid, settings, db } from './db.js';

let F = null, Fret = null;
async function sched() {
  const s = await settings();
  if (!F || Fret !== s.retention) { F = fsrs(generatorParameters({ enable_fuzz: true, request_retention: s.retention })); Fret = s.retention; }
  return F;
}
export { Rating };

export async function addCard(c) {
  const fs = createEmptyCard(new Date());
  const card = { id: uid(), createdAt: Date.now(), ...c, fsrs: fs, dueTs: fs.due.getTime() };
  await put('cards', card);
  return card;
}
export const startOfDay = (t = Date.now()) => { const d = new Date(t); d.setHours(4, 0, 0, 0); if (d.getTime() > t) d.setDate(d.getDate() - 1); return d.getTime(); };
export const dayKey = (t = Date.now()) => { const d = new Date(startOfDay(t)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// own cards (from papers / added by hand) first, then decks round-robin
// 0: saved while reading / added by hand, 1: chosen in learning modules, 2: bulk packs
const pri = (c) => (c.ord != null || (c.kind === 'en2ja' && !c.wordKey && !c.deck) ? 2 : c.deck ? 1 : 0);
export async function queue() {
  const s = await settings();
  const cards = (await all('cards')).filter((c) => !c.suspended);
  const now = Date.now();
  const due = cards.filter((c) => c.fsrs.state !== State.New && c.dueTs <= now).sort((a, b) => a.dueTs - b.dueTs);
  const d = await db();
  const todays = await d.getAllFromIndex('revlog', 'at', IDBKeyRange.lowerBound(startOfDay()));
  const newDone = todays.filter((r) => r.wasNew).length;
  const newLeft = Math.max(0, s.newPerDay - newDone);
  const fresh = cards.filter((c) => c.fsrs.state === State.New).sort((a, b) => pri(a) - pri(b) || (a.ord ?? 0) - (b.ord ?? 0) || a.createdAt - b.createdAt).slice(0, newLeft);
  // interleave: 1 new after every 3 due
  const q = []; let i = 0, j = 0;
  while (i < due.length || j < fresh.length) {
    for (let k = 0; k < 3 && i < due.length; k++) q.push(due[i++]);
    if (j < fresh.length) q.push(fresh[j++]);
  }
  return { q, due: due.length, fresh: fresh.length, total: cards.length };
}
export async function preview(card) {
  const f = await sched();
  return f.repeat(card.fsrs, new Date());
}
export async function answer(card, rating, ms) {
  const f = await sched();
  const wasNew = card.fsrs.state === State.New;
  const rec = f.repeat(card.fsrs, new Date())[rating];
  card.fsrs = rec.card; card.dueTs = rec.card.due.getTime();
  await put('cards', card);
  await put('revlog', { cardId: card.id, rating, at: Date.now(), ms, wasNew });
  return card;
}
export function fmtIvl(due) {
  const m = (due.getTime() - Date.now()) / 60000;
  if (m < 60) return `${Math.max(1, Math.round(m))}分`;
  if (m < 1440) return `${Math.round(m / 60)}時間`;
  const d = m / 1440;
  if (d < 31) return `${Math.round(d)}日`;
  if (d < 365) return `${(d / 30).toFixed(1)}か月`;
  return `${(d / 365).toFixed(1)}年`;
}
