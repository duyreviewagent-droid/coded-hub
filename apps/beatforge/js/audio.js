// Owns the AudioContext; hands song state and commands to the renderer on the audio thread.
import { BFDSP_FACTORY, BFDSP_WORKLET } from './dsp.js';

export const DSP = BFDSP_FACTORY();

export class AudioEngine {
  constructor() {
    this.ctx = null; this.node = null; this.kind = 'none';
    this.queue = [];             // messages sent before audio is unlocked
    this.lastState = null; this.samples = {};
    this.pos = -1; this.posAt = 0; this.bpm = 128;
    this.meters = new Float32Array(256); this.ml = 0; this.mr = 0;
    this.voices = 0; this.triggered = 0; this.statusCount = 0;
    this.host = null;            // ScriptProcessor fallback host
    this.starting = null;
  }
  get sr() { return this.ctx ? this.ctx.sampleRate : 48000; }
  get started() { return !!this.node; }

  // Must be called from a user gesture (first tap / key) — iOS only lets audio start then.
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return this.starting; }
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.resolve();
    this.ctx = new AC({ latencyHint: 'interactive' });
    // A silent buffer played inside the gesture fully unlocks output on older iOS.
    try {
      const b = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.ctx.destination); s.start(0);
    } catch (e) {}
    this.ctx.resume().catch(() => {});
    this.starting = this.build().then(() => {
      const q = this.queue; this.queue = [];
      if (this.lastState) this.post(this.lastState);
      for (const id in this.samples) this.post(this.samples[id]);
      for (const m of q) if (m.type !== 'state' && m.type !== 'sample') this.post(m);
    });
    return this.starting;
  }

  async build() {
    const ctx = this.ctx;
    if (ctx.audioWorklet && window.AudioWorkletNode) {
      try {
        const src = `${BFDSP_FACTORY.toString()}\n${BFDSP_WORKLET.toString()}\nBFDSP_WORKLET(BFDSP_FACTORY());\n`;
        const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
        await ctx.audioWorklet.addModule(url);
        const node = new AudioWorkletNode(ctx, 'beatforge', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
        node.port.onmessage = e => this.onStatus(e.data);
        node.connect(ctx.destination);
        this.node = node; this.kind = 'worklet';
        return;
      } catch (e) { console.warn('worklet unavailable, using script processor', e); }
    }
    const host = new DSP.Host(ctx.sampleRate);
    const sp = ctx.createScriptProcessor(1024, 0, 2);
    sp.onaudioprocess = ev => {
      const L = ev.outputBuffer.getChannelData(0), R = ev.outputBuffer.getChannelData(1);
      host.process(L.length, L, R, m => this.onStatus(m));
    };
    sp.connect(ctx.destination);
    this.host = host; this.node = sp; this.kind = 'script';
  }

  onStatus(m) {
    if (m.type !== 'status') return;
    this.pos = m.pos; this.posAt = performance.now();
    for (let i = 0; i < m.meters.length; i++) this.meters[i] = Math.max(this.meters[i], m.meters[i]);
    this.ml = Math.max(this.ml, m.ml); this.mr = Math.max(this.mr, m.mr);
    this.voices = m.voices; this.triggered = m.triggered; this.statusCount++;
  }

  post(m) {
    if (!this.node) { if (m.type !== 'state' && m.type !== 'sample') this.queue.push(m); return; }
    if (this.kind === 'worklet') {
      const tr = [];
      this.node.port.postMessage(m, tr);
    } else this.host.handle(m);
  }

  setState(project, songMode, patternID) {
    this.bpm = project.bpm;
    const m = { type: 'state', project, songMode, patternID };
    this.lastState = m;
    this.post(m);
  }
  setSample(id, data) {
    const m = data ? { type: 'sample', id, left: data.left, right: data.right, rate: data.rate } : { type: 'sample', id };
    if (data) this.samples[id] = m; else delete this.samples[id];
    this.post(m);
  }
  send(type, extra = {}) { this.post({ type, ...extra }); }

  // Estimated current position in steps (interpolated between status reports), or -1 when stopped.
  position(loopLen) {
    if (this.pos < 0) return -1;
    const dt = Math.min(0.1, (performance.now() - this.posAt) / 1000);
    let p = this.pos + dt * this.bpm / 60 * 4;
    if (loopLen > 0 && p >= loopLen) p -= loopLen;
    return p;
  }

  async decode(arrayBuffer) {
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ctx = this.ctx || new AC(2, 1, 44100);
    const buf = await new Promise((res, rej) => {
      const p = ctx.decodeAudioData(arrayBuffer.slice(0), res, rej);
      if (p && p.then) p.then(res, rej);
    });
    const n = Math.min(buf.length, Math.floor(buf.sampleRate * 60));   // cap 60 s
    const left = buf.getChannelData(0).slice(0, n);
    const right = buf.numberOfChannels > 1 ? buf.getChannelData(1).slice(0, n) : left;
    return { left, right, rate: buf.sampleRate };
  }
}

export function encodeWAV(L, R, sr) {
  const n = L.length, buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, sr, true);
  v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 4, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    v.setInt16(o, Math.max(-1, Math.min(1, L[i])) * 32767, true);
    v.setInt16(o + 2, Math.max(-1, Math.min(1, R[i])) * 32767, true);
    o += 4;
  }
  return new Blob([buf], { type: 'audio/wav' });
}
