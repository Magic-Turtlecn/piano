/**
 * 《夜的钢琴曲一》(The 1st Melody of the Night) - 石进
 * 专业 Studio 交互式钢琴研习所核心主控引擎
 * 架构:
 * 1. 100% 高保真原版乐谱卷轴与琥珀金像素级对焦框
 * 2. 160ms 敏捷切行与 0ms 瞬时跨页翻卷引擎
 * 3. 跨小节毫秒级 Overshoot 衔接与坚固时间戳
 * 4. 88键全音域真钢采样、立体声声像展开与物理延音踏板
 * 5. 全琴键常驻 Do-Re-Mi 唱名标牌与双手双色光晕
 * 6. 新手乐谱符号与乐理速查字典
 */

// 乐谱符号与乐理速查字典 (针对《夜的钢琴曲一》定制审阅入库)
const THEORY_SYMBOLS = [
  {
    id: "key_bb",
    name: "g小调调号 (两个降号 ♭B / ♭E)",
    badge: "本曲调性",
    category: "featured",
    glyph: "♭♭",
    measure: "第 1 小节起每行谱首",
    appearance: "高低音谱号右侧紧跟的两个小降号 'b'，分别标在第 3 线 (Si) 和第 4 间 (Mi)。",
    playGuide: "全曲所有 B 和 E 默认降半音，即白键 Si 弹为黑键 ♭Si，白键 Mi 弹为黑键 ♭Mi。遇到还原记号 ♮ 才恢复弹白键。",
    pitfall: "新手最容易忘记降 E (♭Mi)，常习惯性弹成白键 Mi 导致跑调刺耳！注意左手和弦中的 ♭E3 与旋律中的 ♭E4/♭E5。",
    featured: true
  },
  {
    id: "time_44",
    name: "4/4 拍号 (四四拍)",
    badge: "节拍律动",
    category: "featured",
    glyph: "4/4",
    measure: "第 1 小节谱首",
    appearance: "谱号与调号右侧竖排的上下两个数字 4。",
    playGuide: "以四分音符为一拍，每小节四拍。强弱规律为【强 - 弱 - 次强 - 弱】。本曲第 1 小节前两拍为休止，旋律在第 3 拍轻柔起音。",
    pitfall: "切勿打成机械硬邦邦的节拍，像水波一样轻柔起伏，让第 1 拍低音深沉，后随和弦自然流动。",
    featured: true
  },
  {
    id: "pedal",
    name: "延音踏板 (Sustain Pedal)",
    badge: "灵魂踏板",
    category: "featured",
    glyph: "Ped. ✻",
    measure: "全曲贯穿使用",
    appearance: "乐谱下方花体 'Ped.'（踩下）与雪花星号 '✻'（抬起），或连续折线 └─/\\─┘。",
    playGuide: "右脚踩下最右侧踏板。采用【后置踏板】（音后换踏板）：在每小节第 1 拍手指落键发声的瞬间快速抬脚换气，随即再次踩下，连接旋律共鸣。",
    pitfall: "千万不要脚一直粘在踏板上不换，否则数小节的和弦重叠混杂会变成浑浊噪音！每次和弦低音变换必须干净换踏板。",
    featured: true
  },
  {
    id: "broken_chord",
    name: "左手琶音流动织体 (Arpeggio)",
    badge: "伴奏织体",
    category: "featured",
    glyph: "♫ ♩ ♫",
    measure: "第 2 小节起至第 51 小节",
    appearance: "低音谱表上由低向高连续跃升的四分/八分音符（如 Eb3 -> Bb3 -> F4）。",
    playGuide: "低音根音稳健扎实，随后内声部像涟漪一样轻柔送出，手指贴键滚动，手腕柔顺横向平移，为右手旋律提供温暖衬底。",
    pitfall: "很多初学者左手弹得比右手旋律还大声！伴奏力度必须弱于右手主旋律，让右手如歌吟唱。",
    featured: true
  },
  {
    id: "slur",
    name: "圆滑线 / 连音线 (Slur / Legato)",
    badge: "如歌歌唱",
    category: "featured",
    glyph: "⌒",
    measure: "全曲旋律句",
    appearance: "连接不同音高的一道优雅大彩虹平滑弧线。",
    playGuide: "弧线内的音符必须平滑连贯（Legato），前一个音的手指抬起与后一个音的落键无缝交接，如同人声呼吸与歌唱。",
    pitfall: "切忌音符断断续续像跳音一样弹奏。手指不要过早离键。",
    featured: true
  },
  {
    id: "outro_chord",
    name: "终曲高音区滚奏和弦 (Rolled Chord / Arpeggiato)",
    badge: "终曲绝美一笔",
    category: "featured",
    glyph: "⌇",
    measure: "第 52 小节 (全曲最后一小节)",
    appearance: "音符左侧竖直的长波浪线 '⌇'，伴随高八度音符 G5 - ♭B5 - D6。",
    playGuide: "由低到高像流水般快速依次滚奏弹下（G5 ➔ ♭B5 ➔ D6），并在延音踏板保护下轻轻按住，静听声音在空间中渐渐消散。",
    pitfall: "不要同时砸下三个键，要有微秒级的先后涟漪感；滚奏后切勿立即松开踏板，保持余音袅袅。",
    featured: true
  },
  {
    id: "piano_dynamics",
    name: "弱奏与弱音 (p / pp / Dolce)",
    badge: "触键表情",
    category: "touch",
    glyph: "p / pp",
    measure: "引子与尾声段",
    appearance: "斜体字母 p (Piano 弱) 或 pp (Pianissimo 极弱)，Dolce (温柔甜美地)。",
    playGuide: "指尖贴近琴键表面下沉触键，手腕放松，利用手臂微弱自重发声，声音空灵通透而结实，绝不虚浮。",
    pitfall: "初学者常误把'弱'弹成'没声音'或'虚弹'。贴键慢下，指尖有骨力支撑，音质才会纯净动人。",
    featured: false
  },
  {
    id: "quarter_rest",
    name: "四分休止符",
    badge: "休止符",
    category: "rest",
    glyph: "𝄽",
    measure: "第 1 小节第 1、2 拍等",
    appearance: "形似一道垂直的黑色闪电或海鸥飞翔。",
    playGuide: "静止停顿 1 拍。保持内心节拍数拍，气息随音乐流动。",
    pitfall: "休止不是音乐停止，而是音乐在吸气沉淀，切勿抢拍！",
    featured: false
  },
  {
    id: "half_rest",
    name: "二分休止符",
    badge: "休止符",
    category: "rest",
    glyph: "𝄼",
    measure: "低音谱表静默处",
    appearance: "坐在第三线上方的一个黑色小礼帽（开口朝上）。",
    playGuide: "安静休止整整 2 拍。",
    pitfall: "注意区分：坐在第三线上方的是二分休止符（礼帽正放）；倒挂在第四线下方的是全休止符（礼帽倒挂，休止4拍）。",
    featured: false
  },
  {
    id: "treble_clef",
    name: "高音谱号 (G 谱号)",
    badge: "谱号",
    category: "clef",
    glyph: "𝄞",
    measure: "右手乐谱每行起始",
    appearance: "优美的涡卷状花体 G 字母，中心圈环绕在五线谱第二线（G4/Sol）。",
    playGuide: "主要负责右手主旋律，第二线为中央 C 上方的 Sol (G4)。",
    pitfall: "识谱时以第二线 G4 为基准向上向下推导。",
    featured: false
  },
  {
    id: "bass_clef",
    name: "低音谱号 (F 谱号)",
    badge: "谱号",
    category: "clef",
    glyph: "𝄢",
    measure: "左手乐谱每行起始",
    appearance: "两颗黑点夹住五线谱第四线（F3/Fa）。",
    playGuide: "主要负责左手低音与伴奏分解和弦，第四线即为 F3 (Fa)。",
    pitfall: "初学者最容易拿高音谱号的线间去读低音谱号！牢记低音谱表第二间是中央 C 下方的 Do (C3)。",
    featured: false
  }
];

