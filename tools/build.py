"""Convierte Z-Anatomy en capas articuladas para la app: public ../datos/*.bin.gz + catalogo.json"""
import json, gzip, re, sys, os
import numpy as np
from scipy.spatial import cKDTree
import nombres as N
P = json.load(open(N.RAW)); B = np.fromfile('/tmp/an/raw.bin', dtype='u1'); INFO = json.load(open('info.json'))
def geo(p):
    n, o = p['nv'], p['off']; a = np.frombuffer(B[o:o+n*24].tobytes(), dtype='f4'); 
    return a[:n*3].reshape(-1, 3), a[n*3:].reshape(-1, 3), np.frombuffer(B[o+n*24:o+n*24+p['nt']*12].tobytes(), dtype='u4')
SEG = ['pelvis','torax','cabeza','brazoL','brazoR','antebrazoL','antebrazoR','muñecaL','muñecaR','manoL','manoR','musloL','musloR','piernaL','piernaR','pieL','pieR','mandibula']
S = {n: i for i, n in enumerate(SEG)}
MATS = json.load(open('/tmp/an/mats.json'))
def mat(p): o = p['off']+p['nv']*24+p['nt']*12; return np.frombuffer(B[o:o+p['nv']*4].tobytes(), dtype='u4')
def find(name, side=None, sys_=None): return np.vstack([geo(p)[0] for p in P if p['name'] == name and (side is None or p['side'] == side) and (sys_ is None or p['system'] == sys_)])
# ---- puntos de referencia equivalentes a los de MediaPipe ----
J = {}
for sd, L in (('left','L'), ('right','R')):
    sg = 1 if L == 'L' else -1
    h = find('Humerus', sd); top = h[h[:,1] > h[:,1].max()-.035]; bot = h[h[:,1] < h[:,1].min()+.03]
    J['hombro'+L] = top.mean(0); J['codo'+L] = bot.mean(0)
    J['muñeca'+L] = np.vstack([find('Lunate bone', sd), find('Scaphoid bone', sd)]).mean(0)
    for k, m in (('indice','Second'), ('meñique','Fifth')):
        a = find(m+' metacarpal bone', sd); J[k+L] = a[a[:,1] < a[:,1].min()+.012].mean(0)
    f = find('Femur', sd); t = f[(f[:,1] > f[:,1].max()-.05) & (f[:,0]*sg < (f[:,0]*sg).min()+.045)] if False else f[f[:,1] > f[:,1].max()-.045]
    t = t[t[:,0]*sg < np.median(t[:,0]*sg)]; J['cadera'+L] = t.mean(0)
    k = f[f[:,1] < f[:,1].min()+.035]; J['rodilla'+L] = k.mean(0)
    J['tobillo'+L] = find('Talus', sd).mean(0) + [0,.008,0]
    c = find('Calcaneus', sd); J['talon'+L] = c[c[:,2] < c[:,2].min()+.012].mean(0)
    J['punta'+L] = find('Distal phalanx of first finger of foot', sd).mean(0)
    J['ojo'+L] = find('Sclera', sd).mean(0); J['oreja'+L] = find('Tragus', sd).mean(0); J['boca'+L] = find('Angle of mouth', sd).mean(0)
nz = np.vstack([find('Nasal region')]); J['nariz'] = nz[nz[:,2] > nz[:,2].max()-.004].mean(0); c = nz[np.abs(nz[:,0]) < .004]; J['nasion'] = c[c[:,1] > c[:,1].max()-.004].mean(0)
mt = find('Mental region'); mt = mt[np.abs(mt[:,0]) < .006]; J['menton'] = mt[(mt[:,1] < mt[:,1].min()+.006)].mean(0) if False else mt[np.argmin(mt[:,1]-mt[:,2]*.6)]
mb = find('Mandible'); J['atm'] = np.array([0, mb[:,1].max()-.006, mb[mb[:,1] > mb[:,1].max()-.01][:,2].mean()])
for k, v in J.items(): print(k, v.round(3))
# ---- a qué segmento pertenece cada hueso ----
def boneseg(p):
    n, q, L = p['name'], p['path'], 'L' if p['side'] == 'left' else 'R'
    if n == 'Humerus': return S['brazo'+L]
    if n in ('Radius','Ulna'): return S['antebrazo'+L]
    if n in ('Femur','Patella'): return S['muslo'+L]
    if n in ('Tibia','Fibula'): return S['pierna'+L]
    if 'Bones of foot' in q: return S['pie'+L]
    if 'free part of upper limb' in q: return S['mano'+L]
    if n in ('Hip bone','Sacrum','Coccyx') or 'Lumbar' in q: return 0
    if 'Cervical' in q or 'Laryngeal' in q or n == 'Hyoid bone': return 99
    if n == 'Mandible' or n.startswith('Lower '): return 17
    if 'Cranium' in q or 'Teeth' in q or 'Nasal cart' in q or n == 'Mandible' or 'ossicles' in q: return 2
    return 1
