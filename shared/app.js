/**
 * 交互式钢琴研习所统一核心主控引擎 (shared/app.js)
 * 特性:
 * 1. 数据驱动：自动水合曲目元信息、动态页数、可变拍号/变速与反复小节映射 (boxMeasure/measureMap)
 * 2. Web Audio 前瞻调度器 (Worker 25ms tick / 120ms-450ms lookahead) + rAF 视觉驱动 + 支持后台/最小化持续播放
 * 3. 拍内进度游标与拍点刻度 + 预备拍倒计时提示
 * 4. 循环回卷模式 (无缝/1秒/2秒/1小节预备拍)、渐进提速 (+5%/轮，上限 100%)
 * 5. localStorage 自动记忆曲目进度、声部、音域、速度、音量、循环区间与辅助选项
 * 6. 动态琴键宽度、C4 金点/八度 C 标记与 SW 离线注册
 */

class PianoApp {
  constructor() {
    this.songConfig = (typeof window !== "undefined" && window.SONG_CONFIG) || {};
    this.basePath = this.songConfig.basePath || "";
    this.score = window.SCORE_DATA || {
      title: "未命名曲目",
      composer: "",
      key: "-",
      bpm: 120,
      timeSignature: [4, 4],
      beatsPerMeasure: 4,
      totalMeasures: 0,
      sections: [],
      measures: []
    };
    this.measureBoxes = window.MEASURE_BOXES || {};
    this.hasRealPedals = !!(
      this.score &&
      Array.isArray(this.score.measures) &&
      this.score.measures.some((m) => Array.isArray(m.pedals) && m.pedals.length > 0)
    );

    const SynthClass =
      (typeof window !== "undefined" && window.PianoSynth) ||
      (typeof PianoSynth !== "undefined" ? PianoSynth : global.PianoSynth);
    this.synth = new SynthClass();

    // 播放引擎状态
    this.isPlaying = false;
    this.currentMeasureIdx = 0;
    this.currentBeat = 0.0;
    this.lastTriggeredBeat = -1e-6;
    this.originalBpm = Math.round(this.score.bpm || 120);
    this.tempoBpm = this.originalBpm;
    this.tempoScale = 1.0;
    this.bpmUserOverridden = false;
    this.playbackTimer = null;
    this.lastFrameTime = 0;

    // Web Audio 前瞻调度状态
    this.audioSchedulerId = null;
    this.schedulerWorker = null;
    this.schedulerWorkerUrl = null;
    this.audioStartOffset = 0.04;
    this.lookaheadSec = 0.12;
    this.hiddenLookaheadSec = 0.45;
    this.schedMeasureIdx = 0;
    this.schedMeasureStartTime = 0;
    this.schedCursorBeat = -1e-6;
    this.schedWaitingForLoop = false;
    this.schedWaitingForSongEnd = false;
    this.schedLoopTriggerTime = 0;
    this.visualTimeline = [];
    this.lastDisplayedBpm = null;
    this.lastPrefetchMeasureIdx = -1;
    this.countInTimers = [];
    this.loopWaitEndAudioTime = null;
    this.countInBeatCount = 0;
    this.countInStartAudioTime = 0;
    this.countInSecPerBeat = 0;
    this.countInLastShownIdx = -1;
    this.pendingFinishLoopWait = null;
    this.rampToastTimer = null;
    this.rampToastText = "";
    this.countInBadgeText = "";

    // 练习设置
    this.handsMode = "both";
    this.loopEnabled = false;
    this.loopStartM = 1;
    this.loopEndM = Math.min(8, Math.max(1, this.score.totalMeasures || 1));
    this.loopGapMs =
      typeof this.songConfig.loopGapMs === "number"
        ? this.songConfig.loopGapMs
        : typeof this.score.loopGapMs === "number"
          ? this.score.loopGapMs
          : 1500;
    this.countInMode = this.loopGapMs === 1000 ? "gap_1s" : this.loopGapMs === 2000 ? "gap_2s" : "gap_1s";
    this.loopRampEnabled = false;
    this.volumePercent = 100;
    this.isLoopWaiting = false;
    this.loopWaitTimer = null;
    this.hasCustomLoopRange = false;
    this.loopSelectState = "idle";
    this.pendingLoopStart = null;
    this.hitAreasByMeasure = new Map();

    // 乐谱视窗与游标状态
    this.lastPage = null;
    this.lastSysIdx = null;
    this.activeFocusBox = null;
    this.beatGridEl = null;
    this.beatProgressEl = null;
    this.countInBadgeEl = null;
    this.lastBeatGridCount = 0;
    this.scrollAnimationId = null;

    // 键盘映射与动态聚焦音域
    this.keyElements = new Map();
    this.keyboardRange = "88";
    this.startMidi = 21;
    this.endMidi = 108;
    const focusBounds = this.computeFocusMidiRange();
    this.focusStartMidi = focusBounds.min;
    this.focusEndMidi = focusBounds.max;

    // 本地进度存储 key
    this.storageKey = this.computeStorageKey();
    this.lastPlayedKey = "piano_last_played_v1";
    this.saveDebounceTimer = null;

    this.init();
  }

  setClass(el, cls, active) {
    if (!el || !el.classList) return;
    if (active) el.classList.add(cls);
    else el.classList.remove(cls);
  }

  computeStorageKey() {
    const slug =
      this.songConfig.songId ||
      (this.score && this.score.id) ||
      (typeof window !== "undefined" && window.location && window.location.pathname) ||
      (this.score && this.score.title) ||
      "default";
    return `piano_progress_v1:${slug}`;
  }

  getStorage() {
    try {
      if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
    } catch (e) {}
    return null;
  }

  loadSavedState() {
    const store = this.getStorage();
    if (!store) return;
    try {
      const raw = store.getItem(this.storageKey);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return;

      const totalM = Math.max(1, this.score.totalMeasures || 1);
      if (typeof data.lastMeasure === "number" && data.lastMeasure >= 1 && data.lastMeasure <= totalM) {
        this.currentMeasureIdx = data.lastMeasure - 1;
      }
      if (["both", "rh_only", "lh_only"].includes(data.handsMode)) {
        this.handsMode = data.handsMode;
      }
      if (["88", "61", "focus"].includes(data.keyboardRange)) {
        this.keyboardRange = data.keyboardRange;
        this.applyKeyboardRangeBounds(this.keyboardRange);
      }
      if (typeof data.tempoScale === "number" && data.tempoScale >= 0.3 && data.tempoScale <= 1.8) {
        this.tempoScale = Math.round(data.tempoScale * 100) / 100;
        this.tempoBpm = Math.round(this.originalBpm * this.tempoScale);
        this.bpmUserOverridden = this.tempoBpm !== this.originalBpm;
      }
      if (typeof data.volumePercent === "number" && data.volumePercent >= 0 && data.volumePercent <= 150) {
        this.volumePercent = Math.round(data.volumePercent);
        if (typeof this.synth.setVolume === "function") this.synth.setVolume(this.volumePercent / 100);
      }
      if (typeof data.loopEnabled === "boolean") this.loopEnabled = data.loopEnabled;
      if (typeof data.hasCustomLoopRange === "boolean") this.hasCustomLoopRange = data.hasCustomLoopRange;
      if (
        typeof data.loopStartM === "number" &&
        typeof data.loopEndM === "number" &&
        data.loopStartM >= 1 &&
        data.loopEndM <= totalM &&
        data.loopStartM <= data.loopEndM
      ) {
        this.loopStartM = data.loopStartM;
        this.loopEndM = data.loopEndM;
      }
      if (["none", "gap_1s", "gap_2s", "countin"].includes(data.countInMode)) {
        this.countInMode = data.countInMode;
        this.syncLoopGapFromMode();
      }
      if (typeof data.loopRampEnabled === "boolean") this.loopRampEnabled = data.loopRampEnabled;
    } catch (e) {}
  }

  scheduleSaveState() {
    if (this.saveDebounceTimer) clearTimeout(this.saveDebounceTimer);
    this.saveDebounceTimer = setTimeout(() => {
      this.saveDebounceTimer = null;
      this.saveStateNow();
    }, 250);
  }

  saveStateNow() {
    const store = this.getStorage();
    if (!store) return;
    try {
      const payload = {
        lastMeasure: this.currentMeasureIdx + 1,
        handsMode: this.handsMode,
        keyboardRange: this.keyboardRange,
        tempoScale: this.tempoScale,
        volumePercent: this.volumePercent,
        loopEnabled: this.loopEnabled,
        hasCustomLoopRange: this.hasCustomLoopRange,
        loopStartM: this.loopStartM,
        loopEndM: this.loopEndM,
        countInMode: this.countInMode,
        loopRampEnabled: this.loopRampEnabled,
        updatedAt: Date.now()
      };
      store.setItem(this.storageKey, JSON.stringify(payload));

      // 更新全局「继续上次练习」索引（仅在浏览器有路径时记录）
      const locPath =
        typeof window !== "undefined" && window.location && window.location.pathname
          ? window.location.pathname
          : "";
      if (locPath && this.score && this.score.title) {
        store.setItem(
          this.lastPlayedKey,
          JSON.stringify({
            storageKey: this.storageKey,
            title: this.score.title,
            composer: this.score.composer || "",
            path: locPath,
            measure: this.currentMeasureIdx + 1,
            totalMeasures: this.score.totalMeasures || 0,
            updatedAt: Date.now()
          })
        );
      }
    } catch (e) {}
  }

  syncLoopGapFromMode() {
    if (this.countInMode === "none") this.loopGapMs = 0;
    else if (this.countInMode === "gap_1s") this.loopGapMs = 1000;
    else if (this.countInMode === "gap_2s") this.loopGapMs = 2000;
  }

  applyKeyboardRangeBounds(range) {
    if (range === "88") {
      this.startMidi = 21;
      this.endMidi = 108;
    } else if (range === "61") {
      this.startMidi = 36;
      this.endMidi = 96;
    } else {
      this.startMidi = this.focusStartMidi;
      this.endMidi = this.focusEndMidi;
    }
  }

