/**
 * AudioWorkletProcessor that captures microphone Float32 samples, resamples
 * cleanly to 16kHz mono 16-bit little-endian PCM using a phase-continuous
 * anti-aliased decimator (downsampling) or linear interpolator (upsampling,
 * e.g., 8kHz Bluetooth HFP headsets), and computes full-chunk 100ms RMS volume.
 */
class Pcm16kProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetSampleRate = 16000;
    this.chunkSamples = 1600; // 100ms chunks at 16kHz
    this.buffer = new Int16Array(this.chunkSamples);
    this.bufferOffset = 0;
    this.chunkSumSquares = 0;
    this.phase = 0;
    this.prevSample = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) {
      return true;
    }

    const channelData = input[0];
    const len = channelData ? channelData.length : 0;
    if (!channelData || len === 0) {
      return true;
    }

    const ratio = sampleRate / this.targetSampleRate;

    if (Math.abs(ratio - 1) < 0.001) {
      for (let i = 0; i < len; i++) {
        this._pushSample(channelData[i]);
      }
      this.prevSample = channelData[len - 1];
      return true;
    }

    let pos = this.phase;
    while (pos < len) {
      const idx0 = Math.floor(pos);
      const frac = pos - idx0;
      let sample;

      if (ratio > 1) {
        // Anti-aliased box decimation for 44.1kHz / 48kHz downsampling
        const start = Math.max(0, Math.floor(pos - ratio * 0.5));
        const end = Math.min(len - 1, Math.ceil(pos + ratio * 0.5));
        let sum = 0;
        let count = 0;
        for (let k = start; k <= end; k++) {
          sum += channelData[k];
          count++;
        }
        sample = count > 0 ? sum / count : channelData[Math.min(idx0, len - 1)];
      } else {
        // Linear interpolation for upsampling (e.g., 8kHz Bluetooth HFP mics)
        const s0 = idx0 >= 0 ? channelData[idx0] : this.prevSample;
        const s1 = idx0 + 1 < len ? channelData[idx0 + 1] : s0;
        sample = s0 + (s1 - s0) * frac;
      }

      this._pushSample(sample);
      pos += ratio;
    }

    this.phase = pos - len;
    this.prevSample = channelData[len - 1];
    return true;
  }

  _pushSample(rawSample) {
    const clamped = Math.max(-1, Math.min(1, rawSample));
    this.chunkSumSquares += clamped * clamped;
    this.buffer[this.bufferOffset++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    if (this.bufferOffset >= this.chunkSamples) {
      const rms = Math.sqrt(this.chunkSumSquares / this.chunkSamples);
      const out = new Int16Array(this.buffer);
      this.port.postMessage({ pcm: out.buffer, rms }, [out.buffer]);
      this.bufferOffset = 0;
      this.chunkSumSquares = 0;
    }
  }
}

registerProcessor('pcm-16k-processor', Pcm16kProcessor);
