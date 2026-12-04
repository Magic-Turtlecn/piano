/**
 * 《花的微笑》(Smile of the Flower) - 石进
 * 专业 Studio 交互式钢琴研习所核心主控引擎
 * 架构:
 * 1. 100% 高保真原版乐谱卷轴与琥珀金像素级对焦框
 * 2. 160ms 敏捷切行与 0ms 瞬时跨页翻卷引擎
 * 3. 跨小节毫秒级 Overshoot 衔接与坚固时间戳
 * 4. 88键全音域真钢采样、立体声声像展开与物理延音踏板
 * 5. 全琴键常驻 Do-Re-Mi 唱名标牌与双手双色光晕
 * 6. 新手乐谱符号与乐理速查字典
 */

// 乐谱符号与乐理速查字典 (针对《花的微笑》定制审阅入库)
const THEORY_SYMBOLS = [
  {
    id: "key_bb_gm",
    name: "g小调调号 (两个降号 ♭B / ♭E)",
    badge: "本曲调性",
    category: "featured",
    glyph: "♭♭",
    measure: "第 1 小节起每行谱首",
    appearance: "高低音谱号右侧紧跟的两个小降号 'b'，分别标在第三线 (Si) 和第四间 (Mi)。",
    playGuide: "全曲所有 B 和 E 默认降半音，即白键 Si 弹为黑键 ♭Si，白键 Mi 弹为黑键 ♭Mi。除极少数临时还原记号外，全曲自然流淌在纯正温柔的 g 小调色彩中。",
    pitfall: "初学极易忘记降 E (♭Mi)，常惯性弹成白键 Mi 导致跑调刺耳！弹奏左手伴奏和弦时请认准黑键 ♭E2 与 ♭E3。",
    featured: true
  },
  {
    id: "pickup_m1",
    name: "弱起小节 (前两拍休止与轻柔启奏)",
    badge: "节奏核心",
    category: "featured",
    glyph: "𝄽 𝄽 ♫♩",
    measure: "第 1 小节",
    appearance: "第 1 小节前两拍为四分休止符，主旋律在第 3 拍轻柔起步（G4 ➔ A4 ➔ ♭B4），并在第 4 拍落进第 2 小节伴奏。",
    playGuide: "内心在第 1、2 拍稳定默数呼吸【一、二】，第 3 拍前半拍右手从容起指送出单音，切勿在第 1 拍抢奏！",
    pitfall: "新手常常一开曲就迫不及待按键。请等待两拍内息，旋律才能像微风初现般典雅入场。",
    featured: true
  },
  {
    id: "time_44",
    name: "4/4 拍号 (四四拍律动)",
    badge: "节拍律动",
    category: "featured",
    glyph: "4/4",
    measure: "第 1 小节谱首",
    appearance: "高低音谱号与调号右侧竖排的上下两个数字 4。",
    playGuide: "以四分音符为一拍，每小节四拍。强弱规律为【强 - 弱 - 次强 - 弱】。石进作品强调抒情如水，第 1 拍低音深沉扎实，后随分解和弦轻盈流动。",
    pitfall: "切勿打成机械生硬的节拍器节拍，手指触键要像呼吸波浪般自然起伏，赋予旋律向阳盛开的温度。",
    featured: true
  },
  {
    id: "pedal_arpeggio",
    name: "流动琶音延音踏板 (Sustain Pedal)",
    badge: "灵魂踏板",
    category: "featured",
    glyph: "Ped. ✻",
    measure: "全曲贯穿使用",
    appearance: "乐谱下方花体 'Ped.'（踩下）与雪花星号 '✻'（抬起），或连续折线 └─/\\─┘。",
    playGuide: "右脚踩下最右侧踏板。采用【后置踏板】（音后换踏板）：在每小节第 1 拍低音击键发声的瞬间快速松脚换气，随即便重新踩下，连接和声共振。",
    pitfall: "千万不要脚一直粘在踏板上不换，否则数小节的和弦重叠混杂会变成浑浊噪音！每次和弦低音变换必须干净换踏板。",
    featured: true
  },
  {
    id: "lh_arpeggio_flow",
    name: "左手大跨度流水波浪琶音 (Arpeggio)",
    badge: "伴奏织体",
    category: "featured",
    glyph: "♫ ♫ ♫ ♫",
    measure: "第 2 小节起至第 83 小节",
    appearance: "低音谱表上由低音根音逐级向上展开的八分音符连绵织体（如 ♭E2 -> ♭B2 -> ♭E3 -> G3 -> ♭B3）。",
    playGuide: "手腕保持如丝绸般柔顺横向滑动，指尖贴键慢推，最低音根音给予足够的重力支撑，中高声部轻柔如水波衬托右手旋律。",
    pitfall: "初学者左手力度容易过猛，盖过右手主旋律。左手伴奏力度要保持在右手音量的 60%~70%，主次分明。",
    featured: true
  },
  {
    id: "octave_8va",
    name: "8va 高八度记号 (Ottava Alta)",
    badge: "高潮飞扬",
    category: "featured",
    glyph: "8va ┄┄┐",
    measure: "第 49~56 小节与第 73~76 小节",
    appearance: "高音谱表上方带虚线的 '8va ----------------┐' 虚线框。",
    playGuide: "虚线所笼罩的音符（如 C6, D6, F6, A6 等）在实际演奏时，右手应移高一个八度（向键盘右侧跨过 12 个半音）弹奏，直到虚线折角结束（loco）。",
    pitfall: "新手容易照谱面原位弹奏，导致声部挤在中央 C 附近，丢失全曲最宏大飞扬的璀璨高音泛音！",
    featured: true
  },
  {
    id: "ritardando",
    name: "渐慢收束 (Ritardando / rit.)",
    badge: "静谧尾声",
    category: "featured",
    glyph: "rit.",
    measure: "第 81~84 小节 (全曲终章)",
    appearance: "谱表上方意大利术语 'rit.' 或 'ritardando'。",
    playGuide: "从第 81 小节开始速度自然放慢，节拍由原速 97 BPM 渐渐舒缓延展至 30 BPM，每个音符如同花瓣轻柔飘落，余音袅袅。",
    pitfall: "不要突然急刹车骤停，要一拍比一拍略长，如同深呼吸后慢慢归于宁静。",
    featured: true
  },
  {
    id: "final_chord",
    name: "终曲纯五八度大收束和弦 (G1 - D2 - G2)",
    badge: "绝美休止",
    category: "featured",
    glyph: "𝄫 / 𝄢",
    measure: "第 84 小节 (全曲最后一个和弦)",
    appearance: "低音谱表下加多线的极低音 G1、D2 与 G2 构成的空旷纯五度低音八度柱式和弦。",
    playGuide: "左手舒展深沉击落大和弦，指尖稳稳按住，在长延音踏板保护下屏息聆听低频共振在音乐厅中慢慢散去，直至完全静默。",
    pitfall: "弹完切勿立刻撤手起脚，保持姿态 2~3 秒，让乐曲意境完美驻留。",
    featured: true
  },
  {
    id: "quarter_rest",
    name: "四分休止符",
    badge: "休止符",
    category: "rest",
    glyph: "𝄽",
    measure: "第 1 小节第 1、2 拍等",
    appearance: "形似一道垂直的黑色闪电或海鸥振翅。",
    playGuide: "安静休止整整 1 拍。内心保持节拍脉动，气息随音乐流动。",
    pitfall: "休止不是音乐断绝，而是旋律在吸气沉淀，切忌慌张抢拍！",
    featured: false
  },
  {
    id: "eighth_rest",
    name: "八分休止符",
    badge: "休止符",
    category: "rest",
    glyph: "𝄾",
    measure: "各乐句轻巧换气处",
    appearance: "带单尾小弯钩的小音符符干，形似数字 7 或小豆芽。",
    playGuide: "停顿半拍（0.5 拍），快速从容呼吸，手指敏捷预备下一音。",
    pitfall: "时值较短，不要停顿过长导致拖拍。",
    featured: false
  },
  {
    id: "half_rest",
    name: "二分休止符",
    badge: "休止符",
    category: "rest",
    glyph: "𝄼",
    measure: "伴奏声部静默处",
    appearance: "端坐在第三线上方的黑色实心小礼帽（开口朝上）。",
    playGuide: "安静休止整整 2 拍。",
    pitfall: "牢记区分：坐在第三线上方的是二分休止符（礼帽正放，休止2拍）；倒挂在第四线下方的是全休止符（礼帽倒挂，休止4拍）。",
    featured: false
  },
  {
    id: "slur_legato",
    name: "圆滑线 / 连音线 (Slur / Legato)",
    badge: "如歌歌唱",
    category: "touch",
    glyph: "⌒",
    measure: "全曲主旋律句",
    appearance: "跨越多个不同音高音符的一道优美平滑大彩虹弧线。",
    playGuide: "弧线内的音符必须连贯弹奏（Legato），前一个音离键与后一个音落键天衣无缝交接，如人声歌唱般毫无缝隙断裂。",
    pitfall: "切忌音符断断续续像跳音一样弹奏，琴键不可过早脱离。",
    featured: false
  },
  {
    id: "tie_line",
    name: "延音线 (Tie)",
    badge: "时值保持",
    category: "touch",
    glyph: "‿",
    measure: "跨小节或跨拍保持音",
    appearance: "连接相同音高的两个音符的平滑小弧线。",
    playGuide: "只弹奏第一个音，第二个音不再击键，手指按住琴键持续保持两个音符时值的总和。",
    pitfall: "初学者常误把延音线当成连音线重复敲击第二个音，切记同音不重击！",
    featured: false
  },
  {
    id: "treble_clef",
    name: "高音谱号 (G 谱号)",
    badge: "谱号与调号",
    category: "clef",
    glyph: "𝄞",
    measure: "右手乐谱每行起始",
    appearance: "优雅的涡卷状花体 G 字母，中心圆环环绕在五线谱第二线（G4/Sol）。",
    playGuide: "主要负责右手主旋律，第二线即为中央 C 上方的 Sol (G4)。",
    pitfall: "初识五线谱时以第二线 G4 为基准向上向下推导各个音符。",
    featured: false
  },
  {
    id: "bass_clef",
    name: "低音谱号 (F 谱号)",
    badge: "谱号与调号",
    category: "clef",
    glyph: "𝄢",
    measure: "左手乐谱每行起始",
    appearance: "两颗实心黑点夹住五线谱第四线（F3/Fa）。",
    playGuide: "主要负责左手低音与伴奏流动和弦，第四线即为 F3 (Fa)。",
    pitfall: "初学者切莫拿高音谱号的线间去读低音谱号！牢记低音谱表第二间是中央 C 下方的 Do (C3)。",
    featured: false
  },
  {
    id: "piano_dynamics",
    name: "柔美弱奏表情 (p / mp / Dolce)",
    badge: "触键表情",
    category: "touch",
    glyph: "p / Dolce",
    measure: "引子与抒情各段",
    appearance: "斜体字母 p (Piano 弱) 或 mp (Mezzo-piano 中弱)，Dolce (温柔甜美地)。",
    playGuide: "指尖贴近琴键表面下沉触键，手腕完全放松，利用手臂微弱自重发声，音色空灵通透而结实，绝不虚浮。",
    pitfall: "初学者常误把'弱'弹成'没声音'或'虚弹'。贴键慢下，指尖有骨力支撑，音质才会纯净动人。",
    featured: false
  }
];

