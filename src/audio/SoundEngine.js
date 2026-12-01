/**
 * Synthesized Web Audio API sound engine (no external audio files).
 * Provides vehicle engine rumble modulated by speed and a dual-tone horn (H key).
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.initialized = false;

    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.engineGain = null;

    this.hornOsc1 = null;
    this.hornOsc2 = null;
    this.hornGain = null;
    this.isHornActive = false;

    this.radioStations = [
      { name: 'HEAD RADIO', url: '/audio/head_radio.wav' },
      { name: 'LIPS 106', url: '/audio/lips_106.wav' },
      { name: 'RISE FM', url: '/audio/rise_fm.wav' },
      { name: 'MSX FM', url: '/audio/msx_fm.wav' },
      { name: 'FLASHBACK FM', url: '/audio/flashback_fm.wav' },
      { name: 'RADIO OFF', url: null },
    ];
    this.radioIndex = 0;
    this.radioAudio = null;
    this.radioPlaying = false;
    this.miscomAudio = new Audio('/audio/miscom.wav');
    this.miscomAudio.volume = 0.65;

    this.sirenOsc = null;
    this.sirenGain = null;
    this.sirenActive = false;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupNodes();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setupNodes() {
    if (this.initialized || !this.ctx) return;
    this.initialized = true;

    // Engine: dual low-frequency oscillators -> lowpass filter -> gain
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 180;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 48;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 96;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);

    this.engineOsc1.start();
    this.engineOsc2.start();

    // Horn: classic dual-tone car horn -> lowpass filter -> gain
    const hornFilter = this.ctx.createBiquadFilter();
    hornFilter.type = 'lowpass';
    hornFilter.frequency.value = 1200;

    this.hornGain = this.ctx.createGain();
    this.hornGain.gain.value = 0;

    this.hornOsc1 = this.ctx.createOscillator();
    this.hornOsc1.type = 'sawtooth';
    this.hornOsc1.frequency.value = 340;

    this.hornOsc2 = this.ctx.createOscillator();
    this.hornOsc2.type = 'sawtooth';
    this.hornOsc2.frequency.value = 425;

    this.hornOsc1.connect(hornFilter);
    this.hornOsc2.connect(hornFilter);
    hornFilter.connect(this.hornGain);
    this.hornGain.connect(this.ctx.destination);

    this.hornOsc1.start();
    this.hornOsc2.start();

    // Police siren (wailing triangle wave modulated in updateSiren)
    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'triangle';
    this.sirenOsc.frequency.value = 620;
    this.sirenOsc.connect(this.sirenGain);
    this.sirenGain.connect(this.ctx.destination);
    this.sirenOsc.start();
  }

  /**
   * Updates engine pitch & volume based on driving state and speed.
   * @param {boolean} isDriving
   * @param {number} speed m/s
   */
  updateEngine(isDriving, speed) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (!isDriving) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const norm = Math.min(1, speed / 26);
    const baseFreq = 46 + norm * 88;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.02, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(170 + norm * 320, now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.06 + norm * 0.08, now, 0.06);
  }

  /**
   * Enables or disables the car horn.
   * @param {boolean} active
   */
  setHorn(active) {
    if (!this.initialized || !this.ctx || active === this.isHornActive) return;
    this.isHornActive = active;
    const now = this.ctx.currentTime;
    this.hornGain.gain.setTargetAtTime(active ? 0.09 : 0, now, 0.02);
  }

  /**
   * Plays a crisp synthesized pistol gunshot using noise burst + low punch.
   */
  playGunshot() {
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;

    // 1. Short white-noise crack
    const duration = 0.16;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.22));
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.Q.value = 0.8;

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.35, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.ctx.destination);
    noise.start(now);

    // 2. Low-end punch
    const punchOsc = this.ctx.createOscillator();
    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(170, now);
    punchOsc.frequency.exponentialRampToValueAtTime(42, now + 0.09);

    const punchGain = this.ctx.createGain();
    punchGain.gain.setValueAtTime(0.32, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    punchOsc.connect(punchGain);
    punchGain.connect(this.ctx.destination);
    punchOsc.start(now);
    punchOsc.stop(now + 0.11);
  }

  getRadioStationName() {
    return this.radioStations[this.radioIndex].name;
  }

  cycleRadio() {
    this.radioIndex = (this.radioIndex + 1) % this.radioStations.length;
    this.stopRadio();
    this.startRadio();
    return this.getRadioStationName();
  }

  startRadio() {
    this.unlock();
    const station = this.radioStations[this.radioIndex];
    this.stopRadio();
    if (!station.url) {
      this.radioPlaying = false;
      return;
    }
    this.radioPlaying = true;
    this.radioAudio = new Audio(station.url);
    this.radioAudio.loop = true;
    this.radioAudio.volume = 0.42;
    this.radioAudio.play().catch(() => {});
  }

  stopRadio() {
    this.radioPlaying = false;
    if (this.radioAudio) {
      this.radioAudio.pause();
      this.radioAudio.currentTime = 0;
      this.radioAudio = null;
    }
  }

  /**
   * Deep synthesized vehicle explosion (sub-bass boom + filtered noise roar).
   */
  playExplosion() {
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Sub-bass boom
    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(110, now);
    subOsc.frequency.exponentialRampToValueAtTime(24, now + 0.75);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.55, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);

    subOsc.connect(subGain);
    subGain.connect(this.ctx.destination);
    subOsc.start(now);
    subOsc.stop(now + 0.82);

    // Filtered noise roar
    const dur = 0.95;
    const bufSize = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.35));
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(650, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + dur);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.5, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);
  }

  playPickup() {
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587, now);
    osc.frequency.setValueAtTime(880, now + 0.06);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /**
   * Modulates a distant police wail siren when Wanted Level >= 1.
   * @param {boolean} active
   * @param {number} timeSec
   */
  updateSiren(active, timeSec) {
    if (!this.initialized || !this.ctx || !this.sirenGain) return;
    const now = this.ctx.currentTime;
    if (!active) {
      if (this.sirenActive) {
        this.sirenActive = false;
        this.sirenGain.gain.setTargetAtTime(0, now, 0.12);
      }
      return;
    }
    this.sirenActive = true;
    const freq = 660 + Math.sin(timeSec * 3.8) * 210;
    this.sirenOsc.frequency.setTargetAtTime(freq, now, 0.04);
    this.sirenGain.gain.setTargetAtTime(0.025, now, 0.15);
  }

  playMissionPassed() {
    this.unlock();
    if (this.miscomAudio) {
      this.miscomAudio.currentTime = 0;
      this.miscomAudio.play().catch(() => {});
    }
  }
}