bones = [(p, boneseg(p)) for p in P if N.layer(p) == 'huesos']
pts = np.vstack([geo(p)[0] for p, _ in bones]); lab = np.concatenate([np.full(p['nv'], s) for p, s in bones])
ids = sorted(set(lab)); trees = [cKDTree(pts[lab == s]) for s in ids]
ADJ = {(0,1),(1,2),(1,99),(2,99),(2,17),(17,99),(1,3),(1,4),(0,11),(0,12),(3,5),(4,6),(5,9),(6,10),(11,13),(12,14),(13,15),(14,16)}; ADJ |= {(b,a) for a,b in ADJ}; ADJ |= {(s,s) for s in ids}
A = np.array([[(a,b) in ADJ for b in ids] for a in ids])
ss = lambda x, a, b: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
C7 = find('Vertebra C7')[:,1].mean(); C1 = find('Atlas (C1)')[:,1].mean(); L5 = find('Vertebra L5')[:,1].mean(); T12 = find('Vertebra T12')[:,1].mean()
def split(v, w9):  # w9: pesos por ids -> pesos por segmento
    W = np.zeros((len(v), len(SEG)))
    for c, s in enumerate(ids):
        w = w9[:, c]
        if s in (0, 1): t = ss(v[:,1], L5, T12); W[:,0] += w*(1-t); W[:,1] += w*t
        elif s == 99: t = ss(v[:,1], C7-.01, C1); W[:,1] += w*(1-t); W[:,2] += w*t
        elif s in (5, 6):
            L = 'LR'[s-5]; a, b = J['codo'+L], J['muñeca'+L]; t = ss(((v-a)@(b-a))/((b-a)@(b-a)), .12, .95); W[:,s] += w*(1-t); W[:,s+2] += w*t
        else: W[:, s] += w
    return W
def weights(p, v, idx):
    if N.layer(p) == 'huesos':
        w = np.zeros((len(v), len(ids))); w[:, ids.index(boneseg(p))] = 1
        W = split(v, w)
        if p['name'] == 'Ulna': L = 'L' if p['side']=='left' else 'R'; W[:, S['antebrazo'+L]] += .75*W[:, S['muñeca'+L]]; W[:, S['muñeca'+L]] *= .25
        if 'vertebra' in p['name'].lower() or '(C' in p['name']: W[:] = W.mean(0)   # cada vértebra es rígida
        return W
    if N.layer(p) == 'organos' and v[:,1].max() < C7: w = np.zeros((len(v), len(ids))); w[:,0] = 1; return split(v, w)
    D = np.stack([t.query(v, workers=-1)[0] for t in trees], 1); near = D.argmin(1); D[~A[near]] = 9
    w = np.exp(-((D-D.min(1, keepdims=True))/.016)**2); w /= w.sum(1, keepdims=True); W = split(v, w)
    e = np.vstack([idx.reshape(-1,3)[:, [0,1]], idx.reshape(-1,3)[:, [1,2]], idx.reshape(-1,3)[:, [2,0]]]); e = np.vstack([e, e[:, ::-1]])
    deg = np.bincount(e[:,0], minlength=len(v))[:, None] + 1
    for _ in range(4):
        s = W.copy()
        for c in np.flatnonzero(W.any(0)): s[:, c] += np.bincount(e[:,0], weights=W[e[:,1], c], minlength=len(v))
        W = s/deg
    return W
