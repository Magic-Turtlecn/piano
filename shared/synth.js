/**
 * 施坦威音乐会大三角采样与物理阻尼引擎 (shared/synth.js)
 * 音源: Splendid Grand Piano — Steinway Concert Grand (Public Domain by AKAI / SFZ by kinwie)
 * - 4 个真实录制力度层 (PP / MP / MF / FF), 226 个原生 44.1kHz 真立体声 LAME VBR -q:a 2 MP3 (29.23 MB)
 * - 严格对齐 SFZ 区域映射、起音 offset、声像修正、s/m <= 0.72 单声道兼容宽度约束与 G6–C8 无止音器自然延音
 * - 按曲目优先预加载 + SW 独立持久缓存 (piano-steinway-v2)，缺失力度层自动先用已加载层无缝过渡
 * 声学链路 (清晰度调校 + 三级透明防破音母带):
 * - baseGain = 0.78, steinwayGainScale = 0.72
 * - 清晰度 EQ: -1.0 dB @ 220 Hz (去浑) / +0.8 dB @ 3.4 kHz (击弦颗粒), 高频 0 dB 不抬升底噪
 * - Stage 1 Leveler (-10 dB / knee 12 / ratio 2.6 / 20ms attack / 180ms release)
 * - Makeup postGain = 1.85 -> 清透短厅混响 (1.0s, 350 Hz HPF, wet 0.045, 置于 Leveler 之后)
 * - Stage 2 Peak Limiter (-2.0 dB / knee 3 / ratio 16 / 1ms / 90ms)
 * - Stage 3 4x 过采样 WaveShaper 安全软顶 (|x| <= 0.84 严格线性零失真, 平滑渐近 0.96)
 * - 同键复击自掩蔽 (55ms sample-accurate fade) 消除连音/颤音梳状滤波发糊
 */

function detectSteinwayBaseUrl() {
  try {
    if (typeof document !== "undefined" && document.currentScript && document.currentScript.src) {
      return new URL("assets/steinway/", document.currentScript.src).href;
    }
  } catch (e) {}
  return "../../shared/assets/steinway/";
}

const DEFAULT_STEINWAY_BASE_URL = detectSteinwayBaseUrl();

class PianoSynth {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.mudCutEq = null;
    this.presenceEq = null;
    this.postGain = null;
    this.reverbNode = null;
    this.reverbGainNode = null;
    this.compressor = null;
    this.peakLimiter = null;
    this.safetyShaper = null;
    this.pedalDown = false;
    this.volume = 1.0;
    this.baseGain = 0.78;
    this.isMuted = false;

    this.steinwayGainScale = 0.72;
    this.baseUrl = DEFAULT_STEINWAY_BASE_URL;
    this.canUseRemoteAssets =
      typeof window !== "undefined" &&
      typeof fetch === "function" &&
      window.location &&
      (window.location.protocol === "http:" || window.location.protocol === "https:");
    this.manifest =
      (typeof window !== "undefined" && window.STEINWAY_MANIFEST) || null;

    // 施坦威立体声采样缓存
    this.buffers = new Map();
    this.rawBuffers = new Map();
    this.fetchPromises = new Map();
    this.decodePromises = new Map();
    this.preloadToken = 0;
    this.preloadProgressCb = null;

