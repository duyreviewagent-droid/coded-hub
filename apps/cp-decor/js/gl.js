// WebGL2 renderer: a port of Render.swift + Compositor.swift (the Core Image kernels become GLSL passes).
// Everything between "place" and "output" is linear light in canvas space, like Core Image's working space.
import { starts, clipIndex, clipLength, transitionLength, lookAt, sourceTime, NEUTRAL, hasFraming, isColorNeutral, clamp } from './model.js';
import { titleImage } from './titles.js';

const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const HEAD = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform vec2 uTgt;
out vec4 o;
vec2 DC() { return gl_FragCoord.xy * (uRes / uTgt); }
vec4 T(sampler2D s, vec2 px) { return texture(s, px / uRes); }
vec3 lin(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 srgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

const FS = {
  // put a source frame into the canvas: fill / fit / fit+blur, then framing (zoom, pan, rotate, flip)
  place: `uniform sampler2D uSrc; uniform sampler2D uBg; uniform vec2 uSrcSize; uniform float uK; uniform vec2 uOff;
    uniform vec3 uM0; uniform vec3 uM1; uniform float uMode;
    void main() {
      vec2 d = DC();
      vec2 p = vec2(dot(uM0, vec3(d, 1.0)), dot(uM1, vec3(d, 1.0)));
      vec2 q = (p - uOff) / uK;
      bool inSrc = q.x >= 0.0 && q.y >= 0.0 && q.x <= uSrcSize.x && q.y <= uSrcSize.y;
      vec4 c = vec4(0.0, 0.0, 0.0, 1.0);
      vec3 s = lin(texture(uSrc, clamp(q / uSrcSize, 0.0, 1.0)).rgb);
      if (uMode > 0.5) {
        bool inCanvas = p.x >= 0.0 && p.y >= 0.0 && p.x <= uRes.x && p.y <= uRes.y;
        if (inCanvas) c.rgb = inSrc ? s : T(uBg, p).rgb * 0.65;
      } else if (inSrc) c.rgb = s;
      o = c;
    }`,
  grade: `uniform sampler2D uI; uniform vec4 A; uniform vec4 B; uniform vec4 L; uniform vec4 G; uniform vec4 N;
    void main() {
      vec4 s = T(uI, DC());
      vec3 c = max(s.rgb, vec3(0.0));
      c *= exp2(A.x);
      c *= vec3(1.0 + 0.30*B.x, 1.0 + 0.03*B.x - 0.22*B.y, 1.0 - 0.30*B.x);
      c = pow(c, vec3(1.0/2.2));
      vec3 W = vec3(0.2126, 0.7152, 0.0722);
      float l = dot(c, W);
      float sm = 1.0 - smoothstep(0.0, 0.55, l);
      float hm = smoothstep(0.45, 1.0, l);
      c = B.w > 0.0 ? c*(1.0 + B.w*1.1*sm) : c*(1.0 + B.w*0.6*sm);
      c = B.z > 0.0 ? c + (1.0 - min(c, vec3(1.0)))*B.z*0.35*hm : c*(1.0 + B.z*0.35*hm);
      c = (c - 0.5)*(1.0 + 0.55*A.y) + 0.5;
      if (A.y > 0.0) { vec3 q = clamp(c, 0.0, 1.0); c = mix(c, q*q*(3.0 - 2.0*q), A.y*0.45); }
      c = N.rgb * (c + L.rgb*(1.0 - c));
      c = pow(max(c, vec3(0.0)), 1.0/G.rgb);
      if (G.w != 0.0) {
        vec3 k = vec3(0.57735);
        float cs = cos(G.w); float sn = sin(G.w);
        c = c*cs + cross(k, c)*sn + k*dot(k, c)*(1.0 - cs);
      }
      l = dot(c, W);
      float mx = max(c.r, max(c.g, c.b)); float mn = min(c.r, min(c.g, c.b));
      float vib = A.w * (1.0 - clamp((mx - mn)*1.6, 0.0, 1.0));
      c = mix(vec3(l), c, max(0.0, 1.0 + A.z + vib));
      c = c*(1.0 - L.w*0.22) + L.w*0.14;
      c = pow(clamp(c, 0.0, 1.25), vec3(2.2));
      o = vec4(c*s.a, s.a);
    }`,
  sharpen: `uniform sampler2D uI; uniform float uAmt; uniform float uR;
    void main() {
      vec2 d = DC(); vec4 c = T(uI, d);
      float b = (luma(T(uI, d + vec2(uR, 0.0)).rgb) + luma(T(uI, d - vec2(uR, 0.0)).rgb) + luma(T(uI, d + vec2(0.0, uR)).rgb) + luma(T(uI, d - vec2(0.0, uR)).rgb)) * 0.25;
      float l = luma(c.rgb);
      o = vec4(max(c.rgb + (l - b) * uAmt * 1.6, vec3(0.0)), c.a);
    }`,
  down: `uniform sampler2D uI; uniform vec2 uStep;
    void main() { vec2 d = DC();
      o = (T(uI, d + uStep * vec2(-0.5, -0.5)) + T(uI, d + uStep * vec2(0.5, -0.5)) + T(uI, d + uStep * vec2(-0.5, 0.5)) + T(uI, d + uStep * vec2(0.5, 0.5))) * 0.25; }`,
  gauss: `uniform sampler2D uI; uniform vec2 uDir; uniform float uSig; uniform float uN; uniform float uStep;
    void main() { vec2 d = DC(); vec4 acc = vec4(0.0); float ws = 0.0;
      for (int i = -16; i <= 16; i++) { float fi = float(i); if (abs(fi) > uN) continue;
        float x = fi * uStep; float w = exp(-x * x / (2.0 * uSig * uSig));
        acc += w * T(uI, d + uDir * x); ws += w; }
      o = acc / ws; }`,
  copy: `uniform sampler2D uI; void main() { o = T(uI, DC()); }`,
  screen: `uniform sampler2D uA; uniform sampler2D uB; uniform float uK;
    void main() { vec2 d = DC(); vec4 a = T(uA, d); vec4 b = T(uB, d);
      vec3 sc = 1.0 - (1.0 - clamp(a.rgb, 0.0, 1.0))*(1.0 - clamp(b.rgb, 0.0, 1.0));
      o = vec4(mix(a.rgb, sc, uK), a.a); }`,
  addTint: `uniform sampler2D uA; uniform sampler2D uB; uniform vec3 uTint; uniform float uK;
    void main() { vec2 d = DC(); vec4 a = T(uA, d); o = vec4(a.rgb + T(uB, d).rgb * uTint * uK, a.a); }`,
  threshold: `uniform sampler2D uI; uniform float uT;
    void main() { vec4 s = T(uI, DC()); float k = smoothstep(uT, uT + 0.25, luma(s.rgb)); o = vec4(s.rgb * k, 1.0); }`,
  grain: `uniform sampler2D uI; uniform float uAmt; uniform float uSz; uniform vec2 uOff;
    vec2 nz(vec2 p) { return vec2(h21(p), h21(p + 17.31)); }
    void main() { vec2 d = DC(); vec4 s = T(uI, d);
      vec2 p = d / uSz + uOff; vec2 i = floor(p); vec2 f = fract(p);
      vec2 n = mix(mix(nz(i), nz(i + vec2(1.0, 0.0)), f.x), mix(nz(i + vec2(0.0, 1.0)), nz(i + vec2(1.0, 1.0)), f.x), f.y);
      float g = (n.x + n.y) * 0.5 - 0.5;
      vec3 c = s.rgb + g * uAmt * (0.025 + 0.35 * sqrt(max(s.rgb, vec3(0.0))));
      o = vec4(max(c, vec3(0.0)), s.a); }`,
  vignette: `uniform sampler2D uI; uniform vec2 uC; uniform float uR; uniform float uAmt;
    void main() { vec2 d = DC(); vec4 s = T(uI, d); float f = smoothstep(0.42, 1.2, distance(d, uC) / uR); o = vec4(s.rgb * (1.0 - uAmt * f), s.a); }`,
  rsplit: `uniform sampler2D uI; uniform vec2 uC; uniform float uAmt; uniform float uR;
    void main() { vec2 d = DC(); vec2 of = (d - uC) / uR * uAmt; vec4 g = T(uI, d);
      o = vec4(T(uI, d + of).r, g.g, T(uI, d - of).b, g.a); }`,
  ssplit: `uniform sampler2D uI; uniform vec2 uO;
    void main() { vec2 d = DC(); vec4 g = T(uI, d); o = vec4(T(uI, d + uO).r, g.g, T(uI, d - uO).b, g.a); }`,
  vhs: `uniform sampler2D uI; uniform float t; uniform float amt; uniform float u;
    void main() {
      vec2 d = DC();
      float line = floor(d.y/(2.0*u));
      float wob = sin(d.y*0.031/u + t*7.0)*1.0 + sin(d.y*0.006/u - t*2.3)*2.2;
      float rnd = fract(sin(line*12.9898 + floor(t*14.0)*78.233)*43758.5453);
      float tear = step(0.992, rnd)*(18.0*rnd);
      vec2 p = d + vec2((wob + tear)*amt*u, 0.0);
      vec4 c0 = T(uI, p);
      vec3 cl = T(uI, p + vec2(-2.5*u, 0.0)).rgb;
      vec3 cr = T(uI, p + vec2(2.5*u, 0.0)).rgb;
      float r = T(uI, p + vec2(5.0*amt*u, 0.0)).r;
      float b = T(uI, p - vec2(5.0*amt*u, 0.0)).b;
      vec3 soft = (c0.rgb*2.0 + cl + cr)*0.25;
      vec3 col = mix(c0.rgb, vec3(mix(soft.r, r, 0.75), soft.g, mix(soft.b, b, 0.75)), amt);
      float scan = 0.82 + 0.18*sin(d.y*3.14159/(1.5*u));
      col *= mix(1.0, scan, amt*0.85);
      float n = fract(sin(dot(floor(d/u) + vec2(t*61.0, t*17.0), vec2(12.9898, 78.233)))*43758.5453);
      col += (n - 0.5)*0.07*amt;
      o = vec4(max(col, vec3(0.0)), c0.a);
    }`,
  glitch: `uniform sampler2D uI; uniform float t; uniform float amt; uniform float u;
    void main() {
      vec2 d = DC();
      float by = floor(d.y/(22.0*u));
      float fr = floor(t*18.0);
      float r = fract(sin(by*91.7 + fr*13.37)*43758.5453);
      float on = step(1.0 - amt*0.55, r);
      float off = (fract(r*17.31) - 0.5)*170.0*u*amt*on;
      vec2 p = d + vec2(off, 0.0);
      float sh = 9.0*u*amt;
      vec4 g = T(uI, p);
      o = vec4(T(uI, p + vec2(sh, 0.0)).r, g.g, T(uI, p - vec2(sh, 0.0)).b, g.a);
    }`,
  leak: `uniform sampler2D uI; uniform vec2 uC1; uniform float uR1; uniform vec2 uC2; uniform float uR2; uniform float uK;
    void main() { vec2 d = DC(); vec4 a = T(uI, d);
      float t1 = clamp(distance(d, uC1) / uR1, 0.0, 1.0), t2 = clamp(distance(d, uC2) / uR2, 0.0, 1.0);
      vec3 g1 = vec3(1.0, 0.42, 0.08) * (1.0 - t1), g2 = vec3(1.0, 0.15, 0.3) * (1.0 - t2);
      vec3 b = g1 + g2 * t1;
      vec3 sc = 1.0 - (1.0 - clamp(a.rgb, 0.0, 1.0))*(1.0 - clamp(b, 0.0, 1.0));
      o = vec4(mix(a.rgb, sc, uK), a.a); }`,
  letterbox: `uniform sampler2D uI; uniform float uBar;
    void main() { vec2 d = DC(); o = (d.y < uBar || d.y > uRes.y - uBar) ? vec4(0.0, 0.0, 0.0, 1.0) : T(uI, d); }`,
  mix: `uniform sampler2D uA; uniform sampler2D uB; uniform float uK; void main() { vec2 d = DC(); o = mix(T(uA, d), T(uB, d), uK); }`,
  toward: `uniform sampler2D uI; uniform vec3 uCol; uniform float uK; void main() { vec4 s = T(uI, DC()); o = vec4(mix(s.rgb, uCol * s.a, uK), s.a); }`,
  scale: `uniform sampler2D uI; uniform float uK; void main() { o = T(uI, DC()) * uK; }`,
  // sample through an inverse affine transform; outside the canvas is transparent black (or clamped)
  affine: `uniform sampler2D uI; uniform vec3 uM0; uniform vec3 uM1; uniform float uClamp;
    void main() { vec2 d = DC(); vec2 p = vec2(dot(uM0, vec3(d, 1.0)), dot(uM1, vec3(d, 1.0)));
      bool inside = p.x >= 0.0 && p.y >= 0.0 && p.x <= uRes.x && p.y <= uRes.y;
      o = (inside || uClamp > 0.5) ? T(uI, p) : vec4(0.0); }`,
  slide: `uniform sampler2D uA; uniform sampler2D uB; uniform vec2 uOa; uniform vec2 uOb;
    bool inC(vec2 p) { return p.x >= 0.0 && p.y >= 0.0 && p.x <= uRes.x && p.y <= uRes.y; }
    void main() { vec2 d = DC(); vec2 pa = d + uOa, pb = d - uOb;
      vec4 a = inC(pa) ? T(uA, pa) : vec4(0.0); vec4 b = inC(pb) ? T(uB, pb) : vec4(0.0);
      o = b + a * (1.0 - b.a); }`,
  invert: `uniform sampler2D uI; uniform float uK; void main() { vec4 s = T(uI, DC()); o = vec4(mix(s.rgb, 1.0 - clamp(s.rgb, 0.0, 1.0), uK), s.a); }`,
  noir: `uniform sampler2D uI; uniform float uK;
    void main() { vec4 s = T(uI, DC()); float l = luma(srgb(s.rgb));
      l = clamp((l - 0.5) * 1.25 + 0.5, 0.0, 1.0); l = mix(l, l * l * (3.0 - 2.0 * l), 0.35);
      o = vec4(mix(s.rgb, lin(vec3(l)), uK), s.a); }`,
  pixelate: `uniform sampler2D uI; uniform vec2 uC; uniform float uSc;
    void main() { vec2 d = DC(); vec2 p = uC + (floor((d - uC) / uSc) + 0.5) * uSc; o = T(uI, p); }`,
  mirror: `uniform sampler2D uI; uniform float uK;
    void main() { vec2 d = DC(); vec2 p = d.x < uRes.x * 0.5 ? d : vec2(uRes.x - d.x, d.y); o = mix(T(uI, d), T(uI, p), uK); }`,
  title: `uniform sampler2D uI; uniform sampler2D uTex; uniform vec2 uCenter; uniform vec2 uSize; uniform float uScale; uniform float uAlpha; uniform float uLayer;
    void main() { vec2 d = DC();
      vec2 q = (d - uCenter) / uScale + uSize * 0.5;
      vec4 g = vec4(0.0);
      if (q.x >= 0.0 && q.y >= 0.0 && q.x <= uSize.x && q.y <= uSize.y) {
        vec4 t = texture(uTex, q / uSize);
        vec3 c = t.a > 0.0001 ? t.rgb / t.a : vec3(0.0);
        g = vec4(lin(c) * t.a, t.a);
      }
      if (uLayer > 0.5) { o = g; return; }
      vec4 b = T(uI, d);
      o = g * uAlpha + b * (1.0 - g.a * uAlpha); }`,
  over: `uniform sampler2D uA; uniform sampler2D uB; uniform float uK;
    void main() { vec2 d = DC(); vec4 a = T(uA, d) * uK; o = a + T(uB, d) * (1.0 - a.a); }`,
  compare: `uniform sampler2D uA; uniform sampler2D uB; uniform float uX; uniform float uW;
    void main() { vec2 d = DC();
      vec4 c = d.x < uX ? T(uB, d) : T(uA, d);
      if (d.x >= uX - 1.0 && d.x < uX - 1.0 + uW) c = mix(c, vec4(1.0), 0.9);
      o = c; }`,
  output: `uniform sampler2D uI; uniform float uFlip;
    void main() { vec2 d = DC(); if (uFlip > 0.5) d.y = uRes.y - d.y; vec4 s = T(uI, d); o = vec4(srgb(s.rgb + vec3(0.0) * s.a), 1.0); }`,
};

// MARK: 2-D affine helpers ([a, b, c, d, tx, ty] maps x' = a x + c y + tx, y' = b x + d y + ty — CGAffineTransform layout)
const I = [1, 0, 0, 1, 0, 0];
const mul = (m, n) => [ // m applied after n: (m ∘ n)
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const Tm = (x, y) => [1, 0, 0, 1, x, y];
const Sm = (x, y = x) => [x, 0, 0, y, 0, 0];
const Rm = a => [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
function inv(m) {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-9;
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}
const rows = m => ({ uM0: [m[0], m[2], m[4]], uM1: [m[1], m[3], m[5]] });
/** Scale about a centre point. */
const scaleAbout = (s, cx, cy) => mul(Tm(cx, cy), mul(Sm(s), Tm(-cx, -cy)));

export function wheelOffset(x, y) {
  const m = Math.min(1, Math.hypot(x, y));
  if (m <= 0.001) return [0, 0, 0];
  const a = Math.atan2(y, x);
  return [Math.cos(a) * m, Math.cos(a - 2 * Math.PI / 3) * m, Math.cos(a + 2 * Math.PI / 3) * m];
}
export function hash01(x) { const v = Math.sin(x * 12.9898) * 43758.5453; return v - Math.floor(v); }

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    const ext = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    this.half = !!ext;
    this.progs = {};
    const vs = this.shader(gl.VERTEX_SHADER, VS);
    for (const [name, src] of Object.entries(FS)) {
      const p = gl.createProgram();
      gl.attachShader(p, vs);
      gl.attachShader(p, this.shader(gl.FRAGMENT_SHADER, HEAD + src));
      gl.bindAttribLocation(p, 0, 'p');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p));
      this.progs[name] = { p, loc: {} };
    }
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.pool = [];
    this.inUse = new Set();
    this.srcSlots = {};
    this.titleTex = new Map();
    this.W = 2; this.H = 2;
    this.black = null;
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  }

  shader(type, src) {
    const gl = this.gl, s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.slice(0, 400));
    return s;
  }

  newTex() {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** A render target from the pool. `byte` = 8-bit (for read-back). */
  rt(w, h, byte = false) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    const hf = this.half && !byte;
    for (const r of this.pool) if (!this.inUse.has(r) && r.w === w && r.h === h && r.hf === hf) { this.inUse.add(r); return r; }
    const gl = this.gl;
    const tex = this.newTex();
    gl.texImage2D(gl.TEXTURE_2D, 0, hf ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, hf ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const r = { tex, fb, w, h, hf };
    this.pool.push(r);
    this.inUse.add(r);
    // keep GPU memory in check: drop free targets of sizes we no longer use
    if (this.pool.length > 48) this.trim();
    return r;
  }
  free(r) { if (r && r !== this.black) this.inUse.delete(r); }
  trim() {
    const gl = this.gl;
    this.pool = this.pool.filter(r => {
      if (this.inUse.has(r) || r === this.black) return true;
      gl.deleteTexture(r.tex); gl.deleteFramebuffer(r.fb);
      return false;
    });
  }

  /** Run one full-screen pass into `target` (null = the canvas). */
  pass(name, target, uni = {}, tex = {}) {
    const gl = this.gl, pr = this.progs[name];
    gl.useProgram(pr.p);
    const tw = target ? target.w : this.canvas.width, th = target ? target.h : this.canvas.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, tw, th);
    const loc = n => (n in pr.loc) ? pr.loc[n] : (pr.loc[n] = gl.getUniformLocation(pr.p, n));
    gl.uniform2f(loc('uRes'), this.W, this.H);
    gl.uniform2f(loc('uTgt'), tw, th);
    let unit = 0;
    for (const [n, t] of Object.entries(tex)) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t.tex || t);
      gl.uniform1i(loc(n), unit++);
    }
    for (const [n, v] of Object.entries(uni)) {
      const l = loc(n);
      if (l == null) continue;
      if (typeof v === 'number') gl.uniform1f(l, v);
      else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
      else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
      else gl.uniform4f(l, v[0], v[1], v[2], v[3]);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Same-size pass that consumes `input` and returns a new target. */
  fx(name, input, uni = {}, extra = {}) {
    const out = this.rt(this.W, this.H);
    this.pass(name, out, uni, Object.assign({ uI: input }, extra));
    this.free(input);
    return out;
  }

  // MARK: blur (separable gaussian on a down-sampled copy for big radii; edges clamp like clampedToExtent)

  blur(input, sigma, { keep = false, dir = null } = {}) {
    if (sigma <= 0.3) return keep ? this.copy(input) : input;
    let cur = input, curW = this.W, curH = this.H;
    let s = 1;
    while (sigma * s > 6 && s > 0.125) {
      const nw = Math.max(1, Math.ceil(curW / 2)), nh = Math.max(1, Math.ceil(curH / 2));
      const nx = this.rt(nw, nh);
      this.pass('down', nx, { uStep: [this.W / nw * 0.5, this.H / nh * 0.5] }, { uI: cur });
      if (cur !== input || !keep) this.free(cur);
      cur = nx; curW = nw; curH = nh; s /= 2;
    }
    const sig = Math.max(0.35, sigma * s);
    const R = Math.ceil(sig * 3), N = Math.min(R, 16), step = R / N;
    const dirs = dir === 'h' ? [[1, 0]] : [[1, 0], [0, 1]];
    for (const [dx, dy] of dirs) {
      const nx = this.rt(curW, curH);
      this.pass('gauss', nx, { uDir: [dx * this.W / curW, dy * this.H / curH], uSig: sig, uN: N, uStep: step }, { uI: cur });
      if (cur !== input || !keep) this.free(cur);
      cur = nx;
    }
    return cur;
  }
  copy(input) { const out = this.rt(this.W, this.H); this.pass('copy', out, {}, { uI: input }); return out; }
  blackRT() {
    const out = this.rt(this.W, this.H);
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
    gl.viewport(0, 0, out.w, out.h);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return out;
  }
  affine(input, fwd, clampEdges = false) {
    return this.fx('affine', input, Object.assign(rows(inv(fwd)), { uClamp: clampEdges ? 1 : 0 }));
  }
  mix(a, b, k) {
    if (k <= 0) { this.free(b); return a; }
    if (k >= 1) { this.free(a); return b; }
    const out = this.rt(this.W, this.H);
    this.pass('mix', out, { uK: k }, { uA: a, uB: b });
    this.free(a); this.free(b);
    return out;
  }
  toward(img, col, k) { return k > 0 ? this.fx('toward', img, { uCol: col, uK: Math.min(1, k) }) : img; }
  times(img, k) { return k >= 1 ? img : this.fx('scale', img, { uK: Math.max(0, k) }); }

  // MARK: sources

  upload(slot, src) {
    const gl = this.gl;
    let s = this.srcSlots[slot];
    if (!s) s = this.srcSlots[slot] = { tex: this.newTex(), key: null, w: 1, h: 1 };
    if (src.key == null || src.key !== s.key) {
      gl.bindTexture(gl.TEXTURE_2D, s.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src.img); } catch (e) { return null; }
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      s.key = src.key; s.w = src.w; s.h = src.h;
    }
    return s;
  }

  /** Put a (correctly oriented) source frame into the canvas, then frame it (zoom / pan / rotate / flip). */
  place(srcTex, sw, sh, fit, look) {
    const W = this.W, H = this.H, u = Math.min(W, H) / 1080;
    const fill = Math.max(W / sw, H / sh), fitK = Math.min(W / sw, H / sh);
    let M = I;
    if (hasFraming(look)) {
      const cx = W / 2, cy = H / 2;
      const reach = Math.max(look.zoom - 1, 0.2) * 0.5;
      let t = Tm(cx + look.panX * W * reach, cy + look.panY * H * reach);
      t = mul(t, Rm(-look.rotate * Math.PI / 180));
      t = mul(t, Sm(look.zoom * (look.flipH ? -1 : 1), look.zoom * (look.flipV ? -1 : 1)));
      t = mul(t, Tm(-cx, -cy));
      M = inv(t);
    }
    const off = k => [(W - sw * k) / 2, (H - sh * k) / 2];
    let bg = null;
    if (fit === 'blur') {
      const b0 = this.rt(W, H);
      this.pass('place', b0, Object.assign(rows(I), { uSrcSize: [sw, sh], uK: fill * 1.1, uOff: off(fill * 1.1), uMode: 0 }), { uSrc: srcTex, uBg: srcTex });
      bg = this.blur(b0, 40 * u);
    }
    const out = this.rt(W, H);
    const k = fit === 'fill' ? fill : fitK;
    this.pass('place', out, Object.assign(rows(M), { uSrcSize: [sw, sh], uK: k, uOff: off(k), uMode: fit === 'blur' ? 1 : 0 }), { uSrc: srcTex, uBg: bg ? bg.tex : srcTex });
    this.free(bg);
    return out;
  }

  grade(img, l) {
    if (isColorNeutral(l)) return img;
    const sh = wheelOffset(l.shadowX, l.shadowY), md = wheelOffset(l.midX, l.midY), hi = wheelOffset(l.highX, l.highY);
    return this.fx('grade', img, {
      A: [l.exposure, l.contrast, l.saturation, l.vibrance],
      B: [l.temperature, l.tint, l.highlights, l.shadows],
      L: [sh[0] * 0.11, sh[1] * 0.11, sh[2] * 0.11, l.fade],
      G: [1 + md[0] * 0.35, 1 + md[1] * 0.35, 1 + md[2] * 0.35, -l.hue * Math.PI / 180],
      N: [1 + hi[0] * 0.28, 1 + hi[1] * 0.28, 1 + hi[2] * 0.28, 0],
    });
  }

  effects(input, l, t) {
    let img = input;
    const W = this.W, H = this.H, u = Math.min(W, H) / 1080;
    const center = [W / 2, H / 2];
    if (l.sharpen > 0.01) img = this.fx('sharpen', img, { uAmt: l.sharpen * 1.1, uR: 1.6 * u + 0.5 });
    if (l.blur > 0.01) img = this.blur(img, l.blur * 22 * u);
    if (l.dreamy > 0.01) {
      const b = this.blur(img, 18 * u, { keep: true });
      const out = this.rt(W, H);
      this.pass('screen', out, { uK: l.dreamy * 0.75 }, { uA: img, uB: b });
      this.free(b); this.free(img); img = out;
    }
    if (l.bloom > 0.01) {
      const th = this.rt(W, H); this.pass('threshold', th, { uT: 0.55 }, { uI: img });
      const hl = this.blur(th, 26 * u);
      img = this.fx('addTint', img, { uTint: [1, 0.97, 0.92], uK: l.bloom * 1.4 }, { uA: img, uB: hl });
      this.free(hl);
    }
    if (l.halation > 0.01) {
      const th = this.rt(W, H); this.pass('threshold', th, { uT: 0.45 }, { uI: img });
      const hl = this.blur(th, 7 * u);
      img = this.fx('addTint', img, { uTint: [1, 0.28, 0.08], uK: l.halation * 1.6 }, { uA: img, uB: hl });
      this.free(hl);
    }
    if (l.chroma > 0.01) img = this.fx('rsplit', img, { uC: center, uAmt: l.chroma * 14 * u, uR: Math.hypot(W, H) / 2 });
    if (l.vhs > 0.01) img = this.fx('vhs', img, { t, amt: l.vhs, u });
    if (l.lightLeak > 0.01) {
      img = this.fx('leak', img, {
        uC1: [W * (0.08 + 0.12 * Math.sin(t * 0.41)), H * (0.82 + 0.1 * Math.cos(t * 0.33))], uR1: Math.max(W, H) * (0.55 + 0.08 * Math.sin(t * 0.7)),
        uC2: [W * (0.96 - 0.08 * Math.sin(t * 0.27)), H * (0.15 + 0.1 * Math.sin(t * 0.5))], uR2: Math.max(W, H) * 0.45, uK: l.lightLeak * 0.85,
      });
    }
    if (l.grain > 0.01) {
      const f = Math.floor(t * 24);
      const sz = 1 + l.grainSize * 2.6 * Math.max(0.5, u);
      img = this.fx('grain', img, { uAmt: l.grain, uSz: sz, uOff: [(f * 137) % 997, (f * 331) % 991] });
    }
    if (l.vignette > 0.01) img = this.fx('vignette', img, { uC: center, uR: Math.hypot(W, H) / 2, uAmt: l.vignette * 0.92 });
    if (l.letterbox > 0.01) {
      const bar = H * (W >= H ? Math.max(0, (H - W / 2.39) / 2 / H) : 0.12) * l.letterbox;
      img = this.fx('letterbox', img, { uBar: bar });
    }
    return img;
  }

  // MARK: transitions

  transition(a, b, kind, p) {
    const W = this.W, H = this.H, u = Math.min(W, H) / 1080;
    const e = p * p * (3 - 2 * p);
    const cx = W / 2, cy = H / 2;
    const bump = Math.sin(Math.PI * p);
    switch (kind) {
      case 'crossfade': return this.mix(a, b, e);
      case 'dipBlack':
        if (p < 0.5) { this.free(b); return this.times(a, 1 - p * 2); }
        this.free(a); return this.times(b, p * 2 - 1);
      case 'flash':
        if (p < 0.5) { this.free(b); return this.toward(a, [1.2, 1.2, 1.2], Math.pow(p * 2, 2)); }
        this.free(a); return this.toward(b, [1.2, 1.2, 1.2], Math.pow(2 - p * 2, 2.5));
      case 'zoom': {
        const za = this.blur(this.affine(a, scaleAbout(1 + e * 0.8, cx, cy)), bump * 14 * u);
        const zb = this.blur(this.affine(b, scaleAbout(1.35 - 0.35 * e, cx, cy)), bump * 14 * u);
        return this.mix(za, zb, (p - 0.35) / 0.3 < 0 ? 0 : Math.min(1, (p - 0.35) / 0.3));
      }
      case 'slideLeft': case 'slideUp': case 'whip': {
        const k = kind === 'whip' ? (p < 0.5 ? 0.5 * Math.pow(p * 2, 3) : 1 - 0.5 * Math.pow(2 - p * 2, 3)) : e;
        const horiz = kind !== 'slideUp';
        const dx = horiz ? W : 0, dy = horiz ? 0 : H;
        if (kind === 'whip') {
          const r = bump * 70 * u;
          a = this.blur(a, r * 0.5, { dir: 'h' });
          b = this.blur(b, r * 0.5, { dir: 'h' });
        }
        const out = this.rt(W, H);
        this.pass('slide', out, { uOa: [dx * k, dy * k], uOb: [dx * (1 - k), dy * (1 - k)] }, { uA: a, uB: b });
        this.free(a); this.free(b);
        return out;
      }
      case 'blurDissolve': return this.mix(this.blur(a, bump * 34 * u), this.blur(b, bump * 34 * u), e);
      case 'glitch': {
        const base = p < 0.5 ? a : b;
        this.free(p < 0.5 ? b : a);
        return this.glitch(base, 0.35 + 0.65 * bump, p * 3);
      }
      case 'spin': {
        const spun = (img, ang, s) => this.blur(this.affine(img, mul(Tm(cx, cy), mul(Rm(ang), mul(Sm(s), Tm(-cx, -cy))))), bump * 10 * u);
        const ia = spun(a, e * Math.PI, 1 + bump * 0.5);
        const ib = spun(b, (e - 1) * Math.PI, 1 + bump * 0.5);
        return this.mix(ia, ib, Math.min(1, Math.max(0, (p - 0.4) / 0.2)));
      }
      default: // cut
        if (p < 0.5) { this.free(b); return a; }
        this.free(a); return b;
    }
  }
  glitch(img, amt, t) { return this.fx('glitch', img, { t, amt, u: Math.min(this.W, this.H) / 1080 }); }

  // MARK: moments

  moment(img, m, t) {
    const W = this.W, H = this.H, u = Math.min(W, H) / 1080;
    const q = clamp((t - m.start) / Math.max(0.01, m.duration), 0, 1);
    const s = m.strength, bump = Math.sin(Math.PI * q);
    const cx = W / 2, cy = H / 2;
    switch (m.kind) {
      case 'flash': return this.toward(img, [1.25, 1.25, 1.25], s * Math.pow(1 - q, 2));
      case 'shake': {
        const env = s * (1 - q * 0.6);
        const dx = (Math.sin(t * 71) + Math.sin(t * 113) * 0.6) * 22 * u * env;
        const dy = (Math.cos(t * 89) + Math.sin(t * 57) * 0.5) * 18 * u * env;
        return this.affine(img, mul(Tm(dx, dy), scaleAbout(1 + 0.06 * env, cx, cy)));
      }
      case 'zoomPunch': {
        const env = q < 0.15 ? q / 0.15 : 1 - (q - 0.15) / 0.85;
        const k = env * env * (3 - 2 * env);
        return this.affine(img, scaleAbout(1 + 0.32 * s * k, cx, cy));
      }
      case 'glitch': return this.glitch(img, s * (hash01(Math.floor(t * 14) + 3) > 0.25 ? 1 : 0.25), t);
      case 'rgbSplit': { const o = s * 24 * u * bump; return this.fx('ssplit', img, { uO: [o, o * 0.25] }); }
      case 'invert': return this.fx('invert', img, { uK: s });
      case 'mono': return this.fx('noir', img, { uK: s });
      case 'blur': return this.blur(img, s * 32 * u * bump);
      case 'strobe': return Math.floor(t * 12) % 2 === 0 ? this.toward(img, [1, 1, 1], 0.65 * s) : this.times(img, 1 - 0.6 * s);
      case 'pixelate': return this.fx('pixelate', img, { uC: [cx, cy], uSc: Math.max(1, s * 56 * u * bump) });
      case 'mirror': return this.fx('mirror', img, { uK: s > 0.5 ? 1 : s * 2 });
      case 'glow': {
        const th = this.rt(W, H); this.pass('threshold', th, { uT: 0.3 }, { uI: img });
        const hl = this.blur(th, 30 * u);
        const out = this.fx('addTint', img, { uTint: [1, 0.95, 0.9], uK: s * 2.4 * bump }, { uA: img, uB: hl });
        this.free(hl);
        return out;
      }
    }
    return img;
  }

  // MARK: titles

  titleTexture(canvas) {
    let e = this.titleTex.get(canvas);
    if (e) return e;
    const gl = this.gl, tex = this.newTex();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    e = { tex, w: canvas.width, h: canvas.height };
    this.titleTex.set(canvas, e);
    if (this.titleTex.size > 40) {
      const [k, v] = this.titleTex.entries().next().value;
      gl.deleteTexture(v.tex); this.titleTex.delete(k);
    }
    return e;
  }

  titles(img, items, t) {
    const W = this.W, H = this.H, u = Math.min(W, H) / 1080;
    for (const ti of items) {
      if (!(t >= ti.start && t < ti.start + ti.duration)) continue;
      const local = t - ti.start;
      const inD = Math.min(0.55, ti.duration / 3);
      const ai = clamp(local / inD, 0, 1), ao = clamp((ti.duration - local) / Math.min(0.4, ti.duration / 3), 0, 1);
      const ei = ai * ai * (3 - 2 * ai);
      let chars = null, spacing = ti.spacing;
      let alpha = ti.anim === 'none' ? 1 : Math.min(ei, ao);
      let scale = 1, dy = 0, blur = 0;
      switch (ti.anim) {
        case 'pop': {
          const x = ai, c1 = 1.70158, c3 = c1 + 1;
          scale = 0.55 + 0.45 * (1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2));
          break;
        }
        case 'rise': dy = (1 - ei) * 0.07 * H; break;
        case 'typewriter': {
          const n = [...ti.text].length;
          const dur = Math.min(ti.duration * 0.6, n * 0.055);
          chars = clamp(Math.floor(local / Math.max(0.01, dur) * n), 0, n);
          alpha = ao;
          break;
        }
        case 'blurIn': blur = (1 - ei) * 22 * u; break;
        case 'track': spacing = ti.spacing + 0.6 * Math.min(1, local / Math.max(0.1, ti.duration)); break;
      }
      spacing = Math.round(spacing * 30) / 30;
      const cv = titleImage(ti, H, W * 0.9, chars, spacing);
      if (!cv) continue;
      const tx = this.titleTexture(cv);
      const center = [ti.x * W, (1 - ti.y) * H - dy];
      const uni = { uCenter: center, uSize: [tx.w, tx.h], uScale: scale, uAlpha: alpha };
      if (blur > 0.3) {
        const layer = this.rt(W, H);
        this.pass('title', layer, Object.assign({ uLayer: 1 }, uni), { uI: img, uTex: tx.tex });
        const bl = this.blur(layer, blur);
        const out = this.rt(W, H);
        this.pass('over', out, { uK: alpha }, { uA: bl, uB: img });
        this.free(bl); this.free(img); img = out;
      } else {
        img = this.fx('title', img, Object.assign({ uLayer: 0 }, uni), { uTex: tx.tex });
      }
    }
    return img;
  }

  // MARK: one finished frame (DecorCompositor.compose)

  /**
   * Render project `p` at time `t` into a linear render target of W×H.
   * getSource(clip, sourceSeconds, partIndex) → { img, w, h, key } or null.
   */
  frame(p, t, W, H, getSource, { compare = null, slotPrefix = 'p' } = {}) {
    this.W = W; this.H = H;
    if (!p.clips.length) return this.blackRT();
    const st = starts(p);
    let i = clipIndex(p, t, st);
    let a = i, b = null, prog = 0, kind = 'cut';
    if (i > 0) {
      const d = transitionLength(p, i - 1);
      if (d > 0 && t < st[i] + d) { a = i - 1; b = i; prog = clamp((t - st[i]) / d, 0, 1); kind = p.clips[i - 1].transition.kind; }
    }
    const renderPart = (idx, graded) => {
      const clip = p.clips[idx];
      const local = t - st[idx];
      const src = getSource(clip, sourceTime(clip, Math.min(local, clipLength(clip))), idx);
      if (!src) return this.blackRT();
      const slot = this.upload(slotPrefix + (idx % 2), src);
      if (!slot) return this.blackRT();
      const look = graded ? lookAt(clip, local) : NEUTRAL;
      let img = this.place(slot.tex, slot.w, slot.h, clip.fit, look);
      if (graded) img = this.effects(this.grade(img, look), look, t);
      return img;
    };
    const frameOf = graded => {
      const A = renderPart(a, graded);
      if (b == null) return A;
      const B = renderPart(b, graded);
      return this.transition(A, B, kind, prog);
    };
    let img = frameOf(true);
    for (const m of p.moments) if (t >= m.start && t < m.start + m.duration) img = this.moment(img, m, t);
    img = this.titles(img, p.titles, t);
    if (compare != null) {
      const x = Math.round(compare * W);
      const orig = frameOf(false);
      const out = this.rt(W, H);
      this.pass('compare', out, { uX: x, uW: Math.max(2, H / 540) }, { uA: img, uB: orig });
      this.free(orig); this.free(img); img = out;
    }
    return img;
  }

  /** Draw a finished linear target to the canvas (sRGB). */
  present(img) {
    this.pass('output', null, { uFlip: 0 }, { uI: img });
    this.free(img);
  }

  /** Read a finished target back as an ImageData-backed canvas (for thumbnails / stills). */
  readCanvas(img, outCanvas) {
    const gl = this.gl, W = this.W, H = this.H;
    const tgt = this.rt(W, H, true);
    this.pass('output', tgt, { uFlip: 1 }, { uI: img });
    this.free(img);
    const px = new Uint8Array(W * H * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tgt.fb);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    this.free(tgt);
    const cv = outCanvas || document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    c.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), W, H), 0, 0);
    return cv;
  }

  /** Thumbnails of looks on one source frame (Studio.makeLookThumbs). */
  lookThumbs(src, fit, base, styles, W, H, t) {
    this.W = W; this.H = H;
    const slot = this.upload('thumb', src);
    if (!slot) return {};
    const framing = { ...NEUTRAL };
    for (const k of ['zoom', 'panX', 'panY', 'rotate']) framing[k] = base[k];
    framing.flipH = base.flipH; framing.flipV = base.flipV;
    const out = {};
    const placed = this.place(slot.tex, slot.w, slot.h, fit, framing);
    out.__original = this.readCanvas(this.copy(placed));
    for (const [name, look] of styles) {
      const l = { ...framing };
      for (const k in look) if (!['zoom', 'panX', 'panY', 'rotate', 'flipH', 'flipV'].includes(k)) l[k] = look[k];
      out[name] = this.readCanvas(this.effects(this.grade(this.copy(placed), l), l, t));
    }
    this.free(placed);
    return out;
  }
}
