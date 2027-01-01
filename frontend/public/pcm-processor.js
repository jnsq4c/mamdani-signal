/**
 * AudioWorkletProcessor that captures microphone Float32 samples, downsamples
 * cleanly to 16kHz mono 16-bit little-endian PCM, and posts transferable
 * ArrayBuffers + RMS input volume back to the main thread for Gemini Live API.
 */
class Pcm16kProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetSampleRate = 16000;
    this.chunkSamples = 1600; // 100ms chunks at 16kHz
    this.buffer = new Int16Array(this.chunkSamples);
    this.bufferOffset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) {
      return true;
    }

    const channelData = input[0];
    if (!channelData || channelData.length === 0) {
      return true;
    }

    const ratio = sampleRate / this.targetSampleRate;
    const outputLength = Math.floor(channelData.length / ratio);

    let sumSquares = 0;
    for (let i = 0; i < channelData.length; i++) {
      sumSquares += channelData[i] * channelData[i];
    }
    const rms = Math.sqrt(sumSquares / channelData.length);

    for (let i = 0; i < outputLength; i++) {
      const srcIndex = Math.min(Math.floor(i * ratio), channelData.length - 1);
      const sample = Math.max(-1, Math.min(1, channelData[srcIndex]));
      this.buffer[this.bufferOffset++] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;

      if (this.bufferOffset >= this.chunkSamples) {
        const out = new Int16Array(this.buffer);
        this.port.postMessage({ pcm: out.buffer, rms }, [out.buffer]);
        this.bufferOffset = 0;
      }
    }

    return true;
  }
}

registerProcessor('pcm-16k-processor', Pcm16kProcessor);
