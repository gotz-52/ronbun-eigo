"""Build medical English-English shards from NLM MeSH ASCII descriptors (d20XX.bin).
usage: python build-mesh.py <d20XX.bin> <app public dir>
Output: <public>/mesh/<a-z|_>.json  {lowercase term: [heading, scope note]}
Terms: main heading (MH) and entry terms (ENTRY / PRINT ENTRY) all point to the descriptor's scope note (MS).
"""
import json, os, re, sys
src, pub = sys.argv[1], sys.argv[2]
recs, cur = [], None
for line in open(src, encoding='utf-8', errors='replace'):
    line = line.rstrip('\n')
    if line == '*NEWRECORD':
        if cur: recs.append(cur)
        cur = {'terms': []}
        continue
    if cur is None or ' = ' not in line: continue
    k, v = line.split(' = ', 1)
    if k == 'MH': cur['mh'] = v
    elif k == 'MS': cur['ms'] = v
    elif k in ('ENTRY', 'PRINT ENTRY'): cur['terms'].append(v.split('|')[0])
if cur: recs.append(cur)
out = {}
def clean(note):
    # MeSH writes other descriptors in capitals; soften them for reading
    note = re.sub(r"\b([A-Z][A-Z0-9'-]{2,}(?:\s+[A-Z][A-Z0-9'-]{2,})*)\b", lambda m: m.group(1).lower() if len(m.group(1)) > 4 else m.group(1), note)
    return note if len(note) <= 420 else note[:417].rsplit(' ', 1)[0] + '…'
for r in recs:
    if 'mh' not in r or 'ms' not in r: continue
    note = clean(r['ms'])
    for t in [r['mh']] + r['terms']:
        k = t.lower()
        # invert "Shock, Septic" -> "septic shock" as an extra key
        keys = {k}
        m = re.match(r'^(.+?) (agents|solutions|drugs|preparations)$', k)
        if m: keys.add(m.group(1))
        if ' ' not in k and k.endswith('s') and not k.endswith('ss') and len(k) > 5: keys.add(k[:-1])
        if ', ' in k and k.count(',') == 1:
            a, b = k.split(', '); keys.add(f'{b} {a}')
        for kk in keys:
            if len(kk) > 50 or kk in out: continue
            # the main heading carries the note; other terms point to it
            out[kk] = [r['mh'], note] if kk == r['mh'].lower() else '@' + r['mh'].lower()
shards = {}
for k, v in out.items():
    c = k[0] if 'a' <= k[0] <= 'z' else '_'
    shards.setdefault(c, {})[k] = v
os.makedirs(os.path.join(pub, 'mesh'), exist_ok=True)
tot = 0
for c, d in shards.items():
    s = json.dumps(d, ensure_ascii=False, separators=(',', ':'))
    open(os.path.join(pub, 'mesh', c + '.json'), 'w').write(s); tot += len(s)
print(len(recs), 'descriptors', len(out), 'terms', tot // 1024, 'KB')