  computeFocusMidiRange() {
    let minM = 108;
    let maxM = 21;
    let found = false;
    if (this.score && Array.isArray(this.score.measures)) {
      this.score.measures.forEach((m) => {
        if (Array.isArray(m.notes)) {
          m.notes.forEach((n) => {
            if (typeof n.midi === "number") {
              minM = Math.min(minM, n.midi);
              maxM = Math.max(maxM, n.midi);
              found = true;
            }
          });
        }
      });
    }
    if (!found) return { min: 36, max: 96 };
    return {
      min: Math.max(21, minM - 2),
      max: Math.min(108, maxM + 2)
    };
  }

  getMeasureBeats(measureObj) {
    if (measureObj && typeof measureObj.beats === "number" && measureObj.beats > 0) {
      return measureObj.beats;
    }
    if (this.score && typeof this.score.beatsPerMeasure === "number" && this.score.beatsPerMeasure > 0) {
      return this.score.beatsPerMeasure;
    }
    return 4.0;
  }

  getMeasureBoxKey(measureNum) {
    const mObj = this.score && this.score.measures ? this.score.measures[measureNum - 1] : null;
    if (mObj && mObj.boxMeasure != null) return mObj.boxMeasure;
    if (this.score && this.score.measureMap && this.score.measureMap[String(measureNum)] != null) {
      return this.score.measureMap[String(measureNum)];
    }
    return measureNum;
  }

  init() {
    this.loadSavedState();
    this.hydrateSongMetadata();
    this.initAudioUnlock();
    this.initTactileKeyboard();
    this.initScoreDeck();
    this.initUIListeners();
    this.syncControlsFromState();
    this.initSectionDropdown();
    this.initVisibilityGuard();
    this.registerServiceWorker();
    if (typeof this.synth.onPreloadProgress === "function") {
      this.synth.onPreloadProgress(({ loaded, total, done, blocked, capped }) => {
        const badge = document.getElementById("toneLoadStatus");
        if (!badge) return;
        if (blocked) {
          badge.style.display = "inline-block";
          badge.textContent = "请用网页地址打开";
        } else if (done || capped || total === 0) {
          badge.style.display = "none";
          badge.textContent = "";
        } else {
          badge.style.display = "inline-block";
          badge.textContent = `音色 ${Math.round((loaded / total) * 100)}%`;
        }
      });
    }
    if (typeof this.synth.preloadForScore === "function") {
      this.synth.preloadForScore(this.currentMeasureIdx);
    }
    const initialM = this.currentMeasureIdx + 1;
    this.updateMeasureHUD(initialM);
    this.updateFocusBox(initialM);
    this.updateBeatCursor(0.0, this.getMeasureBeats(this.score.measures[this.currentMeasureIdx]));
    this.updateActiveKeyVisuals(0.0);
    this.updateLoopUI();
  }

  syncControlsFromState() {
    const handsBtns = document.querySelectorAll("#handsSegmentedControl button");
    handsBtns.forEach((b) => this.setClass(b, "active", b.dataset.hand === this.handsMode));

    const rangeBtns = document.querySelectorAll("#keyboardRangeControl button");
    rangeBtns.forEach((b) => this.setClass(b, "active", b.dataset.range === this.keyboardRange));

    const bpmSlider = document.getElementById("bpmSlider");
    const resetBpmBtn = document.getElementById("resetBpmBtn");
    if (bpmSlider) bpmSlider.value = String(this.tempoBpm);
    if (resetBpmBtn) {
      resetBpmBtn.style.display = this.tempoBpm === this.originalBpm ? "none" : "inline-block";
    }

    const volSlider = document.getElementById("volSlider");
    const volDisplay = document.getElementById("volDisplay");
    if (volSlider) volSlider.value = String(this.volumePercent);
    if (volDisplay) volDisplay.textContent = `${this.volumePercent}%`;

    const loopCheck = document.getElementById("loopCheck");
    if (loopCheck) loopCheck.checked = this.loopEnabled;

    const countInSelect = document.getElementById("countInSelect");
    if (countInSelect) countInSelect.value = this.countInMode;

    const rampBtn = document.getElementById("loopRampBtn");
    if (rampBtn) {
      this.setClass(rampBtn, "active", this.loopRampEnabled);
      rampBtn.setAttribute("aria-pressed", this.loopRampEnabled ? "true" : "false");
    }
  }

  initVisibilityGuard() {
    if (typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    document.addEventListener("visibilitychange", () => {
      if (!this.isPlaying) return;
      if (document.hidden) {
        // 最小化、切标签或窗口被遮挡时继续播放，并立即补足更大的前瞻缓冲
        if (this.canUseAudioClock()) {
          if (this.isLoopWaiting) this.onLoopWaitTick();
          else this.scheduleTick();
        }
      } else {
        // 回到前台时恢复可能被系统挂起的音频上下文并立即同步乐谱与游标
        if (this.synth && this.synth.ctx && this.synth.ctx.state === "suspended") {
          this.synth.ctx.resume();
        }
        if (this.canUseAudioClock()) {
          if (this.isLoopWaiting) this.onLoopWaitTick();
          else this.scheduleTick();
          this.startVisualLoop();
        }
      }
    });
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("beforeunload", () => this.destroySchedulerWorker());
    }
  }

  getEffectiveLookaheadSec() {
    const isHidden = typeof document !== "undefined" && !!document.hidden;
    return isHidden ? Math.max(this.lookaheadSec, this.hiddenLookaheadSec) : this.lookaheadSec;
  }

  createSchedulerWorker() {
    if (
      typeof Worker !== "function" ||
      typeof Blob !== "function" ||
      typeof URL === "undefined" ||
      typeof URL.createObjectURL !== "function"
    ) {
      return null;
    }
    try {
      const code = `
        let timerId = null;
        self.onmessage = function(e) {
          const msg = e.data || {};
          if (msg.cmd === "start") {
            if (timerId !== null) clearInterval(timerId);
            const interval = typeof msg.interval === "number" ? msg.interval : 25;
            timerId = setInterval(() => self.postMessage("tick"), interval);
          } else if (msg.cmd === "stop") {
            if (timerId !== null) {
              clearInterval(timerId);
              timerId = null;
            }
          }
        };
      `;
      const blob = new Blob([code], { type: "application/javascript" });
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      this.schedulerWorkerUrl = url;
      worker.onmessage = () => this.onSchedulerTimerTick();
      worker.onerror = () => {
        this.destroySchedulerWorker();
        if (this.isPlaying && this.canUseAudioClock() && !this.audioSchedulerId) {
          this.audioSchedulerId = setInterval(() => this.onSchedulerTimerTick(), 25);
        }
      };
      return worker;
    } catch (e) {
      return null;
    }
  }

  destroySchedulerWorker() {
    if (this.schedulerWorker) {
      try {
        this.schedulerWorker.terminate();
      } catch (e) {}
      this.schedulerWorker = null;
    }
    if (this.schedulerWorkerUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      try {
        URL.revokeObjectURL(this.schedulerWorkerUrl);
      } catch (e) {}
      this.schedulerWorkerUrl = null;
    }
  }

  ensureSchedulerTimer() {
    if (!this.schedulerWorker) {
      this.schedulerWorker = this.createSchedulerWorker();
    }
    if (this.schedulerWorker) {
      if (this.audioSchedulerId) {
        clearInterval(this.audioSchedulerId);
        this.audioSchedulerId = null;
      }
      this.schedulerWorker.postMessage({ cmd: "start", interval: 25 });
      return;
    }
    if (!this.audioSchedulerId) {
      this.audioSchedulerId = setInterval(() => this.onSchedulerTimerTick(), 25);
    }
  }

  stopSchedulerTimer() {
    if (this.schedulerWorker) {
      try {
        this.schedulerWorker.postMessage({ cmd: "stop" });
      } catch (e) {}
    }
    if (this.audioSchedulerId) {
      clearInterval(this.audioSchedulerId);
      this.audioSchedulerId = null;
    }
  }

  onSchedulerTimerTick() {
    if (!this.isPlaying || !this.canUseAudioClock()) return;
    if (this.isLoopWaiting) {
      this.onLoopWaitTick();
      return;
    }
    this.scheduleTick();
  }

  startVisualLoop() {
    if (this.playbackTimer) {
      cancelAnimationFrame(this.playbackTimer);
      this.playbackTimer = null;
    }
    if (!this.isPlaying || !this.canUseAudioClock()) return;
    this.playbackTimer = requestAnimationFrame(() => this.renderAudioClockFrame());
  }

  registerServiceWorker() {
    if (
      typeof window === "undefined" ||
      typeof navigator === "undefined" ||
      !("serviceWorker" in navigator)
    ) {
      return;
    }
    if (window.location.protocol !== "https:" && window.location.protocol !== "http:") {
      return;
    }
    const swPath = this.songConfig.swPath || "../../sw.js";
    const swScope = this.songConfig.swScope || "../../";
    navigator.serviceWorker.register(swPath, { scope: swScope }).catch(() => {});
  }

  hydrateSongMetadata() {
    const title = this.score.title || "未命名曲目";
    const composer = this.score.composer || "";
    const ts = Array.isArray(this.score.timeSignature)
      ? `${this.score.timeSignature[0]}/${this.score.timeSignature[1]}`
      : "4/4";

    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setText("songTitle", `《${title}》`);
    const compEl = document.getElementById("songComposer");
    if (compEl) {
      compEl.textContent = composer;
      compEl.style.display = composer ? "inline-flex" : "none";
    }
    setText("metaKey", this.score.key || "-");
    setText("metaTimeSig", ts);
    setText("metaBpm", `♩=${this.originalBpm}`);

    if (typeof document !== "undefined" && document.title) {
      document.title = composer
        ? `《${title}》- ${composer} · 交互式钢琴研习所`
        : `《${title}》· 交互式钢琴研习所`;
    }

    const bpmSlider = document.getElementById("bpmSlider");
    if (bpmSlider) {
      const minBpm = Math.min(40, Math.max(20, Math.floor(this.originalBpm * 0.4)));
      const maxBpm = Math.max(180, Math.ceil(this.originalBpm * 1.6));
      bpmSlider.min = String(minBpm);
      bpmSlider.max = String(maxBpm);
      bpmSlider.value = String(this.tempoBpm);
    }
    const resetBpmBtn = document.getElementById("resetBpmBtn");
    if (resetBpmBtn) resetBpmBtn.title = `恢复原速 ♩=${this.originalBpm}`;
  }

