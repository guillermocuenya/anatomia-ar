import { Rig, rotation } from './rig.js';
import { Dibujo } from './dibujo.js';
const $ = (s) => document.querySelector(s), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const CAPAS = [['huesos', 'Huesos'], ['musculos', 'Músculos'], ['organos', 'Órganos'], ['vasos', 'Vasos'], ['nervios', 'Nervios']], ORDEN = ['nervios', 'vasos', 'organos', 'huesos', 'musculos']; // de profundo a superficial
const video = $('#video'), foto = $('#foto'), glc = $('#gl'), lc = $('#lineas'), ctx = lc.getContext('2d'), names = $('#nombres'), aviso = $('#aviso'), dlg = $('#dlg');
const E = { vista: 'inicio', on: new Set(['huesos']), modo: 'si', pausa: false, xray: false, alfa: 1, pick: null, cam: 'environment', mirror: false, yaw: 0.35, pitch: 0.02, zoom: 1, px: 0, py: 0, seen: false };
let cat, D, rig, lm = null, fl = null, cara = 0, stream = null, W = 0, H = 0, cw = 0, ch = 0, dpr = 1, lastT = 0, lastV = -1, lost = 0, etiquetas = new Map(), idT = 0, quien = {}, need = true, gen = 0;

/* ---------- arranque ---------- */
const say = (t) => { if (aviso.textContent !== t) aviso.textContent = t; };
(async () => {
  try {
    cat = await (await fetch('datos/catalogo.json')).json(); D = new Dibujo(glc, cat); rig = new Rig(cat.ref);
    $('#capas').innerHTML = CAPAS.map(([k, t]) => `<button data-c="${k}" aria-pressed="false">${t}</button>`).join(''); size(); marcar(); requestAnimationFrame(loop); await D.load('huesos'); need = true;
  } catch (e) { say(e.message); }
})();
function size() { cw = innerWidth; ch = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2); for (const c of [glc, lc]) { c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr); } need = true; idT = 0; }
addEventListener('resize', size); glc.addEventListener('webglcontextlost', (e) => { e.preventDefault(); say('Se interrumpieron los gráficos. Recargá la página.'); });

