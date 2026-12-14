/**
 * Web Audio engine for vehicle effects and streamed GTA III pedestrian voice samples.
 */
import { MAX_VEHICLE_SPEED } from '../vehicles/Car.js';

const GTA3_VOICE_RANGES = {
  chat: {
    male: [
      [792, 816], [1005, 1008], [1069, 1074], [1089, 1094], [1141, 1146],
      [1171, 1176], [1201, 1209], [1311, 1316], [1343, 1348], [1404, 1408],
      [1426, 1430], [1537, 1543], [1568, 1572], [1619, 1624], [1654, 1659],
      [1688, 1695], [1719, 1726], [1792, 1797], [1815, 1818], [1871, 1877],
      [1971, 1978], [2003, 2008], [2037, 2042], [2068, 2071], [2175, 2179],
      [2202, 2206], [2358, 2362], [2391, 2396], [2421, 2426], [2451, 2458],
      [2484, 2490], [2514, 2520], [2544, 2550], [2574, 2578], [2598, 2602],
      [2620, 2626], [2880, 2888], [2971, 2975], [3001, 3005],
    ],
    female: [
      [689, 698], [1033, 1038], [1051, 1056], [1111, 1118], [1244, 1256],
      [1281, 1287], [1375, 1381], [1449, 1454], [1467, 1474], [1500, 1504],
      [1592, 1595], [1751, 1757], [1834, 1838], [1852, 1856], [1902, 1908],
      [1936, 1942], [2230, 2236], [2256, 2261], [2788, 2793], [2815, 2821],
      [2915, 2922], [2947, 2950],
    ],
    any: [
      [603, 607], [735, 751], [938, 946], [975, 983], [2092, 2098],
      [2120, 2126], [2148, 2154], [2682, 2685], [2710, 2713], [2738, 2741],
      [2763, 2766],
    ],
  },
  panic: {
    male: [
      [834, 840], [1023, 1025], [1191, 1192], [1230, 1234], [1325, 1327],
      [1357, 1359], [1419, 1420], [1439, 1442], [1581, 1582], [1807, 1809],
      [1826, 1828], [1892, 1894], [2081, 2084], [2372, 2374], [2407, 2409],
      [2437, 2439], [2640, 2642], [2874, 2879],
    ],
    female: [
      [1123, 1126], [1269, 1272], [1293, 1296], [1387, 1390], [1481, 1482],
      [1511, 1515], [1604, 1607], [1764, 1768], [1844, 1846], [1862, 1864],
      [1915, 1918], [1949, 1952], [2267, 2269], [2303, 2310], [2967, 2968],
    ],
  },
  death: {
    male: [[2843, 2850]],
    female: [[2273, 2282]],
  },
};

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
      // Use the complete station broadcasts from the original game archives.
      // The short files in /audio are preview loops and contain only one track.
      { name: 'HEAD RADIO', url: '/game/audio/HEAD.wav', fallbackUrl: '/audio/head_radio.wav' },
      { name: 'LIPS 106', url: '/game/audio/LIPS.wav', fallbackUrl: '/audio/lips_106.wav' },
      { name: 'RISE FM', url: '/game/audio/RISE.wav', fallbackUrl: '/audio/rise_fm.wav' },
      { name: 'MSX FM', url: '/game/audio/MSX.wav', fallbackUrl: '/audio/msx_fm.wav' },
      { name: 'FLASHBACK FM', url: '/game/audio/FLASH.wav', fallbackUrl: '/audio/flashback_fm.wav' },
      { name: 'RADIO OFF', url: null },
    ];
    this.radioIndex = 0;
    this.radioAudio = null;
    this.radioPlaying = false;
    this.radioWasPlayingBeforePause = false;
    this.stationOffsets = new Map();
    this.onRadioError = null;
    this.onRadioChange = null;
    this.miscomAudio = new Audio('/audio/miscom.wav');
    this.miscomAudio.volume = 0.65;

    this.sirenOsc = null;
    this.sirenGain = null;
    this.sirenActive = false;

    this.pedVoiceTablePromise = null;
    this.pedVoiceBuffers = new Map();
    this.activePedVoiceSources = new Set();
    this.lastPedVoiceTime = -Infinity;
    this.pedVoiceWarningShown = false;
    this.lastFootstepAt = -Infinity;
    this.lastImpactAt = -Infinity;
    this.lastSkidAt = -Infinity;
    this.cityNoiseGain = null;
    this.ambienceState = '';
    this.audioEnabled = localStorage.getItem('gba-audio-enabled') !== 'false';
    this.sfxVolume = Number(localStorage.getItem('gba-sfx-volume') || 70) / 100;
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
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.audioEnabled ? this.sfxVolume : 0;
    this.masterGain.connect(this.ctx.destination);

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
    this.engineGain.connect(this.masterGain ?? this.ctx.destination);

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
    this.hornGain.connect(this.masterGain ?? this.ctx.destination);

    this.hornOsc1.start();
    this.hornOsc2.start();

    // Police siren: dual-oscillator horn-loaded PA speaker (Wail + Yelp + Hi-Lo)
    this.sirenFilter = this.ctx.createBiquadFilter();
    this.sirenFilter.type = 'bandpass';
    this.sirenFilter.frequency.value = 1050;
    this.sirenFilter.Q.value = 1.1;

    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;

    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'sawtooth';
    this.sirenOsc.frequency.value = 680;

    this.sirenOsc2 = this.ctx.createOscillator();
    this.sirenOsc2.type = 'square';
    this.sirenOsc2.frequency.value = 340;

    this.sirenOsc2Gain = this.ctx.createGain();
    this.sirenOsc2Gain.gain.value = 0.28;

    this.sirenOsc.connect(this.sirenFilter);
    this.sirenOsc2.connect(this.sirenOsc2Gain);
    this.sirenOsc2Gain.connect(this.sirenFilter);
    this.sirenFilter.connect(this.sirenGain);
    this.sirenGain.connect(this.masterGain ?? this.ctx.destination);
    this.sirenOsc.start();
    this.sirenOsc2.start();

    // A quiet, filtered city bed keeps the streets from feeling silent between events.
    const noiseBuffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const noiseData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) noiseData[i] = (Math.random() * 2 - 1) * 0.35;
    const cityNoise = this.ctx.createBufferSource();
    cityNoise.buffer = noiseBuffer;
    cityNoise.loop = true;
    const cityFilter = this.ctx.createBiquadFilter();
    cityFilter.type = 'lowpass';
    cityFilter.frequency.value = 520;
    this.cityNoiseGain = this.ctx.createGain();
    this.cityNoiseGain.gain.value = 0.008;
    cityNoise.connect(cityFilter);
    cityFilter.connect(this.cityNoiseGain);
    this.cityNoiseGain.connect(this.masterGain ?? this.ctx.destination);
    cityNoise.start();

    this.trafficOsc = this.ctx.createOscillator();
    this.trafficOsc.type = 'triangle';
    this.trafficOsc.frequency.value = 58;
    const trafficFilter = this.ctx.createBiquadFilter();
    trafficFilter.type = 'lowpass';
    trafficFilter.frequency.value = 125;
    this.trafficGain = this.ctx.createGain();
    this.trafficGain.gain.value = 0.005;
    this.trafficOsc.connect(trafficFilter);
    trafficFilter.connect(this.trafficGain);
    this.trafficGain.connect(this.masterGain ?? this.ctx.destination);
    this.trafficOsc.start();
  }

  setAudioEnabled(enabled) {
    this.audioEnabled = Boolean(enabled);
    localStorage.setItem('gba-audio-enabled', String(this.audioEnabled));
    if (this.ctx && this.masterGain) this.masterGain.gain.setTargetAtTime(this.audioEnabled ? this.sfxVolume : 0, this.ctx.currentTime, 0.04);
    if (this.radioAudio) this.radioAudio.muted = !this.audioEnabled;
    if (this.miscomAudio) this.miscomAudio.muted = !this.audioEnabled;
  }

  setSfxVolume(value) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(value) / 100));
    localStorage.setItem('gba-sfx-volume', String(Math.round(this.sfxVolume * 100)));
    if (this.ctx && this.masterGain) this.masterGain.gain.setTargetAtTime(this.audioEnabled ? this.sfxVolume : 0, this.ctx.currentTime, 0.04);
  }

  updateAmbience(isDriving = false, isRaining = false) {
    if (!this.ctx || !this.cityNoiseGain || !this.trafficGain) return;
    const nextState = `${isDriving ? 'drive' : 'walk'}:${isRaining ? 'rain' : 'dry'}`;
    if (nextState === this.ambienceState) return;
    this.ambienceState = nextState;
    const now = this.ctx.currentTime;
    this.cityNoiseGain.gain.setTargetAtTime(isRaining ? 0.012 : 0.008, now, 0.8);
    this.trafficGain.gain.setTargetAtTime(isDriving ? 0.008 : 0.005, now, 0.8);
  }

  pauseGameplayAudio() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, now, 0.035);
    this.hornGain?.gain.setTargetAtTime(0, now, 0.035);
    this.sirenGain?.gain.setTargetAtTime(0, now, 0.035);
    this.cityNoiseGain?.gain.setTargetAtTime(0, now, 0.08);
    this.trafficGain?.gain.setTargetAtTime(0, now, 0.08);
    this.radioWasPlayingBeforePause = this.radioPlaying;
    if (this.radioWasPlayingBeforePause) this.stopRadio();
  }

  resumeGameplayAudio() {
    if (this.radioWasPlayingBeforePause) {
      this.radioWasPlayingBeforePause = false;
      this.startRadio();
    }
  }

  updateFootsteps(isWalking, speed = 2.2) {
    if (!isWalking || !this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastFootstepAt < Math.max(0.24, 0.48 - speed * 0.065)) return;
    this.lastFootstepAt = now;
    this.playFootstep();
  }

  playFootstep(position = null, listenerPosition = null, intensity = 1) {
    this.unlock();
    if (!this.ctx) return;
    if (position && listenerPosition) {
      const distance = Math.hypot(position.x - listenerPosition.x, position.z - listenerPosition.z);
      if (distance > 16) return;
      if (this.ctx.currentTime - this.lastFootstepAt < 0.2) return;
      this.lastFootstepAt = this.ctx.currentTime;
    }
    const now = this.ctx.currentTime;
    const buffer = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.055), this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700 + Math.random() * 500;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.045 * intensity;
    source.connect(filter);
    filter.connect(gain);
    if (position && listenerPosition) {
      const panner = this.ctx.createPanner();
      panner.distanceModel = 'inverse';
      panner.refDistance = 2;
      panner.maxDistance = 18;
      panner.rolloffFactor = 1.5;
      this._setAudioPosition(panner, position);
      this._setAudioListenerPosition(listenerPosition);
      gain.connect(panner);
      panner.connect(this.masterGain ?? this.ctx.destination);
      source.onended = () => { filter.disconnect(); gain.disconnect(); panner.disconnect(); };
    } else {
      gain.connect(this.masterGain ?? this.ctx.destination);
      source.onended = () => { filter.disconnect(); gain.disconnect(); };
    }
    source.start(now);
  }

  playImpact(intensity = 1) {
    this.unlock();
    if (!this.ctx || this.ctx.currentTime - this.lastImpactAt < 0.12) return;
    this.lastImpactAt = this.ctx.currentTime;
    const now = this.ctx.currentTime;
    const oscillator = this.ctx.createOscillator();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(105 + Math.random() * 45, now);
    oscillator.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.38, 0.12 + intensity * 0.018), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    oscillator.connect(gain);
    gain.connect(this.masterGain ?? this.ctx.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.2);
  }

  playTireScreech(intensity = 1) {
    this.unlock();
    if (!this.ctx || this.ctx.currentTime - this.lastSkidAt < 0.28) return;
    this.lastSkidAt = this.ctx.currentTime;
    const now = this.ctx.currentTime;
    const buffer = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.12), this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1600 + Math.random() * 700;
    filter.Q.value = 1.2;
    const gain = this.ctx.createGain();
    gain.gain.value = Math.min(0.16, 0.045 + intensity * 0.006);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain ?? this.ctx.destination);
    source.start(now);
  }

  playMelee() {
    this.playImpact(5.5);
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

    const norm = Math.min(1, speed / MAX_VEHICLE_SPEED);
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
   * Plays a weapon-tailored synthesized gunshot using noise burst + low punch.
   * @param {string} [weapon='pistol']
   */
  playGunshot(weapon = 'pistol') {
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const isHeavy = weapon === 'shotgun' || weapon === 'sniper' || weapon === 'rpg';
    const isFast = weapon === 'uzi' || weapon === 'minigun' || weapon === 'mg';
    const isRifle = weapon === 'ak47' || weapon === 'm16';

    // 1. White-noise crack tailored per weapon class
    const duration = isHeavy ? 0.25 : isFast ? 0.085 : isRifle ? 0.13 : 0.16;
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
    filter.frequency.setValueAtTime(
      weapon === 'shotgun' ? 760 : weapon === 'sniper' ? 1850 : isFast ? 1650 : isRifle ? 1250 : 1400,
      now
    );
    filter.Q.value = isHeavy ? 0.6 : 0.85;

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(isHeavy ? 0.44 : isFast ? 0.22 : 0.34, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.masterGain ?? this.ctx.destination);
    noise.start(now);

    // 2. Low-end punch
    const punchOsc = this.ctx.createOscillator();
    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(isHeavy ? 130 : isFast ? 210 : 165, now);
    punchOsc.frequency.exponentialRampToValueAtTime(isHeavy ? 32 : 46, now + (isHeavy ? 0.14 : 0.08));

    const punchGain = this.ctx.createGain();
    punchGain.gain.setValueAtTime(isHeavy ? 0.42 : isFast ? 0.2 : 0.3, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + (isHeavy ? 0.15 : 0.09));

    punchOsc.connect(punchGain);
    punchGain.connect(this.masterGain ?? this.ctx.destination);
    punchOsc.start(now);
    punchOsc.stop(now + (isHeavy ? 0.16 : 0.1));
  }

  getRadioStationName() {
    return this.radioStations[this.radioIndex].name;
  }

  cycleRadio() {
    this.stopRadio();
    this.radioIndex = (this.radioIndex + 1) % this.radioStations.length;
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
    const audio = new Audio(station.url);
    this.radioAudio = audio;
    audio.muted = !this.audioEnabled;
    audio.preload = 'none';
    // Never loop the same short clip endlessly — advance smoothly to the next station track when finished
    audio.loop = false;
    audio.volume = 0.42;

    const savedOffset = this.stationOffsets.get(station.name) || 0;
    audio.addEventListener('loadedmetadata', () => {
      if (this.radioAudio !== audio || !Number.isFinite(audio.duration) || audio.duration <= 2) return;
      if (savedOffset > 0.5 && savedOffset < audio.duration - 2.0) {
        audio.currentTime = savedOffset;
      }
    });

    audio.addEventListener('ended', () => {
      if (this.radioAudio !== audio) return;
      this.stationOffsets.set(station.name, 0);
      // Automatically rotate to the next music station (skipping RADIO OFF)
      const musicCount = this.radioStations.filter((s) => Boolean(s.url)).length;
      if (musicCount > 1) {
        let nextIdx = (this.radioIndex + 1) % this.radioStations.length;
        if (!this.radioStations[nextIdx].url) {
          nextIdx = (nextIdx + 1) % this.radioStations.length;
        }
        this.radioIndex = nextIdx;
        this.onRadioChange?.(this.radioStations[this.radioIndex].name);
      }
      this.startRadio();
    });

    let errorHandled = false;
    let fallbackAttempted = false;
    const reportPlaybackError = (error) => {
      if (this.radioAudio !== audio || errorHandled) return;
      if (!fallbackAttempted && station.fallbackUrl) {
        fallbackAttempted = true;
        audio.pause();
        this.stationOffsets.set(station.name, 0);
        audio.src = station.fallbackUrl;
        audio.load();
        audio.play().then(() => {
          if (this.radioAudio === audio) this.radioPlaying = true;
        }).catch((fallbackError) => reportPlaybackError(fallbackError));
        return;
      }
      errorHandled = true;
      this.radioPlaying = false;
      this.onRadioError?.(station.name);
      if (error) console.warn(`Could not play ${station.name}:`, error);
      else console.warn(`Could not load local audio for ${station.name}.`);
    };
    audio.addEventListener('error', () => {
      reportPlaybackError();
    });
    audio.play().then(() => {
      if (this.radioAudio === audio) this.radioPlaying = true;
    }).catch(reportPlaybackError);
  }

  stopRadio() {
    this.radioPlaying = false;
    if (this.radioAudio) {
      const station = this.radioStations[this.radioIndex];
      if (station && station.url && Number.isFinite(this.radioAudio.currentTime)) {
        this.stationOffsets.set(station.name, this.radioAudio.currentTime);
      }
      this.radioAudio.pause();
      this.radioAudio = null;
    }
  }

  playPedVoice(type, position, listenerPosition, gender = 'male') {
    this.unlock();
    if (!this.ctx || !listenerPosition || this.activePedVoiceSources.size >= 4) return;

    const distance = Math.hypot(
      position.x - listenerPosition.x,
      position.z - listenerPosition.z
    );
    if (distance > 30 || this.ctx.currentTime - this.lastPedVoiceTime < 0.45) return;

    const voiceType = type === 'panic' || type === 'death' ? type : 'chat';
    const voiceGroup = GTA3_VOICE_RANGES[voiceType];
    const ranges = [
      ...(voiceGroup[gender] || voiceGroup.male),
      ...(voiceType === 'chat' ? voiceGroup.any : []),
    ];
    const sampleIndex = this._pickVoiceSample(ranges);
    this.lastPedVoiceTime = this.ctx.currentTime;

    this._getPedVoiceBuffer(sampleIndex)
      .then((buffer) => {
        if (!buffer || !this.ctx || this.activePedVoiceSources.size >= 4) return;

        const source = this.ctx.createBufferSource();
        const panner = this.ctx.createPanner();
        const gain = this.ctx.createGain();
        source.buffer = buffer;
        panner.panningModel = 'HRTF';
        panner.distanceModel = 'inverse';
        panner.refDistance = 2.5;
        panner.maxDistance = 34;
        panner.rolloffFactor = 1.2;
        gain.gain.value = voiceType === 'chat' ? 0.52 : 0.72;
        this._setAudioPosition(panner, position);
        this._setAudioListenerPosition(listenerPosition);
        source.connect(panner);
        panner.connect(gain);
        gain.connect(this.masterGain ?? this.ctx.destination);
        this.activePedVoiceSources.add(source);
        source.onended = () => {
          this.activePedVoiceSources.delete(source);
          source.disconnect();
          panner.disconnect();
          gain.disconnect();
        };
        source.start();
      })
      .catch((error) => {
        if (this.pedVoiceWarningShown) return;
        this.pedVoiceWarningShown = true;
        console.warn('Could not load GTA III pedestrian voice samples:', error);
      });
  }

  _pickVoiceSample(ranges) {
    const total = ranges.reduce((sum, [start, end]) => sum + end - start + 1, 0);
    let selected = Math.floor(Math.random() * total);
    for (const [start, end] of ranges) {
      const count = end - start + 1;
      if (selected < count) return start + selected;
      selected -= count;
    }
    return ranges[0][0];
  }

  async _getPedVoiceBuffer(sampleIndex) {
    if (this.pedVoiceBuffers.has(sampleIndex)) {
      const cached = this.pedVoiceBuffers.get(sampleIndex);
      this.pedVoiceBuffers.delete(sampleIndex);
      this.pedVoiceBuffers.set(sampleIndex, cached);
      return cached;
    }

    const promise = (async () => {
      if (!this.pedVoiceTablePromise) {
        this.pedVoiceTablePromise = fetch('/game/audio/sfx.SDT').then(async (response) => {
          if (!response.ok) {
            throw new Error(`Failed to load GTA III voice table (${response.status})`);
          }
          const table = await response.arrayBuffer();
          if (table.byteLength % 20 !== 0) {
            throw new Error('Invalid GTA III voice table length');
          }
          return table;
        });
      }

      const table = await this.pedVoiceTablePromise;
      const tableView = new DataView(table);
      const recordOffset = sampleIndex * 20;
      if (recordOffset + 20 > table.byteLength) {
        throw new Error(`GTA III voice sample index out of range: ${sampleIndex}`);
      }
      const offset = tableView.getInt32(recordOffset, true);
      const size = tableView.getInt32(recordOffset + 4, true);
      const sampleRate = tableView.getInt32(recordOffset + 8, true);
      if (offset < 0 || size <= 0 || size % 2 !== 0 || sampleRate < 4000) {
        throw new Error(`Invalid GTA III voice sample metadata at index ${sampleIndex}`);
      }

      const response = await fetch('/game/audio/sfx.RAW', {
        headers: { Range: `bytes=${offset}-${offset + size - 1}` },
      });
      if (response.status !== 206) {
        throw new Error(`Voice sample range request returned ${response.status}`);
      }
      const pcm = await response.arrayBuffer();
      if (pcm.byteLength !== size) {
        throw new Error(`Incomplete GTA III voice sample at index ${sampleIndex}`);
      }

      const audioBuffer = this.ctx.createBuffer(1, size / 2, sampleRate);
      const channel = audioBuffer.getChannelData(0);
      const pcmView = new DataView(pcm);
      for (let i = 0; i < channel.length; i++) {
        channel[i] = pcmView.getInt16(i * 2, true) / 32768;
      }
      return audioBuffer;
    })();

    this.pedVoiceBuffers.set(sampleIndex, promise);
    while (this.pedVoiceBuffers.size > 64) {
      const oldest = this.pedVoiceBuffers.keys().next().value;
      if (this.activePedVoiceSources.size === 0) this.pedVoiceBuffers.delete(oldest);
      else break;
    }
    return promise;
  }

  _setAudioPosition(panner, position) {
    if (panner.positionX) {
      panner.positionX.value = position.x;
      panner.positionY.value = position.y || 0;
      panner.positionZ.value = position.z;
      return;
    }
    panner.setPosition(position.x, position.y || 0, position.z);
  }

  _setAudioListenerPosition(position) {
    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.value = position.x;
      listener.positionY.value = position.y;
      listener.positionZ.value = position.z;
      return;
    }
    listener.setPosition(position.x, position.y, position.z);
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
    subGain.connect(this.masterGain ?? this.ctx.destination);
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
    nGain.connect(this.masterGain ?? this.ctx.destination);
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
    gain.connect(this.masterGain ?? this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /**
   * Modulates an authentic GTA-style Police Cruiser Siren (Wail -> Yelp -> Hi-Lo)
   * when Wanted Level >= 1 or police horn is active.
   * @param {boolean} active
   * @param {number} timeSec
   */
  updateSiren(active, timeSec) {
    if (!this.initialized || !this.ctx || !this.sirenGain) return;
    const now = this.ctx.currentTime;
    if (!active) {
      if (this.sirenActive) {
        this.sirenActive = false;
        this.sirenGain.gain.setTargetAtTime(0, now, 0.1);
      }
      return;
    }
    this.sirenActive = true;
    const cycle = timeSec % 8.0;
    let freq = 720;
    if (cycle < 4.0) {
      // WAIL: smooth rising & falling pursuit sweep (620 Hz <-> 1220 Hz)
      const phase = (1 - Math.cos((cycle / 4.0) * Math.PI * 2)) * 0.5;
      freq = 620 + phase * 600;
    } else if (cycle < 6.4) {
      // YELP: rapid urgent pursuit sweep
      const phase = (1 - Math.cos(((cycle - 4.0) / 0.34) * Math.PI * 2)) * 0.5;
      freq = 680 + phase * 580;
    } else {
      // HI-LO: crisp two-tone cruiser cadence
      freq = Math.floor((cycle - 6.4) / 0.27) % 2 === 0 ? 940 : 690;
    }
    this.sirenOsc.frequency.setTargetAtTime(freq, now, 0.02);
    this.sirenOsc2?.frequency.setTargetAtTime(freq * 0.5, now, 0.02);
    this.sirenFilter?.frequency.setTargetAtTime(freq * 1.25, now, 0.03);
    this.sirenGain.gain.setTargetAtTime(0.055, now, 0.08);
  }

  playMissionPassed() {
    this.unlock();
    if (this.miscomAudio) {
      this.miscomAudio.currentTime = 0;
      this.miscomAudio.play().catch(() => {});
    }
  }
}
