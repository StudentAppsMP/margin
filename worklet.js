// Turns microphone audio into 16 kHz, 16-bit mono in 50 ms pieces, on the audio thread.
registerProcessor('to16k', class extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.pos = 0; this.sum = 0; this.n = 0; this.out = new Int16Array(800); this.i = 0; this.peak = 0; this.port.onmessage = ({ data }) => { this.line = data; }; }
  process([input]) {
    const ch = input[0]; if (!ch) return true;
    for (let k = 0; k < ch.length; k++) {
      let x = 0; for (const c of input) x += c[k]; x /= input.length;
      this.sum += x; this.n++; this.pos++;
      if (this.pos >= this.step) {
        this.pos -= this.step;
        const v = Math.max(-1, Math.min(1, this.sum / this.n)); this.sum = 0; this.n = 0;
        this.peak = Math.max(this.peak, Math.abs(v)); this.out[this.i++] = v * 32767;
        if (this.i === 800) { const b = this.out.buffer, t = Date.now() / 1000; if (this.line) { this.line.postMessage({ pcm: b }, [b]); this.port.postMessage({ peak: this.peak, t }); } else this.port.postMessage({ pcm: b, peak: this.peak, t }, [b]); this.out = new Int16Array(800); this.i = 0; this.peak = 0; }
      }
    }
    return true;
  }
});