class PianoApp {
  constructor() {
    this.score = window.SCORE_DATA;
    this.measureBoxes = window.MEASURE_BOXES;
    const SynthClass = (typeof window !== "undefined" && window.PianoSynth) || (typeof PianoSynth !== "undefined" ? PianoSynth : global.PianoSynth);
    this.synth = new SynthClass();

    // 播放引擎状态
    this.isPlaying = false;
    this.currentMeasureIdx = 0; // 0-based
    this.currentBeat = 0.0;
    this.tempoBpm = this.score ? this.score.bpm : 120;
    this.originalBpm = this.tempoBpm;
    this.playbackTimer = null;
    this.lastFrameTime = 0;

    // 练习设置
    this.handsMode = "both"; // "both", "rh_only", "lh_only"
    this.loopEnabled = false;
    this.loopStartM = 1;
    this.loopEndM = 8;
    this.loopGapMs = 2000;
    this.isLoopWaiting = false;
    this.loopWaitTimer = null;
    this.hasCustomLoopRange = false;
    this.loopSelectState = "idle"; // "idle" | "pick_start" | "pick_end"
    this.pendingLoopStart = null;
    this.hitAreasByMeasure = new Map();
    this.metronomeEnabled = false;

    // 乐谱视窗状态
    this.lastPage = null;
    this.lastSysIdx = null;
    this.activeFocusBox = null;
    this.scrollAnimationId = null;

    // 键盘映射 (midi -> HTMLElement)
    this.keyElements = new Map();

    // 键盘音域 (默认 88 键全真钢全音域: A0=21 到 C8=108)
    this.keyboardRange = "88"; // "88", "61", "focus"
    this.startMidi = 21;  // A0
    this.endMidi = 108;   // C8

    this.init();
  }

  init() {
    this.initAudioUnlock();
    this.initTactileKeyboard();
    this.initScoreDeck();
    this.initUIListeners();
    this.initSectionDropdown();
    this.initTheoryModal();
    this.updateMeasureHUD(1);
    this.updateFocusBox(1);
    this.updateActiveKeyVisuals(0.0);
    this.updateLoopUI();
  }

