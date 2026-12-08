"""Build public/courses.json from open word lists + EJDict meanings + CMUdict pronunciations.
usage: python build-courses.py <word.lists repo dir> <app dir>
Sources:
  NGSL 1.01, NAWL 1.0, TSL 1.1, BSL 1.01 (Browne, Culligan & Phillips) CC BY-SA 4.0
  CMU Pronouncing Dictionary 0.7b (Simplified BSD)
  EJDict-hand (CC0)
"""
import csv, json, re, sys, os
import openpyxl, pyreadr

WL, APP = sys.argv[1], sys.argv[2]
RAW = os.path.join(WL, 'data-raw')
dic = json.load(open(os.path.join(APP, 'public', 'dict.json'), encoding='utf-8'))

def clean(m):
    m = re.sub(r'《[^》]*》', '', m)
    for _ in range(2): m = re.sub(r'\([^()]*\)', '', m)
    m = m.replace('『', '').replace('』', '').replace(')', '').replace('(', '')
    parts = [p.strip(' ,、') for p in re.split(r' / |；|;', m)]
    parts = [p for p in parts if p and not p.startswith('=') and '化学記号' not in p and '略' not in p and len(p) <= 22]
    out = []
    for p in parts:
        if p in out: continue
        if out and len('；'.join(out + [p])) > 30: break
        out.append(p)
        if len(out) == 3: break
    return '；'.join(out)

# --- CMU -> IPA (Japanese dictionary style: accent mark on stressed vowel)
V = {'AA': 'ɑ', 'AE': 'æ', 'AH': 'ʌ', 'AO': 'ɔ', 'AW': 'aʊ', 'AY': 'aɪ', 'EH': 'e', 'ER': 'əːr', 'EY': 'eɪ', 'IH': 'ɪ', 'IY': 'iː', 'OW': 'oʊ', 'OY': 'ɔɪ', 'UH': 'ʊ', 'UW': 'uː'}
C = {'B': 'b', 'CH': 'tʃ', 'D': 'd', 'DH': 'ð', 'F': 'f', 'G': 'ɡ', 'HH': 'h', 'JH': 'dʒ', 'K': 'k', 'L': 'l', 'M': 'm', 'N': 'n', 'NG': 'ŋ', 'P': 'p', 'R': 'r', 'S': 's', 'SH': 'ʃ', 'T': 't', 'TH': 'θ', 'V': 'v', 'W': 'w', 'Y': 'j', 'Z': 'z', 'ZH': 'ʒ'}
def ipa(phones):
    out = ''
    for ph in phones.split():
        m = re.match(r'([A-Z]+)(\d)?', ph); b, st = m.group(1), m.group(2)
        if b in C: out += C[b]; continue
        v = V[b]
        if st == '0':
            v = {'AH': 'ə', 'ER': 'ər', 'IY': 'i', 'UW': 'u', 'AO': 'ɔ'}.get(b, v)
        elif st in ('1', '2'):
            mark = '́' if st == '1' else '̀'
            v = v[0] + mark + v[1:]
        out += v
    return out
cmu = {}
with open(os.path.join(RAW, 'cmudict-0.7b', 'cmudict-0.7b.txt'), encoding='latin-1') as f:
    for line in f:
        if line.startswith(';;;'): continue
        w, _, ph = line.strip().partition('  ')
        if '(' in w: continue
        cmu[w.lower()] = ph

def entry(w):
    w = w.strip().lower()
    if not w or not re.match(r"^[a-z][a-z'-]*$", w): return None
    m = dic.get(w)
    if not m: return None
    return [w, clean(m), ipa(cmu[w]) if w in cmu else '']

def build(words):
    seen, out = set(), []
    for w in words:
        e = entry(w)
        if e and e[0] not in seen and e[1]:
            seen.add(e[0]); out.append(e)
    return out

wb = openpyxl.load_workbook(os.path.join(RAW, 'list_ngsl', 'NGSL+1.01+with+SFI.xlsx'), read_only=True)
rows = [r for r in wb.worksheets[0].iter_rows(min_row=2, values_only=True) if r[1] == '1 - NGSL']
rows.sort(key=lambda r: r[2])
ngsl = build([r[0] for r in rows])
nawl_df = pyreadr.read_r(os.path.join(WL, 'data', 'list_academic.rda'))['list_academic']
nawl = build(nawl_df[nawl_df['on_list'] == 'academic']['lemma'].tolist())
with open(os.path.join(RAW, 'list_toeic', 'TSL_1.1_stats.csv'), encoding='utf-8-sig') as f:
    tsl = build([r['Word'] for r in sorted(csv.DictReader(f), key=lambda r: int(r['TSL Rank']))])
with open(os.path.join(RAW, 'list_business', 'BSL_1.01_SFI_freq_bands.csv'), encoding='utf-8-sig') as f:
    bsl_all = build([r['Word'] for r in sorted(csv.DictReader(f), key=lambda r: int(r['BSL Rank']))])
tsl_set = {e[0] for e in tsl}
bsl = [e for e in bsl_all if e[0] not in tsl_set]
used = {e[0] for e in ngsl + nawl + tsl + bsl}
adv_words = []
for line in open(os.path.join(APP, 'scripts', 'advanced_words.txt'), encoding='utf-8'):
    if line.startswith('#'): continue
    adv_words += line.split()
adv = [e for e in build(adv_words) if e[0] not in used]
missing = [w for w in adv_words if w not in dic]

LIC = 'CC BY-SA 4.0（Browne, Culligan & Phillips）。和訳はEJDict（CC0）、発音記号はCMU発音辞書（BSD）から自動付与。'
courses = [
    {'id': 'ngsl', 'name': '基礎2800語（NGSL）', 'level': '英検2級〜準1級の土台', 'desc': '一般英語の文章の約92%をカバーする基本語。', 'license': 'New General Service List 1.01. ' + LIC, 'words': ngsl},
    {'id': 'tsl', 'name': 'TOEIC 1250語（TSL）', 'level': 'TOEIC 600〜900', 'desc': '基礎2800語と合わせてTOEICの約98.5%をカバーする語。', 'license': 'TOEIC Service List 1.1. ' + LIC, 'words': tsl},
    {'id': 'bsl', 'name': 'ビジネス語（BSL）', 'level': 'TOEIC 800〜・ビジネス', 'desc': 'ビジネス文書で頻出する語（TOEICコースと重複する語は除外）。', 'license': 'Business Service List 1.01. ' + LIC, 'words': bsl},
    {'id': 'nawl', 'name': '学術語（NAWL）', 'level': '難関大・論文', 'desc': '学術文で頻出する語。論文読解と難関大入試向け。', 'license': 'New Academic Word List 1.0. ' + LIC, 'words': nawl},
    {'id': 'adv', 'name': '上級語彙', 'level': '英検1級・難関大', 'desc': '英検1級・難関大の長文で見かける難語をこのアプリで独自に選定。', 'license': '語の選定は独自。和訳はEJDict（CC0）、発音記号はCMU発音辞書（BSD）。', 'words': adv},
]
json.dump({'v': 1, 'courses': courses}, open(os.path.join(APP, 'public', 'courses.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
for c in courses: print(c['id'], len(c['words']), c['words'][:2])
print('advanced missing in EJDict:', missing[:40], len(missing))
print('size', os.path.getsize(os.path.join(APP, 'public', 'courses.json')))
