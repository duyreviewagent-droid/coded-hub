// AudioWorklet host for the engine + music synths. Output 0 = engine (dry), output 1 = music (to delay/reverb).
import { EngineSynth, MusicSynth } from './synths.js';

class SkyboundProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.engine = new EngineSynth(sampleRate);
    this.music = new MusicSynth(sampleRate);
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d.engine) Object.assign(this.engine, d.engine);
      if (d.music) Object.assign(this.music, d.music);
    };
  }
  process(inputs, outputs) {
    const e = outputs[0], m = outputs[1];
    if (e && e[0]) { e[0].fill(0); e[1].fill(0); this.engine.render(e[0].length, e[0], e[1]); }
    if (m && m[0]) { m[0].fill(0); m[1].fill(0); this.music.render(m[0].length, m[0], m[1]); }
    return true;
  }
}
registerProcessor('skybound-synths', SkyboundProcessor);
