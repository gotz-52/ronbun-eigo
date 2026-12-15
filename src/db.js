import { openDB } from 'idb';

const STORES = ['docs', 'words', 'cards', 'revlog', 'talk', 'recs', 'meta', 'sessions', 'notes'];
let dbp;
export function db() {
  if (!dbp) dbp = openDB('eigo', 2, {
    upgrade(d, old) {
      if (old < 2) d.createObjectStore('notes', { keyPath: 'id' }); // writings, podcasts, tests
      if (old >= 1) return;
      d.createObjectStore('docs', { keyPath: 'id' });
      d.createObjectStore('words', { keyPath: 'key' });
      const c = d.createObjectStore('cards', { keyPath: 'id' });
      c.createIndex('due', 'dueTs');
      const r = d.createObjectStore('revlog', { keyPath: 'id', autoIncrement: true });
      r.createIndex('at', 'at');
      d.createObjectStore('talk', { keyPath: 'id' });
      d.createObjectStore('recs', { keyPath: 'id' });
      d.createObjectStore('meta');
      const s = d.createObjectStore('sessions', { keyPath: 'id' });
      s.createIndex('end', 'end');
    },
  });
  return dbp;
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export async function all(store) { return (await db()).getAll(store); }
export async function get(store, key) { return (await db()).get(store, key); }
// every synced record carries u = last modified time; deletions leave a tombstone
export const SYNCED = ['docs', 'words', 'cards', 'talk', 'sessions', 'revlog', 'notes'];
const stamp = (store, val) => { if (SYNCED.includes(store) && val && typeof val === 'object') val.u = Date.now(); return val; };
export async function put(store, val, key) { return (await db()).put(store, stamp(store, val), key); }
export async function del(store, key) {
  const d = await db(); await d.delete(store, key);
  if (SYNCED.includes(store)) { const t = (await d.get('meta', 'tombs')) || {}; t[`${store}/${key}`] = Date.now(); await d.put('meta', t, 'tombs'); }
}
export async function getMeta(k, def) { const v = await get('meta', k); return v === undefined ? def : v; }
export async function setMeta(k, v) { if (k === 'settings') await put('meta', Date.now(), 'settingsU'); return put('meta', v, k); }

export const DEFAULTS = { newPerDay: 15, retention: 0.9, ttsRate: 0.9, hlNew: true, autoKnown: true, autoSync: true };
export async function settings() { return { ...DEFAULTS, ...(await getMeta('settings', {})) }; }

export async function putMany(store, vals) {
  const tx = (await db()).transaction(store, 'readwrite');
  for (const v of vals) tx.store.put(stamp(store, v));
  await tx.done;
}

// ---- backup ----
const DATE_KEYS = ['due', 'last_review'];
async function blobToB64(b) {
  const buf = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}
function b64ToBlob(s, type) {
  const bin = atob(s); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type });
}
export async function exportAll({ withPdf }) {
  const d = await db();
  const out = { app: 'eigo', version: 1, exportedAt: new Date().toISOString() };
  for (const s of STORES) {
    if (s === 'recs') continue;
    if (s === 'meta') {
      const keys = await d.getAllKeys('meta'); const vals = await d.getAll('meta');
      out.meta = Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
      continue;
    }
    let rows = await d.getAll(s);
    if (s === 'docs') rows = await Promise.all(rows.map(async (r) => {
      const c = { ...r };
      if (c.pdf && withPdf) c.pdf = { b64: await blobToB64(c.pdf) }; else delete c.pdf;
      return c;
    }));
    out[s] = rows;
  }
  return out;
}
export async function importAll(data) {
  if (data.app !== 'eigo') throw new Error('このアプリのバックアップではありません');
  const d = await db();
  for (const s of STORES) {
    if (s === 'recs' || !data[s]) continue;
    const tx = d.transaction(s, 'readwrite');
    await tx.store.clear();
    if (s === 'meta') { for (const [k, v] of Object.entries(data.meta)) tx.store.put(v, k); }
    else for (const r of data[s]) {
      if (s === 'cards' && r.fsrs) for (const k of DATE_KEYS) if (r.fsrs[k]) r.fsrs[k] = new Date(r.fsrs[k]);
      if (s === 'docs' && r.pdf && r.pdf.b64) r.pdf = b64ToBlob(r.pdf.b64, 'application/pdf');
      tx.store.put(r);
    }
    await tx.done;
  }
}
