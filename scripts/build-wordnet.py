"""Build compact English-English dictionary shards from WordNet 3.1 (Princeton WordNet license).
usage: python build-wordnet.py <wordnet dict dir> <app public dir>
Output: <public>/wn/<a-z|_>.json  {lemma: [[pos, definition, example], ...]}  (up to 4 senses per lemma)
"""
import json, os, re, sys
src, pub = sys.argv[1], sys.argv[2]
POS = {'noun': 'n', 'verb': 'v', 'adj': 'adj', 'adv': 'adv'}
gloss = {}
for f, p in POS.items():
    for line in open(os.path.join(src, 'data.' + f), encoding='utf-8', errors='replace'):
        if line.startswith('  '):
            continue
        off = line[:8]
        g = line.split(' | ', 1)[1].strip() if ' | ' in line else ''
        parts = [x.strip() for x in g.split(';')]
        defs = [x for x in parts if not x.startswith('"')]
        exs = [x.strip('"') for x in parts if x.startswith('"')]
        gloss[(p, off)] = ('; '.join(defs), exs[0] if exs else '')
out = {}
for f, p in POS.items():
    for line in open(os.path.join(src, 'index.' + f), encoding='utf-8', errors='replace'):
        if line.startswith('  '):
            continue
        t = line.split()
        lemma = t[0].replace('_', ' ')
        n = int(t[2]); pc = int(t[3])
        offs = t[4 + pc + 2:]
        for o in offs[:4]:
            d, ex = gloss.get((p, o), ('', ''))
            if d:
                out.setdefault(lemma, []).append([p, d, ex[:120]])
# keep at most 4 senses overall, preferring order noun/verb/adj/adv as listed; drop multiword entries with digits
shards = {}
for k, v in out.items():
    if re.search(r'\d', k) or len(k) > 40:
        continue
    c = k[0] if 'a' <= k[0] <= 'z' else '_'
    shards.setdefault(c, {})[k] = v[:4]
os.makedirs(os.path.join(pub, 'wn'), exist_ok=True)
tot = 0
for c, d in shards.items():
    s = json.dumps(d, ensure_ascii=False, separators=(',', ':'))
    open(os.path.join(pub, 'wn', c + '.json'), 'w').write(s)
    tot += len(s)
print(len(out), 'lemmas', tot // 1024, 'KB')