if (typeof window !== "undefined") window.THEORY_SYMBOLS = THEORY_SYMBOLS;
if (typeof global !== "undefined") global.THEORY_SYMBOLS = THEORY_SYMBOLS;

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
    this.tempoBpm = this.score ? this.score.bpm : 97;
    this.originalBpm = this.tempoBpm;
    this.playbackTimer = null;
    this.lastFrameTime = 0;

    // 练习设置
    this.handsMode = "both"; // "both", "rh_only", "lh_only"
    this.loopEnabled = false;
    this.loopStartM = 1;
    this.loopEndM = 16;
    this.loopGapMs = 2000;
    this.isLoopWaiting = false;
    this.loopWaitTimer = null;
    this.hasCustomLoopRange = false;
    this.loopSelectState = "idle"; // "idle" | "pick_start" | "pick_end"
    this.pendingLoopStart = null;
    this.hitAreasByMeasure = new Map();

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
    this.initUsageModal();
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

  // 2. 构建真钢触感键盘与全量 Do-Re-Mi 唱名标牌
  initTactileKeyboard() {
    const frame = document.getElementById("pianoKeysFrame");
    if (!frame) return;
    frame.innerHTML = "";
    this.keyElements.clear();

    const PITCH_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
    const WHITE_SOLFEGE = { 0: 'Do', 2: 'Re', 4: 'Mi', 5: 'Fa', 7: 'Sol', 9: 'La', 11: 'Si' };
    const BLACK_SOLFEGE = { 1: '♯Do', 3: '♭Mi', 6: '♯Fa', 8: '♯Sol', 10: '♭Si' };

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

      // 中央 C (C4 / 60) 地标点
      if (info.midi === 60) {
        whiteEl.classList.add("middle-c");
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

    const avgWhiteWidth = whiteEls[0].offsetWidth || 25;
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

  // 视口自动居中滚动到主要演奏区域 (中央 C4 附近)
  centerActiveKeyboardRange() {
    const container = document.getElementById("keyboardSection");
    if (!container) return;

    const middleCEl = this.keyElements.get(60); // C4
    if (middleCEl && container.scrollWidth > container.clientWidth) {
      const targetScroll = middleCEl.offsetLeft - (container.clientWidth / 2) + (middleCEl.offsetWidth / 2);
      container.scrollTo({ left: Math.max(0, targetScroll), behavior: "smooth" });
    }
  }

  // 3. 构建高清原版乐谱画卷与点击跳转层 (支持 4 页原版乐谱卷轴)
  initScoreDeck() {
    const deck = document.getElementById("scoreDeck");
    if (!deck) return;
    deck.innerHTML = "";
    this.hitAreasByMeasure.clear();

    // 琥珀金小节对焦框
    const focusBox = document.createElement("div");
    focusBox.className = "measure-focus-box";
    focusBox.id = "measureFocusBox";
    focusBox.style.display = "none";
    deck.appendChild(focusBox);
    this.activeFocusBox = focusBox;

    // 动态确定页码集合 (1..4)
    const pageNumbers = [1, 2, 3, 4];

    pageNumbers.forEach(pageNum => {
      const pageWrap = document.createElement("div");
      pageWrap.className = "score-page-wrapper";
      pageWrap.id = `scorePageWrap_${pageNum}`;
      pageWrap.dataset.page = pageNum;

      const img = document.createElement("img");
      img.className = "score-page-img";
      img.src = `assets/page_${pageNum}.png?v=3`;
      img.alt = `乐谱第 ${pageNum} 页`;
      pageWrap.appendChild(img);

      // 小节点击直达透明图层
      const clickLayer = document.createElement("div");
      clickLayer.className = "measure-click-layer";

      if (this.measureBoxes) {
        Object.entries(this.measureBoxes).forEach(([mStr, box]) => {
          if (box.page === pageNum) {
            const mNum = parseInt(mStr, 10);
            const hitArea = document.createElement("div");
            hitArea.className = "measure-hit-area";
            hitArea.dataset.measure = mStr;
            hitArea.title = `点击直达第 ${mStr} 小节`;

            // 百分比自适应布局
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

    // 目标滚动位置：小节上方留出 24px 呼吸间距，使下方尽量露出下一行五线谱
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
        if (this.handsMode === "rh_only" && n.hand !== "RH") return;
        if (this.handsMode === "lh_only" && n.hand !== "LH") return;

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
          // 曲目聚焦: 本曲实际音域 G1 (31) ~ A6 (93)
          this.startMidi = 31;  // G1
          this.endMidi = 93;    // A6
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
          this.loopStartM = Math.max(1, this.currentMeasureIdx + 1);
          this.loopEndM = Math.min(this.score.totalMeasures, this.currentMeasureIdx + 8);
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
        if (activeCat === "featured" && !item.featured) return false;
        if (activeCat !== "all" && activeCat !== "featured" && item.category !== activeCat) return false;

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
        body.innerHTML = `<div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 40px 0;">未搜索到匹配符号，请尝试输入“两只降号”、“弱起小节”、“8va虚线”、“踏板”或“休止符”</div>`;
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

    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        searchQuery = e.target.value;
        renderCards();
      });
    }

    pills.forEach(pill => {
      pill.addEventListener("click", () => {
        pills.forEach(p => p.classList.remove("active"));
        pill.classList.add("active");
        activeCat = pill.dataset.cat;
        renderCards();
      });
    });
  }

  // 11. iPad 使用说明与实时网址弹窗
  initUsageModal() {
    const modalBtn = document.getElementById("openUsageModalBtn");
    const backdrop = document.getElementById("usageModalBackdrop");
    const closeBtn = document.getElementById("closeUsageModalBtn");
    const urlInput = document.getElementById("livePublicUrlInput");
    const copyBtn = document.getElementById("copyPublicUrlBtn");

    if (!backdrop) return;

    const updateLiveUrl = () => {
      if (urlInput) {
        urlInput.value = (typeof window !== "undefined" && window.location && window.location.href) || "";
      }
    };

    updateLiveUrl();

    if (copyBtn && urlInput) {
      copyBtn.addEventListener("click", () => {
        updateLiveUrl();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(urlInput.value).then(() => {
            copyBtn.textContent = "已复制 ✓";
            setTimeout(() => copyBtn.textContent = "一键复制", 2000);
          }).catch(() => {
            urlInput.select();
            document.execCommand("copy");
            copyBtn.textContent = "已复制 ✓";
            setTimeout(() => copyBtn.textContent = "一键复制", 2000);
          });
        } else {
          urlInput.select();
          document.execCommand("copy");
          copyBtn.textContent = "已复制 ✓";
          setTimeout(() => copyBtn.textContent = "一键复制", 2000);
        }
      });
    }

    if (modalBtn) {
      modalBtn.addEventListener("click", () => {
        updateLiveUrl();
        backdrop.classList.add("open");
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener("click", () => backdrop.classList.remove("open"));
    }

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) backdrop.classList.remove("open");
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && backdrop.classList.contains("open")) {
        backdrop.classList.remove("open");
      }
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
