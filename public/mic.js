// Hands the microphone's sound on in pieces of a tenth of a second.
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(1600); this.n = 0; }
  process([input]) { const x = input[0]; if (x) for (const v of x) { this.b[this.n++] = v; if (this.n === this.b.length) { this.port.postMessage(this.b.slice()); this.n = 0; } } return true; }
}
registerProcessor('tessera-mic', Mic);