  initAudioUnlock() {
    const unlockHandler = () => {
      this.synth.ensureContext();
      if (this.synth.ctx && this.synth.ctx.state === "suspended") {
        this.synth.ctx.resume();
      }
      try {
        const buffer = this.synth.ctx.createBuffer(1, 1, 22050);
        const source = this.synth.ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(this.synth.ctx.destination);
        source.start(0);
      } catch (e) {}
    };

    document.addEventListener("touchstart", unlockHandler, { once: true, passive: true });
    document.addEventListener("mousedown", unlockHandler, { once: true });
  }

  initTactileKeyboard() {
    const frame = document.getElementById("pianoKeysFrame");
    if (!frame) return;
    frame.innerHTML = "";
    this.keyElements.clear();

    const PITCH_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
    const WHITE_SOLFEGE = { 0: "Do", 2: "Re", 4: "Mi", 5: "Fa", 7: "Sol", 9: "La", 11: "Si" };
    const BLACK_SOLFEGE = { 1: "♯Do", 3: "♭Mi", 6: "♯Fa", 8: "♯Sol", 10: "♭Si" };

    const whiteKeys = [];
    const blackKeys = [];
    let whiteCounter = 0;

    for (let m = this.startMidi; m <= this.endMidi; m++) {
      const isBlack = [1, 3, 6, 8, 10].includes(m % 12);
      const octave = Math.floor(m / 12) - 1;
      const pitchName = `${PITCH_NAMES[m % 12]}${octave}`;

      if (!isBlack) {
        whiteKeys.push({
          midi: m,
          pitchName,
          solfege: WHITE_SOLFEGE[m % 12],
          whiteIdx: whiteCounter
        });
        whiteCounter++;
      } else {
        blackKeys.push({
          midi: m,
          pitchName,
          solfege: BLACK_SOLFEGE[m % 12],
          splitIdx: whiteCounter
        });
      }
    }

    // 根据白键数量动态计算最小宽度，使 61键 / 曲目聚焦 可真正放宽键宽铺满屏幕
    frame.style.minWidth = `${whiteKeys.length * 24}px`;

    whiteKeys.forEach((info) => {
      const whiteEl = document.createElement("div");
      whiteEl.className = "piano-key-white";
      whiteEl.dataset.midi = info.midi;
      if (info.midi === 60) {
        whiteEl.classList.add("middle-c");
        const marker = document.createElement("div");
        marker.className = "middle-c-marker";
        marker.title = "中央 C (C4 / Middle C)";
        whiteEl.appendChild(marker);
      } else if (info.midi % 12 === 0) {
        const marker = document.createElement("div");
        marker.className = "octave-c-marker";
        marker.title = info.pitchName;
        whiteEl.appendChild(marker);
      }

      const labelWrap = document.createElement("div");
      labelWrap.className = "white-key-label";

      const solfegeEl = document.createElement("span");
      solfegeEl.className = "solfege-name";
      solfegeEl.textContent = info.solfege;

      const pitchEl = document.createElement("span");
      pitchEl.className = "pitch-name";
      pitchEl.textContent = info.pitchName;

      labelWrap.appendChild(solfegeEl);
      labelWrap.appendChild(pitchEl);
      whiteEl.appendChild(labelWrap);

      whiteEl.addEventListener("mousedown", (e) => {
        e.preventDefault();
        this.onUserTriggerKey(info.midi);
      });
      whiteEl.addEventListener("touchstart", (e) => {
        e.preventDefault();
        this.onUserTriggerKey(info.midi);
      }, { passive: false });

      frame.appendChild(whiteEl);
      this.keyElements.set(info.midi, whiteEl);
    });

    blackKeys.forEach((info) => {
      const blackEl = document.createElement("div");
      blackEl.className = "piano-key-black";
      blackEl.dataset.midi = info.midi;
      blackEl.dataset.splitIdx = info.splitIdx;

      const labelWrap = document.createElement("div");
      labelWrap.className = "black-key-label";

      const solfegeEl = document.createElement("span");
      solfegeEl.className = "solfege-name";
      solfegeEl.textContent = info.solfege;

      const pitchEl = document.createElement("span");
      pitchEl.className = "pitch-name";
      pitchEl.textContent = info.pitchName;

      labelWrap.appendChild(solfegeEl);
      labelWrap.appendChild(pitchEl);
      blackEl.appendChild(labelWrap);

      blackEl.addEventListener("mousedown", (e) => {
        e.preventDefault();
        this.onUserTriggerKey(info.midi);
      });
      blackEl.addEventListener("touchstart", (e) => {
        e.preventDefault();
        this.onUserTriggerKey(info.midi);
      }, { passive: false });

      frame.appendChild(blackEl);
      this.keyElements.set(info.midi, blackEl);
    });

    requestAnimationFrame(() => {
      this.layoutBlackKeys();
      this.centerActiveKeyboardRange();
    });
  }

  layoutBlackKeys() {
    const frame = document.getElementById("pianoKeysFrame");
    if (!frame) return;

    const whiteEls = frame.querySelectorAll ? frame.querySelectorAll(".piano-key-white") : [];
    const blackEls = frame.querySelectorAll ? frame.querySelectorAll(".piano-key-black") : [];
    if (whiteEls.length === 0) return;

    const avgWhiteWidth = whiteEls[0].offsetWidth || 25;
    const blackWidth = Math.max(16, Math.min(22, Math.round(avgWhiteWidth * 0.62)));

    blackEls.forEach((blackEl) => {
      blackEl.style.width = `${blackWidth}px`;
      const splitIdx = parseInt(blackEl.dataset.splitIdx, 10);
      if (splitIdx < whiteEls.length) {
        const targetWhite = whiteEls[splitIdx];
        blackEl.style.left = `${targetWhite.offsetLeft - blackWidth / 2}px`;
      }
    });
  }

  centerActiveKeyboardRange() {
    const container = document.getElementById("keyboardSection");
    if (!container) return;

    const middleCEl = this.keyElements.get(60);
    if (middleCEl && container.scrollWidth > container.clientWidth) {
      const targetScroll = middleCEl.offsetLeft - container.clientWidth / 2 + middleCEl.offsetWidth / 2;
      container.scrollTo({ left: Math.max(0, targetScroll), behavior: "smooth" });
    }
  }

  initScoreDeck() {
    const deck = document.getElementById("scoreDeck");
    if (!deck) return;
    deck.innerHTML = "";
    this.hitAreasByMeasure.clear();

    const focusBox = document.createElement("div");
    focusBox.className = "measure-focus-box";
    focusBox.id = "measureFocusBox";
    focusBox.style.display = "none";

    // 拍点刻度与拍内进度游标
    const beatGrid = document.createElement("div");
    beatGrid.className = "measure-beat-grid";
    focusBox.appendChild(beatGrid);
    this.beatGridEl = beatGrid;

    const beatProgress = document.createElement("div");
    beatProgress.className = "measure-beat-progress";
    focusBox.appendChild(beatProgress);
    this.beatProgressEl = beatProgress;

    const countInBadge = document.createElement("div");
    countInBadge.className = "measure-countin-badge";
    countInBadge.style.display = "none";
    focusBox.appendChild(countInBadge);
    this.countInBadgeEl = countInBadge;

    deck.appendChild(focusBox);
    this.activeFocusBox = focusBox;

    // 动态推断页数
    const pageSet = new Set();
    Object.values(this.measureBoxes).forEach((box) => {
      if (box && typeof box.page === "number") pageSet.add(box.page);
    });
    const maxPage = this.score.pages || (pageSet.size > 0 ? Math.max(...pageSet) : 1);
    const pageNumbers = Array.from({ length: maxPage }, (_, i) => i + 1);

    const boxToMidiMeasure = new Map();
    if (this.score && Array.isArray(this.score.measures)) {
      this.score.measures.forEach((m) => {
        const bKey = this.getMeasureBoxKey(m.measureNum);
        if (!boxToMidiMeasure.has(bKey)) boxToMidiMeasure.set(bKey, m.measureNum);
      });
    }

    pageNumbers.forEach((pageNum) => {
      const pageWrap = document.createElement("div");
      pageWrap.className = "score-page-wrapper";
      pageWrap.id = `scorePageWrap_${pageNum}`;
      pageWrap.dataset.page = pageNum;

      const img = document.createElement("img");
      img.className = "score-page-img";
      img.src = `${this.basePath}assets/page_${pageNum}.png?v=1`;
      img.alt = `乐谱第 ${pageNum} 页`;
      if (pageNum > 2) img.loading = "lazy";
      pageWrap.appendChild(img);

      const clickLayer = document.createElement("div");
      clickLayer.className = "measure-click-layer";

      Object.entries(this.measureBoxes).forEach(([boxKeyStr, box]) => {
        if (box.page === pageNum) {
          const boxKey = parseInt(boxKeyStr, 10);
          const targetMeasure = boxToMidiMeasure.get(boxKey) || boxKey;
          const hitArea = document.createElement("div");
          hitArea.className = "measure-hit-area";
          hitArea.dataset.measure = String(targetMeasure);
          hitArea.title = `点击直达第 ${targetMeasure} 小节`;

          hitArea.style.left = `${(box.x / 1241) * 100}%`;
          hitArea.style.top = `${(box.y / 1754) * 100}%`;
          hitArea.style.width = `${(box.w / 1241) * 100}%`;
          hitArea.style.height = `${(box.h / 1754) * 100}%`;

          hitArea.addEventListener("click", () => {
            this.onMeasureClick(targetMeasure);
          });
          clickLayer.appendChild(hitArea);
          this.hitAreasByMeasure.set(targetMeasure, hitArea);
        }
      });

      pageWrap.appendChild(clickLayer);
      deck.appendChild(pageWrap);
    });

    window.addEventListener("resize", () => {
      this.layoutBlackKeys();
      this.updateFocusBox(this.currentMeasureIdx + 1);
    });
  }

