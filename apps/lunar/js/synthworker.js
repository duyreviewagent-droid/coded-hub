// Synthesizes sound jobs off the main thread (see AudioManager.generate)
import { Synth, JOBS } from './audio.js';
self.onmessage = e => {
  const res = JOBS[e.data](Synth);
  const transfer = [];
  for (const [, l, r] of res) { transfer.push(l.buffer); if (r) transfer.push(r.buffer); }
  self.postMessage(res, transfer);
};
