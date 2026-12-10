import { computeEnvelopeDbfs, detectSilenceRegions } from '../engines/silenceTrim.js';

self.onmessage = (e) => {
  const { id, channelData, sampleRate, durationMs } = e.data;
  try {
    // Resample to 8 kHz for fast analysis
    const targetRate = 8000;
    const ratio = sampleRate / targetRate;
    const outLen = Math.max(1, Math.floor(channelData.length / ratio));
    const resampled = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      resampled[i] = channelData[Math.min(channelData.length - 1, Math.floor(i * ratio))];
    }

    const envelopeDbfs = computeEnvelopeDbfs(resampled, targetRate);
    const analysis = detectSilenceRegions(envelopeDbfs, durationMs);
    self.postMessage({ id, ok: true, envelopeDbfs, ...analysis });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) });
  }
};