  updateFocusBox(measureNum) {
    if (!this.activeFocusBox || !this.measureBoxes) return;
    const boxKey = this.getMeasureBoxKey(measureNum);
    const box = this.measureBoxes[String(boxKey)];
    if (!box) {
      this.activeFocusBox.style.display = "none";
      return;
    }

    const pageWrap = document.getElementById(`scorePageWrap_${box.page}`);
    const container = document.getElementById("scoreViewportContainer");
    if (!pageWrap || !container) return;

    const scale = pageWrap.clientWidth / 1241;
    const boxX = pageWrap.offsetLeft + box.x * scale;
    const boxY = pageWrap.offsetTop + box.y * scale;

    this.activeFocusBox.style.display = "block";
    this.activeFocusBox.style.left = `${boxX}px`;
    this.activeFocusBox.style.top = `${boxY}px`;
    this.activeFocusBox.style.width = `${box.w * scale}px`;
    this.activeFocusBox.style.height = `${box.h * scale}px`;

    // 根据小节拍数更新刻度线（支持 4/4、6/4 等变拍）
    const curMeasure = this.score.measures ? this.score.measures[measureNum - 1] : null;
    const beatCount = Math.max(1, Math.round(this.getMeasureBeats(curMeasure)));
    if (this.beatGridEl && this.lastBeatGridCount !== beatCount) {
      this.beatGridEl.innerHTML = "";
      for (let i = 0; i < beatCount; i++) {
        const cell = document.createElement("div");
        cell.className = "measure-beat-cell";
        this.beatGridEl.appendChild(cell);
      }
      this.lastBeatGridCount = beatCount;
    }

    const isNewPage = this.lastPage !== null && this.lastPage !== box.page;
    const isNewSys = this.lastSysIdx !== null && (this.lastSysIdx !== box.sys || isNewPage);
    const targetScrollTop = Math.max(0, boxY - 24);

    if (isNewPage) {
      this.activeFocusBox.style.transition = "none";
      container.scrollTop = targetScrollTop;
      setTimeout(() => {
        if (this.activeFocusBox) {
          this.activeFocusBox.style.transition = "all 0.16s ease-out";
        }
      }, 30);
    } else if (isNewSys) {
      this.smoothScrollTo(container, targetScrollTop, 160);
    }

    this.lastPage = box.page;
    this.lastSysIdx = box.sys;
  }

  updateBeatCursor(beat, totalBeats) {
    if (!this.beatProgressEl) return;
    const denom = Math.max(0.001, totalBeats || 4.0);
    const pct = Math.max(0, Math.min(100, (beat / denom) * 100));
    this.beatProgressEl.style.width = `${pct.toFixed(2)}%`;
  }

  setCountInBadge(text) {
    this.countInBadgeText = text || "";
    if (!this.countInBadgeEl) return;
    if (this.countInBadgeText) {
      this.countInBadgeEl.textContent = this.countInBadgeText;
      this.countInBadgeEl.style.display = "block";
    } else {
      this.countInBadgeEl.style.display = "none";
    }
  }

  showRampToast(text) {
    this.rampToastText = text;
    if (this.rampToastTimer) clearTimeout(this.rampToastTimer);
    this.updateLoopUI();
    this.rampToastTimer = setTimeout(() => {
      this.rampToastTimer = null;
      this.rampToastText = "";
      this.updateLoopUI();
    }, 2200);
  }

  smoothScrollTo(element, target, duration = 160) {
    if (this.scrollAnimationId) cancelAnimationFrame(this.scrollAnimationId);
    const start = element.scrollTop;
    const change = target - start;
    if (Math.abs(change) < 4) {
      element.scrollTop = target;
      return;
    }
    const startTime = performance.now();

    const animateScroll = (currentTime) => {
      const progress = Math.min(1.0, (currentTime - startTime) / duration);
      const ease = 1 - Math.pow(1 - progress, 3);
      element.scrollTop = start + change * ease;
      if (progress < 1.0) {
        this.scrollAnimationId = requestAnimationFrame(animateScroll);
      } else {
        element.scrollTop = target;
        this.scrollAnimationId = null;
      }
    };
    this.scrollAnimationId = requestAnimationFrame(animateScroll);
  }

  togglePlay() {
    if (this.isPlaying && !this.isLoopWaiting) {
      this.pause();
    } else {
      this.play();
    }
  }

  collectUpcomingMidis(startMeasureIdx, count = 4, wrapLoop = false) {
    const items = [];
    if (!this.score || !Array.isArray(this.score.measures) || this.score.measures.length === 0) return items;
    const total = this.score.measures.length;
    const loopStartIdx = Math.max(0, Math.min(total - 1, (this.loopStartM || 1) - 1));
    const loopEndIdx = Math.max(loopStartIdx, Math.min(total - 1, (this.loopEndM || total) - 1));
    const span = wrapLoop && this.loopEnabled ? Math.max(1, loopEndIdx - loopStartIdx + 1) : total;
    const steps = Math.min(count, span);
    let idx = Math.max(0, Math.min(total - 1, startMeasureIdx));
    for (let s = 0; s < steps; s++) {
      const m = this.score.measures[idx];
      if (m && Array.isArray(m.notes)) {
        m.notes.forEach((n) => {
          if (typeof n.midi === "number") {
            items.push({ midi: n.midi, velocity: typeof n.velocity === "number" ? n.velocity : 80 });
          }
        });
      }
      if (wrapLoop && this.loopEnabled && idx >= loopEndIdx) {
        idx = loopStartIdx;
      } else {
        idx++;
        if (idx >= total) break;
      }
    }
    return items;
  }

  prefetchWindow(startMeasureIdx, count = 12, force = false) {
    if (!this.synth || typeof this.synth.prefetchItems !== "function") return;
    if (!force && this.lastPrefetchMeasureIdx === startMeasureIdx) return;
    this.lastPrefetchMeasureIdx = startMeasureIdx;
    const items = this.collectUpcomingMidis(startMeasureIdx, count, true);
    this.synth.prefetchItems(items, true);
  }

  canUseAudioClock() {
    return !!(
      this.synth &&
      this.synth.ctx &&
      typeof this.synth.ctx.currentTime === "number" &&
      !this.songConfig.disableAudioClock
    );
  }

  async play() {
    this.clearLoopWait();
    this.stopAudioScheduler();
    this.synth.ensureContext();
    this.isPlaying = true;
    const playBtn = document.getElementById("playBtn");
    if (playBtn) playBtn.textContent = "⏸";

    const upcomingMidis = this.collectUpcomingMidis(this.currentMeasureIdx, 4, true);
    if (typeof this.synth.ensureSamplesReady === "function") {
      await this.synth.ensureSamplesReady(upcomingMidis);
    }
    if (!this.isPlaying) return;
    this.prefetchWindow(this.currentMeasureIdx, 12, true);

    if (this.canUseAudioClock()) {
      this.startAudioScheduler();
      this.startVisualLoop();
    } else {
      this.lastFrameTime = performance.now();
      this.runPlaybackLoop();
    }
  }

  pause() {
    this.isPlaying = false;
    this.clearLoopWait();
    this.stopAudioScheduler();
    if (typeof this.synth.cancelScheduled === "function") {
      this.synth.cancelScheduled();
    }
    const playBtn = document.getElementById("playBtn");
    if (playBtn) playBtn.textContent = "▶";

    if (this.playbackTimer) {
      cancelAnimationFrame(this.playbackTimer);
      this.playbackTimer = null;
    }
    this.synth.setPedal(false);
    this.lastPrefetchMeasureIdx = -1;
    this.setCountInBadge("");
    this.updateActiveKeyVisuals(this.currentBeat);
    this.saveStateNow();
  }

  stopAudioScheduler() {
    this.stopSchedulerTimer();
    this.schedWaitingForLoop = false;
    this.schedWaitingForSongEnd = false;
    this.visualTimeline = [];
  }

  getPedalStateAt(measureIdx, beat) {
    if (!this.hasRealPedals || !this.score || !Array.isArray(this.score.measures)) return false;
    for (let i = Math.min(measureIdx, this.score.measures.length - 1); i >= 0; i--) {
      const m = this.score.measures[i];
      if (!m || !Array.isArray(m.pedals) || m.pedals.length === 0) continue;
      for (let j = m.pedals.length - 1; j >= 0; j--) {
        const p = m.pedals[j];
        if (i < measureIdx || p.rel_t <= beat) return !!p.down;
      }
    }
    return false;
  }

  startAudioScheduler() {
    this.stopAudioScheduler();
    const ctx = this.synth.ctx;
    const now = ctx.currentTime;
    const curMeasure = this.score.measures[this.currentMeasureIdx];
    const segs = this.getMeasureSegments(curMeasure);
    const totalDurSec = this.getMeasureDurationSec(segs);
    const mBeats = this.getMeasureBeats(curMeasure);

    if (this.currentBeat <= 0.0001) {
      this.schedMeasureIdx = this.currentMeasureIdx;
      this.schedCursorBeat = -1e-6;
      this.schedMeasureStartTime = now + this.audioStartOffset;
    } else {
      this.schedMeasureIdx = this.currentMeasureIdx;
      this.schedCursorBeat = this.lastTriggeredBeat;
      this.schedMeasureStartTime =
        now + this.audioStartOffset - this.beatToMeasureSec(segs, this.currentBeat);
    }

    // 同步当前起点的真实踏板状态；无 CC64 数据的曲目起音即踩下延音踏板
    if (this.hasRealPedals) {
      this.synth.setPedal(this.getPedalStateAt(this.currentMeasureIdx, this.currentBeat));
    } else {
      this.synth.setPedal(true);
    }

    this.visualTimeline = [
      {
        measureIdx: this.schedMeasureIdx,
        startTime: this.schedMeasureStartTime,
        endTime: this.schedMeasureStartTime + totalDurSec,
        beats: mBeats,
        bpm: segs[0].bpm,
        segs
      }
    ];

    this.scheduleTick();
    this.ensureSchedulerTimer();
  }

