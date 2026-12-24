// Convierte los 33 puntos que detecta MediaPipe en una matriz por segmento del cuerpo.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]), nor = (a) => mul(a, 1 / (len(a) || 1)), mid = (a, b) => mul(add(a, b), 0.5), mix = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), median = (l) => { l = l.filter((x) => x > 0 && Number.isFinite(x)).sort((a, b) => a - b); return l[l.length >> 1]; };
const ortho = (v, y) => nor(sub(v, mul(y, dot(v, y))));
/** Rota v con el giro mínimo que lleva a sobre b. */
function turn(a, b, v) { const c = cross(a, b), d = dot(a, b); if (d < -0.999) return mul(v, -1); const k = 1 / (1 + d); return add(add(mul(v, d), cross(c, v)), mul(c, dot(c, v) * k)); }
/** Matriz que lleva la base de referencia (o, X, Y, Z ortonormal) a la base destino. */
function basis(o, X, Y, Z, O, A, B, C) {
  const m = new Float32Array(16);
  for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) m[c * 4 + r] = A[r] * X[c] + B[r] * Y[c] + C[r] * Z[c]; m[12 + r] = O[r] - (m[r] * o[0] + m[4 + r] * o[1] + m[8 + r] * o[2]); }
  m[15] = 1; return m;
}
function limb(a, b, sec, A, B, SEC, w) {
  const y = nor(sub(b, a)), x = ortho(sec, y), z = cross(x, y), Y = nor(sub(B, A)), X = ortho(SEC, Y), Z = cross(X, Y);
  return basis(a, x, y, z, A, mul(X, w), mul(Y, len(sub(B, A)) / len(sub(b, a))), mul(Z, w));
}
/** Similitud (giro, escala y traslación) que mejor ajusta varios puntos; método de Horn. */
function similarity(p, q) {
  const n = p.length, a = mul(p.reduce(add), 1 / n), b = mul(q.reduce(add), 1 / n); let S = [0, 0, 0, 0, 0, 0, 0, 0, 0], pp = 0, qq = 0;
  for (let i = 0; i < n; i++) { const u = sub(p[i], a), v = sub(q[i], b); pp += dot(u, u); qq += dot(v, v); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r * 3 + c] += u[r] * v[c]; }
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = S, N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, -xx + yy - zz, yz + zy], [xy - yx, zx + xz, yz + zy, -xx - yy + zz]];
  const sh = Math.sqrt(pp * qq) * 1.8 || 1; let v = [1, 0.01, 0.02, 0.01];
  for (let k = 0; k < 60; k++) { const w = N.map((r, i) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2] + r[3] * v[3] + sh * v[i]), l = Math.hypot(...w); v = w.map((x) => x / l); }
  const [w, x, y, z] = v, s = Math.sqrt(qq / pp), R = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
  const m = new Float32Array(16); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] = R[c * 3 + r] * s;
  for (let r = 0; r < 3; r++) m[12 + r] = b[r] - (m[r] * a[0] + m[4 + r] * a[1] + m[8 + r] * a[2]); m[15] = 1; return { m, s };
}
class Euro { // Filtro One Euro: quieto cuando no te movés, rápido cuando sí.
  constructor(min, beta) { this.min = min; this.beta = beta; this.x = null; this.d = 0; }
  f(x, dt) { if (this.x === null) return this.x = x; const al = (c) => 1 / (1 + 1 / (2 * Math.PI * c * dt)); this.d += al(1) * ((x - this.x) / dt - this.d); this.x += al(this.min + this.beta * Math.abs(this.d)) * (x - this.x); return this.x; }
}
export class Rig {
  constructor(ref) { this.r = ref; this.reset(); }
  reset() { this.f = Array.from({ length: 33 }, () => [new Euro(1.4, 14), new Euro(1.4, 14), new Euro(0.7, 1.5)]); this.g = Array.from({ length: 9 }, () => [new Euro(1.6, 14), new Euro(1.6, 14), new Euro(1, 6)]); this.jaw = new Euro(3, 10); this.k = 0; this.S = 0; this.vis = new Float32Array(18).fill(1); this.shown = false; }
  update(lm, world, W, H, dt, still, face) {
    const r = this.r, P = [], v = lm.map((l) => l.visibility ?? 1); let a = 0, b = 0;
    const core = [11, 12, 23, 24, 13, 14, 25, 26, 0, 7, 8], c2 = [0, 0], cw = [0, 0];
    for (const i of core) { c2[0] += lm[i].x * W; c2[1] += lm[i].y * H; cw[0] += world[i].x; cw[1] += world[i].y; }
    for (const i of core) { a += (lm[i].x * W - c2[0] / core.length) ** 2 + (lm[i].y * H - c2[1] / core.length) ** 2; b += (world[i].x - cw[0] / core.length) ** 2 + (world[i].y - cw[1] / core.length) ** 2; }
    const k = Math.sqrt(a / b); this.k = this.k && !still ? this.k + (k - this.k) * 0.3 : k;
    for (let i = 0; i < 33; i++) { const f = this.f[i], q = [lm[i].x, lm[i].y * H / W, world[i].z]; const s = still ? q : q.map((x, j) => f[j].f(x, dt)); P.push([s[0] * W, -s[1] * W, -s[2] * this.k]); }
    const hl = P[23], hr = P[24], sl = P[11], sr = P[12], hm = mid(hl, hr), sm = mid(sl, sr), d = (i, j) => len(sub(P[i], P[j])), e = (x, y) => len(sub(r[x], r[y]));
    const S = median([d(11, 12) / e('hombroL', 'hombroR'), len(sub(sm, hm)) / len(sub(mid(r.hombroL, r.hombroR), mid(r.caderaL, r.caderaR))), d(11, 13) / e('hombroL', 'codoL'), d(12, 14) / e('hombroR', 'codoR'), d(23, 25) / e('caderaL', 'rodillaL'), d(24, 26) / e('caderaR', 'rodillaR'), d(25, 27) / e('rodillaL', 'tobilloL'), d(26, 28) / e('rodillaR', 'tobilloR')]);
    this.S = this.S && !still ? this.S + (S - this.S) * 0.15 : S; const s = this.S, M = [];
    // Tronco: la pelvis sigue a las caderas y el tórax a los hombros, sobre el mismo eje.
    const rh = mid(r.caderaL, r.caderaR), rs = mid(r.hombroL, r.hombroR), ry = nor(sub(rs, rh)), rx = ortho([1, 0, 0], ry), rz = cross(rx, ry), Y = nor(sub(sm, hm)), sy = len(sub(sm, hm)) / len(sub(rs, rh));
    const trunk = (o, O, L, R, w) => { const X = nor(sub(L, R)), Z = nor(cross(X, Y)), sx = clamp(len(sub(L, R)) / w, s * 0.8, s * 1.3); return [basis(o, rx, ry, rz, O, mul(X, sx), mul(Y, sy), mul(Z, s)), nor(cross(Y, Z))]; };
    const [mp, px] = trunk(rh, hm, hl, hr, e('caderaL', 'caderaR')), [mt, tx] = trunk(rs, sm, sl, sr, e('hombroL', 'hombroR')); M[0] = mp; M[1] = mt;
    const head = similarity(['nariz', 'ojoL', 'ojoR', 'orejaL', 'orejaR', 'bocaL', 'bocaR'].map((n) => r[n]), [0, 2, 5, 7, 8, 9, 10].map((i) => P[i])); M[2] = M[17] = head.m; if (face) this.face(face, W, H, dt, still, M);
    const bend = (x) => { const t = clamp((x - 0.3) / 0.4, 0, 1); return t * t * (3 - 2 * t); };
    [['L', 11, 13, 15, 19, 17, 23, 25, 27, 29, 31, 0], ['R', 12, 14, 16, 20, 18, 24, 26, 28, 30, 32, 1]].forEach(([n, sh, el, wr, ix, pk, hp, kn, an, he, to, o]) => {
      const u = nor(sub(P[el], P[sh])), f = nor(sub(P[wr], P[el])), c = cross(u, f), sec = nor(mix(turn(mul(Y, -1), u, mul(tx, -1)), nor(c), bend(len(c)))), ref = [-1, 0, 0];
      M[3 + o] = limb(r['hombro' + n], r['codo' + n], ref, P[sh], P[el], sec, s);
      M[5 + o] = limb(r['codo' + n], r['muñeca' + n], ref, P[el], P[wr], mix(turn(u, f, sec), sec, 0.2), s);
      const rk = mid(r['indice' + n], r['meñique' + n]), across = sub(r['indice' + n], r['meñique' + n]), K = mid(P[ix], P[pk]), ac = sub(P[ix], P[pk]);
      const hs = clamp(len(sub(K, P[wr])) / len(sub(rk, r['muñeca' + n])), s * 0.85, s * 1.2), T = add(P[wr], mul(nor(sub(K, P[wr])), hs * len(sub(rk, r['muñeca' + n]))));
      M[7 + o] = limb(r['codo' + n], r['muñeca' + n], across, P[el], P[wr], ac, s);
      M[9 + o] = limb(r['muñeca' + n], rk, across, P[wr], T, ac, hs);
      const t = nor(sub(P[kn], P[hp])), g = nor(sub(P[an], P[kn])), kc = cross(t, g), foot = sub(P[to], P[he]), rf = sub(r['punta' + n], r['talon' + n]);
      const kx = nor(mix(turn(mul(Y, -1), t, px), nor(kc), bend(len(kc)) * 0.8)), fx = mul(nor(cross(g, foot)), -1), fr = mul(nor(cross(sub(r['tobillo' + n], r['rodilla' + n]), rf)), -1);
      M[11 + o] = limb(r['cadera' + n], r['rodilla' + n], [1, 0, 0], P[hp], P[kn], kx, s);
      M[13 + o] = limb(r['rodilla' + n], r['tobillo' + n], fr, P[kn], P[an], nor(mix(turn(t, g, kx), fx, 0.7)), s);
      const fs = clamp(len(foot) / len(rf), s * 0.85, s * 1.2); M[15 + o] = limb(r['tobillo' + n], add(r['tobillo' + n], rf), fr, P[an], add(P[an], mul(nor(foot), fs * len(rf))), fx, fs);
    });
    // Un segmento que la cámara no ve bien se oculta, con histéresis para que no parpadee.
    const V = [Math.min(v[23], v[24]), Math.min(v[11], v[12]), Math.max(v[0], v[7], v[8]), Math.min(v[11], v[13]), Math.min(v[12], v[14]), v[15], v[16], v[15], v[16], v[15], v[16], Math.min(v[23], v[25]), Math.min(v[24], v[26]), Math.min(v[25], v[27]), Math.min(v[26], v[28]), v[27], v[28]];
    V.forEach((x, i) => { this.vis[i] = x > 0.55 ? 1 : x < 0.35 ? 0 : still ? (x > 0.45 ? 1 : 0) : this.vis[i]; });
    this.vis[17] = this.vis[2]; if (face) this.vis[2] = this.vis[17] = 1;
    if (this.vis[1]) this.vis[0] = 1; // el abdomen acompaña al tórax aunque la cadera quede fuera de cuadro
    return M;
  }
  /** Con la malla facial, el cráneo se ajusta a la cara y la mandíbula acompaña la apertura de la boca. */
  face(f, W, H, dt, still, M) {
    const r = this.r, p = (i) => [f[i].x * W, -f[i].y * H, -f[i].z * W], raw = [p(1), mid(p(362), p(263)), mid(p(33), p(133)), p(454), p(234), p(291), p(61), p(168), p(152)];
    const q = raw.map((v, i) => still ? v : v.map((x, j) => this.g[i][j].f(x / W, dt) * W)), open = len(sub(p(13), p(14))) / len(sub(p(263), p(33))) * 0.088;
    const a = still ? open / 0.085 : this.jaw.f(open / 0.085, dt), ang = clamp(a - 0.03, 0, 0.6), c = Math.cos(ang), s = Math.sin(ang), o = r.atm, J = new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, o[1] - c * o[1] + s * o[2], o[2] - s * o[1] - c * o[2], 1]);
    const chin = [0, 1, 2].map((k) => J[k] * r.menton[0] + J[4 + k] * r.menton[1] + J[8 + k] * r.menton[2] + J[12 + k]);
    const ref = [r.nariz, r.ojoL, r.ojoR, r.orejaL, r.orejaR, r.bocaL, r.bocaR, r.nasion, chin], use = [0, 1, 2, 3, 4, 7, 8], P = use.map((i) => ref[i]), Q = use.map((i) => q[i]), { m, s: sc } = similarity(P, Q);
    // Proporciones de esta cara: ancho y alto se corrigen sobre los ejes del cráneo.
    const ca = mul(P.reduce(add), 1 / P.length), cb = mul(Q.reduce(add), 1 / Q.length), g = [0, 1].map((ax) => { const u = [m[ax * 4] / sc, m[ax * 4 + 1] / sc, m[ax * 4 + 2] / sc]; let n = 0, d = 0; P.forEach((v, i) => { const t = v[ax] - ca[ax]; n += t * dot(u, sub(Q[i], cb)) / sc; d += t * t; }); return clamp(n / d, 0.86, 1.18); });
    const R = m.slice(); for (let ax = 0; ax < 2; ax++) for (let k = 0; k < 3; k++) R[ax * 4 + k] *= g[ax]; for (let k = 0; k < 3; k++) R[12 + k] = cb[k] - (R[k] * ca[0] + R[4 + k] * ca[1] + R[8 + k] * ca[2]);
    M[2] = R; const K = new Float32Array(16); for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) for (let k = 0; k < 4; k++) K[x * 4 + y] += R[k * 4 + y] * J[x * 4 + k]; M[17] = K;
  }
}
export const rotation = (yaw, pitch, c) => { const a = Math.cos(yaw), b = Math.sin(yaw), d = Math.cos(pitch), e = Math.sin(pitch), m = new Float32Array([a, b * e, -b * d, 0, 0, d, e, 0, b, -a * e, a * d, 0, 0, 0, 0, 1]); for (let r = 0; r < 3; r++) m[12 + r] = -(m[r] * c[0] + m[4 + r] * c[1] + m[8 + r] * c[2]); return Array(18).fill(m); };