TINT = {'huesos': None, 'nervios': None}
MAIN = set(INFO) | {'First metacarpal bone','Vertebra L3','Vertebra T6','Vertebra C5','Sigmoid colon','Ascending colon','Descending colon','Jejunum','Middle lobe of right lung','Inferior lobe of left lung','Inferior lobe of right lung','Ureter','Superior rectus muscle','Adductor magnus','Teres major muscle','Peroneus','Fibularis longus muscle','Fifth rib','First rib','Tenth rib','Platysma','Tibial nerve','Common fibular nerve','Musculocutaneous nerve','Axillary nerve','Axillary artery','Axillary vein','Internal jugular vein','Popliteal artery','Anterior tibial artery','Posterior tibial artery','Ulnar artery','Cephalic vein','Basilic vein','Femoral vein','Inferior vena cava (abdominal part)','Hepatic portal vein','Splenic artery','Pulmonary trunk','Intercostal nerves','Phrenic nerve','Superior frontal gyrus','Precentral gyrus','Postcentral gyrus','Pons','Medulla oblongata','Optic nerve (II)','Trochlea','Ascending aorta','Thoracic aorta','Facial artery','Superficial temporal artery','Gluteus minimus muscle','Tensor fasciae latae','Iliotibial tract','Palmaris longus muscle','Flexor carpi ulnaris','Erector spinae'}
OUT = '../datos'; os.makedirs(OUT, exist_ok=True); cat = {'segmentos': SEG, 'ref': {k: [round(float(x),4) for x in v] for k, v in J.items()}, 'capas': {}}
def corto(s):
    m = re.match(r'^\(?(Porción|Cabeza|Vientre|Tendón) (.+?) (?:del|músculo del) (?:músculo )?(.+?)\)?$', s)
    if m: t = m[3]; return f"{t[0].upper()+t[1:]} ({'' if m[1] == 'Porción' else m[1].lower()+' '}{m[2]})"
    m = re.match(r'^(Primer|Segund|Tercer|Cuart|Quint)[oa]? hueso (metacarpiano|metatarsiano)$', s)
    if m: return {'Primer':'1.er','Segund':'2.º','Tercer':'3.er','Cuart':'4.º','Quint':'5.º'}[m[1]]+' '+m[2]
    return base_corto(s)
base_corto = lambda s: (lambda t: t[0].upper()+t[1:])(re.sub(r'^\((.*)\)$', r'\1', re.sub(r'^\(?(Músculos?|Hueso) (?!(maxilar|coxal|grande|frontal)\b)', '', s)))
EXT = np.array([-.36, -.02, -.12]), np.array([.36, 1.78, .24])
for layer in ('huesos','musculos','organos','vasos','nervios'):
    vs, ns, ii, pp, jj, ww, mm, parts = [], [], [], [], [], [], [], []; base = 0
    for p in P:
        if N.layer(p) != layer: continue
        v, n, idx = geo(p); W = weights(p, v, idx); o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w /= w.sum(1, keepdims=True)
        q = np.round(w*255).astype(int); q[:,0] += 255-q.sum(1); assert (q >= 0).all()
        k = len(parts); f = v[idx.reshape(-1,3)]; ar = np.linalg.norm(np.cross(f[:,1]-f[:,0], f[:,2]-f[:,0]), axis=1); c = (f.mean(1)*ar[:,None]).sum(0)/max(ar.sum(),1e-12)
        front = v + n*0; a = int(np.argmin(((v-c)**2).sum(1) - .0*front[:,2])); e = N.es(p); en = p['name']
        parts.append({'n': corto(e), 'c': e.strip('()'), 'l': (p.get('la') or '').strip('()'), 'd': {'left':'L','right':'R'}.get(p['side'], ''), 'a': base+a, 't': round(float(np.linalg.norm(v.max(0)-v.min(0))), 3), **({'m': 1} if en in MAIN else {}), **({'i': INFO[en]} if en in INFO else {})})
        vs.append(v); ns.append(n); ii.append(idx+base); pp.append(np.full(len(v), k)); jj.append(o); ww.append(q); mm.append(mat(p)); base += len(v)
    V = np.vstack(vs); Nn = np.vstack(ns); Nn = Nn/np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-9)
    buf = b''.join([np.round((V-EXT[0])/(EXT[1]-EXT[0])*65535).astype('<u2').tobytes(), np.concatenate(pp).astype('<u2').tobytes(), np.round(Nn*127).astype('i1').tobytes(), np.vstack(jj).astype('u1').tobytes(), np.vstack(ww).astype('u1').tobytes(), np.concatenate(mm).astype('u1').tobytes()])
    pad = -len(buf) % 4; I = np.concatenate(ii).astype('<i8'); buf += b'\0'*pad + I.astype('<u4').tobytes()
    z = gzip.compress(buf, 9, mtime=0); open(f'{OUT}/{layer}.bin.gz', 'wb').write(z)
    cat['capas'][layer] = {'v': len(V), 'i': len(I), 'bytes': len(z), 'partes': parts}; print(layer, len(parts), 'piezas', len(V), 'v', len(I)//3, 't', round(len(z)/1e6, 2), 'MB', sum('i' in x for x in parts), 'con info', sum('m' in x for x in parts))
cat['colores'] = [m['color'] for m in MATS]
cat['ext'] = [EXT[0].tolist(), EXT[1].tolist()]
json.dump(cat, open(f'{OUT}/catalogo.json', 'w'), ensure_ascii=False, separators=(',', ':')); print(os.path.getsize(f'{OUT}/catalogo.json'))
used = {p['name'] for p in P if N.layer(p)}; print('info sin pieza:', [k for k in INFO if k not in used]); 