  rescheduleFromPlayhead() {
    if (!this.isPlaying || this.isLoopWaiting || !this.canUseAudioClock()) return;
    this.stopAudioScheduler();
    if (typeof this.synth.cancelScheduled === "function") {
      this.synth.cancelScheduled();
    }
    this.startAudioScheduler();
  }

  scheduleTick() {
    if (!this.isPlaying || !this.canUseAudioClock() || this.isLoopWaiting) return;
    const audioNow = this.synth.ctx.currentTime;
    if (this.synth && typeof this.synth.prunePedalTimeline === "function") {
      this.synth.prunePedalTimeline(audioNow);
    }

    // 后台/最小化时 rAF 会被浏览器暂停，循环回卷与曲尾停止由 Worker 驱动的 scheduleTick 兜底触发
    if (this.schedWaitingForLoop) {
      if (audioNow >= this.schedLoopTriggerTime) {
        this.handleLoopCycleComplete();
      }
      return;
    }
    if (this.schedWaitingForSongEnd) {
      if (audioNow >= this.schedLoopTriggerTime) {
        this.pause();
        this.jumpToMeasure(1);
      }
      return;
    }

    const lookahead = audioNow + this.getEffectiveLookaheadSec();
    let safeReleaseFlushTime = lookahead;

    while (true) {
      const curMeasure = this.score.measures[this.schedMeasureIdx];
      if (!curMeasure) break;

      const segs = this.getMeasureSegments(curMeasure);
      const totalDurSec = this.getMeasureDurationSec(segs);
      const mBeats = this.getMeasureBeats(curMeasure);
      const elapsedSec = lookahead - this.schedMeasureStartTime;
      const windowEndBeat =
        elapsedSec <= 0
          ? -1e-6
          : elapsedSec >= totalDurSec
            ? mBeats + (elapsedSec - totalDurSec) / segs[segs.length - 1].secPerBeat
            : this.measureSecToBeat(segs, elapsedSec).beat;

      if (windowEndBeat <= this.schedCursorBeat) break;

      let clampedEnd = Math.min(windowEndBeat, mBeats - 1e-6);
      let deferredPedalPair = false;

      if (curMeasure.pedals && curMeasure.pedals.length > 0) {
        // 若瞬时「抬起+踩下」(<35ms) 恰好横跨 lookahead 边界，将本轮推进止于 U 之前，等待下次 tick 原子合并为 rePedal
        for (let i = 0; i < curMeasure.pedals.length - 1; i++) {
          const p = curMeasure.pedals[i];
          const rawNext = curMeasure.pedals[i + 1];
          if (p.rel_t > this.schedCursorBeat && p.rel_t <= clampedEnd && !p.down && rawNext.down) {
            const rawGapSec =
              this.beatToMeasureSec(segs, rawNext.rel_t) - this.beatToMeasureSec(segs, p.rel_t);
            if (rawGapSec < 0.035 && rawNext.rel_t > clampedEnd) {
              clampedEnd = Math.max(this.schedCursorBeat, p.rel_t - 1e-5);
              deferredPedalPair = true;
              break;
            }
          }
        }
        const due = curMeasure.pedals.filter(
          (p) => p.rel_t > this.schedCursorBeat && p.rel_t <= clampedEnd
        );
        for (let i = 0; i < due.length; i++) {
          const p = due[i];
          const next = due[i + 1];
          // 跳过同态重复踏板事件，避免多余调用
          if (next && !!next.down === !!p.down && Math.abs(next.rel_t - p.rel_t) < 0.01) {
            continue;
          }
          // 合并间隔 <35ms 的瞬时「抬起+踩下」为原子 rePedal，避免浏览器定时器竞态
          const gapSec = next
            ? this.beatToMeasureSec(segs, next.rel_t) - this.beatToMeasureSec(segs, p.rel_t)
            : Infinity;
          if (!p.down && next && next.down && gapSec < 0.035) {
            const pedalTime = this.schedMeasureStartTime + this.beatToMeasureSec(segs, next.rel_t);
            if (typeof this.synth.schedulePedal === "function") {
              this.synth.schedulePedal("repedal", pedalTime);
            } else if (typeof this.synth.rePedal === "function") {
              this.synth.rePedal();
            } else {
              this.synth.setPedal(false);
              this.synth.setPedal(true);
            }
            i++;
            continue;
          }
          const pedalTime = this.schedMeasureStartTime + this.beatToMeasureSec(segs, p.rel_t);
          if (typeof this.synth.schedulePedal === "function") {
            this.synth.schedulePedal(!!p.down, pedalTime);
          } else {
            this.synth.setPedal(!!p.down);
          }
        }
      }

      if (curMeasure.notes) {
        curMeasure.notes.forEach((n) => {
          if (this.handsMode === "rh_only" && n.hand !== "RH") return;
          if (this.handsMode === "lh_only" && n.hand !== "LH") return;

          if (n.rel_t > this.schedCursorBeat && n.rel_t <= clampedEnd) {
            const startSec = this.beatToMeasureSec(segs, n.rel_t);
            const noteTime = this.schedMeasureStartTime + startSec;
            const endBeat = n.rel_t + n.dur;
            const endSec =
              endBeat <= mBeats
                ? this.beatToMeasureSec(segs, endBeat)
                : totalDurSec + (endBeat - mBeats) * segs[segs.length - 1].secPerBeat;
            const durSec = Math.max(0.05, endSec - startSec);
            this.synth.playNote(n.midi, n.velocity / 127, durSec, noteTime, n.hand);
          }
        });
      }

      this.schedCursorBeat = clampedEnd;

      if (deferredPedalPair) {
        safeReleaseFlushTime = Math.min(
          safeReleaseFlushTime,
          this.schedMeasureStartTime + this.beatToMeasureSec(segs, clampedEnd)
        );
        break;
      }

      if (windowEndBeat >= mBeats) {
        const endTime = this.schedMeasureStartTime + totalDurSec;

        if (this.loopEnabled && this.schedMeasureIdx >= this.loopEndM - 1) {
          safeReleaseFlushTime = Math.min(safeReleaseFlushTime, endTime);
          this.schedWaitingForLoop = true;
          this.schedLoopTriggerTime = endTime;
          break;
        }

        if (this.schedMeasureIdx + 1 >= this.score.totalMeasures) {
          safeReleaseFlushTime = Math.min(safeReleaseFlushTime, endTime);
          this.schedWaitingForSongEnd = true;
          this.schedLoopTriggerTime = endTime;
          break;
        }

        // 无真实踏板数据的曲目在小节边界由音频时钟原子换踏板，确保后台播放不浑音
        if (!this.hasRealPedals) {
          if (typeof this.synth.schedulePedal === "function") {
            this.synth.schedulePedal("repedal", endTime);
          } else {
            this.synth.setPedal(false);
            this.synth.setPedal(true);
          }
        }

        this.schedMeasureIdx++;
        this.schedMeasureStartTime = endTime;
        this.schedCursorBeat = -1e-6;
        this.prefetchWindow(this.schedMeasureIdx, 12);

        const nextM = this.score.measures[this.schedMeasureIdx];
        const nextSegs = this.getMeasureSegments(nextM);
        const nextDurSec = this.getMeasureDurationSec(nextSegs);
        const nextBeats = this.getMeasureBeats(nextM);
        this.visualTimeline.push({
          measureIdx: this.schedMeasureIdx,
          startTime: endTime,
          endTime: endTime + nextDurSec,
          beats: nextBeats,
          bpm: nextSegs[0].bpm,
          segs: nextSegs
        });
      } else {
        break;
      }
    }

    if (this.synth && typeof this.synth.flushScheduledReleases === "function") {
      this.synth.flushScheduledReleases(safeReleaseFlushTime);
    }
  }

  renderAudioClockFrame() {
    if (!this.isPlaying || !this.canUseAudioClock()) return;

    const audioNow = this.synth.ctx.currentTime;

    if (this.schedWaitingForLoop && audioNow >= this.schedLoopTriggerTime) {
      this.handleLoopCycleComplete();
      return;
    }

    if (this.schedWaitingForSongEnd && audioNow >= this.schedLoopTriggerTime) {
      this.pause();
      this.jumpToMeasure(1);
      return;
    }

    while (this.visualTimeline.length > 1 && audioNow >= this.visualTimeline[0].endTime) {
      this.visualTimeline.shift();
    }

    const seg = this.visualTimeline[0];
    if (seg) {
      if (seg.measureIdx !== this.currentMeasureIdx) {
        this.currentMeasureIdx = seg.measureIdx;
        this.updateMeasureHUD(this.currentMeasureIdx + 1);
        this.updateFocusBox(this.currentMeasureIdx + 1);
        this.scheduleSaveState();
      }
      let beat = 0.0;
      let liveBpm = seg.bpm;
      if (audioNow >= seg.startTime) {
        const mapped = this.measureSecToBeat(seg.segs, audioNow - seg.startTime);
        beat = Math.max(0.0, Math.min(seg.beats, mapped.beat));
        liveBpm = mapped.bpm;
      }
      this.currentBeat = beat;
      this.lastTriggeredBeat = audioNow < seg.startTime ? -1e-6 : beat;
      const roundedLiveBpm = Math.round(liveBpm);
      if (this.lastDisplayedBpm !== roundedLiveBpm) {
        this.lastDisplayedBpm = roundedLiveBpm;
        const bpmDisplay = document.getElementById("bpmDisplay");
        if (bpmDisplay) bpmDisplay.textContent = `♩=${roundedLiveBpm}`;
      }
      this.updateActiveKeyVisuals(beat);
      this.updateBeatCursor(beat, seg.beats);
    }

    this.playbackTimer = requestAnimationFrame(() => this.renderAudioClockFrame());
  }

