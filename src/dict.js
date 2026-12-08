let dict = null, loading = null;
export function loadDict() {
  if (dict) return Promise.resolve(dict);
  if (!loading) loading = fetch('dict.json').then((r) => r.json()).then((j) => (dict = j));
  return loading;
}
export const dictReady = () => !!dict;

const IRREG = { was: 'be', were: 'be', is: 'be', are: 'be', been: 'be', has: 'have', had: 'have', did: 'do', does: 'do', done: 'do', men: 'man', women: 'woman', children: 'child', data: 'datum', criteria: 'criterion', analyses: 'analysis', bases: 'basis', hypotheses: 'hypothesis', diagnoses: 'diagnosis', prognoses: 'prognosis', phenomena: 'phenomenon', teeth: 'tooth', feet: 'foot', better: 'good', best: 'good', worse: 'bad', worst: 'bad', found: 'find', given: 'give', taken: 'take', shown: 'show', seen: 'see', made: 'make', led: 'lead', went: 'go', gone: 'go' };

export function candidates(w) {
  const l = w.toLowerCase().replace(/[’']s$/, '');
  const c = [l];
  if (IRREG[l]) c.push(IRREG[l]);
  const add = (s) => { if (s.length > 1) c.push(s); };
  if (l.endsWith('ies')) add(l.slice(0, -3) + 'y');
  if (l.endsWith('es')) add(l.slice(0, -2));
  if (l.endsWith('s') && !l.endsWith('ss')) add(l.slice(0, -1));
  if (l.endsWith('ied')) add(l.slice(0, -3) + 'y');
  if (l.endsWith('ed')) { add(l.slice(0, -2)); add(l.slice(0, -1)); if (/(.)\1ed$/.test(l)) add(l.slice(0, -3)); }
  if (l.endsWith('ing')) { add(l.slice(0, -3)); add(l.slice(0, -3) + 'e'); if (/(.)\1ing$/.test(l)) add(l.slice(0, -4)); }
  if (l.endsWith('ly')) { add(l.slice(0, -2)); if (l.endsWith('ily')) add(l.slice(0, -3) + 'y'); }
  if (l.endsWith('er')) { add(l.slice(0, -2)); add(l.slice(0, -1)); }
  if (l.endsWith('est')) { add(l.slice(0, -3)); add(l.slice(0, -2)); }
  if (l.includes('-')) c.push(...l.split('-').filter((x) => x.length > 2));
  return c;
}
const cache = new Map();
// returns {key, meaning}
export function lookup(w) {
  if (cache.has(w)) return cache.get(w);
  const cs = candidates(w);
  const base = cs[0];
  let res = { key: base.length > 4 && /[^su]s$/.test(base) && !/(ss|is|us)$/.test(base) ? base.slice(0, -1) : base, meaning: '', cs };
  if (dict) for (const k of cs) if (dict[k]) { res = { key: k, meaning: dict[k], cs }; break; }
  if (dict) cache.set(w, res);
  return res;
}
export const keyOf = (w) => lookup(w).key;
export function shortMeaning(m, n = 4) {
  if (!m) return '';
  return m.split(' / ').slice(0, n).join(' / ').replace(/『|』/g, '');
}
