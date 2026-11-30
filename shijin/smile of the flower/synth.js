/**
 * 资深声学与真钢采样物理引擎 (Acoustic Grand Piano Soundfont & Damper Engine)
 * 适配: FluidR3 GM 88键全音域高保真声学大三角钢琴采样
 * 核心特性:
 * 1. 移动端/iPad高响度输出: 1.6x 饱满增益基准与 -5dB 母带压限保护
 * 2. MIDI力度曲线声学重塑: 0.60 + (rawVel / 127) * 0.45 保证伴奏与弱奏饱满清晰
 * 3. 真实物理延音踏板与琴键阻尼器模拟 (Damper Physics)
 * 4. 音乐厅立体声卷积混响 (Concert Hall Reverb) 与全声像展开
 * 5. 毫秒级时间戳坚固性: 声明 const now = this.ctx.currentTime 防未定义中断
 */

class PianoSynth {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.reverbNode = null;
    this.compressor = null;
    this.pedalDown = false;
    this.volume = 1.0;
    this.isMuted = false;

    // 采样缓冲池 (midi -> AudioBuffer)
    this.audioBuffers = new Map();
    this.isLoadingSamples = false;

    // 当前活跃声音
    this.activeVoices = [];
    this.voiceIdCounter = 1;

    // 音名映射
    this.pitchNames = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  }

  init() {
    if (this.ctx) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioContext();

    // 主音量节点 (1.6x 基准增益)
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.volume * 1.6, this.ctx.currentTime);

    // 母带压限器: 针对平板/移动端扬声器放开弱音细节 (-5dB 阈值)，透明限制防爆音
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.setValueAtTime(-5, this.ctx.currentTime);
    this.compressor.knee.setValueAtTime(8, this.ctx.currentTime);
    this.compressor.ratio.setValueAtTime(3.0, this.ctx.currentTime);
    this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
    this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

    // 音乐厅立体声混响
    this.reverbNode = this.createConcertHallReverb(2.0, 0.28);

    this.masterGain.connect(this.compressor);
    this.compressor.connect(this.ctx.destination);
    if (this.reverbNode) {
      this.reverbNode.connect(this.compressor);
    }

    // 立即启动采样预解码
    this.preloadSoundfontSamples();
  }

  ensureContext() {
    if (!this.ctx) {
      this.init();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  midiToPitchName(midi) {
    const octave = Math.floor(midi / 12) - 1;
    const name = this.pitchNames[midi % 12];
    return `${name}${octave}`;
  }

  // 预解码曲目实际使用的音符采样
  async preloadSoundfontSamples() {
    if (this.isLoadingSamples) return;
    this.isLoadingSamples = true;

    const soundfont = window.MIDI && window.MIDI.Soundfont && window.MIDI.Soundfont.acoustic_grand_piano;
    if (!soundfont) {
      this.isLoadingSamples = false;
      return;
    }

    const usedMidis = new Set();
    if (window.SCORE_DATA && window.SCORE_DATA.measures) {
      window.SCORE_DATA.measures.forEach(m => {
        if (m.notes) m.notes.forEach(n => usedMidis.add(n.midi));
      });
    }

    const notesToLoad = usedMidis.size > 0 
      ? Array.from(usedMidis) 
      : [43, 50, 51, 53, 55, 57, 58, 60, 62, 65, 67, 69, 70, 72, 74, 79, 81, 82, 86];

    for (const midi of notesToLoad) {
      if (!this.audioBuffers.has(midi)) {
        await this.loadSample(midi);
      }
    }

    this.isLoadingSamples = false;
  }

  async loadSample(midi) {
    if (this.audioBuffers.has(midi)) return this.audioBuffers.get(midi);
    const soundfont = window.MIDI && window.MIDI.Soundfont && window.MIDI.Soundfont.acoustic_grand_piano;
    if (!soundfont) return null;

    const pitchName = this.midiToPitchName(midi);
    const dataUri = soundfont[pitchName];
    if (!dataUri) return null;

    try {
      const base64 = dataUri.indexOf(',') !== -1 ? dataUri.split(',')[1] : dataUri;
      const binaryStr = window.atob(base64);
      const len = binaryStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      const buffer = await this.ctx.decodeAudioData(bytes.buffer.slice(0));
      this.audioBuffers.set(midi, buffer);
      return buffer;
    } catch (e) {
      return null;
    }
  }

  createConcertHallReverb(duration, decay) {
    if (!this.ctx) return null;
    const rate = this.ctx.sampleRate;
    const length = rate * duration;
    const impulse = this.ctx.createBuffer(2, length, rate);
    const left = impulse.getChannelData(0);
    const right = impulse.getChannelData(1);

    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const factor = Math.pow(1 - i / length, decay * 3.5);
      left[i] = (Math.random() * 2 - 1) * factor * Math.exp(-t * 2.2);
      right[i] = (Math.random() * 2 - 1) * factor * Math.exp(-t * 2.2);
    }

    const convolver = this.ctx.createConvolver();
    convolver.buffer = impulse;

    const reverbGain = this.ctx.createGain();
    reverbGain.gain.setValueAtTime(0.22, this.ctx.currentTime);
    convolver.connect(reverbGain);

    return reverbGain;
  }

  /**
   * 触发钢琴按键发声
   * @param {number} midi - 音高 MIDI 编号 (如 60=C4)
   * @param {number} velocity - 触键力度 (0~127 或 0.0~1.0)
   * @param {number} duration - 持续时间 (秒)
   */
  playNote(midi, velocity = 0.8, duration = 1.0) {
    this.ensureContext();
    if (this.isMuted) return null;

    // 显式声明 now，杜绝未定义变量引发 ReferenceError
    const now = this.ctx.currentTime;
    const keyHeldUntil = now + duration;

    // MIDI 力度曲线声学重塑：垫高弱音基础电平
    const rawVel = velocity > 1.0 ? velocity : velocity * 127;
    const velScale = 0.60 + (Math.max(10, Math.min(127, rawVel)) / 127) * 0.45;

    const voiceGain = this.ctx.createGain();
    voiceGain.gain.setValueAtTime(0.0001, now);

    // 立体声展开：低音偏左，高音偏右
    const panVal = Math.max(-0.5, Math.min(0.5, (midi - 60) / 36));
    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(panVal, now);
      voiceGain.connect(panner);
      panner.connect(this.masterGain);
      if (this.reverbNode) panner.connect(this.reverbNode);
    } else {
      voiceGain.connect(this.masterGain);
      if (this.reverbNode) voiceGain.connect(this.reverbNode);
    }

    const sampleBuffer = this.audioBuffers.get(midi);
    const voiceId = this.voiceIdCounter++;

    if (sampleBuffer) {
      const source = this.ctx.createBufferSource();
      source.buffer = sampleBuffer;
      source.connect(voiceGain);

      voiceGain.gain.setValueAtTime(velScale, now);
      source.start(now);

      const voice = {
        id: voiceId,
        midi,
        source,
        gainNode: voiceGain,
        panner,
        keyHeldUntil,
        isSample: true,
        startTime: now,
        isDamped: false
      };
      this.activeVoices.push(voice);
      this.scheduleKeyRelease(voice, keyHeldUntil);
      return voice;
    } else {
      this.loadSample(midi);
      return this.playProceduralNote(midi, velScale, duration, keyHeldUntil, voiceGain, voiceId, panner);
    }
  }

  scheduleKeyRelease(voice, releaseTime) {
    const checkDelay = Math.max(0, (releaseTime - this.ctx.currentTime) * 1000);
    setTimeout(() => {
      if (this.pedalDown) {
        voice.waitingForPedal = true;
      } else {
        this.dampVoice(voice, 0.18);
      }
    }, checkDelay);
  }

  dampVoice(voice, fadeTime = 0.18) {
    if (!this.ctx || voice.isDamped) return;
    voice.isDamped = true;
    const now = this.ctx.currentTime;
    try {
      voice.gainNode.gain.cancelScheduledValues(now);
      voice.gainNode.gain.setValueAtTime(voice.gainNode.gain.value, now);
      voice.gainNode.gain.exponentialRampToValueAtTime(0.0001, now + fadeTime);
      if (voice.source && voice.source.stop) {
        voice.source.stop(now + fadeTime + 0.05);
      }
      setTimeout(() => {
        try {
          if (voice.source) voice.source.disconnect();
          if (voice.gainNode) voice.gainNode.disconnect();
          if (voice.panner) voice.panner.disconnect();
        } catch (e) {}
      }, (fadeTime + 0.08) * 1000);
    } catch (e) {}

    const idx = this.activeVoices.findIndex(v => v.id === voice.id);
    if (idx !== -1) {
      this.activeVoices.splice(idx, 1);
    }
  }

  setPedal(isDown) {
    this.pedalDown = isDown;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (!isDown) {
      const voicesToDamp = this.activeVoices.filter(v => now >= v.keyHeldUntil);
      voicesToDamp.forEach(v => this.dampVoice(v, 0.20));
    }
  }

  playProceduralNote(midi, velScale, duration, keyHeldUntil, voiceGain, voiceId, panner) {
    const now = this.ctx.currentTime;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);

    voiceGain.gain.setValueAtTime(0.0001, now);
    voiceGain.gain.exponentialRampToValueAtTime(0.40 * velScale, now + 0.005);

    const osc = this.ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);

    osc.connect(voiceGain);
    osc.start(now);

    const voice = {
      id: voiceId,
      midi,
      source: osc,
      gainNode: voiceGain,
      panner,
      keyHeldUntil,
      isSample: false,
      startTime: now,
      isDamped: false
    };
    this.activeVoices.push(voice);
    this.scheduleKeyRelease(voice, keyHeldUntil);
    return voice;
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1.5, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume * 1.6, this.ctx.currentTime, 0.03);
    }
  }

  setMute(muted) {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0.0001 : this.volume * 1.6, this.ctx.currentTime, 0.02);
    }
  }
}

if (typeof window !== "undefined") window.PianoSynth = PianoSynth;
if (typeof global !== "undefined") global.PianoSynth = PianoSynth;
