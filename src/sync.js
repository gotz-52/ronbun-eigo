// Google Drive (appDataFolder) sync. Merges record by record: newer u wins, tombstones delete.
import { db, SYNCED, getMeta, setMeta } from './db.js';
import { resetWordMap } from './words.js';

const FILE = 'eigo-sync.json';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
let token = null, tokenExp = 0, gisP = null;

// The client ID is kept in two places (IndexedDB and localStorage). If the browser drops one of them,
// it is put back from the other and the event is counted, so we can tell what was lost.
const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { return null; } };
export function lsLog(k) { try { return JSON.parse(LS(k) || '[]'); } catch { return []; } }
const lsPush = (k) => { const a = lsLog(k); a.push(Date.now()); LS(k, JSON.stringify(a.slice(-20))); };
export async function clientId() {
  const v = await getMeta('gClientId', ''); const l = LS('eigo.cid') || '';
  if (!v && l) { await setMeta('gClientId', l); lsPush('eigo.cidRestored'); return l; }
  if (v && v !== l) LS('eigo.cid', v);
  return v;
}
export async function saveClientId(v) { v = (v || '').trim(); await setMeta('gClientId', v); LS('eigo.cid', v || null); }
// detect whether the browser cleared IndexedDB while localStorage survived (or everything was cleared)
export async function storageCheck() {
  const m = await getMeta('mark', 0); const l = +(LS('eigo.mark') || 0);
  if (!m && l) lsPush('eigo.idbLost');
  if (!m || !l) { const t = m || l || Date.now(); await setMeta('mark', t); LS('eigo.mark', String(t)); }
}
// Google's access token lasts about an hour. Keep it across reloads (Android often closes the app in the background).
try { const t = JSON.parse(LS('eigo.gtok') || 'null'); if (t && t.e > Date.now() + 60000) { token = t.t; tokenExp = t.e; } } catch {}
export const signedIn = () => token && Date.now() < tokenExp - 60000;

function loadGis() {
  if (!gisP) gisP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => res(); s.onerror = () => { gisP = null; rej(new Error('Googleのログイン部品を読み込めませんでした（オフライン？）')); };
    document.head.appendChild(s);
  });
  return gisP;
}
// must be called from a click handler (opens Google's popup)
export async function signIn() {
  const cid = await clientId();
  if (!cid) throw new Error('設定でGoogleのクライアントIDを入力してください');
  await loadGis();
  return new Promise((res, rej) => {
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: cid, scope: SCOPE, prompt: '',
      callback: (r) => { if (r.error) return rej(new Error(r.error_description || r.error)); token = r.access_token; tokenExp = Date.now() + (r.expires_in || 3600) * 1000; LS('eigo.gtok', JSON.stringify({ t: token, e: tokenExp })); res(); },
      error_callback: (e) => rej(new Error(e.message || 'ログインが中断されました')),
    });
    tc.requestAccessToken();
  });
}
async function api(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { Authorization: `Bearer ${token}`, ...(opt.headers || {}) } });
  if (r.status === 401) { token = null; LS('eigo.gtok', null); throw new Error('Googleのログインが切れました。もう一度「同期する」を押してください'); }
  if (!r.ok) throw new Error(`Googleドライブとの通信に失敗しました（${r.status}）`);
  return r;
}
async function findFile() {
  const q = encodeURIComponent(`name='${FILE}'`);
  const j = await (await api(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)`)).json();
  return j.files && j.files[0];
}

export async function snapshot() {
  const d = await db(); const out = { app: 'eigo-sync', v: 1, at: Date.now() };
  for (const s of SYNCED) {
    let rows = await d.getAll(s);
    if (s === 'docs') rows = rows.map(({ pdf, ...r }) => ({ ...r, hasPdf: !!pdf || !!r.hasPdf }));
    if (s === 'revlog') rows = rows.map(({ id, ...r }) => r);
    out[s] = rows;
  }
  out.tombs = (await d.get('meta', 'tombs')) || {};
  out.settings = await d.get('meta', 'settings'); out.settingsU = (await d.get('meta', 'settingsU')) || 0;
  return out;
}
const KEY = { docs: 'id', words: 'key', cards: 'id', talk: 'id', sessions: 'id', notes: 'id' };
const revKey = (r) => `${r.cardId}|${r.at}`;
const reviveCard = (c) => { if (c.fsrs) for (const k of ['due', 'last_review']) if (c.fsrs[k]) c.fsrs[k] = new Date(c.fsrs[k]); return c; };

// merge remote snapshot into local DB, return merged snapshot to upload
export async function mergeIn(remote) {
  const d = await db(); const local = await snapshot();
  const tombs = { ...remote.tombs };
  for (const [k, t] of Object.entries(local.tombs)) tombs[k] = Math.max(t, tombs[k] || 0);
  const stats = { pulled: 0 };
  for (const s of Object.keys(KEY)) {
    const kp = KEY[s]; const m = new Map();
    for (const r of local[s]) m.set(r[kp], r);
    const tx = d.transaction(s, 'readwrite');
    for (const r of remote[s] || []) {
      const l = m.get(r[kp]);
      if (!l || (r.u || 0) > (l.u || 0)) {
        m.set(r[kp], r);
        const row = s === 'cards' ? reviveCard({ ...r }) : { ...r };
        if (s === 'docs') { const cur = await tx.store.get(r.id); if (cur && cur.pdf) row.pdf = cur.pdf; }
        tx.store.put(row); stats.pulled++;
      }
    }
    for (const [k, t] of Object.entries(tombs)) {
      const [st, key] = [k.slice(0, k.indexOf('/')), k.slice(k.indexOf('/') + 1)];
      if (st !== s) continue;
      const r = m.get(key);
      if (r && (r.u || 0) <= t) { m.delete(key); tx.store.delete(key); }
    }
    await tx.done;
    local[s] = [...m.values()];
  }
  // revlog: union
  const have = new Set(local.revlog.map(revKey));
  const add = (remote.revlog || []).filter((r) => !have.has(revKey(r)));
  if (add.length) { const tx = d.transaction('revlog', 'readwrite'); for (const r of add) tx.store.put({ ...r }); await tx.done; }
  local.revlog = [...local.revlog, ...add];
  // settings
  if ((remote.settingsU || 0) > (local.settingsU || 0) && remote.settings) {
    await d.put('meta', remote.settings, 'settings'); await d.put('meta', remote.settingsU, 'settingsU');
    local.settings = remote.settings; local.settingsU = remote.settingsU;
  }
  // forget tombstones older than 90 days
  const cut = Date.now() - 90 * 86400000;
  for (const k of Object.keys(tombs)) if (tombs[k] < cut) delete tombs[k];
  await d.put('meta', tombs, 'tombs'); local.tombs = tombs;
  local.at = Date.now();
  resetWordMap();
  return { merged: local, stats };
}

export async function sync() {
  if (!signedIn()) throw new Error('need-signin');
  const f = await findFile();
  let merged, stats = { pulled: 0 };
  if (f) {
    const remote = await (await api(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`)).json();
    ({ merged, stats } = await mergeIn(remote));
  } else merged = await snapshot();
  const body = JSON.stringify(merged);
  let id = f && f.id;
  if (!id) {
    const meta = await (await api('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FILE, parents: ['appDataFolder'] }) })).json();
    id = meta.id;
  }
  await api(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
  await setMeta('lastSync', Date.now());
  return { ...stats, bytes: body.length };
}