  getActiveBpm(curMeasure) {
    const baseBpm =
      curMeasure && typeof curMeasure.bpm === "number" && curMeasure.bpm > 0
        ? curMeasure.bpm
        : this.originalBpm;
    return Math.max(20, Math.round(baseBpm * this.tempoScale * 10) / 10);
  }

  getMeasureSegments(curMeasure) {
    const mBeats = this.getMeasureBeats(curMeasure);
    const raw = curMeasure && Array.isArray(curMeasure.tempoPoints) ? curMeasure.tempoPoints : null;
    if (!raw || raw.length === 0) {
      const bpm = this.getActiveBpm(curMeasure);
      return [{ startBeat: 0, endBeat: mBeats, bpm, secPerBeat: 60 / bpm }];
    }
    const baseBpm =
      curMeasure && typeof curMeasure.bpm === "number" && curMeasure.bpm > 0
        ? curMeasure.bpm
        : this.originalBpm;
    let sorted = raw
      .filter((p) => p && typeof p.rel_t === "number" && typeof p.bpm === "number" && p.bpm > 0 && p.rel_t < mBeats)
      .sort((a, b) => a.rel_t - b.rel_t);
    if (sorted.length === 0) {
      const bpm = this.getActiveBpm(curMeasure);
      return [{ startBeat: 0, endBeat: mBeats, bpm, secPerBeat: 60 / bpm }];
    }
    if (sorted[0].rel_t > 1e-6) {
      sorted = [{ rel_t: 0, bpm: baseBpm }, ...sorted];
    }
    const segs = [];
    for (let i = 0; i < sorted.length; i++) {
      const sB = Math.max(0, sorted[i].rel_t);
      const eB = i + 1 < sorted.length ? Math.min(mBeats, sorted[i + 1].rel_t) : mBeats;
      if (eB - sB <= 1e-6) continue;
      const bpm = Math.max(20, Math.round(sorted[i].bpm * this.tempoScale * 10) / 10);
      segs.push({ startBeat: sB, endBeat: eB, bpm, secPerBeat: 60 / bpm });
    }
    if (segs.length === 0) {
      const bpm = this.getActiveBpm(curMeasure);
      return [{ startBeat: 0, endBeat: mBeats, bpm, secPerBeat: 60 / bpm }];
    }
    return segs;
  }

  getMeasureDurationSec(segs) {
    let total = 0;
    for (let i = 0; i < segs.length; i++) {
      total += (segs[i].endBeat - segs[i].startBeat) * segs[i].secPerBeat;
    }
    return total;
  }

