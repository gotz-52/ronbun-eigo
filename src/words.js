import { all, put, putMany } from './db.js';
import { lookup } from './dict.js';
import { TOKEN_RE } from './text.js';
let wmap = null;
export async function wordMap() { if (!wmap) wmap = new Map((await all('words')).map((w) => [w.key, w])); return wmap; }
export function resetWordMap() { wmap = null; }
// status of a token: learning by exact key; known if any lemma candidate is known
export function statusOf(m, tok) {
  const { key, cs } = lookup(tok); const st = m.get(key);
  if (st) return { key, st };
  for (const c of cs || []) { const o = m.get(c); if (o && o.status === 'known') return { key, st: o }; }
  return { key, st: null };
}
export async function saveWord(w) { (await wordMap()).set(w.key, w); await put('words', w); }
export async function markKnown(keys) {
  const m = await wordMap(); const rows = [];
  for (const k of keys) { const o = m.get(k); if (o && o.status === 'learning') continue; const w = { ...(o || { key: k, addedAt: Date.now() }), status: 'known' }; m.set(k, w); rows.push(w); }
  if (rows.length) await putMany('words', rows);
  return rows.length;
}
// coverage of known words among tokens
export async function coverage(paras) {
  const m = await wordMap(); let n = 0, known = 0, learning = 0; const newSet = new Set();
  for (const p of paras) for (const t of p.text.match(TOKEN_RE) || []) {
    if (t.length < 2 && t !== 'a' && t !== 'I') continue;
    n++; const { key: k, st } = statusOf(m, t); const s = st?.status;
    if (s === 'known') known++; else if (s === 'learning') learning++; else newSet.add(k);
  }
  return { n, known: n ? known / n : 0, learning: n ? learning / n : 0, newTypes: newSet.size };
}
