// Web Audio: synthesized chime bells, hour strikes, rain and wind.
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
// "Far Above Cayuga's Waters" (tune of "Annie Lisle"), as played on the Cornell Chimes
const ALMA = [
  [67, 1.5], [67, .5], [67, 1], [69, 1], [67, 1], [64, 1], [64, 1.5], [62, .5], [60, 1], [62, 1], [64, 1], [65, 1], [67, 3], [0, 1],
  [67, 1.5], [67, .5], [67, 1], [69, 1], [67, 1], [64, 1], [64, 1.5], [62, .5], [60, 1], [62, 1], [64, 1], [62, 1], [60, 3], [0, 1],
  [72, 1.5], [72, .5], [72, 1], [71, 1], [69, 1], [67, 1], [67, 1.5], [64, .5], [65, 1], [67, 1], [69, 1], [71, 1], [72, 3], [0, 1],
  [67, 1.5], [67, .5], [67, 1], [69, 1], [67, 1], [64, 1], [64, 1.5], [62, .5], [60, 1], [62, 1], [64, 1], [62, 1], [60, 4],
];
export class Audio {
  constructor() { this.ctx = null; this.on = true; }
  unlock(on) {
    this.on = on;
    if (this.ctx) return;
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = on ? 1 : 0; this.master.connect(c.destination);
    const d = c.createDelay(1); d.delayTime.value = 0.23; const fb = c.createGain(); fb.gain.value = 0.32; const lp = c.createBiquadFilter(); lp.frequency.value = 2400;
    this.bus = c.createGain(); this.bus.connect(this.master); this.bus.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(this.master);
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), a = buf.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const mk = (type, f, q) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const bf = c.createBiquadFilter(); bf.type = type; bf.frequency.value = f; bf.Q.value = q; const gg = c.createGain(); gg.gain.value = 0; s.connect(bf); bf.connect(gg); gg.connect(this.master); s.start(); return gg; };
    this.rain = mk('bandpass', 2200, 0.4); this.wind = mk('lowpass', 500, 0.7);
    if (this.wxKind) this.weather(this.wxKind);
  }
  enable(on) { this.on = on; if (!this.ctx) { if (on) this.unlock(on); return; } this.master.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.1); if (on) this.ctx.resume(); }
  bell(f, t, gain = 0.25) {
    const c = this.ctx;
    for (const [r, a, dec] of [[0.5, 0.5, 4], [1, 1, 2.6], [1.19, 0.45, 1.6], [1.5, 0.3, 1.4], [2, 0.38, 1.1], [2.52, 0.16, 0.7], [3.01, 0.12, 0.5], [4.1, 0.05, 0.3]]) {
      const o = c.createOscillator(), gg = c.createGain(); o.frequency.value = f * r; o.type = 'sine';
      gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(gain * a, t + 0.004); gg.gain.exponentialRampToValueAtTime(0.0001, t + dec * 1.4);
      o.connect(gg); gg.connect(this.bus); o.start(t); o.stop(t + dec * 1.5);
    }
  }
  chimes(on, gain = 0.2) {
    let total = 0; for (const [, d] of ALMA) total += d * 0.46;
    if (!this.ctx || !on) return total;
    this.ctx.resume(); let t = this.ctx.currentTime + 0.1;
    for (const [n, d] of ALMA) { if (n) this.bell(midi(n - 2), t, gain); t += d * 0.46; }
    return total;
  }
  strike(n, dist) {
    if (!this.ctx || !this.on) return;
    const g = 0.35 / (1 + dist / 180); if (g < 0.02) return; let t = this.ctx.currentTime + 0.1;
    for (let i = 0; i < n; i++) { this.bell(midi(46), t, g); t += 2.2; }
  }
  weather(k) { this.wxKind = k; if (!this.ctx) return; this.rain.gain.setTargetAtTime(k === 'rain' ? 0.12 : k === 'storm' ? 0.2 : 0, this.ctx.currentTime, 0.8); }
  thunder() {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, t = c.currentTime + 0.6 + Math.random() * 2, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = 'lowpass'; f.frequency.value = 160 + Math.random() * 120;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.4, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 4 + Math.random() * 2);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + 6.5);
  }
  update(fly) { if (this.wind) this.wind.gain.setTargetAtTime(Math.min(0.25, fly / 400), this.ctx.currentTime, 0.3); }
}
