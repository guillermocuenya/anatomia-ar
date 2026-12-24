"""Elige las piezas de cada capa y les pone nombre en español (TA2.csv de Z-Anatomy)."""
import csv, json, re, sys
RAW = '/tmp/an/raw.json'
def norm(s):
    s = re.sub(r"[()\[\]]", '', s.lower()).replace('oesoph', 'esoph').replace('œ', 'e').replace('-', ' ').replace("’", "'")
    s = re.sub(r'\b(muscles?|tooth|bone)\b', '', s); return re.sub(r'[^a-z0-9]+', ' ', s).strip()
rows = [l[0].split(';') if len(l) == 1 else l for l in csv.reader(open('/tmp/an/TA2.csv', encoding='utf-8-sig', errors='replace'))]
EN, LA = {}, {}
for r in rows[1:]:
    if len(r) < 5 or not r[4].strip(): continue
    for d, k in ((EN, r[1]), (LA, r[2])):
        if norm(k): d.setdefault(norm(k), r[4].strip())
FIX = json.load(open('nombres-es.json')) if len(sys.argv) < 2 else {}
def layer(p):
    n, q, s = p['name'], ' > '.join(p['path'].split(' > ')[1:]) + ' >', p['system']
    if 'Genital' in q or 'penis' in n or 'testicular' in n.lower() or 'scrotal' in n.lower() or 'genital' in n.lower(): return None
    if s == 'skeletal': return None if re.search('cells of|Sinus of', n) else 'huesos'
    if s == 'muscular':
        if 'Fasciae' in q or 'ursae' in q or 'sheath' in q.lower() or 'bursa' in n.lower() or 'sheath' in n.lower(): return None
        return 'musculos'
    if s == 'visceral':
        if re.search('Peritoneal|Taeniae|Hilum|Fibrous capsule|papillae|columns|Mucosa|Pleura|segmental bronch|segment of liver|calices|mesentery', q + ' ' + n): return None
        return 'organos'
    if s == 'lymphoid': return 'organos' if ('Thymus' in q or 'Spleen' in n or 'Tonsil' in n or 'tonsil' in n) else None
    if s == 'cardiovascular':
        if 'Heart' in q: return 'organos' if re.fullmatch('(Left|Right) (atrium|ventricle)', n) else None
        return None if '?' in n else 'vasos'
    if s == 'nervous':
        if 'Eyeball' in q or 'Lacrimal gland' in n: return 'organos' if n in ('Sclera', 'Iris', 'Cornea', 'Lacrimal gland') else None
        if re.search('Eye >|Ear >|Spinal cord >|Dura|ventricle|nucle|Nucle|ulcus|ulci|issure|Lat_Fis|Central canal|aqueduct|Aqueduct', q + ' ' + n) and 'White matter of spinal cord' != n: return None
        return 'nervios'
def es(p):
    n = p['name']
    if n in FIX: return FIX[n]
    b = re.sub(r'\s*\([^)]*\)\s*$', '', n)
    for c in (n, b):
        if norm(c) in EN: return EN[norm(c)]
    if p.get('la') and norm(p['la']) in LA: return LA[norm(p['la'])]
if __name__ == '__main__':
    import collections
    P = json.load(open(RAW)); T = collections.Counter(); miss = collections.defaultdict(dict); ok = collections.defaultdict(dict)
    for p in P:
        l = layer(p)
        if not l: continue
        T[l] += p['nt']; e = es(p); (ok if e else miss)[l][p['name']] = e
    print(T)
    for l in T: print('\n##', l, 'faltan', len(miss[l]), ':', '; '.join(miss[l]))
    for l in ('huesos', 'musculos', 'organos'): print('\n== ', l, '; '.join(f'{k}={v}' for k, v in ok[l].items()))