let cargando = null;
/** Carga el detector de postura una sola vez; prueba con la placa gráfica y si no, con el procesador. */
function detector() {
  return cargando ||= (async () => {
    say('Preparando el seguimiento del cuerpo. La primera vez tarda un poco…');
    const { PoseLandmarker, FaceLandmarker } = await import('./vendor/vision_bundle.mjs'); const files = { wasmLoaderPath: new URL('vendor/vision_wasm_internal.js', location.href).href, wasmBinaryPath: new URL('vendor/vision_wasm_internal.wasm', location.href).href };
    const mk = (delegate) => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: 'vendor/pose_landmarker_full.task', delegate }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.3, minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4 });
    try { lm = await mk('GPU'); } catch { lm = await mk('CPU'); }
    const mf = (delegate) => FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: 'vendor/face_landmarker.task', delegate }, runningMode: 'VIDEO', numFaces: 2, minFaceDetectionConfidence: 0.4 });
    try { fl = await mf('GPU'); } catch { try { fl = await mf('CPU'); } catch (e) { console.warn('Sin ajuste facial', e); } } return lm;
  })().catch((e) => { cargando = null; throw new Error('No se pudo cargar el seguimiento del cuerpo. Revisá la conexión y probá de nuevo.', { cause: e }); });
}
function entrar(v) { E.vista = v; E.pausa = false; E.zoom = 1; E.px = E.py = 0; E.pick = null; E.seen = false; rig.reset(); D.M = null; matrices = null; marco = null; glc.style.clipPath = ''; $('#inicio').hidden = v !== 'inicio'; $('#arriba').hidden = $('#abajo').hidden = v === 'inicio'; $('#girar').hidden = v !== 'camara'; $('#pausa').hidden = v !== 'camara'; $('#fondo').hidden = v === 'inicio' || v === '3d'; $('#pausa').textContent = 'Congelar'; $('#pausa').ariaPressed = 'false'; ficha(); limpiar(); need = true; idT = 0; if (v !== 'camara') apagar(); }
function apagar() { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; }
async function camara() {
  const g = ++gen; entrar('camara'); video.hidden = false; foto.hidden = true; say('Abriendo la cámara…');
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotSupported' }); apagar();
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: E.cam, width: { ideal: 1280 }, height: { ideal: 720 } } }); if (g !== gen) return s.getTracks().forEach((t) => t.stop());
    stream = s; const f = s.getVideoTracks()[0].getSettings().facingMode; E.mirror = f ? f === 'user' : E.cam === 'user' || !matchMedia('(pointer:coarse)').matches; video.srcObject = s; await video.play(); await detector(); if (g === gen) say('');
  } catch (e) {
    if (g !== gen) return; if (!stream) { entrar('inicio'); }
    say({ NotAllowedError: 'La cámara está bloqueada. Permitila en los ajustes del navegador para este sitio, o usá una foto.', NotFoundError: 'No encontramos una cámara en este dispositivo. Podés usar una foto o el modelo 3D.', NotReadableError: 'Otra aplicación está usando la cámara. Cerrala y probá de nuevo.' }[e.name] || e.message || 'No se pudo abrir la cámara. Podés usar una foto o el modelo 3D.'); setTimeout(() => { if (E.vista === 'inicio') say(''); }, 7000);
  }
}
async function conFoto(file) {
  if (!file) return; const g = ++gen; entrar('foto'); video.hidden = true; foto.hidden = false; E.mirror = false; say('Buscando el cuerpo en la foto…'); URL.revokeObjectURL(foto.src);
  try {
    foto.src = URL.createObjectURL(file); await foto.decode(); W = foto.naturalWidth; H = foto.naturalHeight; const d = await detector(); if (g !== gen) return; await d.setOptions({ runningMode: 'IMAGE' }); await fl?.setOptions({ runningMode: 'IMAGE' });
    const k = Math.min(1, 1280 / Math.max(W, H)), c = Object.assign(document.createElement('canvas'), { width: Math.round(W * k), height: Math.round(H * k) }); c.getContext('2d').drawImage(foto, 0, 0, c.width, c.height); const r = d.detect(c); r.cara = elegirCara(r, () => fl.detect(c)); await d.setOptions({ runningMode: 'VIDEO' }); await fl?.setOptions({ runningMode: 'VIDEO' }); lastTs = 0; if (g !== gen) return;
    if (!r.landmarks[0]) return say('No encontramos un cuerpo. Probá con una foto donde se vean la cabeza y los hombros.');
    say(''); pose(r, 0.03, true); need = true;
  } catch (e) { if (g === gen) say(e.name === 'EncodingError' ? 'No pudimos abrir esa imagen. Probá con un JPG o PNG.' : e.message); }
}
/** Busca la cara de la persona detectada, si se ve con tamaño suficiente. */
function elegirCara(r, run) {
  const l = r.landmarks[0]; if (!l || !fl || l[0].visibility < 0.5) return null; const px = (a, b) => Math.hypot((a.x - b.x) * W, (a.y - b.y) * H), size = Math.max(px(l[7], l[8]), 2 * px(l[0], l[7]), 2 * px(l[0], l[8])); if (size < 36) return null;
  return (run().faceLandmarks || []).map((f) => [px(f[1], l[0]), f]).filter((x) => x[0] < size * 0.7).sort((a, b) => a[0] - b[0])[0]?.[1] || null;
}
let matrices = null, lastTs = 0, marco = null; // marco: zona de la pantalla que ocupa la foto
function pose(r, dt, still) { matrices = rig.update(r.landmarks[0], r.worldLandmarks[0], W, H, dt, still, r.cara); E.seen = true; idT = Math.min(idT, performance.now() + 60); }