  // 1. iOS / iPad 声音解锁
  initAudioUnlock() {
    const unlockHandler = () => {
      this.synth.ensureContext();
      if (this.synth.ctx && this.synth.ctx.state === 'suspended') {
        this.synth.ctx.resume();
      }
      // 注入 1 样本静音缓冲彻底解锁 iOS Safari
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

  // 2. 构建真钢触感键盘与全量 Do-Re-Mi 唱名标牌 (支持 88 键全音域 / 61 键 / 曲目聚焦)
  initTactileKeyboard() {
    const frame = document.getElementById("pianoKeysFrame");
    if (!frame) return;
    frame.innerHTML = "";
    this.keyElements.clear();

    const PITCH_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
    const WHITE_SOLFEGE = { 0: 'Do', 2: 'Re', 4: 'Mi', 5: 'Fa', 7: 'Sol', 9: 'La', 11: 'Si' };
    const BLACK_SOLFEGE = { 1: '♯Do', 3: '♭Mi', 6: '♯Fa', 8: '♭La', 10: '♭Si' };

    // 统计白键与黑键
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
          octave,
          pitchName,
          solfege: WHITE_SOLFEGE[m % 12],
          whiteIdx: whiteCounter
        });
        whiteCounter++;
      } else {
        blackKeys.push({
          midi: m,
          octave,
          pitchName,
          solfege: BLACK_SOLFEGE[m % 12],
          splitIdx: whiteCounter
        });
      }
    }

    // 1. 渲染白键
    whiteKeys.forEach(info => {
      const whiteEl = document.createElement("div");
      whiteEl.className = "piano-key-white";
      whiteEl.dataset.midi = info.midi;
      whiteEl.dataset.whiteIdx = info.whiteIdx;

      // 中央 C (C4 / 60) 地标金点，其他 C 音点亮微弱标记帮助定位八度
      if (info.midi === 60) {
        const marker = document.createElement("div");
        marker.className = "middle-c-marker";
        marker.title = "中央 C (C4 / Middle C)";
        whiteEl.appendChild(marker);
      } else if (info.midi % 12 === 0) {
        const marker = document.createElement("div");
        marker.className = "octave-c-marker";
        marker.title = `${info.pitchName}`;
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

      // 触控与鼠标事件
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

    // 2. 渲染黑键并挂载
    blackKeys.forEach(info => {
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

    // 3. 执行亚像素黑键精确排版定位
    requestAnimationFrame(() => {
      this.layoutBlackKeys();
      this.centerActiveKeyboardRange();
    });
  }

  // 黑键精确定位 (对齐相邻白键分界中线)
  layoutBlackKeys() {
    const frame = document.getElementById("pianoKeysFrame");
    if (!frame) return;

    const whiteEls = frame.querySelectorAll ? frame.querySelectorAll(".piano-key-white") : [];
    const blackEls = frame.querySelectorAll ? frame.querySelectorAll(".piano-key-black") : [];
    if (whiteEls.length === 0) return;

    // 白键平均宽度
    const avgWhiteWidth = whiteEls[0].offsetWidth || 25;
    // 黑键宽度自适应 (约为白键宽度的 60%~65%，在 16px~22px 之间)
    const blackWidth = Math.max(16, Math.min(22, Math.round(avgWhiteWidth * 0.62)));

    blackEls.forEach(blackEl => {
      blackEl.style.width = `${blackWidth}px`;
      const splitIdx = parseInt(blackEl.dataset.splitIdx, 10);
      if (splitIdx < whiteEls.length) {
        const targetWhite = whiteEls[splitIdx];
        const seamX = targetWhite.offsetLeft;
        blackEl.style.left = `${seamX - (blackWidth / 2)}px`;
      }
    });
  }

  // 视口自动居中滚动到曲目主要演奏区域 (中央 C4 附近)
  centerActiveKeyboardRange() {
    const container = document.getElementById("keyboardSection");
    if (!container) return;

    const middleCEl = this.keyElements.get(60); // C4
    if (middleCEl && container.scrollWidth > container.clientWidth) {
      const targetScroll = middleCEl.offsetLeft - (container.clientWidth / 2) + (middleCEl.offsetWidth / 2);
      container.scrollTo({ left: Math.max(0, targetScroll), behavior: "smooth" });
    }
  }

  // 3. 构建高清原版乐谱画卷与点击跳转层
  initScoreDeck() {
    const deck = document.getElementById("scoreDeck");
    if (!deck) return;
    deck.innerHTML = "";
    this.hitAreasByMeasure.clear();

    // 聚焦对焦框
    const focusBox = document.createElement("div");
    focusBox.className = "measure-focus-box";
    focusBox.id = "measureFocusBox";
    focusBox.style.display = "none";
    deck.appendChild(focusBox);
    this.activeFocusBox = focusBox;

    // 渲染乐谱页面 (Page 1 与 Page 2)
    [1, 2].forEach(pageNum => {
      const pageWrap = document.createElement("div");
      pageWrap.className = "score-page-wrapper";
      pageWrap.id = `scorePageWrap_${pageNum}`;
      pageWrap.dataset.page = pageNum;

      const img = document.createElement("img");
      img.className = "score-page-img";
      img.src = `assets/page_${pageNum}.png?v=2`;
      img.alt = `乐谱第 ${pageNum} 页`;
      pageWrap.appendChild(img);

      // 小节点击直达透明图层
      const clickLayer = document.createElement("div");
      clickLayer.className = "measure-click-layer";

      // 注入本页所有小节的点击区域
      if (this.measureBoxes) {
        Object.entries(this.measureBoxes).forEach(([mStr, box]) => {
          if (box.page === pageNum) {
            const mNum = parseInt(mStr, 10);
            const hitArea = document.createElement("div");
            hitArea.className = "measure-hit-area";
            hitArea.dataset.measure = mStr;
            hitArea.title = `点击直达第 ${mStr} 小节`;

            // 百分比布局自适应
            hitArea.style.left = `${(box.x / 1241) * 100}%`;
            hitArea.style.top = `${(box.y / 1754) * 100}%`;
            hitArea.style.width = `${(box.w / 1241) * 100}%`;
            hitArea.style.height = `${(box.h / 1754) * 100}%`;

            hitArea.addEventListener("click", () => {
              this.onMeasureClick(mNum);
            });
            clickLayer.appendChild(hitArea);
            this.hitAreasByMeasure.set(mNum, hitArea);
          }
        });
      }

      pageWrap.appendChild(clickLayer);
      deck.appendChild(pageWrap);
    });

    // 视口尺寸变化时重新计算对焦框与黑键排版
    window.addEventListener("resize", () => {
      this.layoutBlackKeys();
      this.updateFocusBox(this.currentMeasureIdx + 1);
    });
  }

  // 4. 琥珀金小节对焦框更新与 160ms/0ms 敏捷翻卷
  updateFocusBox(measureNum) {
    if (!this.activeFocusBox || !this.measureBoxes) return;
    const box = this.measureBoxes[String(measureNum)];
    if (!box) {
      this.activeFocusBox.style.display = "none";
      return;
    }

    const pageWrap = document.getElementById(`scorePageWrap_${box.page}`);
    const container = document.getElementById("scoreViewportContainer");
    if (!pageWrap || !container) return;

    // 当前页面相对乐谱容器的缩放比率 (原图 1241x1754)
    const scale = pageWrap.clientWidth / 1241;
    const pageTop = pageWrap.offsetTop;
    const pageLeft = pageWrap.offsetLeft;

    const boxX = pageLeft + box.x * scale;
    const boxY = pageTop + box.y * scale;
    const boxW = box.w * scale;
    const boxH = box.h * scale;

    this.activeFocusBox.style.display = "block";
    this.activeFocusBox.style.left = `${boxX}px`;
    this.activeFocusBox.style.top = `${boxY}px`;
    this.activeFocusBox.style.width = `${boxW}px`;
    this.activeFocusBox.style.height = `${boxH}px`;

    // 页面与行滚动调度
    const isNewPage = this.lastPage !== null && this.lastPage !== box.page;
    const isNewSys = this.lastSysIdx !== null && (this.lastSysIdx !== box.sys || isNewPage);

    // 目标滚动位置：小节上方留出 24px 呼吸间距，使下方尽量露出下一行
    const targetScrollTop = Math.max(0, boxY - 24);

    if (isNewPage) {
      // 跨页 0ms 瞬间直达，杜绝漫长滚动拖拽感
      this.activeFocusBox.style.transition = "none";
      container.scrollTop = targetScrollTop;
      setTimeout(() => {
        this.activeFocusBox.style.transition = "all 0.16s ease-out";
      }, 30);
    } else if (isNewSys) {
      // 换行 160ms 敏捷平滑滑入 (单次触发，绝不每帧轮询)
      this.smoothScrollTo(container, targetScrollTop, 160);
    }

    this.lastPage = box.page;
    this.lastSysIdx = box.sys;
  }

  // 160ms 极速减速平滑滚动 (基于 easeOutCubic)
  smoothScrollTo(element, target, duration = 160) {
    if (this.scrollAnimationId) {
      cancelAnimationFrame(this.scrollAnimationId);
    }
    const start = element.scrollTop;
    const change = target - start;
    if (Math.abs(change) < 4) {
      element.scrollTop = target;
      return;
    }
    const startTime = performance.now();

    const animateScroll = (currentTime) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(1.0, elapsed / duration);
      // easeOutCubic 减速曲线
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

  // 5. 播放引擎核心与跨小节 Overshoot 衔接
  togglePlay() {
    if (this.isPlaying && !this.isLoopWaiting) {
      this.pause();
    } else {
      this.play();
    }
  }

  play() {
    this.clearLoopWait();
    this.synth.ensureContext();
    this.isPlaying = true;
    const playBtn = document.getElementById("playBtn");
    if (playBtn) playBtn.textContent = "⏸";

    this.lastFrameTime = performance.now();
    this.runPlaybackLoop();
  }

  pause() {
    this.isPlaying = false;
    this.clearLoopWait();
    const playBtn = document.getElementById("playBtn");
    if (playBtn) playBtn.textContent = "▶";

    if (this.playbackTimer) {
      cancelAnimationFrame(this.playbackTimer);
      this.playbackTimer = null;
    }
    this.synth.setPedal(false);
    this.updateActiveKeyVisuals(this.currentBeat);
  }

  runPlaybackLoop() {
    if (!this.isPlaying) return;

    const now = performance.now();
    const dtSec = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;

    // 拍速映射: 每秒拍数 = tempoBpm / 60
    const beatsPerSec = this.tempoBpm / 60;
    const dBeats = dtSec * beatsPerSec;

    const prevBeat = this.currentBeat;
    this.currentBeat += dBeats;

    const curMeasure = this.score.measures[this.currentMeasureIdx];

    // 发声调度
    if (curMeasure && curMeasure.notes) {
      curMeasure.notes.forEach(n => {
        // 声部过滤
        if (this.handsMode === "rh_only" && n.hand !== "RH") return;
        if (this.handsMode === "lh_only" && n.hand !== "LH") return;

        // 判定落键时刻
        if (prevBeat <= n.rel_t && this.currentBeat > n.rel_t) {
          const durSec = (n.dur * 60) / this.tempoBpm;
          this.synth.playNote(n.midi, n.velocity / 127, durSec);
        }
      });
    }

    // 更新琴键双色光晕与唱名状态
    this.updateActiveKeyVisuals(this.currentBeat);

    // 跨小节交界处理与 Overshoot 保持
    if (this.currentBeat >= 4.0) {
      const overshoot = this.currentBeat - 4.0;
      this.advanceMeasure(overshoot);
    } else {
      this.playbackTimer = requestAnimationFrame(() => this.runPlaybackLoop());
    }
  }

  advanceMeasure(overshoot = 0.0) {
    let nextIdx = this.currentMeasureIdx + 1;

    // 循环模式处理（到达终点小节后间隔 2 秒再回到起点）
    if (this.loopEnabled) {
      const loopEndIdx = this.loopEndM - 1;
      const loopStartIdx = this.loopStartM - 1;
      if (nextIdx > loopEndIdx) {
        this.startLoopWait(loopStartIdx);
        return;
      }
    }

    if (nextIdx >= this.score.totalMeasures) {
      // 全曲播放完毕
      this.pause();
      this.jumpToMeasure(1);
      return;
    }

    this.currentMeasureIdx = nextIdx;
    this.currentBeat = overshoot;

    // 踩下踏板换气模拟 (每小节开始换踏板)
    this.synth.setPedal(false);
    setTimeout(() => this.synth.setPedal(true), 30);

    const mNum = this.currentMeasureIdx + 1;
    this.updateMeasureHUD(mNum);
    this.updateFocusBox(mNum);

    // 同帧打响新小节强拍
    const curMeasure = this.score.measures[this.currentMeasureIdx];
    if (curMeasure && curMeasure.notes) {
      curMeasure.notes.forEach(n => {
        if (this.handsMode === "rh_only" && n.hand !== "RH") return;
        if (this.handsMode === "lh_only" && n.hand !== "LH") return;

        if (n.rel_t <= this.currentBeat) {
          const durSec = (n.dur * 60) / this.tempoBpm;
          this.synth.playNote(n.midi, n.velocity / 127, durSec);
        }
      });
    }

    if (this.isPlaying && !this.isLoopWaiting) {
      this.lastFrameTime = performance.now();
      this.playbackTimer = requestAnimationFrame(() => this.runPlaybackLoop());
    }
  }

  // 6. 琴键双向视觉高亮与唱名常驻/激活联动
  updateActiveKeyVisuals(beat) {
    // 先移除所有激活高亮
    this.keyElements.forEach((el) => {
      el.classList.remove("active-lh", "active-rh", "candidate-key");
    });

    const curMeasure = this.score.measures[this.currentMeasureIdx];
    if (!curMeasure || !curMeasure.notes) return;

    if (this.isPlaying && !this.isLoopWaiting) {
      // 播放中：寻找此时正在发声的音符 (保证最小视觉驻留 0.35 拍)
      curMeasure.notes.forEach(n => {
        if (this.handsMode === "rh_only" && n.hand !== "RH") return;
        if (this.handsMode === "lh_only" && n.hand !== "LH") return;

        const visualDur = Math.max(0.35, n.dur);
        if (beat >= n.rel_t && beat < (n.rel_t + visualDur)) {
          const el = this.keyElements.get(n.midi);
          if (el) {
            if (n.hand === "LH") {
              el.classList.add("active-lh");
            } else {
              el.classList.add("active-rh");
            }
          }
        }
      });
    } else {
      // 暂停状态：常驻点亮当前小节即将触键的候选琴键与唱名，指引新手预备落指
      curMeasure.notes.forEach(n => {
        if (this.handsMode === "rh_only" && n.hand !== "RH") return;
        if (this.handsMode === "lh_only" && n.hand !== "LH") return;

        const el = this.keyElements.get(n.midi);
        if (el) {
          el.classList.add("candidate-key");
        }
      });
    }
  }

  // 用户点击或触按琴键交互
  onUserTriggerKey(midi) {
    this.synth.ensureContext();
    this.synth.playNote(midi, 0.85, 0.8);

    const el = this.keyElements.get(midi);
    if (el) {
      el.classList.add("active-rh");
      setTimeout(() => el.classList.remove("active-rh"), 350);
    }
  }

  // 7. 小节直达与跳转
  jumpToMeasure(measureNum) {
    const wasLoopWaiting = this.isLoopWaiting;
    this.clearLoopWait();
    const targetIdx = Math.max(0, Math.min(this.score.totalMeasures - 1, measureNum - 1));
    this.currentMeasureIdx = targetIdx;
    this.currentBeat = 0.0;

    this.synth.setPedal(false);
    this.updateMeasureHUD(targetIdx + 1);
    this.updateFocusBox(targetIdx + 1);
    this.updateActiveKeyVisuals(0.0);

    if (this.isPlaying && wasLoopWaiting) {
      this.lastFrameTime = performance.now();
      this.playbackTimer = requestAnimationFrame(() => this.runPlaybackLoop());
    }
  }

  updateMeasureHUD(measureNum) {
    const el = document.getElementById("measureDisplay");
    if (el) {
      el.textContent = `${measureNum} / ${this.score.totalMeasures}`;
    }
    // 同步乐章下拉框选中
    const secSelect = document.getElementById("sectionSelect");
    if (secSelect && this.score.sections) {
      const curSec = this.score.sections.find(s => measureNum >= s.start && measureNum <= s.end);
      if (curSec) {
        secSelect.value = curSec.start;
      }
    }
  }

  // 8. 工具栏与控制监听
  initUIListeners() {
    // 播放/暂停
    const playBtn = document.getElementById("playBtn");
    if (playBtn) playBtn.addEventListener("click", () => this.togglePlay());

    // 空格键快捷播放/暂停 & Escape 退出选段
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space" && e.target.tagName !== "INPUT") {
        e.preventDefault();
        this.togglePlay();
      } else if (e.key === "Escape" && this.loopSelectState !== "idle") {
        this.cancelLoopPicking();
      }
    });

    // 小节步进
    const prevBtn = document.getElementById("prevMeasureBtn");
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        this.jumpToMeasure(Math.max(1, this.currentMeasureIdx));
      });
    }

    const nextBtn = document.getElementById("nextMeasureBtn");
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        this.jumpToMeasure(Math.min(this.score.totalMeasures, this.currentMeasureIdx + 2));
      });
    }

    const rewindBtn = document.getElementById("rewindBtn");
    if (rewindBtn) {
      rewindBtn.addEventListener("click", () => {
        this.jumpToMeasure(1);
      });
    }

    // 双手声部切换分段控制器
    const handsBtns = document.querySelectorAll("#handsSegmentedControl button");
    handsBtns.forEach(btn => {
      btn.addEventListener("click", () => {
        handsBtns.forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this.handsMode = btn.dataset.hand;
        this.updateActiveKeyVisuals(this.currentBeat);
      });
    });

    // 琴键音域范围切换分段控制器 (88键 / 61键 / 曲目聚焦)
    const rangeBtns = document.querySelectorAll("#keyboardRangeControl button");
    rangeBtns.forEach(btn => {
      btn.addEventListener("click", () => {
        rangeBtns.forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        const range = btn.dataset.range;
        this.keyboardRange = range;
        if (range === "88") {
          this.startMidi = 21;  // A0
          this.endMidi = 108;   // C8
        } else if (range === "61") {
          this.startMidi = 36;  // C2
          this.endMidi = 96;    // C7
        } else {
          this.startMidi = 41;  // F2
          this.endMidi = 91;    // G6
        }
        this.initTactileKeyboard();
        this.updateActiveKeyVisuals(this.currentBeat);
      });
    });

    // BPM 滑块与原速复位徽章
    const bpmSlider = document.getElementById("bpmSlider");
    const bpmDisplay = document.getElementById("bpmDisplay");
    const resetBpmBtn = document.getElementById("resetBpmBtn");

    if (bpmSlider && bpmDisplay) {
      bpmSlider.value = this.tempoBpm;
      bpmDisplay.textContent = `♩=${this.tempoBpm}`;

      bpmSlider.addEventListener("input", (e) => {
        this.tempoBpm = parseInt(e.target.value, 10);
        bpmDisplay.textContent = `♩=${this.tempoBpm}`;
        if (resetBpmBtn) {
          resetBpmBtn.style.display = this.tempoBpm === this.originalBpm ? "none" : "inline-block";
        }
      });
    }

    if (resetBpmBtn) {
      resetBpmBtn.addEventListener("click", () => {
        this.tempoBpm = this.originalBpm;
        if (bpmSlider) bpmSlider.value = this.originalBpm;
        if (bpmDisplay) bpmDisplay.textContent = `♩=${this.originalBpm}`;
        resetBpmBtn.style.display = "none";
      });
    }

    // 音量滑块
    const volSlider = document.getElementById("volSlider");
    const volDisplay = document.getElementById("volDisplay");
    if (volSlider && volDisplay) {
      volSlider.addEventListener("input", (e) => {
        const val = parseInt(e.target.value, 10);
        volDisplay.textContent = `${val}%`;
        this.synth.setVolume(val / 100);
      });
    }

    // 循环切换与点击选段 A-B 循环
    const loopCheck = document.getElementById("loopCheck");
    if (loopCheck) {
      loopCheck.addEventListener("change", (e) => {
        this.loopEnabled = e.target.checked;
        if (this.loopEnabled && !this.hasCustomLoopRange) {
          // 默认循环当前所在乐章或前后4小节
          this.loopStartM = Math.max(1, this.currentMeasureIdx + 1);
          this.loopEndM = Math.min(this.score.totalMeasures, this.currentMeasureIdx + 4);
        }
        if (!this.loopEnabled && this.isLoopWaiting) {
          this.clearLoopWait();
          if (this.isPlaying) {
            this.lastFrameTime = performance.now();
            this.playbackTimer = requestAnimationFrame(() => this.runPlaybackLoop());
          }
        }
        this.updateLoopUI();
      });
    }

    const loopPickBtn = document.getElementById("loopPickBtn");
    if (loopPickBtn) {
      loopPickBtn.addEventListener("click", () => this.startLoopPicking());
    }

    const cancelLoopPickBtn = document.getElementById("cancelLoopPickBtn");
    if (cancelLoopPickBtn) {
      cancelLoopPickBtn.addEventListener("click", () => this.cancelLoopPicking());
    }

    const loopRangeBadge = document.getElementById("loopRangeBadge");
    if (loopRangeBadge) {
      loopRangeBadge.addEventListener("click", () => {
        this.jumpToMeasure(this.loopStartM);
      });
    }
  }

  // 点击乐谱小节路由：正常跳转 vs 点选循环起止
  onMeasureClick(mNum) {
    if (this.loopSelectState === "pick_start") {
      this.pendingLoopStart = mNum;
      this.loopSelectState = "pick_end";
      this.updateLoopUI();
      return;
    }

    if (this.loopSelectState === "pick_end") {
      const a = this.pendingLoopStart;
      const b = mNum;
      this.loopStartM = Math.min(a, b);
      this.loopEndM = Math.max(a, b);
      this.hasCustomLoopRange = true;
      this.pendingLoopStart = null;
      this.loopSelectState = "idle";
      this.loopEnabled = true;

      const loopCheck = document.getElementById("loopCheck");
      if (loopCheck) loopCheck.checked = true;

      const curM = this.currentMeasureIdx + 1;
      if (!this.isPlaying || curM < this.loopStartM || curM > this.loopEndM) {
        this.jumpToMeasure(this.loopStartM);
      }

      this.updateLoopUI();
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
    if (this.isLoopWaiting) {
      this.isLoopWaiting = false;
      this.updateLoopUI();
    }
  }

  startLoopWait(loopStartIdx) {
    this.clearLoopWait();
    this.isLoopWaiting = true;
    this.currentMeasureIdx = loopStartIdx;
    this.currentBeat = 0.0;

    this.synth.setPedal(false);
    const mNum = this.currentMeasureIdx + 1;
    this.updateMeasureHUD(mNum);
    this.updateFocusBox(mNum);
    this.updateActiveKeyVisuals(0.0);
    this.updateLoopUI();

    this.loopWaitTimer = setTimeout(() => {
      this.loopWaitTimer = null;
      this.isLoopWaiting = false;
      this.updateLoopUI();
      if (!this.isPlaying) return;

      this.synth.setPedal(false);
      setTimeout(() => {
        if (this.isPlaying) this.synth.setPedal(true);
      }, 30);

      this.lastFrameTime = performance.now();
      this.playbackTimer = requestAnimationFrame(() => this.runPlaybackLoop());
    }, this.loopGapMs);
  }

  updateLoopUI() {
    const group = document.getElementById("loopControlGroup");
    const pickBtn = document.getElementById("loopPickBtn");
    const rangeBadge = document.getElementById("loopRangeBadge");
    const hint = document.getElementById("loopPickHint");
    const hintText = document.getElementById("loopPickHintText");
    const deck = document.getElementById("scoreDeck");

    if (group) {
      if (this.loopEnabled) {
        group.classList.add("loop-active");
      } else {
        group.classList.remove("loop-active");
      }
      if (this.isLoopWaiting) {
        group.classList.add("loop-waiting");
      } else {
        group.classList.remove("loop-waiting");
      }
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
        rangeBadge.textContent = this.loopStartM === this.loopEndM
          ? `m.${this.loopStartM}`
          : `m.${this.loopStartM}–${this.loopEndM}`;
        if (this.loopEnabled) {
          rangeBadge.classList.remove("disabled");
        } else {
          rangeBadge.classList.add("disabled");
        }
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
      } else {
        hint.style.display = "none";
      }
    }

    if (deck) {
      if (this.loopSelectState !== "idle") {
        deck.classList.add("loop-picking-mode");
      } else {
        deck.classList.remove("loop-picking-mode");
      }
    }

    this.hitAreasByMeasure.forEach((el, mNum) => {
      el.classList.remove("in-loop-range", "loop-start", "loop-end", "loop-pick-pending");
      if (this.loopSelectState === "pick_end" && this.pendingLoopStart === mNum) {
        el.classList.add("loop-pick-pending", "loop-start");
      } else if (this.loopEnabled) {
        if (mNum >= this.loopStartM && mNum <= this.loopEndM) {
          el.classList.add("in-loop-range");
        }
        if (mNum === this.loopStartM) {
          el.classList.add("loop-start");
        }
        if (mNum === this.loopEndM) {
          el.classList.add("loop-end");
        }
      }
    });
  }

  // 9. 乐章跳转下拉菜单
  initSectionDropdown() {
    const secSelect = document.getElementById("sectionSelect");
    if (!secSelect || !this.score.sections) return;
    secSelect.innerHTML = "";

    this.score.sections.forEach(sec => {
      const opt = document.createElement("option");
      opt.value = sec.start;
      opt.textContent = `${sec.name} (m.${sec.start}-${sec.end})`;
      secSelect.appendChild(opt);
    });

    secSelect.addEventListener("change", (e) => {
      const startM = parseInt(e.target.value, 10);
      this.jumpToMeasure(startM);
    });
  }

  // 10. 乐谱符号速查字典弹窗
  initTheoryModal() {
    const modalBtn = document.getElementById("openTheoryModalBtn");
    const backdrop = document.getElementById("theoryModalBackdrop");
    const closeBtn = document.getElementById("closeTheoryModalBtn");
    const searchInput = document.getElementById("theorySearchInput");
    const body = document.getElementById("theoryModalBody");
    const pills = document.querySelectorAll("#categoryPills .cat-pill");

    if (!backdrop || !body) return;

    let activeCat = "all";
    let searchQuery = "";

    const renderCards = () => {
      body.innerHTML = "";
      const filtered = THEORY_SYMBOLS.filter(item => {
        // 分类过滤
        if (activeCat === "featured" && !item.featured) return false;
        if (activeCat !== "all" && activeCat !== "featured" && item.category !== activeCat) return false;

        // 关键词模糊搜索
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchName = item.name.toLowerCase().includes(q);
          const matchBadge = item.badge.toLowerCase().includes(q);
          const matchDesc = item.appearance.toLowerCase().includes(q) || item.playGuide.toLowerCase().includes(q);
          return matchName || matchBadge || matchDesc;
        }
        return true;
      });

      if (filtered.length === 0) {
        body.innerHTML = `<div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 40px 0;">未搜索到匹配符号，请尝试输入“两只降号”、“大波浪”、“踏板”或“休止符”</div>`;
        return;
      }

      filtered.forEach(item => {
        const card = document.createElement("div");
        card.className = "symbol-card";

        const badgeClass = item.featured ? "symbol-badge symbol-badge-featured" : "symbol-badge";

        card.innerHTML = `
          <div class="symbol-card-header">
            <span class="symbol-name">${item.name}</span>
            <span class="${badgeClass}">${item.badge}</span>
          </div>
          <div style="display: flex; align-items: baseline; gap: 12px;">
            <div class="symbol-glyph">${item.glyph}</div>
            <div style="font-size: 11px; color: var(--accent-primary); font-weight: 500;">出处：${item.measure}</div>
          </div>
          <div class="symbol-desc"><strong>外观特征：</strong>${item.appearance}</div>
          <div class="symbol-desc"><strong>怎么弹奏：</strong>${item.playGuide}</div>
          <div class="symbol-tip"><strong>新手避坑：</strong>${item.pitfall}</div>
        `;
        body.appendChild(card);
      });
    };

    renderCards();

    // 打开/关闭事件
    if (modalBtn) modalBtn.addEventListener("click", () => {
      backdrop.classList.add("open");
      if (searchInput) searchInput.focus();
    });

    if (closeBtn) closeBtn.addEventListener("click", () => backdrop.classList.remove("open"));

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) backdrop.classList.remove("open");
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && backdrop.classList.contains("open")) {
        backdrop.classList.remove("open");
      }
    });

    // 搜索输入
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        searchQuery = e.target.value;
        renderCards();
      });
    }

    // 分类胶囊
    pills.forEach(pill => {
      pill.addEventListener("click", () => {
        pills.forEach(p => p.classList.remove("active"));
        pill.classList.add("active");
        activeCat = pill.dataset.cat;
        renderCards();
      });
    });
  }
}

// 确保 DOM 准备完毕立即初始化，杜绝页面挂起
function startApp() {
  window.app = new PianoApp();
}

if (document.readyState !== "loading") {
  startApp();
} else {
  document.addEventListener("DOMContentLoaded", startApp);
}
