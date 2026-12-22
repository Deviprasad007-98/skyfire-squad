(function () {
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.noiseBuffer = null;
    }

    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this._createNoiseBuffer();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    _createNoiseBuffer() {
      if (!this.ctx) return;
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 1.0;
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    _noiseBurst(duration, volume, filterFreq, filterType = 'bandpass', pitchDrop = false) {
      if (this.muted || !this.ctx || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(filterFreq, now);
      if (pitchDrop) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(80, filterFreq * 0.25), now + duration);
      }

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + duration);
    }

    _tone(freqStart, freqEnd, duration, volume, type = 'triangle') {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
      }
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    playShoot(weaponId, distScale = 1) {
      if (this.muted || distScale < 0.08) return;
      this.unlock();
      const v = Math.min(1, distScale) * 0.24;
      switch (weaponId) {
        case 'shotgun':
          this._noiseBurst(0.22, v * 1.4, 900, 'lowpass', true);
          this._tone(160, 48, 0.16, v * 0.9, 'sawtooth');
          break;
        case 'sniper':
          this._noiseBurst(0.28, v * 1.35, 2200, 'bandpass', true);
          this._tone(340, 62, 0.22, v * 0.85, 'triangle');
          break;
        case 'rpg':
          this._noiseBurst(0.36, v * 1.1, 680, 'bandpass', true);
          this._tone(210, 72, 0.28, v * 0.65, 'sawtooth');
          break;
        case 'smg':
          this._noiseBurst(0.065, v * 0.8, 2100, 'highpass', false);
          this._tone(280, 120, 0.055, v * 0.35, 'square');
          break;
        case 'pistol':
          this._noiseBurst(0.11, v * 0.95, 1600, 'bandpass', true);
          this._tone(310, 95, 0.09, v * 0.45, 'triangle');
          break;
        default: // rifle
          this._noiseBurst(0.095, v, 1550, 'bandpass', true);
          this._tone(240, 88, 0.075, v * 0.45, 'sawtooth');
      }
    }

    playExplosion(distScale = 1) {
      if (this.muted || distScale < 0.05) return;
      this.unlock();
      const v = Math.min(1, distScale) * 0.4;
      this._noiseBurst(0.55, v, 420, 'lowpass', true);
      this._tone(120, 28, 0.45, v * 0.9, 'sine');
    }

    playHitMarker() {
      this.unlock();
      this._tone(1100, 1600, 0.05, 0.14, 'triangle');
    }

    playKill() {
      this.unlock();
      this._tone(580, 880, 0.09, 0.18, 'triangle');
      setTimeout(() => this._tone(880, 1180, 0.14, 0.16, 'triangle'), 65);
    }

    playPickup() {
      this.unlock();
      this._tone(520, 780, 0.08, 0.16, 'sine');
      setTimeout(() => this._tone(780, 1040, 0.1, 0.14, 'sine'), 55);
    }

    playMelee() {
      this.unlock();
      this._noiseBurst(0.12, 0.22, 1800, 'bandpass', true);
    }

    playReload() {
      this.unlock();
      this._tone(320, 420, 0.07, 0.12, 'square');
    }

    playGrenadeThrow() {
      this.unlock();
      this._tone(240, 520, 0.1, 0.12, 'sine');
    }
  }

  window.SoundEngine = SoundEngine;
})();