/* ---------- ciclo de dibujo ---------- */
function encuadre() { // de píxeles de la imagen a píxeles de pantalla
  const alto = E.vista === 'foto' ? ch - 128 : ch, k = (E.vista === 'foto' ? Math.min(cw / W, alto / H) : Math.max(cw / W, ch / H)) * E.zoom; return { k, x: cw / 2 + E.px - W * k / 2, y: alto / 2 + E.py - H * k / 2 };
}
function loop(t) {
  requestAnimationFrame(loop); if (!D || document.hidden) return; const dt = Math.min(0.1, (t - lastT) / 1000) || 0.016; lastT = t; let view, zk;
  if (E.vista === 'camara' && lm && video.videoWidth && !E.pausa && video.currentTime !== lastV) {
    lastV = video.currentTime; W = video.videoWidth; H = video.videoHeight; const now = Math.max(performance.now(), lastTs + 1);
    try { const r = lm.detectForVideo(video, now); if (r.landmarks[0]) { r.cara = elegirCara(r, () => fl.detectForVideo(video, now)); pose(r, Math.min(0.2, (now - lastTs) / 1000), false); lost = 0; say(''); } else if (++lost > 8) { matrices = null; rig.reset(); say('Apuntá a una persona. Que se vean al menos la cabeza y los hombros.'); } } catch (e) { console.error(e); } lastTs = now; need = true;
  }
  const model = E.vista === 'inicio' || E.vista === '3d'; if (E.vista === 'inicio') { if (!matchMedia('(prefers-reduced-motion:reduce)').matches) { E.yaw += dt * 0.25; need = true; } }
  if (!need) return; need = false;
  if (model) {
    const ini = E.vista === 'inicio', wide = cw >= 800, k = ini ? (wide ? ch / 1.05 : Math.min(cw / 0.72, ch / 1.15)) : Math.min((ch - 190) / 1.8, cw / 0.8) * E.zoom, c = ini ? [0, 1.32, 0.03] : [0, 0.87, 0.03];
    const x = (ini && wide ? cw * 0.72 : cw / 2) + (ini ? 0 : E.px), y = (ini ? (wide ? ch * 0.52 : ch * 0.29) : (ch - 70) / 2) + (ini ? 0 : E.py); matrices = rotation(E.yaw, E.pitch, c); rig.vis.fill(1); view = [2 * k / cw, 2 * k / ch, 2 * x / cw - 1, 1 - 2 * y / ch]; zk = 0.8;
  } else if (W) {
    const f = encuadre(), m = E.mirror ? -1 : 1; for (const el of [video, foto]) { el.style.width = W + 'px'; el.style.height = H + 'px'; el.style.transform = `matrix(${m * f.k},0,0,${f.k},${E.mirror ? f.x + W * f.k : f.x},${f.y})`; }
    view = [2 * f.k * m / cw, 2 * f.k / ch, 2 * (E.mirror ? f.x + W * f.k : f.x) / cw - 1, 1 - 2 * f.y / ch]; zk = 1 / ((rig.S || 1) * 2.6);
    if (E.vista === 'foto') { marco = [Math.max(0, f.x), Math.max(0, f.y), Math.min(cw, f.x + W * f.k), Math.min(ch, f.y + H * f.k)]; glc.style.clipPath = `inset(${marco[1]}px ${cw - marco[2]}px ${ch - marco[3]}px ${marco[0]}px)`; }
  }
  if (!matrices || !view) { D.clear(); limpiar(); return; }
  D.set(matrices, rig.vis, view, zk); const on = E.vista === 'inicio' ? ['huesos'] : ORDEN.filter((n) => E.on.has(n) && D.L[n]); glc.style.opacity = E.vista === 'inicio' ? 1 : E.alfa; D.draw(on, E.xray && E.vista !== 'inicio', E.pick);
  if (E.vista === 'inicio') return limpiar(); if (performance.now() >= idT) { mirar(on); idT = performance.now() + 350; } rotulos(on);
  if (model || E.pausa || E.vista === 'foto') { if (mov > 0.4) need = true; else if (!fin) { fin = setTimeout(() => { fin = 0; idT = 0; need = true; }, 380); fin2 = !fin2; if (!fin2) { clearTimeout(fin); fin = 0; } } }
}
let mov = 0, fin = 0, fin2 = false;

