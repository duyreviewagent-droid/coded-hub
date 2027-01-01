// Online rooms: same WebSocket protocol as the Mac and iPad apps, plus push-to-talk-free voice (mic on/off).

export class Net {
  constructor() {
    this.ws = null; this.connected = false; this.myId = 0;
    this.code = ""; this.owner = 0; this.isPublic = false; this.roomName = ""; this.phase = "lobby";
    this.settings = { difficulty: "medium" }; this.players = new Map(); this.publicRooms = [];
    this.inRoom = false; this.onMessage = null; this.onClose = null; this.onVoice = null;
    this.queue = [];
  }
  get amOwner() { return this.inRoom && this.owner === this.myId; }
  connect(name, then) {
    if (this.ws && this.connected) { then?.(); return; }
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = (this.ws = new WebSocket(`${proto}//${location.host}/ws`));
    ws.binaryType = "arraybuffer";
    this.onWelcome = then;
    ws.onopen = () => this.send({ t: "hello", name, platform: "web" });
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") { this.onVoice?.(ev.data); return; }
      let o; try { o = JSON.parse(ev.data); } catch { return; }
      if (o.t === "welcome") { this.connected = true; this.myId = o.id; const f = this.onWelcome; this.onWelcome = null; f?.(); }
      if (o.t === "joined") this.inRoom = true;
      this.onMessage?.(o);
    };
    ws.onclose = () => {
      const was = this.connected || this.inRoom;
      this.connected = false; this.inRoom = false; this.ws = null;
      if (was) this.onClose?.();
      else this.onMessage?.({ t: "error", msg: "Couldn't reach the server. Check your internet and try again." });
    };
  }
  disconnect() { this.inRoom = false; this.connected = false; if (this.ws) { this.ws.onclose = null; this.ws.close(); } this.ws = null; }
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  sendBinary(buf) { if (this.ws && this.ws.readyState === 1 && this.ws.bufferedAmount < 64000) this.ws.send(buf); }
}

export function roomSummary(s) {
  const out = [String(s.difficulty || "medium").toUpperCase()];
  if (s.speed) out.push("SPEED"); if (s.lowGravity) out.push("LOW GRAVITY"); if (s.night) out.push("NIGHT");
  if (s.fog) out.push("FOG"); if (s.oneHit) out.push("ONE-HIT"); if (s.coinRush) out.push("COIN RUSH");
  return out.join(" · ");
}

/// Voice: 16 kHz mono, 320-sample (20 ms) Int16 frames — the format the apps use.
export class Voice {
  constructor(getCtx) {
    this.getCtx = getCtx; this.stream = null; this.proc = null; this.src = null; this.capturing = false;
    this.pending = []; this.send = null; this.level = 0;
    this.players = new Map(); // id -> { next: time }
  }
  async start() {
    const ctx = this.getCtx();
    if (!ctx) return false;
    if (!navigator.mediaDevices?.getUserMedia) return false;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch { return false; }
    this.src = ctx.createMediaStreamSource(this.stream);
    this.proc = ctx.createScriptProcessor(2048, 1, 1);
    const ratio = ctx.sampleRate / 16000;
    let carry = 0;
    this.proc.onaudioprocess = (e) => {
      const inp = e.inputBuffer.getChannelData(0);
      let peak = 0;
      // simple resample by averaging into 16 kHz
      let pos = carry;
      for (; pos < inp.length; pos += ratio) {
        const a = Math.floor(pos), b = Math.min(a + 1, inp.length - 1), f = pos - a;
        const v = inp[a] * (1 - f) + inp[b] * f;
        this.pending.push(v); peak = Math.max(peak, Math.abs(v));
      }
      carry = pos - inp.length;
      this.level = Math.max(peak, this.level * 0.8);
      while (this.pending.length >= 320) {
        const frame = new Int16Array(320);
        for (let i = 0; i < 320; i++) frame[i] = Math.max(-32768, Math.min(32767, Math.round(this.pending[i] * 32767 * 1.6)));
        this.pending.splice(0, 320);
        if (this.capturing) this.send?.(frame.buffer);
      }
      e.outputBuffer.getChannelData(0).fill(0);
    };
    const mute = ctx.createGain(); mute.gain.value = 0;
    this.src.connect(this.proc); this.proc.connect(mute); mute.connect(ctx.destination);
    this.capturing = true;
    return true;
  }
  stop() {
    this.capturing = false;
    try { this.src?.disconnect(); this.proc?.disconnect(); } catch {}
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null; this.src = null; this.proc = null; this.pending = [];
  }
  /// A frame from someone else: [2 bytes sender id][Int16 samples].
  play(buf, volume = 1) {
    const ctx = this.getCtx();
    if (!ctx || buf.byteLength < 4) return null;
    const dv = new DataView(buf);
    const id = dv.getUint16(0, true);
    const n = (buf.byteLength - 2) >> 1;
    const ab = ctx.createBuffer(1, n, 16000), ch = ab.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = dv.getInt16(2 + i * 2, true) / 32768 * volume;
    let pl = this.players.get(id);
    if (!pl) { pl = { next: 0 }; this.players.set(id, pl); }
    const now = ctx.currentTime;
    if (pl.next < now + 0.03 || pl.next > now + 0.5) pl.next = now + 0.08; // jitter buffer
    const s = ctx.createBufferSource(); s.buffer = ab; s.connect(ctx.destination); s.start(pl.next);
    pl.next += ab.duration;
    return id;
  }
}