  beatToMeasureSec(segs, beat) {
    const b = Math.max(0, beat);
    let acc = 0;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (b <= seg.startBeat) break;
      const clamped = Math.min(b, seg.endBeat);
      acc += (clamped - seg.startBeat) * seg.secPerBeat;
      if (b <= seg.endBeat) return acc;
    }
    const last = segs[segs.length - 1];
    if (b > last.endBeat) {
      acc += (b - last.endBeat) * last.secPerBeat;
    }
    return acc;
  }

  measureSecToBeat(segs, sec) {
    if (sec <= 0) return { beat: 0, bpm: segs[0].bpm };
    let acc = 0;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      const segDur = (seg.endBeat - seg.startBeat) * seg.secPerBeat;
      if (sec <= acc + segDur) {
        return {
          beat: seg.startBeat + (sec - acc) / seg.secPerBeat,
          bpm: seg.bpm
        };
      }
      acc += segDur;
    }
    const last = segs[segs.length - 1];
    return { beat: last.endBeat, bpm: last.bpm };
  }

  getActiveBpmAtBeat(curMeasure, beat) {
    const segs = this.getMeasureSegments(curMeasure);
    for (let i = segs.length - 1; i >= 0; i--) {
      if (beat >= segs[i].startBeat - 1e-6) return segs[i].bpm;
    }
    return segs[0].bpm;
  }

  // rAF 兜底调度（无 Web Audio 时钟时使用）
  runPlaybackLoop() {
    if (!this.isPlaying) return;

    const now = performance.now();
    const dtSec = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;

    const curMeasure = this.score.measures[this.currentMeasureIdx];
    const activeBpm = this.getActiveBpmAtBeat(curMeasure, this.currentBeat);
    const dBeats = dtSec * (activeBpm / 60);

    this.currentBeat += dBeats;

    if (curMeasure && curMeasure.pedals) {
      curMeasure.pedals.forEach((p) => {
        if (p.rel_t > this.lastTriggeredBeat && p.rel_t <= this.currentBeat) {
          this.synth.setPedal(!!p.down);
        }
      });
    }

    if (curMeasure && curMeasure.notes) {
      curMeasure.notes.forEach((n) => {
        if (this.handsMode === "rh_only" && n.hand !== "RH") return;
        if (this.handsMode === "lh_only" && n.hand !== "LH") return;

        if (n.rel_t > this.lastTriggeredBeat && n.rel_t <= this.currentBeat) {
          const durSec = (n.dur * 60) / activeBpm;
          this.synth.playNote(n.midi, n.velocity / 127, durSec, null, n.hand);
        }
      });
    }
    this.lastTriggeredBeat = this.currentBeat;

    this.updateActiveKeyVisuals(this.currentBeat);
    const measureBeats = this.getMeasureBeats(curMeasure);
    this.updateBeatCursor(this.currentBeat, measureBeats);

    if (this.currentBeat >= measureBeats) {
      const overshoot = this.currentBeat - measureBeats;
      this.advanceMeasure(overshoot);
    } else {
      this.playbackTimer = requestAnimationFrame(() => this.runPlaybackLoop());
    }
  }

  advanceMeasure(overshoot = 0.0) {
    const nextIdx = this.currentMeasureIdx + 1;

    if (this.loopEnabled) {
      const loopEndIdx = this.loopEndM - 1;
      const loopStartIdx = this.loopStartM - 1;
      if (nextIdx > loopEndIdx) {
        this.applyProgressiveLoopRamp();
        this.startLoopWait(loopStartIdx);
        return;
      }
    }

    if (nextIdx >= this.score.totalMeasures) {
      this.pause();
      this.jumpToMeasure(1);
      return;
    }

    this.currentMeasureIdx = nextIdx;
    this.currentBeat = overshoot;
    this.lastTriggeredBeat = -1e-6;
    this.prefetchWindow(this.currentMeasureIdx, 12);

    if (!this.hasRealPedals) {
      this.synth.setPedal(false);
      setTimeout(() => {
        if (this.isPlaying) this.synth.setPedal(true);
      }, 30);
    }

    const mNum = this.currentMeasureIdx + 1;
    this.updateMeasureHUD(mNum);
    this.updateFocusBox(mNum);
    this.updateBeatCursor(this.currentBeat, this.getMeasureBeats(this.score.measures[this.currentMeasureIdx]));

    const curMeasure = this.score.measures[this.currentMeasureIdx];
    const activeBpm = this.getActiveBpm(curMeasure);
    if (curMeasure && curMeasure.pedals) {
      curMeasure.pedals.forEach((p) => {
        if (p.rel_t > this.lastTriggeredBeat && p.rel_t <= this.currentBeat) {
          this.synth.setPedal(!!p.down);
        }
      });
    }
    if (curMeasure && curMeasure.notes) {
      curMeasure.notes.forEach((n) => {
        if (this.handsMode === "rh_only" && n.hand !== "RH") return;
        if (this.handsMode === "lh_only" && n.hand !== "LH") return;

        if (n.rel_t > this.lastTriggeredBeat && n.rel_t <= this.currentBeat) {
          const durSec = (n.dur * 60) / activeBpm;
          this.synth.playNote(n.midi, n.velocity / 127, durSec, null, n.hand);
        }
      });
    }
    this.lastTriggeredBeat = this.currentBeat;

    if (this.isPlaying && !this.isLoopWaiting) {
      this.lastFrameTime = performance.now();
      this.playbackTimer = requestAnimationFrame(() => this.runPlaybackLoop());
    }
  }

  applyProgressiveLoopRamp() {
    if (!this.loopRampEnabled || this.tempoScale >= 1.0) return;
    this.tempoScale = Math.min(1.0, Math.round((this.tempoScale + 0.05) * 100) / 100);
    this.tempoBpm = Math.round(this.originalBpm * this.tempoScale);
    this.bpmUserOverridden = this.tempoBpm !== this.originalBpm;

    const bpmSlider = document.getElementById("bpmSlider");
    const resetBpmBtn = document.getElementById("resetBpmBtn");
    if (bpmSlider) bpmSlider.value = String(this.tempoBpm);
    if (resetBpmBtn) {
      resetBpmBtn.style.display = this.tempoBpm === this.originalBpm ? "none" : "inline-block";
    }
    this.updateMeasureHUD(this.loopStartM);
    this.saveStateNow();
    const pct = Math.round(this.tempoScale * 100);
    this.showRampToast(pct >= 100 ? "已提速至原速 100%" : `渐进提速至 ${pct}%`);
  }

  handleLoopCycleComplete() {
    this.stopAudioScheduler();
    this.applyProgressiveLoopRamp();
    this.startLoopWait(this.loopStartM - 1);
  }

  updateActiveKeyVisuals(beat) {
    this.keyElements.forEach((el) => {
      el.classList.remove("active-lh", "active-rh", "candidate-key");
    });

    const curMeasure = this.score.measures[this.currentMeasureIdx];
    if (!curMeasure || !curMeasure.notes) return;

    if (this.isPlaying && !this.isLoopWaiting) {
      curMeasure.notes.forEach((n) => {
        if (this.handsMode === "rh_only" && n.hand !== "RH") return;
        if (this.handsMode === "lh_only" && n.hand !== "LH") return;

        const visualDur = Math.max(0.35, n.dur);
        if (beat >= n.rel_t && beat < n.rel_t + visualDur) {
          const el = this.keyElements.get(n.midi);
          if (el) el.classList.add(n.hand === "LH" ? "active-lh" : "active-rh");
        }
      });
    } else {
      curMeasure.notes.forEach((n) => {
        if (this.handsMode === "rh_only" && n.hand !== "RH") return;
        if (this.handsMode === "lh_only" && n.hand !== "LH") return;

        const el = this.keyElements.get(n.midi);
        if (el) el.classList.add("candidate-key");
      });
    }
  }

  async onUserTriggerKey(midi) {
    this.synth.ensureContext();
    if (typeof this.synth.loadSample === "function") {
      await this.synth.loadSample(midi);
    }
    this.synth.playNote(midi, 0.85, 0.8);

    const el = this.keyElements.get(midi);
    if (el) {
      el.classList.add("active-rh");
      setTimeout(() => el.classList.remove("active-rh"), 350);
    }
  }

  jumpToMeasure(measureNum) {
    const wasLoopWaiting = this.isLoopWaiting;
    this.clearLoopWait();
    if (this.isPlaying) {
      this.stopAudioScheduler();
      if (typeof this.synth.cancelScheduled === "function") this.synth.cancelScheduled();
    }
    const targetIdx = Math.max(0, Math.min(this.score.totalMeasures - 1, measureNum - 1));
    this.currentMeasureIdx = targetIdx;
    this.currentBeat = 0.0;
    this.lastTriggeredBeat = -1e-6;

    this.synth.setPedal(false);
    if (typeof this.synth.ensureSamplesReady === "function" && this.synth.ctx) {
      this.synth.ensureSamplesReady(this.collectUpcomingMidis(targetIdx, 6, true));
    }
    this.prefetchWindow(targetIdx, 12, true);
    this.updateMeasureHUD(targetIdx + 1);
    this.updateFocusBox(targetIdx + 1);
    this.updateBeatCursor(0.0, this.getMeasureBeats(this.score.measures[targetIdx]));
    this.updateActiveKeyVisuals(0.0);
    this.scheduleSaveState();

    if (this.isPlaying) {
      if (this.canUseAudioClock()) {
        this.startAudioScheduler();
        if (wasLoopWaiting) {
          this.startVisualLoop();
        }
      } else if (wasLoopWaiting) {
        this.lastFrameTime = performance.now();
        this.playbackTimer = requestAnimationFrame(() => this.runPlaybackLoop());
      }
    }
  }

  updateMeasureHUD(measureNum) {
    const el = document.getElementById("measureDisplay");
    if (el) el.textContent = `${measureNum} / ${this.score.totalMeasures}`;

    const secSelect = document.getElementById("sectionSelect");
    if (secSelect && this.score.sections) {
      const curSec = this.score.sections.find((s) => measureNum >= s.start && measureNum <= s.end);
      if (curSec) secSelect.value = curSec.start;
    }

    const bpmDisplay = document.getElementById("bpmDisplay");
    if (bpmDisplay && this.score && Array.isArray(this.score.measures)) {
      const curMeasure = this.score.measures[measureNum - 1];
      const activeBpm = Math.round(this.getActiveBpmAtBeat(curMeasure, this.currentBeat || 0));
      const pct = Math.round(this.tempoScale * 100);
      this.lastDisplayedBpm = activeBpm;
      bpmDisplay.textContent = `♩=${activeBpm}`;
      bpmDisplay.title =
        pct === 100
          ? `当前小节原速 ♩=${activeBpm}`
          : `按 ${pct}% 比例变速（当前小节 ♩=${activeBpm}）`;
    }
  }

  initUIListeners() {
    const playBtn = document.getElementById("playBtn");
    if (playBtn) playBtn.addEventListener("click", () => this.togglePlay());

    window.addEventListener("keydown", (e) => {
      if (e.code === "Space" && e.target.tagName !== "INPUT" && e.target.tagName !== "SELECT") {
        e.preventDefault();
        this.togglePlay();
      } else if (e.key === "Escape" && this.loopSelectState !== "idle") {
        this.cancelLoopPicking();
      }
    });

    const prevBtn = document.getElementById("prevMeasureBtn");
    if (prevBtn) prevBtn.addEventListener("click", () => this.jumpToMeasure(Math.max(1, this.currentMeasureIdx)));

    const nextBtn = document.getElementById("nextMeasureBtn");
    if (nextBtn) nextBtn.addEventListener("click", () => this.jumpToMeasure(Math.min(this.score.totalMeasures, this.currentMeasureIdx + 2)));

    const rewindBtn = document.getElementById("rewindBtn");
    if (rewindBtn) rewindBtn.addEventListener("click", () => this.jumpToMeasure(1));

    const handsBtns = document.querySelectorAll("#handsSegmentedControl button");
    handsBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        handsBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        this.handsMode = btn.dataset.hand;
        this.updateActiveKeyVisuals(this.currentBeat);
        this.rescheduleFromPlayhead();
        this.saveStateNow();
      });
    });

    const rangeBtns = document.querySelectorAll("#keyboardRangeControl button");
    rangeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        rangeBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        this.keyboardRange = btn.dataset.range;
        this.applyKeyboardRangeBounds(this.keyboardRange);
        this.initTactileKeyboard();
        this.updateActiveKeyVisuals(this.currentBeat);
        this.saveStateNow();
      });
    });

    const bpmSlider = document.getElementById("bpmSlider");
    const resetBpmBtn = document.getElementById("resetBpmBtn");

    if (bpmSlider) {
      bpmSlider.value = this.tempoBpm;
      bpmSlider.addEventListener("input", (e) => {
        this.tempoBpm = parseInt(e.target.value, 10);
        this.tempoScale = this.tempoBpm / this.originalBpm;
        this.bpmUserOverridden = this.tempoBpm !== this.originalBpm;
        this.updateMeasureHUD(this.currentMeasureIdx + 1);
        if (resetBpmBtn) {
          resetBpmBtn.style.display = this.tempoBpm === this.originalBpm ? "none" : "inline-block";
        }
        this.rescheduleFromPlayhead();
        this.scheduleSaveState();
      });
    }

    if (resetBpmBtn) {
      resetBpmBtn.addEventListener("click", () => {
        this.tempoBpm = this.originalBpm;
        this.tempoScale = 1.0;
        this.bpmUserOverridden = false;
        if (bpmSlider) bpmSlider.value = this.originalBpm;
        this.updateMeasureHUD(this.currentMeasureIdx + 1);
        resetBpmBtn.style.display = "none";
        this.rescheduleFromPlayhead();
        this.saveStateNow();
      });
    }

    const volSlider = document.getElementById("volSlider");
    const volDisplay = document.getElementById("volDisplay");
    if (volSlider && volDisplay) {
      volSlider.addEventListener("input", (e) => {
        this.volumePercent = parseInt(e.target.value, 10);
        volDisplay.textContent = `${this.volumePercent}%`;
        this.synth.setVolume(this.volumePercent / 100);
        this.scheduleSaveState();
      });
    }

    const loopCheck = document.getElementById("loopCheck");
    if (loopCheck) {
      loopCheck.addEventListener("change", (e) => {
        this.loopEnabled = e.target.checked;
        if (this.loopEnabled && !this.hasCustomLoopRange) {
          this.loopStartM = Math.max(1, this.currentMeasureIdx + 1);
          this.loopEndM = Math.min(this.score.totalMeasures, this.currentMeasureIdx + 8);
        }
        if (!this.loopEnabled && this.isLoopWaiting) {
          this.clearLoopWait();
          if (this.isPlaying) {
            if (this.canUseAudioClock()) {
              this.startAudioScheduler();
              this.startVisualLoop();
            } else {
              this.lastFrameTime = performance.now();
              this.playbackTimer = requestAnimationFrame(() => this.runPlaybackLoop());
            }
          }
        } else {
          this.rescheduleFromPlayhead();
        }
        this.updateLoopUI();
        this.saveStateNow();
      });
    }

    const countInSelect = document.getElementById("countInSelect");
    if (countInSelect) {
      countInSelect.addEventListener("change", (e) => {
        this.countInMode = e.target.value;
        this.syncLoopGapFromMode();
        this.saveStateNow();
      });
    }

    const rampBtn = document.getElementById("loopRampBtn");
    if (rampBtn) {
      rampBtn.addEventListener("click", () => {
        this.loopRampEnabled = !this.loopRampEnabled;
        this.setClass(rampBtn, "active", this.loopRampEnabled);
        rampBtn.setAttribute("aria-pressed", this.loopRampEnabled ? "true" : "false");
        this.saveStateNow();
      });
    }

    const loopPickBtn = document.getElementById("loopPickBtn");
    if (loopPickBtn) loopPickBtn.addEventListener("click", () => this.startLoopPicking());

    const cancelLoopPickBtn = document.getElementById("cancelLoopPickBtn");
    if (cancelLoopPickBtn) cancelLoopPickBtn.addEventListener("click", () => this.cancelLoopPicking());

    const loopRangeBadge = document.getElementById("loopRangeBadge");
    if (loopRangeBadge) loopRangeBadge.addEventListener("click", () => this.jumpToMeasure(this.loopStartM));
  }

  onMeasureClick(mNum) {
    if (this.loopSelectState === "pick_start") {
      this.pendingLoopStart = mNum;
      this.loopSelectState = "pick_end";
      this.updateLoopUI();
      return;
    }

    if (this.loopSelectState === "pick_end") {
      const a = this.pendingLoopStart;
      this.loopStartM = Math.min(a, mNum);
      this.loopEndM = Math.max(a, mNum);
      this.hasCustomLoopRange = true;
      this.pendingLoopStart = null;
      this.loopSelectState = "idle";
      this.loopEnabled = true;

      const loopCheck = document.getElementById("loopCheck");
      if (loopCheck) loopCheck.checked = true;

      const curM = this.currentMeasureIdx + 1;
      if (!this.isPlaying || curM < this.loopStartM || curM > this.loopEndM) {
        this.jumpToMeasure(this.loopStartM);
      } else {
        this.rescheduleFromPlayhead();
      }
      this.updateLoopUI();
      this.saveStateNow();
      return;
    }

    this.jumpToMeasure(mNum);
  }

  startLoopPicking() {
    if (this.loopSelectState !== "idle") {
      this.cancelLoopPicking();
      return;
    }
    this.loopSelectState = "pick_start";
    this.pendingLoopStart = null;
    this.updateLoopUI();
  }

  cancelLoopPicking() {
    this.loopSelectState = "idle";
    this.pendingLoopStart = null;
    this.updateLoopUI();
  }

  clearLoopWait() {
    if (this.loopWaitTimer) {
      clearTimeout(this.loopWaitTimer);
      this.loopWaitTimer = null;
    }
    if (this.countInTimers.length > 0) {
      this.countInTimers.forEach((id) => clearTimeout(id));
      this.countInTimers = [];
    }
    this.loopWaitEndAudioTime = null;
    this.countInBeatCount = 0;
    this.countInStartAudioTime = 0;
    this.countInSecPerBeat = 0;
    this.countInLastShownIdx = -1;
    this.pendingFinishLoopWait = null;
    this.setCountInBadge("");
    if (this.isLoopWaiting) {
      this.isLoopWaiting = false;
      this.stopSchedulerTimer();
      this.updateLoopUI();
    }
  }

  onLoopWaitTick() {
    if (!this.isPlaying || !this.isLoopWaiting || !this.canUseAudioClock()) return;
    if (typeof this.loopWaitEndAudioTime !== "number") return;
    const now = this.synth.ctx.currentTime;
    if (this.countInBeatCount > 0 && this.countInSecPerBeat > 0) {
      const idx = Math.floor((now - this.countInStartAudioTime) / this.countInSecPerBeat);
      if (idx >= 0 && idx < this.countInBeatCount && idx !== this.countInLastShownIdx) {
        this.countInLastShownIdx = idx;
        this.setCountInBadge(`预备拍 ${idx + 1} / ${this.countInBeatCount}`);
      }
    }
    if (now >= this.loopWaitEndAudioTime && typeof this.pendingFinishLoopWait === "function") {
      const fn = this.pendingFinishLoopWait;
      this.pendingFinishLoopWait = null;
      this.loopWaitEndAudioTime = null;
      fn();
    }
  }

  startLoopWait(loopStartIdx) {
    this.clearLoopWait();
    this.isLoopWaiting = true;
    this.currentMeasureIdx = loopStartIdx;
    this.currentBeat = 0.0;
    this.lastTriggeredBeat = -1e-6;

    this.synth.setPedal(false);
    const mNum = this.currentMeasureIdx + 1;
    const startMeasure = this.score.measures[loopStartIdx];
    const startBeats = this.getMeasureBeats(startMeasure);
    this.updateMeasureHUD(mNum);
    this.updateFocusBox(mNum);
    this.updateBeatCursor(0.0, startBeats);
    this.updateActiveKeyVisuals(0.0);
    this.updateLoopUI();

    const finishWait = () => {
      this.loopWaitTimer = null;
      this.countInTimers = [];
      this.loopWaitEndAudioTime = null;
      this.countInBeatCount = 0;
      this.pendingFinishLoopWait = null;
      this.isLoopWaiting = false;
      this.setCountInBadge("");
      this.updateLoopUI();
      if (!this.isPlaying) return;

      if (this.canUseAudioClock()) {
        this.startAudioScheduler();
        this.startVisualLoop();
      } else {
        this.synth.setPedal(false);
        setTimeout(() => {
          if (this.isPlaying) this.synth.setPedal(true);
        }, 30);
        this.lastFrameTime = performance.now();
        this.playbackTimer = requestAnimationFrame(() => this.runPlaybackLoop());
      }
    };

    if (this.countInMode === "countin") {
      const beatCount = Math.max(1, Math.round(startBeats));
      const bpm = this.getActiveBpm(startMeasure);
      const secPerBeat = 60 / bpm;

      if (this.canUseAudioClock()) {
        const baseTime = this.synth.ctx.currentTime + 0.04;
        for (let i = 0; i < beatCount; i++) {
          if (typeof this.synth.playClick === "function") {
            this.synth.playClick(i === 0, baseTime + i * secPerBeat);
          }
        }
        this.countInBeatCount = beatCount;
        this.countInStartAudioTime = baseTime;
        this.countInSecPerBeat = secPerBeat;
        this.countInLastShownIdx = 0;
        this.setCountInBadge(`预备拍 1 / ${beatCount}`);
        this.loopWaitEndAudioTime = baseTime + beatCount * secPerBeat;
        this.pendingFinishLoopWait = finishWait;
        this.ensureSchedulerTimer();
        return;
      }

      for (let i = 0; i < beatCount; i++) {
        const tId = setTimeout(() => {
          if (!this.isPlaying || !this.isLoopWaiting) return;
          this.setCountInBadge(`预备拍 ${i + 1} / ${beatCount}`);
        }, Math.round(i * secPerBeat * 1000));
        this.countInTimers.push(tId);
      }
      this.loopWaitTimer = setTimeout(finishWait, Math.round(beatCount * secPerBeat * 1000));
      return;
    }

    const gap = this.countInMode === "none" ? 0 : this.loopGapMs;
    if (gap <= 0) {
      if (this.canUseAudioClock()) {
        this.loopWaitEndAudioTime = this.synth.ctx.currentTime + 0.01;
        this.pendingFinishLoopWait = finishWait;
        this.ensureSchedulerTimer();
      } else {
        this.loopWaitTimer = setTimeout(finishWait, 10);
      }
      return;
    }

    this.setCountInBadge(`回卷准备 ${Math.round(gap / 100) / 10}s`);
    if (this.canUseAudioClock()) {
      this.loopWaitEndAudioTime = this.synth.ctx.currentTime + gap / 1000;
      this.pendingFinishLoopWait = finishWait;
      this.ensureSchedulerTimer();
    } else {
      this.loopWaitTimer = setTimeout(finishWait, gap);
    }
  }

  updateLoopUI() {
    const group = document.getElementById("loopControlGroup");
    const pickBtn = document.getElementById("loopPickBtn");
    const rangeBadge = document.getElementById("loopRangeBadge");
    const hint = document.getElementById("loopPickHint");
    const hintText = document.getElementById("loopPickHintText");
    const deck = document.getElementById("scoreDeck");

    if (group) {
      this.setClass(group, "loop-active", this.loopEnabled);
      this.setClass(group, "loop-waiting", this.isLoopWaiting);
    }

    if (pickBtn) {
      if (this.loopSelectState === "pick_start") {
        pickBtn.textContent = "点选起点…";
        pickBtn.classList.add("active");
      } else if (this.loopSelectState === "pick_end") {
        pickBtn.textContent = "点选终点…";
        pickBtn.classList.add("active");
      } else {
        pickBtn.textContent = "选段";
        pickBtn.classList.remove("active");
      }
    }

    if (rangeBadge) {
      if (this.loopEnabled || this.hasCustomLoopRange) {
        rangeBadge.style.display = "inline-block";
        rangeBadge.textContent =
          this.loopStartM === this.loopEndM ? `m.${this.loopStartM}` : `m.${this.loopStartM}–${this.loopEndM}`;
        this.setClass(rangeBadge, "disabled", !this.loopEnabled);
      } else {
        rangeBadge.style.display = "none";
      }
    }

    if (hint && hintText) {
      if (this.loopSelectState === "pick_start") {
        hint.style.display = "flex";
        hintText.textContent = "请点击乐谱中的【起始小节】";
      } else if (this.loopSelectState === "pick_end") {
        hint.style.display = "flex";
        hintText.textContent = `起点已设为第 ${this.pendingLoopStart} 小节 · 请点击【结束小节】（再点同节可单节循环）`;
      } else if (this.rampToastText) {
        hint.style.display = "flex";
        hintText.textContent = this.rampToastText;
      } else {
        hint.style.display = "none";
      }
    }

    if (deck) this.setClass(deck, "loop-picking-mode", this.loopSelectState !== "idle");

    this.hitAreasByMeasure.forEach((el, mNum) => {
      el.classList.remove("in-loop-range", "loop-start", "loop-end", "loop-pick-pending");
      if (this.loopSelectState === "pick_end" && this.pendingLoopStart === mNum) {
        el.classList.add("loop-pick-pending", "loop-start");
      } else if (this.loopEnabled) {
        if (mNum >= this.loopStartM && mNum <= this.loopEndM) el.classList.add("in-loop-range");
        if (mNum === this.loopStartM) el.classList.add("loop-start");
        if (mNum === this.loopEndM) el.classList.add("loop-end");
      }
    });
  }

  initSectionDropdown() {
    const secSelect = document.getElementById("sectionSelect");
    if (!secSelect || !this.score.sections) return;
    secSelect.innerHTML = "";

    this.score.sections.forEach((sec) => {
      const opt = document.createElement("option");
      opt.value = sec.start;
      opt.textContent = `${sec.name} (m.${sec.start}-${sec.end})`;
      secSelect.appendChild(opt);
    });

    secSelect.addEventListener("change", (e) => {
      this.jumpToMeasure(parseInt(e.target.value, 10));
    });
  }
}

function startApp() {
  window.app = new PianoApp();
}

if (document.readyState !== "loading") {
  startApp();
} else {
  document.addEventListener("DOMContentLoaded", startApp);
}
