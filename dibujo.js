// Dibuja las capas anatómicas articuladas con WebGL2.
const VS = `#version 300 es
precision highp float; precision highp int;
in vec3 p; in vec3 n; in float part; in uvec4 j; in vec4 w; in float mt;
uniform mat4 B[18]; uniform float vis[18]; uniform vec3 e0, e1; uniform vec4 view; uniform float zk; uniform sampler2D tint; uniform float sel;
out vec3 N; flat out vec3 col; out float ok; flat out float id; flat out float hi;
void main(){ vec4 q=vec4(mix(e0,e1,p),1.); mat4 m=B[j.x]*w.x+B[j.y]*w.y+B[j.z]*w.z+B[j.w]*w.w;
 vec3 r=(m*q).xyz; N=mat3(m)*n; ok=vis[j.x]*w.x+vis[j.y]*w.y+vis[j.z]*w.z+vis[j.w]*w.w; id=part; hi=sel<0.?0.:(abs(part-sel)<.5?1.:-1.);
 col=texelFetch(tint,ivec2(int(mt+.5),0),0).rgb; gl_Position=vec4(r.x*view.x+view.z, r.y*view.y+view.w, clamp(-r.z*zk,-.99,.99),1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 N; flat in vec3 col; in float ok; flat in float id; flat in float hi; uniform float alpha; uniform int mode; out vec4 o;
void main(){ if(ok<.5) discard; if(mode==1){ float k=id+1.; o=vec4(mod(k,256.)/255.,floor(k/256.)/255.,0.,1.); return; }
 vec3 n=normalize(N); if(n.z<0.) n=-n; float f=n.z;
 if(mode==2){ float a=pow(1.-f,1.6)*.85+.07; vec3 c=mix(vec3(.74,.84,1.),col,.25); if(hi>0.){c=vec3(1.,.82,.35);a=a*1.3+.25;} else if(hi<0.) a*=.45; o=vec4(c*a,a*.55); return; }
 float d=.46+.54*clamp(dot(n,normalize(vec3(-.35,.55,.75))),0.,1.), s=pow(clamp(dot(n,normalize(vec3(-.2,.4,.9))),0.,1.),28.)*.16, r=pow(1.-f,3.)*.16;
 vec3 c=col*d*1.12+s-col*r; if(hi>0.) c=mix(c,vec3(1.,.78,.2),.55)+.08; else if(hi<0.) c=mix(c,vec3(dot(c,vec3(.33))),.55)*.72; o=vec4(c*alpha,alpha); }`;