    this.activeVoices = [];
    this.pedalTimers = [];
    this.maxVoices = 64;
    this.voiceIdCounter = 1;
  }

  onPreloadProgress(cb) {
    this.preloadProgressCb = typeof cb === "function" ? cb : null;
  }

  emitProgress(loaded, total, blocked = false) {
    if (this.preloadProgressCb) {
      try {
        this.preloadProgressCb({
          loaded,
          total,
          blocked,
          done: !blocked && (total === 0 || loaded >= total)
        });
      } catch (e) {}
    }
  }

  init() {
    if (this.ctx) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioContext();
    const now = this.ctx.currentTime;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : this.volume * this.baseGain, now);

    // 施坦威专属清晰度 EQ：去 220 Hz 浑浊 + 微提 3.4 kHz 击弦清晰度，高频保持 0 dB 不抬底噪
    if (this.ctx.createBiquadFilter) {
      this.mudCutEq = this.ctx.createBiquadFilter();
      this.mudCutEq.type = "peaking";
      this.mudCutEq.frequency.setValueAtTime(220, now);
      this.mudCutEq.Q.setValueAtTime(0.9, now);
      this.mudCutEq.gain.setValueAtTime(-1.0, now);

      this.presenceEq = this.ctx.createBiquadFilter();
      this.presenceEq.type = "peaking";
      this.presenceEq.frequency.setValueAtTime(3400, now);
      this.presenceEq.Q.setValueAtTime(0.85, now);
      this.presenceEq.gain.setValueAtTime(0.8, now);
    }

    // Stage 1 — 轻度瞬态友好电平均衡
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.setValueAtTime(-10, now);
    this.compressor.knee.setValueAtTime(12, now);
    this.compressor.ratio.setValueAtTime(2.6, now);
    this.compressor.attack.setValueAtTime(0.020, now);
    this.compressor.release.setValueAtTime(0.18, now);

    // 补偿增益 (Make-up Gain)
    this.postGain = this.ctx.createGain();
    this.postGain.gain.setValueAtTime(1.85, now);

    // Stage 2 — 快速峰值保护限幅器（置于混响与补偿增益之后）
    this.peakLimiter = this.ctx.createDynamicsCompressor();
    this.peakLimiter.threshold.setValueAtTime(-2.0, now);
    this.peakLimiter.knee.setValueAtTime(3, now);
    this.peakLimiter.ratio.setValueAtTime(16.0, now);
    this.peakLimiter.attack.setValueAtTime(0.001, now);
    this.peakLimiter.release.setValueAtTime(0.09, now);

    // Stage 3 — 透明 C1 连续软限幅安全顶：|x|<=0.84 严格线性零失真，渐近上限 0.96 (-0.35 dBFS)
    this.safetyShaper = this.createSafetySoftLimiter(0.84, 0.96);

    // 轻盈清透短厅混响（置于 Leveler 之后，彻底避免尾音抽吸发糊）
    this.reverbNode = this.createConcertHallReverb(1.0, 4.5);
    if (this.reverbNode && this.reverbNode.output && this.reverbNode.output.gain) {
      this.reverbGainNode = this.reverbNode.output;
      this.reverbGainNode.gain.setValueAtTime(0.045, now);
    }

    if (this.mudCutEq && this.presenceEq) {
      this.masterGain.connect(this.mudCutEq);
      this.mudCutEq.connect(this.presenceEq);
      this.presenceEq.connect(this.compressor);
    } else {
      this.masterGain.connect(this.compressor);
    }

    this.compressor.connect(this.postGain);
    this.postGain.connect(this.peakLimiter);
    if (this.reverbNode) {
      this.postGain.connect(this.reverbNode.input);
      this.reverbNode.output.connect(this.peakLimiter);
    }

    if (this.safetyShaper) {
      this.peakLimiter.connect(this.safetyShaper);
      this.safetyShaper.connect(this.ctx.destination);
    } else {
      this.peakLimiter.connect(this.ctx.destination);
    }

    this.preloadForScore(0);
  }

  ensureContext() {
    if (!this.ctx) {
      this.init();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  getManifest() {
    if (!this.manifest && typeof window !== "undefined" && window.STEINWAY_MANIFEST) {
      this.manifest = window.STEINWAY_MANIFEST;
    }
    return this.manifest;
  }

  normalizeVelocity127(velocity) {
    const rawVel = velocity > 1.0 ? velocity : velocity * 127;
    return Math.max(1, Math.min(127, Math.round(rawVel)));
  }

  findLayer(vel127) {
    const m = this.getManifest();
    if (!m || !Array.isArray(m.layers) || m.layers.length === 0) return null;
    for (let i = 0; i < m.layers.length; i++) {
      const layer = m.layers[i];
      if (vel127 >= layer.loVel && vel127 <= layer.hiVel) return layer;
    }
    return vel127 < 68 ? m.layers[0] : m.layers[m.layers.length - 1];
  }

  findRegion(midi, vel127) {
    const layer = this.findLayer(vel127);
    if (!layer || !Array.isArray(layer.regions)) return null;
    const clampedMidi = Math.max(21, Math.min(108, midi));
    for (let i = 0; i < layer.regions.length; i++) {
      const r = layer.regions[i];
      if (clampedMidi >= r.lo && clampedMidi <= r.hi) return r;
    }
    let best = layer.regions[0];
    let bestDiff = Math.abs(clampedMidi - best.root);
    for (let i = 1; i < layer.regions.length; i++) {
      const d = Math.abs(clampedMidi - layer.regions[i].root);
      if (d < bestDiff) {
        best = layer.regions[i];
        bestDiff = d;
      }
    }
    return best;
  }

  findLoadedFallback(midi, targetVel127) {
    const m = this.getManifest();
    if (!m || !Array.isArray(m.layers)) return null;
    const clampedMidi = Math.max(21, Math.min(108, midi));
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < m.layers.length; i++) {
      const layer = m.layers[i];
      const layerCenter = (layer.loVel + layer.hiVel) * 0.5;
      const velDist = Math.abs(layerCenter - targetVel127);
      const r = layer.regions.find((x) => clampedMidi >= x.lo && clampedMidi <= x.hi);
      if (r && this.buffers.has(r.file) && velDist < bestDist) {
        bestDist = velDist;
        best = { region: r, buffer: this.buffers.get(r.file) };
      }
    }
    return best;
  }

  async fetchRaw(file) {
    if (this.buffers.has(file) || this.rawBuffers.has(file)) {
      return this.rawBuffers.get(file) || null;
    }
    if (this.fetchPromises.has(file)) return this.fetchPromises.get(file);

    const url = this.baseUrl + file;
    const p = (async () => {
      try {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const ab = await resp.arrayBuffer();
        if (!this.buffers.has(file)) {
          this.rawBuffers.set(file, ab);
        }
        return ab;
      } catch (e) {
        console.warn(`[PianoSynth] 加载施坦威采样 ${file} 失败:`, e);
        return null;
      } finally {
        this.fetchPromises.delete(file);
      }
    })();

    this.fetchPromises.set(file, p);
    return p;
  }

  async loadFile(file) {
    if (this.buffers.has(file)) return this.buffers.get(file);
    if (!this.canUseRemoteAssets) return null;
    if (!this.ctx) {
      await this.fetchRaw(file);
      return null;
    }
    if (this.decodePromises.has(file)) return this.decodePromises.get(file);

    const p = (async () => {
      try {
        let ab = this.rawBuffers.get(file);
        if (!ab) ab = await this.fetchRaw(file);
        if (!ab) return null;
        const decoded = await this.ctx.decodeAudioData(ab.slice(0));
        this.buffers.set(file, decoded);
        this.rawBuffers.delete(file);
        return decoded;
      } catch (e) {
        console.warn(`[PianoSynth] 解码施坦威采样 ${file} 失败:`, e);
        this.rawBuffers.delete(file);
        return null;
      } finally {
        this.decodePromises.delete(file);
      }
    })();

    this.decodePromises.set(file, p);
    return p;
  }

  collectScoreFiles(priorityMeasureIdx = 0) {
    const ordered = [];
    const seen = new Set();
    const measures = (typeof window !== "undefined" && window.SCORE_DATA && Array.isArray(window.SCORE_DATA.measures))
      ? window.SCORE_DATA.measures
      : [];

    const addMeasure = (m) => {
      if (!m || !Array.isArray(m.notes)) return;
      for (let i = 0; i < m.notes.length; i++) {
        const n = m.notes[i];
        if (typeof n.midi !== "number") continue;
        const vel127 = this.normalizeVelocity127(typeof n.velocity === "number" ? n.velocity : 80);
        const r = this.findRegion(n.midi, vel127);
        if (r && !seen.has(r.file)) {
          seen.add(r.file);
          ordered.push(r.file);
        }
      }
    };

    const start = Math.max(0, Math.min(measures.length, priorityMeasureIdx));
    const headEnd = Math.min(measures.length, start + 8);
    for (let i = start; i < headEnd; i++) addMeasure(measures[i]);
    for (let i = headEnd; i < measures.length; i++) addMeasure(measures[i]);
    for (let i = 0; i < start; i++) addMeasure(measures[i]);

    if (ordered.length === 0) {
      for (const midi of [48, 54, 60, 63, 66, 69, 72, 75, 81]) {
        const r = this.findRegion(midi, 80);
        if (r && !seen.has(r.file)) {
          seen.add(r.file);
          ordered.push(r.file);
        }
      }
    }
    return ordered;
  }

  async preloadForScore(priorityMeasureIdx = 0) {
    if (!this.canUseRemoteAssets) {
      console.warn("[PianoSynth] 当前为 file:// 直开模式，浏览器禁止读取 MP3 采样。请通过在线网址或本地 HTTP 服务打开。");
      this.emitProgress(0, 1, true);
      return;
    }
    if (!this.getManifest()) return;

    const myToken = ++this.preloadToken;
    const files = this.collectScoreFiles(priorityMeasureIdx);
    const total = files.length;
    if (total === 0) return;

    const isReady = (f) => (this.ctx ? this.buffers.has(f) : this.buffers.has(f) || this.rawBuffers.has(f));
    let loaded = files.reduce((acc, f) => acc + (isReady(f) ? 1 : 0), 0);
    this.emitProgress(loaded, total, false);
    if (loaded >= total) return;

    const pending = files.filter((f) => !isReady(f));
    const chunkSize = 6;
    for (let i = 0; i < pending.length; i += chunkSize) {
      if (myToken !== this.preloadToken) return;
      const chunk = pending.slice(i, i + chunkSize);
      await Promise.all(chunk.map((f) => this.loadFile(f)));
      if (myToken !== this.preloadToken) return;
      loaded = files.reduce((acc, f) => acc + (isReady(f) ? 1 : 0), 0);
      this.emitProgress(loaded, total, false);
    }
  }

  async ensureSamplesReady(items) {
    this.ensureContext();
    if (!this.canUseRemoteAssets || !Array.isArray(items) || items.length === 0) return;

    const files = new Set();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const midi = typeof item === "number" ? item : item && item.midi;
      if (typeof midi !== "number") continue;
      const vel = typeof item === "object" && typeof item.velocity === "number" ? item.velocity : 80;
      const r = this.findRegion(midi, this.normalizeVelocity127(vel));
      if (r) files.add(r.file);
    }

    if (files.size > 0) {
      const allLoad = Promise.all(Array.from(files).map((f) => this.loadFile(f)));
      const timeout = new Promise((resolve) => setTimeout(resolve, 4000));
      await Promise.race([allLoad, timeout]);
    }
  }

  createSafetySoftLimiter(knee = 0.84, ceiling = 0.96) {
    if (!this.ctx || typeof this.ctx.createWaveShaper !== "function") return null;
    const shaper = this.ctx.createWaveShaper();
    const size = 4097;
    const curve = new Float32Array(size);
    const span = ceiling - knee;
    for (let i = 0; i < size; i++) {
      const x = (i / (size - 1)) * 2 - 1;
      const ax = Math.abs(x);
      if (ax <= knee) {
        curve[i] = x;
      } else {
        curve[i] = Math.sign(x) * (knee + span * Math.tanh((ax - knee) / span));
      }
    }
    shaper.curve = curve;
    shaper.oversample = "4x";
    return shaper;
  }

  createConcertHallReverb(duration, decayRate) {
    if (!this.ctx) return null;
    const rate = this.ctx.sampleRate;
    const length = Math.max(1, Math.floor(rate * duration));
    const preDelaySamples = Math.floor(rate * 0.014);
    const impulse = this.ctx.createBuffer(2, length, rate);
    const left = impulse.getChannelData(0);
    const right = impulse.getChannelData(1);

    let l1 = 0, r1 = 0;
    for (let i = preDelaySamples; i < length; i++) {
      const t = (i - preDelaySamples) / rate;
      const env = Math.exp(-t * decayRate) * Math.min(1, t / 0.018);
      const alpha = Math.max(0.14, 0.45 * Math.exp(-t * 1.4));
      const wL = Math.random() * 2 - 1;
      const wR = Math.random() * 2 - 1;
      l1 += alpha * (wL - l1);
      r1 += alpha * (wR - r1);
      left[i] = l1 * env;
      right[i] = r1 * env;
    }

    const convolver = this.ctx.createConvolver();
    convolver.buffer = impulse;

    const reverbGain = this.ctx.createGain();
    reverbGain.gain.setValueAtTime(0.045, this.ctx.currentTime);
    convolver.connect(reverbGain);

    if (this.ctx.createBiquadFilter) {
      const hpf = this.ctx.createBiquadFilter();
      hpf.type = "highpass";
      hpf.frequency.setValueAtTime(350, this.ctx.currentTime);
      hpf.Q.setValueAtTime(0.7, this.ctx.currentTime);
      hpf.connect(convolver);
      return { input: hpf, output: reverbGain };
    }

    return { input: convolver, output: reverbGain };
  }

  getReleaseFadeTime(midi, regionRelease = null) {
    if (typeof regionRelease === "number" && regionRelease > 0 && regionRelease < 9.0) {
      return regionRelease;
    }
    if (midi < 48) return 0.30;
    if (midi < 72) return 0.24;
    return 0.18;
  }

  computeVelocityGain(velocity, midi, hand) {
    const rawVel = velocity > 1.0 ? velocity : velocity * 127;
    const clamped = Math.max(10, Math.min(127, rawVel));
    const normVel = clamped / 127;
    let velScale = 0.18 + Math.pow(normVel, 1.35) * 0.82;
    if (hand === "LH" && midi < 62) velScale *= 0.85;
    else if (hand === "RH") velScale *= 1.05;
    return { normVel, velScale: Math.min(1.08, velScale), vel127: Math.round(clamped) };
  }

  /**
   * 同键复击自掩蔽：在同一音高被重新敲击前 55ms 平滑收掉旧余音，消除连音/颤音梳状滤波浑浊
   */
  selfMaskSamePitch(midi, newStartTime) {
    if (!this.ctx) return;
    const fadeSec = 0.055;
    for (let i = 0; i < this.activeVoices.length; i++) {
      const old = this.activeVoices[i];
      if (old.midi !== midi || old.isDamped || old.selfMasked) continue;
      if (old.startTime >= newStartTime - 0.015) continue;
      old.selfMasked = true;
      if (old.releaseTimer) {
        clearTimeout(old.releaseTimer);
        old.releaseTimer = null;
      }
      try {
        old.gainNode.gain.setTargetAtTime(0.0001, newStartTime, fadeSec / 3.5);
        if (old.source && old.source.stop) {
          old.source.stop(newStartTime + fadeSec + 0.04);
        }
      } catch (e) {}
    }
  }

  enforcePolyphonyLimit() {
    while (this.activeVoices.length >= this.maxVoices) {
      const oldest = this.activeVoices[0];
      if (!oldest) break;
      this.dampVoice(oldest, 0.10);
    }
  }

  playNote(midi, velocity = 0.8, duration = 1.0, when = null, hand = null) {
    this.ensureContext();
    if (this.isMuted) return null;

    this.enforcePolyphonyLimit();

    const now = this.ctx.currentTime;
    const startTime = typeof when === "number" && when > now ? when : now;
    const keyHeldUntil = startTime + Math.max(0.06, duration);
    const voiceId = this.voiceIdCounter++;
    const { velScale, vel127 } = this.computeVelocityGain(velocity, midi, hand);

    this.selfMaskSamePitch(midi, startTime);

    if (this.canUseRemoteAssets && this.getManifest()) {
      const exactRegion = this.findRegion(midi, vel127);
      let activeRegion = exactRegion;
      let sampleBuffer = exactRegion ? this.buffers.get(exactRegion.file) : null;

      if (!sampleBuffer) {
        if (exactRegion) this.loadFile(exactRegion.file);
        const fb = this.findLoadedFallback(midi, vel127);
        if (fb) {
          activeRegion = fb.region;
          sampleBuffer = fb.buffer;
        }
      }

      if (sampleBuffer && activeRegion) {
        const playbackRate = Math.pow(2, (midi - activeRegion.root) / 12);
        const voiceGain = this.ctx.createGain();
        voiceGain.gain.setValueAtTime(0.0001, startTime);
        voiceGain.connect(this.masterGain);

        // 极轻奏 (vel < 44) 平滑渐进毛毡低通，消除 vel=40 断崖并保护高音区基频（如 E7）
        let voiceFilter = null;
        if (vel127 < 44 && this.ctx.createBiquadFilter) {
          const t = Math.max(0, vel127) / 44;
          const baseCutoff = 2600 * Math.pow(16000 / 2600, t * t);
          const noteFreq = 440 * Math.pow(2, (midi - 69) / 12);
          const cutoff = Math.min(18000, Math.max(baseCutoff, noteFreq * 2.8));
          if (cutoff < 17500) {
            voiceFilter = this.ctx.createBiquadFilter();
            voiceFilter.type = "lowpass";
            voiceFilter.frequency.setValueAtTime(cutoff, startTime);
            voiceFilter.Q.setValueAtTime(0.5, startTime);
            voiceFilter.connect(voiceGain);
          }
        }

        const source = this.ctx.createBufferSource();
        source.buffer = sampleBuffer;
        source.playbackRate.setValueAtTime(playbackRate, startTime);
        source.connect(voiceFilter || voiceGain);

        const targetGain = velScale * this.steinwayGainScale;
        voiceGain.gain.linearRampToValueAtTime(targetGain, startTime + 0.0012);
        source.start(startTime);

        const undampened = typeof activeRegion.rel === "number" && activeRegion.rel >= 9.0;
        const voice = {
          id: voiceId,
          midi,
          source,
          filterNode: voiceFilter,
          gainNode: voiceGain,
          keyHeldUntil,
          startTime,
          isDamped: false,
          selfMasked: false,
          undampened,
          regionRelease: typeof activeRegion.rel === "number" ? activeRegion.rel : null,
          releaseTimer: null
        };
        source.onended = () => {
          if (voice.releaseTimer) {
            clearTimeout(voice.releaseTimer);
            voice.releaseTimer = null;
          }
          voice.isDamped = true;
          try {
            source.disconnect();
            if (voiceFilter) voiceFilter.disconnect();
            voiceGain.disconnect();
          } catch (e) {}
          const idx = this.activeVoices.findIndex((v) => v.id === voice.id);
          if (idx !== -1) this.activeVoices.splice(idx, 1);
        };
        this.activeVoices.push(voice);
        if (!undampened) {
          this.scheduleKeyRelease(voice, keyHeldUntil);
        }
        return voice;
      }
    }

    // 极简兜底（采样尚未就绪或 file:// 直开时）
    return this.playFallbackTone(midi, velScale * 0.25, duration, keyHeldUntil, voiceId, startTime);
  }

  playClick(isAccent = false, when = null) {
    this.ensureContext();
    if (this.isMuted || this.volume <= 0) return;

    const now = this.ctx.currentTime;
    const startTime = typeof when === "number" && when > now ? when : now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(isAccent ? 1250 : 880, startTime);
    osc.frequency.exponentialRampToValueAtTime(isAccent ? 620 : 480, startTime + 0.032);

    const level = Math.min(0.65, (isAccent ? 0.34 : 0.22) * this.volume);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(level, startTime + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.045);

    osc.connect(gain);
    gain.connect(this.peakLimiter || this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + 0.055);

    const cleanupDelay = Math.max(80, (startTime - now + 0.08) * 1000);
    setTimeout(() => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch (e) {}
    }, cleanupDelay);
  }

  scheduleKeyRelease(voice, releaseTime) {
    const checkDelay = Math.max(0, (releaseTime - this.ctx.currentTime) * 1000);
    voice.releaseTimer = setTimeout(() => {
      voice.releaseTimer = null;
      if (voice.isDamped || voice.selfMasked || voice.undampened) return;
      if (this.pedalDown) {
        voice.waitingForPedal = true;
      } else {
        this.dampVoice(voice, this.getReleaseFadeTime(voice.midi, voice.regionRelease));
      }
    }, checkDelay);
  }

  rePedal() {
    this.setPedal(false);
    this.setPedal(true);
  }

  schedulePedal(isDown, when = null) {
    if (!this.ctx) {
      this.setPedal(isDown);
      return;
    }
    const now = this.ctx.currentTime;
    if (typeof when !== "number" || when <= now + 0.004) {
      this.setPedal(isDown);
      return;
    }
    const delayMs = Math.max(0, (when - now) * 1000);
    const tId = setTimeout(() => {
      this.pedalTimers = this.pedalTimers.filter((id) => id !== tId);
      if (isDown === "repedal") this.rePedal();
      else this.setPedal(isDown);
    }, delayMs);
    this.pedalTimers.push(tId);
  }

  cancelScheduled() {
    if (this.pedalTimers.length > 0) {
      this.pedalTimers.forEach((id) => clearTimeout(id));
      this.pedalTimers = [];
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const toStop = this.activeVoices.filter((v) => v.startTime > now + 0.001);
    toStop.forEach((voice) => {
      if (voice.releaseTimer) {
        clearTimeout(voice.releaseTimer);
        voice.releaseTimer = null;
      }
      voice.isDamped = true;
      try {
        voice.gainNode.gain.cancelScheduledValues(now);
        voice.gainNode.gain.setValueAtTime(0.0001, now);
        if (voice.source && voice.source.stop) voice.source.stop(now + 0.005);
      } catch (e) {}
      try {
        if (voice.source) voice.source.disconnect();
        if (voice.filterNode) voice.filterNode.disconnect();
        if (voice.gainNode) voice.gainNode.disconnect();
      } catch (e) {}
    });
    if (toStop.length > 0) {
      const stopIds = new Set(toStop.map((v) => v.id));
      this.activeVoices = this.activeVoices.filter((v) => !stopIds.has(v.id));
    }
  }

  dampVoice(voice, fadeTime = null) {
    if (!this.ctx || voice.isDamped) return;
    if (voice.releaseTimer) {
      clearTimeout(voice.releaseTimer);
      voice.releaseTimer = null;
    }
    voice.isDamped = true;
    const actualFade = typeof fadeTime === "number" ? fadeTime : this.getReleaseFadeTime(voice.midi, voice.regionRelease);
    const now = this.ctx.currentTime;
    try {
      const g = voice.gainNode.gain;
      if (typeof g.cancelAndHoldAtTime === "function") {
        g.cancelAndHoldAtTime(now);
      } else {
        g.cancelScheduledValues(now);
        g.setValueAtTime(Math.max(0.0001, g.value), now);
      }
      g.exponentialRampToValueAtTime(0.0001, now + actualFade);
      if (voice.source && voice.source.stop) {
        voice.source.stop(now + actualFade + 0.05);
      }
      setTimeout(() => {
        try {
          if (voice.source) voice.source.disconnect();
          if (voice.filterNode) voice.filterNode.disconnect();
          if (voice.gainNode) voice.gainNode.disconnect();
        } catch (e) {}
      }, (actualFade + 0.08) * 1000);
    } catch (e) {}

    const idx = this.activeVoices.findIndex((v) => v.id === voice.id);
    if (idx !== -1) {
      this.activeVoices.splice(idx, 1);
    }
  }

  setPedal(isDown) {
    this.pedalDown = isDown;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (!isDown) {
      const voicesToDamp = this.activeVoices.filter((v) => !v.undampened && !v.selfMasked && now >= v.keyHeldUntil);
      voicesToDamp.forEach((v) => this.dampVoice(v, this.getReleaseFadeTime(v.midi, v.regionRelease)));
    }
  }

  playFallbackTone(midi, velScale, duration, keyHeldUntil, voiceId, startTime) {
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const voiceGain = this.ctx.createGain();
    voiceGain.gain.setValueAtTime(0.0001, startTime);
    voiceGain.gain.linearRampToValueAtTime(0.28 * velScale, startTime + 0.008);
    voiceGain.gain.exponentialRampToValueAtTime(0.06 * velScale, startTime + Math.max(0.18, duration * 0.85));
    voiceGain.connect(this.masterGain);

    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(voiceGain);
    osc.start(startTime);

    const voice = {
      id: voiceId,
      midi,
      source: osc,
      filterNode: null,
      gainNode: voiceGain,
      keyHeldUntil,
      startTime,
      isDamped: false,
      selfMasked: false,
      undampened: false,
      regionRelease: null,
      releaseTimer: null
    };
    this.activeVoices.push(voice);
    this.scheduleKeyRelease(voice, keyHeldUntil);
    return voice;
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1.5, vol));
    if (this.masterGain && this.ctx && !this.isMuted) {
      this.masterGain.gain.setTargetAtTime(this.volume * this.baseGain, this.ctx.currentTime, 0.03);
    }
  }

  setMute(muted) {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume * this.baseGain, this.ctx.currentTime, 0.02);
    }
  }
}

if (typeof window !== "undefined") window.PianoSynth = PianoSynth;
if (typeof global !== "undefined") global.PianoSynth = PianoSynth;
