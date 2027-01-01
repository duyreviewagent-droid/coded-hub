// AudioWorklet: music on output 0, ambience on output 1.
import { SynthPair } from './synths.js';

class BoneFallSynth extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pair = new SynthPair(sampleRate);
    this.port.onmessage = (e) => this.pair.set(e.data);
  }
  process(inputs, outputs) {
    const m = outputs[0], a = outputs[1];
    if (m && m.length >= 2) this.pair.mus.render(m[0].length, m[0], m[1]);
    if (a && a.length >= 2) this.pair.amb.render(a[0].length, a[0], a[1]);
    return true;
  }
}
registerProcessor('bonefall-synth', BoneFallSynth);
