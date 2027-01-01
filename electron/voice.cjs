// Listening, on this computer only. Runs in a process of its own: the page sends sound from the microphone, this finds
// where someone speaks (Silero VAD) and writes it down (Moonshine). Nothing is kept and nothing is sent anywhere.
const path = require('path');
const dir = process.argv[2], s = require(path.join(dir, 'node_modules', 'sherpa-onnx-node'));
const m = path.join(dir, 'model') + path.sep, RATE = 16000;
const out = (x) => process.parentPort.postMessage(x);
let R, vad;
try {
  R = new s.OfflineRecognizer({ featConfig: { sampleRate: RATE, featureDim: 80 }, modelConfig: { moonshine: { encoder: m + 'encoder_model.ort', mergedDecoder: m + 'decoder_model_merged.ort' }, tokens: m + 'tokens.txt', numThreads: 4, debug: 0, provider: 'cpu' } });
  vad = new s.Vad({ sileroVad: { model: path.join(dir, 'silero_vad.onnx'), threshold: 0.45, minSpeechDuration: 0.12, minSilenceDuration: 0.7, maxSpeechDuration: 14, windowSize: 512 }, sampleRate: RATE, numThreads: 1, debug: 0 }, 30);
  write(new Float32Array(RATE)); out({ ready: true });
} catch (e) { out({ error: String(e && e.message || e) }); }
function write(x) { const st = R.createStream(); st.acceptWaveform({ sampleRate: RATE, samples: x }); R.decode(st); return once(R.getResult(st).text.trim()); }
// the model sometimes says the same words over and over when a sentence is not finished yet: keep them once
function once(t) { for (let n = 1; n <= 12; n++) t = t.replace(new RegExp(`\\b((?:[\\w']+[ ,.]+){${n - 1}}[\\w']+)(?:[ ,.]+\\1\\b)+`, 'gi'), '$1'); return t; }
let rest = new Float32Array(0), before = [], said = [], speaking = false, last = 0;
const join = (l) => { const x = new Float32Array(l.reduce((n, a) => n + a.length, 0)); let i = 0; for (const a of l) { x.set(a, i); i += a.length; } return x; };
function hear(chunk) {
  rest = join([rest, chunk]);
  while (rest.length >= 512) {
    const w = rest.slice(0, 512); rest = rest.slice(512); vad.acceptWaveform(w);
    if (vad.isDetected()) { if (!speaking) { speaking = true; said = before.slice(); last = 0; out({ speaking: true }); } said.push(w); if (said.length > 26 && said.length - last >= 8) { last = said.length; out({ part: write(join(said)) }); } }
    else { if (speaking) said.push(w); before.push(w); if (before.length > 12) before.shift(); }
    while (!vad.isEmpty()) { vad.pop(); if (speaking) { const x = join(said), t = performance.now(), text = write(x); speaking = false; said = []; before = []; out({ text, seconds: x.length / RATE, ms: Math.round(performance.now() - t) }); } }
  }
}
process.parentPort.on('message', ({ data }) => { if (data.sound) hear(data.sound); else if (data.reset) { rest = new Float32Array(0); before = []; said = []; speaking = false; vad.reset(); } });