export class Dibujo {
  constructor(canvas, cat) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' }); if (!gl) throw new Error('Este navegador no puede mostrar gráficos 3D (WebGL 2). Probá con Chrome o Safari actualizados.');
    this.c = canvas; this.cat = cat; this.L = {}; const pr = this.pr = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(pr, h); }
    ['p', 'n', 'part', 'j', 'w', 'mt'].forEach((a, i) => gl.bindAttribLocation(pr, i, a)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr)); gl.useProgram(pr);
    this.u = Object.fromEntries(['B', 'vis', 'e0', 'e1', 'view', 'zk', 'tint', 'sel', 'alpha', 'mode'].map((n) => [n, gl.getUniformLocation(pr, n)])); gl.uniform3fv(this.u.e0, cat.ext[0]); gl.uniform3fv(this.u.e1, cat.ext[1]); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.B = new Float32Array(18 * 16); this.fb = gl.createFramebuffer(); this.tx = gl.createTexture(); this.rb = gl.createRenderbuffer(); this.fw = 0;
    const px = new Uint8Array(cat.colores.length * 4); cat.colores.forEach((c, i) => { const k = parseInt(c.slice(1), 16); px.set([k >> 16, k >> 8 & 255, k & 255, 255], i * 4); }); this.pal = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.pal); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cat.colores.length, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
  }
  async load(name, onBytes) {
    if (this.L[name]) return; const meta = this.cat.capas[name], res = await fetch(`datos/${name}.bin.gz`); if (!res.ok) throw new Error('No se pudo descargar la capa. Revisá la conexión.');
    let got = 0; const count = new TransformStream({ transform(ch, ct) { got += ch.length; onBytes?.(Math.min(1, got / meta.bytes)); ct.enqueue(ch); } });
    let buf = await new Response(res.body.pipeThrough(count)).arrayBuffer(); const h = new Uint8Array(buf, 0, 2);
    if (h[0] === 31 && h[1] === 139) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const gl = this.gl, V = meta.v, vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(), io = Math.ceil(V * 20 / 4) * 4; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, 0, V * 20), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 6, 0); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_SHORT, false, 2, V * 6); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 3, V * 8); gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_BYTE, 4, V * 11); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, 4, V * 15); gl.vertexAttribPointer(5, 1, gl.UNSIGNED_BYTE, false, 1, V * 19); for (let i = 0; i < 6; i++) gl.enableVertexAttribArray(i);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(buf, io, meta.i), gl.STATIC_DRAW); gl.bindVertexArray(null);
    // Punto de anclaje de cada etiqueta, con sus pesos, para seguirlo desde JavaScript.
    const P = new Uint16Array(buf, 0, V * 3), J = new Uint8Array(buf, V * 11, V * 4), Q = new Uint8Array(buf, V * 15, V * 4), [a, b] = this.cat.ext;
    const anchors = meta.partes.map((p) => ({ q: [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * P[p.a * 3 + c] / 65535), j: [...J.subarray(p.a * 4, p.a * 4 + 4)], w: [...Q.subarray(p.a * 4, p.a * 4 + 4)].map((x) => x / 255) }));
    this.L[name] = { vao, n: meta.i, anchors };
  }
  set(M, vis, view, zk) { M.forEach((m, i) => this.B.set(m, i * 16)); this.M = M; this.vis = vis; this.view = view; this.zk = zk; }
  uniforms() { const { gl, u } = this; gl.uniformMatrix4fv(u.B, false, this.B); gl.uniform1fv(u.vis, this.vis); gl.uniform4fv(u.view, this.view); gl.uniform1f(u.zk, this.zk); }
  one(l, mode, alpha, sel) { const { gl, u } = this; gl.uniform1i(u.mode, mode); gl.uniform1f(u.alpha, alpha); gl.uniform1f(u.sel, sel); gl.bindTexture(gl.TEXTURE_2D, this.pal); gl.bindVertexArray(l.vao); gl.drawElements(gl.TRIANGLES, l.n, gl.UNSIGNED_INT, 0); }
  clear() { const { gl } = this; gl.viewport(0, 0, this.c.width, this.c.height); gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
  draw(on, xray, pick) {
    const { gl } = this; this.clear(); if (!this.M) return; this.uniforms(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const n of on) {
      const l = this.L[n]; if (!l) continue; const sel = pick ? (pick.capa === n ? pick.i : 60000) : -1;
      if (xray) { gl.disable(gl.DEPTH_TEST); this.one(l, 2, 1, sel); continue; }
      gl.enable(gl.DEPTH_TEST); const deep = on.length > 1, al = n === 'musculos' && deep ? 0.55 : n === 'huesos' && on.some((x) => x === 'organos' || x === 'vasos' || x === 'nervios') ? 0.42 : 1;
      if (al < 1) { gl.colorMask(false, false, false, false); gl.depthFunc(gl.LESS); this.one(l, 0, 1, sel); gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); this.one(l, 0, al, sel); gl.depthFunc(gl.LESS); } else { gl.depthFunc(gl.LESS); this.one(l, 0, 1, sel); }
    }
    gl.bindVertexArray(null);
  }
  /** Mapa de qué pieza se ve en cada punto, una capa por vez y en baja resolución. */
  ids(name, w, h) {
    const { gl } = this, l = this.L[name]; if (!l || !this.M) return null; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    if (this.fw !== w || this.fh !== h) { gl.bindTexture(gl.TEXTURE_2D, this.tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tx, 0); gl.bindRenderbuffer(gl.RENDERBUFFER, this.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.rb); this.fw = w; this.fh = h; }
    gl.viewport(0, 0, w, h); gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); this.uniforms(); this.one(l, 1, 1, -1);
    const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return px;
  }
  /** Posición en pantalla (0 a 1) del anclaje de una pieza. */
  anchor(name, i) { const a = this.L[name].anchors[i]; let x = 0, y = 0; for (let k = 0; k < 4; k++) { const w = a.w[k]; if (!w) continue; const m = this.M[a.j[k]], q = a.q; x += w * (m[0] * q[0] + m[4] * q[1] + m[8] * q[2] + m[12]); y += w * (m[1] * q[0] + m[5] * q[1] + m[9] * q[2] + m[13]); } const v = this.view; return [(x * v[0] + v[2] + 1) / 2, (1 - (y * v[1] + v[3])) / 2]; }
}
