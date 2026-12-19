/* WOODENILLA - procedural sounds (WebAudio, no sample files) */
(function (root) {
  'use strict';
  const WN = root.WN = root.WN || {};

  function Audio() {
    this.ctx = null; this.on = true; this.volume = 0.7;
    this.budget = 0; this.lastT = 0;
  }
  Audio.prototype.ensure = function () {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = this.volume; this.master.connect(this.ctx.destination);
      const n = this.ctx.sampleRate * 0.25;
      this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let k = 0; k < n; k++) d[k] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  };
  Audio.prototype.allow = function () {
    const now = performance.now();
    this.budget = Math.min(24, this.budget + (now - this.lastT) * 0.03); this.lastT = now;
    if (this.budget < 1) return false;
    this.budget -= 1; return true;
  };
  Audio.prototype.wood = function (v, pitch) {
    if (!this.on || !this.ctx || !this.allow()) return;
    const c = this.ctx, t = c.currentTime;
    const amp = Math.min(1, v / 16) * 0.55;
    if (amp < 0.02) return;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = (pitch || 1) * (900 + Math.random() * 500); bp.Q.value = 3;
    const g = c.createGain(); g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    src.connect(bp); bp.connect(g); g.connect(this.master); src.start(t, Math.random() * 0.15); src.stop(t + 0.08);
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = (pitch || 1) * (420 + Math.random() * 120);
    const g2 = c.createGain(); g2.gain.setValueAtTime(amp * 0.5, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g2); g2.connect(this.master); o.start(t); o.stop(t + 0.06);
  };
  Audio.prototype.glass = function (v) {
    if (!this.on || !this.ctx || !this.allow()) return;
    const c = this.ctx, t = c.currentTime;
    const amp = Math.min(1, v / 10) * 0.3;
    if (amp < 0.02) return;
    [3100, 4650, 6900].forEach((f, k) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * (0.95 + Math.random() * 0.1);
      const g = c.createGain(); g.gain.setValueAtTime(amp / (k + 1), t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.12 - k * 0.03);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.13);
    });
  };
  Audio.prototype.play = function (events) {
    if (!this.on || !this.ctx) return;
    for (const e of events) {
      if (e.type === 'catch') this.wood(e.v + 3, 0.8);
      else if (e.type === 'knock') this.wood(e.v, 1.1);
      else if (e.type === 'clink') this.glass(e.v);
      else if (e.type === 'switch') this.wood(8, 1.6);
    }
  };
  WN.Audio = Audio;
})(window);