/* ---------- nombres ---------- */
const GW = 200; let gh = 0, mapas = {};
function mirar(on) { // cuenta cuántos puntos visibles tiene cada pieza
  gh = Math.round(GW * ch / cw); mapas = {}; quien = {}; if (E.modo === 'no' && !E.pick) { for (const n of on) mapas[n] = D.ids(n, GW, gh); return; }
  const top = $('#arriba').offsetHeight, bot = gh * ($('#abajo').offsetHeight + 6) / ch, x0 = marco ? Math.max(3, Math.ceil(marco[0] / cw * GW)) : 3, x1 = marco ? Math.min(GW - 3, Math.floor(marco[2] / cw * GW)) : GW - 3, y0 = Math.max(Math.ceil(bot), marco ? Math.ceil((1 - marco[3] / ch) * gh) : 0), y1 = marco ? Math.min(gh, Math.floor((1 - marco[1] / ch) * gh)) : gh - Math.round(gh * top / ch * 0.3);
  for (const n of on) {
    const px = mapas[n] = D.ids(n, GW, gh), P = cat.capas[n].partes, c = new Map(); if (!px) continue;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * GW + x) * 4, i = px[o] + px[o + 1] * 256 - 1; if (i < 0) continue; let q = c.get(i); if (!q) c.set(i, q = { n: 0, x: 0, y: 0 }); q.n++; q.x += x; q.y += y; }
    const best = new Map(); for (const [i, q] of c) {
      if (q.n < 5 && !(E.pick?.capa === n && E.pick.i === i)) continue; const p = P[i]; q.i = i; q.capa = n; const key = n + i; q.s = q.n * (p.m ? 5 : 1) * (etiquetas.has(key) ? 1.8 : 1) * (E.pick?.capa === n && E.pick.i === i ? 1e6 : 1); const b = best.get(p.n); if (!b || b.s < q.s) best.set(p.n, q);
    }
    quien[n] = [...best.values()].sort((a, b) => b.s - a.s);
    for (const q of quien[n].slice(0, 26)) { // punto visible más cercano al centro de lo que se ve
      const cx = q.x / q.n, cy = q.y / q.n; let bd = 1e9, bx = cx, by = cy; const R = 26; for (let y = Math.max(y0, cy - R | 0); y < Math.min(y1, cy + R); y++) for (let x = Math.max(x0, cx - R | 0); x < Math.min(x1, cx + R); x++) { const o = (y * GW + x) * 4; if (px[o] + px[o + 1] * 256 - 1 !== q.i) continue; const d = (x - cx) ** 2 + (y - cy) ** 2; if (d < bd) { bd = d; bx = x; by = y; } }
      const a = D.anchor(n, q.i); q.ox = (bx + 0.5) / GW - a[0]; q.oy = 1 - (by + 0.5) / gh - a[1]; const sp = P[q.i]; q.p = sp;
    }
  }
  elegir(on);
}
function elegir(on) {
  const alto = ch - $('#abajo').offsetHeight - 72, filas = Math.min(cw < 600 ? 8 : 11, Math.floor(alto / 40)), keep = new Map(); let left = filas * 2; const it = on.slice().reverse().map((n) => (quien[n] || []).filter((q) => q.p).values()); if (E.modo === 'no') left = E.pick ? 1 : 0;
  if (E.modo === 'no') { for (const n of on) for (const q of quien[n] || []) if (E.pick?.capa === n && E.pick.i === q.i) keep.set(n + q.i, q); } else for (let live = it.length; left > 0 && live;) { live = 0; for (const g of it) { const r = g.next(); if (!r.done && left > 0) { live++; keep.set(r.value.capa + r.value.i, r.value); left--; } } }
  for (const [k, e] of etiquetas) if (!keep.has(k)) { e.el.remove(); etiquetas.delete(k); }
  for (const [k, q] of keep) { let e = etiquetas.get(k); if (!e) { const el = document.createElement('button'); names.append(el); e = { el, y: null, open: false }; etiquetas.set(k, e); el.onclick = () => { if (E.modo === 'quiz' && !e.open) { e.open = true; texto(e); } else elegida(q.capa, q.i); need = true; }; } Object.assign(e, { q }); texto(e); }
  const l = [...etiquetas.values()]; for (const e of l) { const a = D.anchor(e.q.capa, e.q.i); e.tx = (a[0] + e.q.ox) * cw; e.ty = (a[1] + e.q.oy) * ch; } l.sort((a, b) => (a.tx + (a.side === 1 ? 26 : a.side === -1 ? -26 : 0)) - (b.tx + (b.side === 1 ? 26 : b.side === -1 ? -26 : 0))); l.forEach((e, i) => { e.side = i < l.length / 2 ? -1 : 1; });
}
function texto(e) { const hide = E.modo === 'quiz' && !e.open, t = hide ? '?' : e.q.p.n; if (e.el.textContent !== t) { e.el.textContent = t; e.w = 0; } e.el.classList.toggle('q', hide); e.el.ariaLabel = hide ? 'Mostrar el nombre' : t; e.el.classList.toggle('der', e.side === -1 && false); e.el.classList.toggle('sel', E.pick?.capa === e.q.capa && E.pick.i === e.q.i); }
function limpiar() { for (const e of etiquetas.values()) e.el.remove(); etiquetas.clear(); ctx.clearRect(0, 0, lc.width, lc.height); }
function rotulos() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cw, ch); mov = 0; const top = 66 + (E.vista === 'inicio' ? 0 : 0), bot = ch - $('#abajo').offsetHeight - 8;
  for (const s of [-1, 1]) {
    const l = [...etiquetas.values()].filter((e) => e.side === s); for (const e of l) { const a = D.anchor(e.q.capa, e.q.i); e.tx = (a[0] + e.q.ox) * cw; e.ty = (a[1] + e.q.oy) * ch; if (!e.w) { e.w = e.el.offsetWidth; e.h = e.el.offsetHeight; } }
    l.sort((a, b) => a.ty - b.ty); let y = top; for (const e of l) { e.gy = Math.max(y, e.ty - e.h / 2); y = e.gy + e.h + 5; } y = bot; for (let i = l.length - 1; i >= 0; i--) { const e = l[i]; e.gy = Math.min(e.gy, y - e.h); y = e.gy - 5; }
    for (const e of l) {
      e.y = e.y === null ? e.gy : e.y + (e.gy - e.y) * 0.25; mov = Math.max(mov, Math.abs(e.gy - e.y)); const x = s < 0 ? 8 : cw - 8 - e.w; e.el.style.transform = `translate(${x}px,${e.y.toFixed(1)}px)`; const x1 = s < 0 ? x + e.w : x, y1 = e.y + e.h / 2, sel = e.el.classList.contains('sel');
      ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(27,21,19,.55)'; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(e.tx, e.ty); ctx.stroke(); ctx.lineWidth = 1.3; ctx.strokeStyle = sel ? '#ffc94d' : '#f1e7d3'; ctx.stroke(); ctx.fillStyle = sel ? '#ffc94d' : '#f1e7d3'; ctx.beginPath(); ctx.arc(e.tx, e.ty, 3, 0, 7); ctx.fill();
    }
  }
}
function elegida(capa, i) { E.pick = capa === undefined ? null : { capa, i }; ficha(); for (const e of etiquetas.values()) texto(e); need = true; idT = 0; }
function ficha() {
  const f = $('#ficha'); if (!E.pick) { f.hidden = true; return; } const p = cat.capas[E.pick.capa].partes[E.pick.i];
  f.innerHTML = `<h2>${esc(p.c)}</h2>${p.l ? `<em lang="la">${esc(p.l)}</em>` : ''}${p.i ? `<p>${esc(p.i)}</p>` : ''}<p style="font-size:14px;color:#6d5a4c">${CAPAS.find((c) => c[0] === E.pick.capa)[1]}${p.d ? `, lado ${p.d === 'L' ? 'izquierdo' : 'derecho'}` : ''}</p><button class="x" aria-label="Cerrar"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`; f.hidden = false; f.querySelector('.x').onclick = () => elegida();
}

