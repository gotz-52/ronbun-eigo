import json, glob, sys, os
src = sys.argv[1]; out = sys.argv[2]
d = {}
for f in sorted(glob.glob(os.path.join(src, 'src', '*.txt'))):
    for line in open(f, encoding='utf-8'):
        line = line.rstrip('\n')
        if '\t' not in line: continue
        head, mean = line.split('\t', 1)
        mean = mean.strip()
        for h in head.split(','):
            k = h.strip().lower()
            if not k: continue
            if k in d:
                if mean not in d[k]: d[k] += ' / ' + mean
            else:
                d[k] = mean
json.dump(d, open(os.path.join(out, 'dict.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
basic = [w.strip().lower() for w in open(os.path.join(src, 'frequency', '2000.txt'), encoding='utf-8') if w.strip()]
json.dump(basic, open(os.path.join(out, 'basic2000.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print(len(d), len(basic))
