// English-English definitions: WordNet 3.1 (general) and, if installed, MeSH scope notes (medical).
// Shards are fetched on demand and cached by the service worker at runtime.
const shards = new Map();
const shardOf = (dir, w) => { const c = w[0] >= 'a' && w[0] <= 'z' ? w[0] : '_'; return `${dir}/${c}.json`; };
function load(path) {
  if (!shards.has(path)) shards.set(path, fetch(path).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  return shards.get(path);
}
const POS = { n: '名', v: '動', adj: '形', adv: '副' };
// cands: lowercase candidate keys (surface first)
export async function enDefs(cands) {
  const out = { wn: null, mesh: null };
  for (const k of cands) {
    const d = await load(shardOf('wn', k));
    if (d[k]) { out.wn = { key: k, senses: d[k].map(([p, def, ex]) => ({ pos: POS[p] || p, def, ex })) }; break; }
  }
  for (const k of cands) {
    const d = await load(shardOf('mesh', k));
    let v = d[k];
    if (typeof v === 'string' && v[0] === '@') { const t = v.slice(1); v = (await load(shardOf('mesh', t)))[t]; }
    if (Array.isArray(v)) { out.mesh = { key: k, heading: v[0], note: v[1] }; break; }
  }
  return out;
}
export function enDefsHtml(r, esc) {
  if (!r.wn && !r.mesh) return '<span class="muted">英英辞典にも見つかりません</span>';
  let h = '';
  if (r.mesh) h += `<div class="ee"><span class="eet">医学 MeSH</span> <b>${esc(r.mesh.heading)}</b>：${esc(r.mesh.note)}</div>`;
  if (r.wn) h += r.wn.senses.slice(0, 3).map((s) => `<div class="ee"><span class="eet">${esc(s.pos)}</span> ${esc(s.def)}${s.ex ? `<i class="muted"> — ${esc(s.ex)}</i>` : ''}</div>`).join('');
  return h;
}
