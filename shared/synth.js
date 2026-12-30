/**
 * 施坦威音乐会大三角采样与物理阻尼引擎 (shared/synth.js)
 * 音源: Splendid Grand Piano — Steinway Concert Grand (Public Domain by AKAI / SFZ by kinwie)
 * - 4 个真实录制力度层 (PP / MP / MF / FF), 226 个原生 44.1kHz 真立体声 LAME CBR 320kbps MP3 (56.32 MB)
 * - 严格对齐 SFZ 区域映射、起音 offset、声像修正、s/m <= 0.72 单声道兼容宽度约束与 G6–C8 无止音器自然延音
 * - 按曲目优先预加载 + SW 独立持久缓存 (piano-steinway-v6)，缺失力度层自动先用已加载层无缝过渡
 * - 跨曲目/移动端 LRU 解码内存预算管理（iPad/iOS 自动限制 ~180 MiB PCM + pagehide 释放，防止 3GB 内存设备 Safari 闪退）
 * 声学链路 (琴弦/踏板共鸣 + 力度层无缝过渡 + 清晰度调校 + 三级透明防破音母带):
 * - baseGain = 0.78, steinwayGainScale = 0.72
 * - 力度层平滑衔接: 层边界 ±2.2 dB @ 2.4 kHz 连续 highshelf 过渡（避免跨层突跳，且零双音梳状滤波）
 * - 踏板/琴弦共鸣总线: 踩踏板时开启 190 Hz–2.8 kHz 交感琴弦谐波共振 IR，并轻微呼吸短厅混响 (0.045 -> 0.068)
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

function isIOSLikeDevice() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  // iPadOS 13+ Safari 默认伪装为 MacIntel，需要结合触控点数识别（如 iPad Air 3 / iPadOS 16.1）
  return navigator.platform === "MacIntel" && typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 1;
}

class PianoSynth {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.mudCutEq = null;
    this.presenceEq = null;
    this.postGain = null;
    this.reverbNode = null;
    this.reverbGainNode = null;
    this.reverbBaseWet = 0.045;
    this.reverbPedalWet = 0.068;
    this.pedalResonanceSend = null;
    this.pedalResonanceNode = null;
    this.pedalResonanceGain = null;
    this.pedalResonanceTarget = 0.13;
    this.compressor = null;
    this.peakLimiter = null;
    this.safetyShaper = null;
    this.pedalDown = false;
    this.volume = 1.0;
    this.baseGain = 0.78;
    this.isMuted = false;

    this.isIOSDevice = isIOSLikeDevice();
    this.steinwayGainScale = 0.72;
    this.baseUrl = DEFAULT_STEINWAY_BASE_URL;
    this.canUseRemoteAssets =
      typeof window !== "undefined" &&
      typeof fetch === "function" &&
      window.location &&
      (window.location.protocol === "http:" || window.location.protocol === "https:");
    this.manifest =
      (typeof window !== "undefined" && window.STEINWAY_MANIFEST) || null;

    // 施坦威立体声采样缓存（LRU 字节预算控制，保护 iPad Air 3 等 3GB 内存设备）
    this.buffers = new Map();
    this.bufferSizes = new Map();
    this.bufferBytes = 0;
    this.maxBufferBytes = (this.isIOSDevice ? 180 : 420) * 1024 * 1024;
    this.rawBuffers = new Map();
    this.fetchPromises = new Map();
    this.decodePromises = new Map();
    this.protectedFiles = new Set();
    this.isPreloadCapped = false;
    this.prefetchQueue = [];
    this.prefetchInFlight = new Set();
    this.prefetchMaxConcurrent = 4;
    this.prefetchActiveCount = 0;
    this.preloadToken = 0;
    this.preloadProgressCb = null;
    this._lifecycleBound = false;
    this._evictedOnHide = false;

    this.activeVoices = [];
    this.pedalTimers = [];
    this.pedalTimeline = [];
    this.maxVoices = this.isIOSDevice ? 48 : 64;
    this.voiceIdCounter = 1;

    this.bindLifecycleHandlers();
  }

  bindLifecycleHandlers() {
    if (this._lifecycleBound || typeof window === "undefined" || typeof window.addEventListener !== "function") {
      return;
    }
    this._lifecycleBound = true;
    // iPadOS Safari 返回上一页时会将页面保留在 BFCache，释放非活动缓存可避免多曲目 PCM 叠加触发 Jetsam
    window.addEventListener("pagehide", () => {
      this.cancelScheduled();
      this.prefetchQueue = [];
      this.protectedFiles.clear();
      if (this.rawBuffers.size > 0) this.rawBuffers.clear();
      if (this.isIOSDevice && this.buffers.size > 0) {
        const evicted = this.releaseUnusedBuffers(0);
        if (evicted > 0) this._evictedOnHide = true;
      }
    });
    window.addEventListener("pageshow", (event) => {
      if (event && event.persisted && this._evictedOnHide) {
        this._evictedOnHide = false;
        this.preloadForScore(0);
      }
    });
  }

  estimateAudioBufferBytes(audioBuffer) {
    if (!audioBuffer) return 0;
    return audioBuffer.length * Math.max(1, audioBuffer.numberOfChannels || 2) * 4;
  }

  touchBuffer(file) {
    if (!this.buffers.has(file)) return null;
    const buf = this.buffers.get(file);
    this.buffers.delete(file);
    this.buffers.set(file, buf);
    return buf;
  }

  setBufferEntry(file, decoded) {
    if (this.buffers.has(file)) {
      const prevBytes = this.bufferSizes.get(file) || 0;
      this.bufferBytes = Math.max(0, this.bufferBytes - prevBytes);
      this.buffers.delete(file);
    }
    const bytes = this.estimateAudioBufferBytes(decoded);
    this.buffers.set(file, decoded);
    this.bufferSizes.set(file, bytes);
    this.bufferBytes += bytes;
    this.evictBuffersIfNeeded();
  }

  evictBuffersIfNeeded(targetBytes = this.maxBufferBytes) {
    if (this.bufferBytes <= targetBytes) return 0;
    const activeFiles = new Set();
    for (let i = 0; i < this.activeVoices.length; i++) {
      const v = this.activeVoices[i];
      if (v && !v.isDamped && v.sampleFile) activeFiles.add(v.sampleFile);
    }
    const useProtected = targetBytes > 0 && this.protectedFiles.size > 0;
    let evicted = 0;
    for (const file of Array.from(this.buffers.keys())) {
      if (this.bufferBytes <= targetBytes) break;
      if (activeFiles.has(file)) continue;
      if (useProtected && this.protectedFiles.has(file)) continue;
      const sz = this.bufferSizes.get(file) || 0;
      this.buffers.delete(file);
      this.bufferSizes.delete(file);
      this.bufferBytes = Math.max(0, this.bufferBytes - sz);
      evicted++;
    }
    // 极端情况下受保护窗口本身超出预算，再回退到仅保护发声中音符
    if (useProtected && this.bufferBytes > targetBytes) {
      for (const file of Array.from(this.buffers.keys())) {
        if (this.bufferBytes <= targetBytes) break;
        if (activeFiles.has(file)) continue;
        const sz = this.bufferSizes.get(file) || 0;
        this.buffers.delete(file);
        this.bufferSizes.delete(file);
        this.bufferBytes = Math.max(0, this.bufferBytes - sz);
        evicted++;
      }
    }
    return evicted;
  }

  releaseUnusedBuffers(keepBytes = 0) {
    return this.evictBuffersIfNeeded(keepBytes);
  }

  getMemoryStats() {
    return {
      isIOSDevice: this.isIOSDevice,
      cachedFiles: this.buffers.size,
      rawPending: this.rawBuffers.size,
      bufferMB: Number((this.bufferBytes / (1024 * 1024)).toFixed(1)),
      budgetMB: Number((this.maxBufferBytes / (1024 * 1024)).toFixed(1)),
      activeVoices: this.activeVoices.length,
      maxVoices: this.maxVoices
    };
  }

  onPreloadProgress(cb) {
    this.preloadProgressCb = typeof cb === "function" ? cb : null;
  }

  emitProgress(loaded, total, blocked = false, capped = false) {
    if (this.preloadProgressCb) {
      try {
        this.preloadProgressCb({
          loaded,
          total,
          blocked,
          capped,
          done: !blocked && !capped && (total === 0 || loaded >= total)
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
      this.reverbGainNode.gain.setValueAtTime(
        this.pedalDown ? this.reverbPedalWet : this.reverbBaseWet,
        now
      );
    }

    // 踏板/琴弦交感共鸣总线（踩踏板打开全部止音器后激发温暖琴弦泛音群，直入 peakLimiter 防抽吸）
    this.pedalResonanceSend = this.ctx.createGain();
    this.pedalResonanceSend.gain.setValueAtTime(this.pedalDown ? 1.0 : 0.0001, now);
    this.pedalResonanceNode = this.createSympatheticResonator(this.isIOSDevice ? 1.6 : 2.0);
    if (this.pedalResonanceNode && this.pedalResonanceNode.output && this.pedalResonanceNode.output.gain) {
      this.pedalResonanceGain = this.pedalResonanceNode.output;
      this.pedalResonanceGain.gain.setValueAtTime(
        this.pedalDown ? this.pedalResonanceTarget : 0.0001,
        now
      );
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
    if (this.pedalResonanceNode) {
      this.pedalResonanceSend.connect(this.pedalResonanceNode.input);
      this.pedalResonanceNode.output.connect(this.peakLimiter);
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

  findLayerWithIndex(vel127) {
    const m = this.getManifest();
    if (!m || !Array.isArray(m.layers) || m.layers.length === 0) return { layer: null, index: -1, total: 0 };
    for (let i = 0; i < m.layers.length; i++) {
      const layer = m.layers[i];
      if (vel127 >= layer.loVel && vel127 <= layer.hiVel) {
        return { layer, index: i, total: m.layers.length };
      }
    }
    const idx = vel127 < 45 ? 0 : m.layers.length - 1;
    return { layer: m.layers[idx], index: idx, total: m.layers.length };
  }

  findLayer(vel127) {
    return this.findLayerWithIndex(vel127).layer;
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

    // 第一优先级：同音高、已加载的最近力度层
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < m.layers.length; i++) {
      const layer = m.layers[i];
      const layerCenter = (layer.loVel + layer.hiVel) * 0.5;
      const velDist = Math.abs(layerCenter - targetVel127);
      const r = layer.regions.find((x) => clampedMidi >= x.lo && clampedMidi <= x.hi);
      if (r && this.buffers.has(r.file) && velDist < bestDist) {
        bestDist = velDist;
        best = { region: r, buffer: this.touchBuffer(r.file) };
      }
    }
    if (best) return best;

    // 第二优先级：±4 半音内已加载的最近真实钢琴采样（通过 playbackRate 精确移调，避免退化为蜂鸣正弦波）
    let bestPitchDist = Infinity;
    let bestPitchVelDist = Infinity;
    let bestPitch = null;
    for (let i = 0; i < m.layers.length; i++) {
      const layer = m.layers[i];
      const layerCenter = (layer.loVel + layer.hiVel) * 0.5;
      const velDist = Math.abs(layerCenter - targetVel127);
      for (let j = 0; j < layer.regions.length; j++) {
        const r = layer.regions[j];
        if (!this.buffers.has(r.file)) continue;
        const pitchDist = Math.abs(clampedMidi - r.root);
        if (pitchDist > 4) continue;
        if (pitchDist < bestPitchDist || (pitchDist === bestPitchDist && velDist < bestPitchVelDist)) {
          bestPitchDist = pitchDist;
          bestPitchVelDist = velDist;
          bestPitch = { region: r, buffer: this.touchBuffer(r.file), pitchFallback: true };
        }
      }
    }
    return bestPitch;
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
        this.setBufferEntry(file, decoded);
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
    this.isPreloadCapped = false;
    const files = this.collectScoreFiles(priorityMeasureIdx);
    const total = files.length;
    if (total === 0) return;

    const isReady = (f) => (this.ctx ? this.buffers.has(f) : this.buffers.has(f) || this.rawBuffers.has(f));
    let loaded = files.reduce((acc, f) => acc + (isReady(f) ? 1 : 0), 0);
    this.emitProgress(loaded, total, false);
    if (loaded >= total) return;

    const pending = files.filter((f) => !isReady(f));
    const chunkSize = 6;
    const preloadCapBytes = this.maxBufferBytes * 0.9;
    for (let i = 0; i < pending.length; i += chunkSize) {
      if (myToken !== this.preloadToken) return;
      // 达到移动端内存预算上限时提前停止全曲预解码，后续由播放头滑动预取接力，避免把前方采样挤出 LRU
      if (this.ctx && this.bufferBytes >= preloadCapBytes) {
        this.isPreloadCapped = true;
        loaded = files.reduce((acc, f) => acc + (isReady(f) ? 1 : 0), 0);
        this.emitProgress(loaded, total, false, true);
        return;
      }
      const chunk = pending.slice(i, i + chunkSize);
      await Promise.all(chunk.map((f) => this.loadFile(f)));
      if (myToken !== this.preloadToken) return;
      loaded = files.reduce((acc, f) => acc + (isReady(f) ? 1 : 0), 0);
      this.emitProgress(loaded, total, false);
    }
  }

  resolveFilesForItems(items) {
    const files = [];
    const seen = new Set();
    if (!Array.isArray(items) || items.length === 0 || !this.getManifest()) return files;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const midi = typeof item === "number" ? item : item && item.midi;
      if (typeof midi !== "number") continue;
      const vel = typeof item === "object" && typeof item.velocity === "number" ? item.velocity : 80;
      const r = this.findRegion(midi, this.normalizeVelocity127(vel));
      if (r && !seen.has(r.file)) {
        seen.add(r.file);
        files.push(r.file);
      }
    }
    return files;
  }

  setProtectedFiles(files) {
    this.protectedFiles.clear();
    if (!files) return;
    for (const f of files) {
      if (!f) continue;
      this.protectedFiles.add(f);
      if (this.buffers.has(f)) this.touchBuffer(f);
    }
  }

  prefetchFiles(files, protect = true) {
    if (!this.canUseRemoteAssets || !this.ctx || !Array.isArray(files) || files.length === 0) return;
    if (protect) this.setProtectedFiles(files);

    // 新窗口优先：移除队列中已缓存或已不在新窗口内的陈旧任务
    const wantSet = new Set(files);
    this.prefetchQueue = this.prefetchQueue.filter((f) => wantSet.has(f) && !this.buffers.has(f));

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (!this.buffers.has(f) && !this.prefetchInFlight.has(f) && !this.prefetchQueue.includes(f)) {
        this.prefetchQueue.push(f);
      }
    }
    this.pumpPrefetchQueue();
  }

  pumpPrefetchQueue() {
    if (!this.canUseRemoteAssets || !this.ctx) return;
    while (this.prefetchActiveCount < this.prefetchMaxConcurrent && this.prefetchQueue.length > 0) {
      const file = this.prefetchQueue.shift();
      if (!file || this.buffers.has(file) || this.prefetchInFlight.has(file)) continue;
      this.prefetchInFlight.add(file);
      this.prefetchActiveCount++;
      this.loadFile(file).finally(() => {
        this.prefetchInFlight.delete(file);
        this.prefetchActiveCount = Math.max(0, this.prefetchActiveCount - 1);
        this.pumpPrefetchQueue();
      });
    }
  }

  prefetchItems(items, protect = true) {
    const files = this.resolveFilesForItems(items);
    if (files.length > 0) {
      this.prefetchFiles(files, protect);
    } else if (protect) {
      this.protectedFiles.clear();
    }
  }

  async ensureSamplesReady(items) {
    this.ensureContext();
    if (!this.canUseRemoteAssets || !Array.isArray(items) || items.length === 0) return;

    const files = this.resolveFilesForItems(items);
    if (files.length > 0) {
      this.setProtectedFiles(files);
      const missing = files.filter((f) => !this.buffers.has(f));
      if (missing.length > 0) {
        const allLoad = Promise.all(missing.map((f) => this.loadFile(f)));
        const timeout = new Promise((resolve) => setTimeout(resolve, 4000));
        await Promise.race([allLoad, timeout]);
      }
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

  /**
   * 踏板开启时的琴弦/音板交感共鸣器：
   * 用温和衰减的泛音簇 + 柔化低通漫反射模拟全键盘止音器抬起后的琴弦共振，
   * 避开纯白噪的浑浊感，且无需额外加载音频或 88 个滤波器，兼顾 iPad Air 3 性能。
   */
  createSympatheticResonator(duration = 1.8) {
    if (!this.ctx) return null;
    const rate = this.ctx.sampleRate;
    const length = Math.max(1, Math.floor(rate * duration));
    const impulse = this.ctx.createBuffer(2, length, rate);
    const left = impulse.getChannelData(0);
    const right = impulse.getChannelData(1);

    // 稀疏泛音共振簇（围绕钢琴常用八度/五度/三度倍频，赋予真实琴弦共鸣“微光”）
    const partials = [
      { f: 220.0, a: 0.16, d: 1.6 },
      { f: 329.6, a: 0.14, d: 1.9 },
      { f: 440.0, a: 0.16, d: 2.1 },
      { f: 523.3, a: 0.13, d: 2.2 },
      { f: 659.3, a: 0.12, d: 2.5 },
      { f: 784.0, a: 0.10, d: 2.8 },
      { f: 987.8, a: 0.08, d: 3.2 },
      { f: 1174.7, a: 0.07, d: 3.5 },
      { f: 1568.0, a: 0.05, d: 4.1 }
    ];
    const phaseL = partials.map((_, i) => (i * 1.73) % (Math.PI * 2));
    const phaseR = partials.map((_, i) => (i * 2.41 + 1.1) % (Math.PI * 2));

    let l1 = 0, r1 = 0;
    let peak = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const bloom = Math.min(1, t / 0.016);
      const tailEnv = Math.exp(-t * 2.5) * bloom;
      let sL = 0;
      let sR = 0;
      for (let p = 0; p < partials.length; p++) {
        const pt = partials[p];
        const w = 2 * Math.PI * pt.f * t;
        const pe = pt.a * Math.exp(-t * pt.d) * bloom;
        sL += Math.sin(w + phaseL[p]) * pe;
        sR += Math.sin(w * 1.0012 + phaseR[p]) * pe;
      }
      const alpha = Math.max(0.08, 0.28 * Math.exp(-t * 1.1));
      l1 += alpha * ((Math.random() * 2 - 1) - l1);
      r1 += alpha * ((Math.random() * 2 - 1) - r1);
      const outL = sL * 0.42 + l1 * tailEnv * 0.58;
      const outR = sR * 0.42 + r1 * tailEnv * 0.58;
      left[i] = outL;
      right[i] = outR;
      const m = Math.max(Math.abs(outL), Math.abs(outR));
      if (m > peak) peak = m;
    }

    // 归一化避免响度漂移，再以适度增益进入限幅前总线
    const norm = peak > 1e-6 ? 0.35 / peak : 1;
    for (let i = 0; i < length; i++) {
      left[i] *= norm;
      right[i] *= norm;
    }

    const convolver = this.ctx.createConvolver();
    convolver.buffer = impulse;

    const resGain = this.ctx.createGain();
    resGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    convolver.connect(resGain);

    if (this.ctx.createBiquadFilter) {
      const hpf = this.ctx.createBiquadFilter();
      hpf.type = "highpass";
      hpf.frequency.setValueAtTime(190, this.ctx.currentTime);
      hpf.Q.setValueAtTime(0.7, this.ctx.currentTime);

      const lpf = this.ctx.createBiquadFilter();
      lpf.type = "lowpass";
      lpf.frequency.setValueAtTime(2800, this.ctx.currentTime);
      lpf.Q.setValueAtTime(0.65, this.ctx.currentTime);

      hpf.connect(lpf);
      lpf.connect(convolver);
      return { input: hpf, output: resGain };
    }

    return { input: convolver, output: resGain };
  }

  /**
   * 计算力度层边缘连续亮度桥接增益（dB @ 2.4 kHz highshelf）：
   * 真实录制的多层钢琴采样相位不对齐，直接并行交叉淡入淡出会产生双起音和梳状滤波；
   * 改用温和连续的高频架式 EQ 过渡，在 44/45、63/64、96/97 边界消除突兀明暗跳跃。
   */
  computeLayerBridgeShelfDb(vel127) {
    const { layer, index, total } = this.findLayerWithIndex(vel127);
    if (!layer || total <= 1) return 0;
    const span = Math.max(1, layer.hiVel - layer.loVel);
    const pos = Math.max(0, Math.min(1, (vel127 - layer.loVel) / span));
    let db = 0;
    // 上边界渐亮（向更响的下一层靠拢）
    if (index < total - 1 && pos > 0.68) {
      const t = (pos - 0.68) / 0.32;
      db += t * 2.2;
    }
    // 下边界略柔（与更轻的上一层平滑衔接）
    if (index > 0 && pos < 0.32) {
      const t = (0.32 - pos) / 0.32;
      db -= t * 2.2;
    }
    // 极轻奏（vel < 36）略收高频毛刺，保留高音基频不发闷
    if (index === 0 && vel127 < 36) {
      const soft = (36 - vel127) / 26;
      db -= Math.min(1, soft) * 2.6;
    }
    return db;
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
      let sampleBuffer = exactRegion ? this.touchBuffer(exactRegion.file) : null;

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
        if (this.pedalResonanceSend) {
          voiceGain.connect(this.pedalResonanceSend);
        }

        // 力度层边缘连续高频架式过渡（消除跨层明暗跳跃，零额外内存/零相位抵消）
        let voiceFilter = null;
        const shelfDb = this.computeLayerBridgeShelfDb(vel127);
        if (Math.abs(shelfDb) >= 0.25 && this.ctx.createBiquadFilter) {
          voiceFilter = this.ctx.createBiquadFilter();
          voiceFilter.type = "highshelf";
          voiceFilter.frequency.setValueAtTime(2400, startTime);
          voiceFilter.gain.setValueAtTime(shelfDb, startTime);
          voiceFilter.connect(voiceGain);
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
          sampleFile: activeRegion.file,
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
          if (typeof when === "number") {
            voice.managedRelease = true;
          } else {
            this.scheduleKeyRelease(voice, keyHeldUntil);
          }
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
      if (voice.isDamped || voice.selfMasked || voice.undampened || voice.scheduledDamp) return;
      if (this.pedalDown) {
        voice.waitingForPedal = true;
      } else {
        this.dampVoice(voice, this.getReleaseFadeTime(voice.midi, voice.regionRelease));
      }
    }, checkDelay);
  }

  applyPedalParamsAt(isDown, when) {
    if (!this.ctx) return;
    const t = Math.max(this.ctx.currentTime, typeof when === "number" ? when : this.ctx.currentTime);
    if (this.pedalResonanceSend) {
      this.pedalResonanceSend.gain.setTargetAtTime(
        isDown ? 1.0 : 0.0001,
        t,
        isDown ? 0.035 : 0.055
      );
    }
    if (this.pedalResonanceGain) {
      this.pedalResonanceGain.gain.setTargetAtTime(
        isDown ? this.pedalResonanceTarget : 0.0001,
        t,
        isDown ? 0.045 : 0.095
      );
    }
    if (this.reverbGainNode) {
      this.reverbGainNode.gain.setTargetAtTime(
        isDown ? this.reverbPedalWet : this.reverbBaseWet,
        t,
        isDown ? 0.075 : 0.12
      );
    }
  }

  recordPedalEvent(state, time) {
    this.pedalTimeline.push({ time, state });
    this.pedalTimeline.sort((a, b) => a.time - b.time);
  }

  prunePedalTimeline(now) {
    while (this.pedalTimeline.length > 0 && this.pedalTimeline[0].time <= now) {
      const ev = this.pedalTimeline.shift();
      this.pedalDown = ev.state === true || ev.state === "repedal";
    }
  }

  isPedalDownAt(t) {
    let down = this.pedalDown;
    for (let i = 0; i < this.pedalTimeline.length; i++) {
      const ev = this.pedalTimeline[i];
      if (ev.time <= t) {
        down = ev.state === true || ev.state === "repedal";
      } else {
        break;
      }
    }
    return down;
  }

  flushScheduledReleases(upToTime) {
    if (!this.ctx || typeof upToTime !== "number") return;
    const now = this.ctx.currentTime;
    this.prunePedalTimeline(now);
    for (let i = 0; i < this.activeVoices.length; i++) {
      const v = this.activeVoices[i];
      if (!v || v.isDamped || v.selfMasked || v.undampened || v.scheduledDamp || !v.managedRelease) {
        continue;
      }
      if (v.keyHeldUntil <= upToTime) {
        if (!this.isPedalDownAt(v.keyHeldUntil)) {
          this.dampVoiceAt(v, v.keyHeldUntil, this.getReleaseFadeTime(v.midi, v.regionRelease));
        }
      }
    }
  }

  dampVoiceAt(voice, dampTime, fadeTime = null) {
    if (!this.ctx || !voice || voice.isDamped || voice.selfMasked) return;
    const now = this.ctx.currentTime;
    const actualFade =
      typeof fadeTime === "number"
        ? fadeTime
        : this.getReleaseFadeTime(voice.midi, voice.regionRelease);
    const startAt = Math.max(now, dampTime);
    if (voice.scheduledDamp && voice.scheduledDampAt <= startAt + 0.001) return;
    if (voice.releaseTimer) {
      clearTimeout(voice.releaseTimer);
      voice.releaseTimer = null;
    }
    voice.scheduledDamp = true;
    voice.scheduledDampAt = startAt;
    if (startAt <= now + 0.002) {
      this.dampVoice(voice, actualFade);
      return;
    }
    try {
      const g = voice.gainNode.gain;
      const timeConstant = Math.max(0.015, actualFade / 4.2);
      g.setTargetAtTime(0.0001, startAt, timeConstant);
      if (voice.source && voice.source.stop) {
        voice.source.stop(startAt + actualFade + 0.06);
      }
    } catch (e) {}
    const cleanupMs = Math.max(50, (startAt + actualFade + 0.1 - now) * 1000);
    voice.releaseTimer = setTimeout(() => {
      voice.releaseTimer = null;
      voice.isDamped = true;
      try {
        if (voice.source) voice.source.disconnect();
        if (voice.filterNode) voice.filterNode.disconnect();
        if (voice.gainNode) voice.gainNode.disconnect();
      } catch (e) {}
      const idx = this.activeVoices.findIndex((v) => v.id === voice.id);
      if (idx !== -1) this.activeVoices.splice(idx, 1);
    }, cleanupMs);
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
      if (isDown === "repedal") this.rePedal();
      else this.setPedal(isDown);
      return;
    }
    // 使用 Web Audio 原生音频时钟调度踏板共振/混响与抬键阻尼，彻底摆脱后台 setTimeout 节流
    this.prunePedalTimeline(now);
    this.recordPedalEvent(isDown, when);
    if (isDown === "repedal") {
      this.applyPedalParamsAt(false, Math.max(now, when - 0.004));
      this.applyPedalParamsAt(true, when + 0.002);
      const voicesToDamp = this.activeVoices.filter(
        (v) =>
          !v.undampened &&
          !v.selfMasked &&
          !v.isDamped &&
          v.startTime < when &&
          v.keyHeldUntil <= when
      );
      voicesToDamp.forEach((v) =>
        this.dampVoiceAt(v, when, this.getReleaseFadeTime(v.midi, v.regionRelease))
      );
    } else if (isDown === false) {
      this.applyPedalParamsAt(false, when);
      const voicesToDamp = this.activeVoices.filter(
        (v) =>
          !v.undampened &&
          !v.selfMasked &&
          !v.isDamped &&
          v.startTime < when &&
          v.keyHeldUntil <= when
      );
      voicesToDamp.forEach((v) =>
        this.dampVoiceAt(v, when, this.getReleaseFadeTime(v.midi, v.regionRelease))
      );
    } else {
      this.applyPedalParamsAt(true, when);
    }
  }

  cancelScheduled() {
    if (this.pedalTimers.length > 0) {
      this.pedalTimers.forEach((id) => clearTimeout(id));
      this.pedalTimers = [];
    }
    this.pedalTimeline = [];
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      if (this.pedalResonanceSend && this.pedalResonanceSend.gain.cancelScheduledValues) {
        this.pedalResonanceSend.gain.cancelScheduledValues(now);
      }
      if (this.pedalResonanceGain && this.pedalResonanceGain.gain.cancelScheduledValues) {
        this.pedalResonanceGain.gain.cancelScheduledValues(now);
      }
      if (this.reverbGainNode && this.reverbGainNode.gain.cancelScheduledValues) {
        this.reverbGainNode.gain.cancelScheduledValues(now);
      }
    } catch (e) {}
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
    this.pedalDown = !!isDown;
    this.pedalTimeline = [];
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // 踏板联动：踩下开启全键盘琴弦共鸣总线并轻提短厅空气感；抬起平滑落回止音器
    this.applyPedalParamsAt(this.pedalDown, now);

    if (!this.pedalDown) {
      const voicesToDamp = this.activeVoices.filter(
        (v) => !v.undampened && !v.selfMasked && !v.isDamped && now >= v.keyHeldUntil
      );
      voicesToDamp.forEach((v) => this.dampVoice(v, this.getReleaseFadeTime(v.midi, v.regionRelease)));
    }
  }

  playFallbackTone(midi, velScale, duration, keyHeldUntil, voiceId, startTime) {
    // 极简兜底也必须自带自然衰减并在有限时间内停止，避免被延音踏板挂住变成持续蜂鸣音
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const decaySec = Math.min(1.2, Math.max(0.28, duration * 0.9));
    const endTime = startTime + decaySec;
    const voiceGain = this.ctx.createGain();
    voiceGain.gain.setValueAtTime(0.0001, startTime);
    voiceGain.gain.linearRampToValueAtTime(0.28 * velScale, startTime + 0.008);
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, endTime);
    voiceGain.connect(this.masterGain);

    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(voiceGain);
    osc.start(startTime);
    if (osc.stop) osc.stop(endTime + 0.04);

    const voice = {
      id: voiceId,
      midi,
      source: osc,
      filterNode: null,
      gainNode: voiceGain,
      keyHeldUntil: Math.min(keyHeldUntil, endTime),
      startTime,
      isDamped: false,
      selfMasked: false,
      undampened: true,
      regionRelease: null,
      releaseTimer: null
    };
    osc.onended = () => {
      if (voice.releaseTimer) {
        clearTimeout(voice.releaseTimer);
        voice.releaseTimer = null;
      }
      voice.isDamped = true;
      try {
        osc.disconnect();
        voiceGain.disconnect();
      } catch (e) {}
      const idx = this.activeVoices.findIndex((v) => v.id === voice.id);
      if (idx !== -1) this.activeVoices.splice(idx, 1);
    };
    this.activeVoices.push(voice);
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