/* ---------- controles ---------- */
function marcar() { document.querySelectorAll('[data-c]').forEach((b) => { b.ariaPressed = String(E.on.has(b.dataset.c)); }); document.querySelectorAll('[data-m]').forEach((b) => { b.ariaChecked = String(b.dataset.m === E.modo); }); }
async function capa(n, on) {
  if (!on) { E.on.delete(n); if (E.pick?.capa === n) elegida(); } else { E.on.add(n); marcar(); if (!D.L[n]) { const b = document.querySelector(`[data-c=${n}]`), i = document.createElement('i'); b.append(i); try { await D.load(n, (k) => { i.style.width = k * 100 + '%'; }); } catch (e) { E.on.delete(n); say(e.message); setTimeout(() => say(''), 4000); } i.remove(); } } marcar(); need = true; idT = 0;
}
$('#capas').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) capa(b.dataset.c, !E.on.has(b.dataset.c)); };
$('#modo').onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; E.modo = b.dataset.m; if (E.modo === 'quiz') elegida(); for (const x of etiquetas.values()) x.open = false; limpiar(); marcar(); need = true; idT = 0; };
$('#pausa').onclick = () => { if (E.vista !== 'camara' || !W) return; E.pausa = !E.pausa; if (E.pausa) video.pause(); else { video.play(); E.zoom = 1; E.px = E.py = 0; } $('#pausa').ariaPressed = String(E.pausa); $('#pausa').textContent = E.pausa ? 'Seguir' : 'Congelar'; need = true; idT = 0; };
$('#girar').onclick = () => { E.cam = E.cam === 'user' ? 'environment' : 'user'; camara(); };
$('#ir-camara').onclick = camara; $('#ir-foto').onclick = () => $('#archivo').click(); $('#archivo').onchange = (e) => { conFoto(e.target.files[0]); e.target.value = ''; };
$('#ir-3d').onclick = () => { gen++; entrar('3d'); E.yaw = 0; E.pitch = 0; say(''); }; $('#volver').onclick = () => { gen++; matrices = null; W = 0; entrar('inicio'); say(''); };
const abrir = (h) => { dlg.innerHTML = h + '<button class="x" aria-label="Cerrar"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'; dlg.querySelector('.x').onclick = () => dlg.close(); dlg.showModal(); }; dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); };
$('#ajustes').onclick = () => {
  abrir(`<h2>Vista</h2><label for="alfa">Intensidad del modelo</label><input id="alfa" type="range" min="20" max="100" value="${E.alfa * 100}"><label>Estilo</label><div class="par" role="radiogroup" aria-label="Estilo"><button role="radio" aria-checked="${!E.xray}" data-x="">Atlas</button><button role="radio" aria-checked="${E.xray}" data-x="1">Rayos X</button></div><p style="margin-top:20px"><button class="link" id="cr2">Créditos y alcance</button></p>`);
  $('#alfa').oninput = (e) => { E.alfa = e.target.value / 100; need = true; }; dlg.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => { E.xray = !!b.dataset.x; dlg.querySelectorAll('[data-x]').forEach((q) => { q.ariaChecked = String(q === b); }); need = true; }; }); $('#cr2').onclick = creditos;
};
const creditos = () => { dlg.open && dlg.close(); abrir(`<h2>Créditos y alcance</h2><p>El modelo es un varón adulto de referencia. La app lo escala y lo articula según 33 puntos que detecta en la imagen: es una aproximación para estudiar, no una imagen médica. Los dedos no se mueven por separado, y el sistema genital no se incluye.</p><p>Modelos y nombres: <a href="https://github.com/Z-Anatomy/Models-of-human-anatomy">Z-Anatomy</a>, basados en BodyParts3D © The Database Center for Life Science; cerebro de Brain for Blender (Anderson M. Winkler); riñones del Human Reference Atlas. Preparados a partir de Svitylo 3D Anatomy Data. Adaptados aquí: simplificados, articulados y con ajustes en los nombres. Licencia <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.es">CC BY-SA 4.0</a>.</p><p>Los textos sobre la función de cada estructura son propios y no pasaron una revisión anatómica independiente: contrastalos con tu bibliografía.</p><p>Detección de postura: MediaPipe, de Google (Apache 2.0).</p>`); }; $('#creditos').onclick = creditos;
$('#buscar').onclick = () => {
  abrir('<h2>Buscar</h2><input id="q" type="search" placeholder="Bíceps, tibia, hígado…" aria-label="Nombre de la estructura" autocomplete="off"><ul id="res"></ul>'); const all = CAPAS.flatMap(([c, t]) => cat.capas[c].partes.map((p, i) => ({ c, t, p, i, k: norm(p.c + ' ' + p.l) }))); $('#q').focus();
  $('#q').oninput = (e) => { const w = norm(e.target.value.trim()).split(/\s+/).filter(Boolean), r = w.length && w[0].length > 1 ? all.filter((a) => w.every((x) => a.k.includes(x))).sort((a, b) => (b.p.m || 0) - (a.p.m || 0) || a.p.c.length - b.p.c.length).slice(0, 30) : []; $('#res').innerHTML = r.map((a) => `<li><button data-r="${a.c}|${a.i}">${esc(a.p.c)}${a.p.d ? (a.p.d === 'L' ? ' (izq.)' : ' (der.)') : ''}<small>${a.t}, <span lang="la">${esc(a.p.l)}</span></small></button></li>`).join('') || (w.length ? '<li>No hay ninguna estructura con ese nombre.</li>' : ''); };
  $('#res').onclick = async (e) => { const b = e.target.closest('[data-r]'); if (!b) return; const [c, i] = b.dataset.r.split('|'); dlg.close(); for (const n of [...E.on]) if (n !== c) E.on.delete(n); await capa(c, true); elegida(c, +i); };
};
/* toques: tocar elige, arrastrar gira o mueve, dos dedos acercan */
const pts = new Map(); let pinch = null, moved = 0; const sc = $('#escena');
sc.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; pts.set(e.pointerId, [e.clientX, e.clientY]); sc.setPointerCapture(e.pointerId); if (pts.size === 1) moved = 0; pinch = null; });
sc.addEventListener('pointermove', (e) => {
  const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy); pts.set(e.pointerId, [e.clientX, e.clientY]); const free = E.vista === '3d' || E.vista === 'foto' || E.pausa; if (!free) return;
  if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (pinch) { zoom(d / pinch.d, ...m); E.px += m[0] - pinch.m[0]; E.py += m[1] - pinch.m[1]; } pinch = { d, m }; } else if (E.vista === '3d') { E.yaw += dx * 0.01; E.pitch = Math.max(-1.3, Math.min(1.3, E.pitch + dy * 0.007)); } else { E.px += dx; E.py += dy; } need = true; idT = Math.max(idT, performance.now() + 120);
});
const up = (e) => { if (!pts.delete(e.pointerId)) return; pinch = null; if (e.type === 'pointerup' && moved < 8 && !pts.size) tocar(e.clientX, e.clientY); need = true; }; sc.addEventListener('pointerup', up); sc.addEventListener('pointercancel', up);
function zoom(k, x, y) { const z = Math.max(1, Math.min(9, E.zoom * k)); k = z / E.zoom; const cy = E.vista === '3d' ? (ch - 70) / 2 : E.vista === 'foto' ? (ch - 128) / 2 : ch / 2; E.px = (x - cw / 2) * (1 - k) + E.px * k; E.py = (y - cy) * (1 - k) + E.py * k; E.zoom = z; if (z === 1 && E.vista !== '3d') E.px = E.py = 0; }
sc.addEventListener('wheel', (e) => { if (E.vista === '3d' || E.vista === 'foto' || E.pausa) { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); need = true; idT = performance.now() + 150; } }, { passive: false });
function tocar(x, y) { if (E.vista === 'inicio' || !D.M) return; const gx = Math.floor(x / cw * GW), gy = Math.floor((1 - y / ch) * gh); for (const n of ORDEN.slice().reverse()) { const px = E.on.has(n) && mapas[n]; if (!px) continue; for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) { const o = ((gy + b) * GW + gx + a) * 4, i = (px[o] || 0) + (px[o + 1] || 0) * 256 - 1; if (i >= 0) return elegida(n, i); } } elegida(); }
document.addEventListener('visibilitychange', () => { if (!document.hidden && E.vista === 'camara' && stream && !E.pausa) video.play().catch(() => {}); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.__app = { E, conFoto, get rig() { return rig; }, get D() { return D; } };
