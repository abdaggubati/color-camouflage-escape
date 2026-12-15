/* =========================================================
   Color Camouflage Escape
   Pure HTML5 / Canvas / JavaScript - no dependencies.
   ========================================================= */
(() => {
  'use strict';

  /* ================= CONFIG ================= */
  const COLORS = [
    { name: 'Red',    hex: '#ef4444', light: false },
    { name: 'Green',  hex: '#22c55e', light: false },
    { name: 'Blue',   hex: '#3b82f6', light: false },
    { name: 'Yellow', hex: '#facc15', light: true },
    { name: 'Purple', hex: '#a855f7', light: false },
    { name: 'Orange', hex: '#f97316', light: false },
  ];
  const SHAPES = ['circle', 'square', 'triangle', 'hexagon', 'star', 'diamond'];
  const SHAPE_NAMES = { circle: 'Circle', square: 'Square', triangle: 'Triangle', hexagon: 'Hexagon', star: 'Star', diamond: 'Diamond' };

  // reveal = seconds the next block's color is visible while the Hider approaches
  const LEVELS = [
    { blocks: 10, choices: 4, decision: 5, reveal: 1.15 },
    { blocks: 15, choices: 5, decision: 4, reveal: 1.0 },
    { blocks: 20, choices: 6, decision: 3, reveal: 0.85 },
  ];
  const DIFFICULTY = {
    easy: { label: 'Easy', time: 120 },
    medium: { label: 'Medium', time: 90 },
    hard: { label: 'Hard', time: 60 },
  };
  const POWERUPS = {
    freeze: { icon: '❄️', name: 'Time Freeze', color: '#38bdf8', msg: '❄️ Time Freeze! Timers stopped for 5s' },
    hint:   { icon: '💡', name: 'Color Hint',  color: '#facc15', msg: '💡 Color Hint! Next answer will glow' },
    extra:  { icon: '⏱️', name: 'Extra Time',  color: '#22c55e', msg: '⏱️ Extra Time! +15 seconds' },
    shield: { icon: '🛡️', name: 'Shield',      color: '#a78bfa', msg: '🛡️ Shield! One wrong answer forgiven' },
  };
  const SKINS = {
    blob:  { color: '#f1f5f9' },
    ninja: { color: '#1e293b' },
    robot: { color: '#94a3b8' },
    cat:   { color: '#fb923c' },
  };

  // World geometry (virtual units; the view is always 540 units tall)
  const VH = 540;
  const SKY_H = 150;
  const SHORE_Y = 440;
  const SEEKER_Y = 486;
  const BLOCK_Y = 300;
  const SPACING = 150;
  const FIRST_X = 240;
  const BLOCK_R = 32;
  const HIDER_R = 19;
  const DOCK_TOP = 292;
  const FINISH_TOP = 292;

  /* ================= UTILITIES ================= */
  const $ = (s) => document.querySelector(s);
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const fmtTime = (s) => {
    s = Math.max(0, Math.ceil(s));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const store = {
    get(k, d) {
      try { const v = localStorage.getItem('cce_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
    },
    set(k, v) {
      try { localStorage.setItem('cce_' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ }
    },
  };

  const settings = {
    sound: store.get('sound', true),
    dark: store.get('dark', window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches),
    difficulty: store.get('difficulty', 'medium'),
    skin: store.get('skin', 'blob'),
    name: store.get('name', ''),
  };
  if (!DIFFICULTY[settings.difficulty]) settings.difficulty = 'medium';
  if (!SKINS[settings.skin]) settings.skin = 'blob';

  /* ================= DOM ================= */
  const el = {
    hud: $('#hud'), stage: $('#stage'), canvas: $('#game'),
    score: $('#hudScore'), level: $('#hudLevel'), blocks: $('#hudBlocks'),
    time: $('#hudTime'), timeBox: $('#hudTimeBox'), status: $('#hudStatus'),
    pauseBtn: $('#pauseBtn'), hudSoundBtn: $('#hudSoundBtn'),
    popup: $('#choicePopup'), choices: $('#choiceButtons'),
    decisionTime: $('#decisionTime'), decisionBar: $('#decisionBar'),
    toast: $('#toast'),
    highScore: $('#highScore'), playerName: $('#playerName'),
    difficultySeg: $('#difficultySeg'), skinSeg: $('#skinSeg'),
    soundToggle: $('#soundToggle'), darkToggle: $('#darkToggle'),
    leaderboard: $('#leaderboardList'),
    overReason: $('#overReason'), overStats: $('#overStats'), overHigh: $('#overHigh'),
    winExtra: $('#winExtra'), winStars: $('#winStars'), winStats: $('#winStats'), winHigh: $('#winHigh'),
    nextBtn: $('#nextBtn'),
    screens: {
      start: $('#startScreen'), instructions: $('#instructionsScreen'),
      pause: $('#pauseScreen'), over: $('#gameOverScreen'), win: $('#winScreen'),
    },
  };

  /* ================= SOUND (Web Audio, synthesized) ================= */
  const Sound = {
    ctx: null, master: null, noiseBuf: null, timer: null, step: 0,

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = settings.sound ? 0.55 : 0;
        this.master.connect(this.ctx.destination);
      } catch (e) { this.ctx = null; }
    },
    apply() {
      if (this.master) this.master.gain.setTargetAtTime(settings.sound ? 0.55 : 0, this.ctx.currentTime, 0.03);
    },
    tone(freq, dur, type = 'sine', vol = 0.2, when = 0, slideTo = null) {
      if (!this.ctx || !settings.sound) return;
      const t = this.ctx.currentTime + when;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.03);
    },
    noise(dur, vol = 0.2, freq = 1000, when = 0) {
      if (!this.ctx || !settings.sound) return;
      if (!this.noiseBuf) {
        const len = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      const t = this.ctx.currentTime + when;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + dur + 0.05);
    },
    click()  { this.tone(700, 0.06, 'square', 0.06); },
    jump()   { this.tone(280, 0.2, 'sine', 0.2, 0, 760); },
    land()   { this.noise(0.25, 0.2, 900); },
    whoosh() { this.noise(0.45, 0.12, 500); },
    tick()   { this.tone(1100, 0.05, 'square', 0.08); },
    correct() {
      [523, 659, 784].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.22, i * 0.06));
      this.noise(0.3, 0.12, 1400);
    },
    streak() { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.14, 'square', 0.08, 0.2 + i * 0.07)); },
    power()  { [880, 1320, 1760, 2200].forEach((f, i) => this.tone(f, 0.12, 'sine', 0.16, i * 0.05)); },
    shield() { this.tone(200, 0.45, 'sawtooth', 0.12, 0, 640); },
    alarm() {
      for (let i = 0; i < 3; i++) {
        this.tone(880, 0.11, 'square', 0.12, i * 0.22);
        this.tone(620, 0.11, 'square', 0.12, i * 0.22 + 0.11);
      }
    },
    caught() { this.tone(240, 0.9, 'sawtooth', 0.2, 0, 50); this.noise(0.7, 0.28, 420); },
    win()    { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.24, 'triangle', 0.2, i * 0.12)); },

    startMusic() {
      if (!this.ctx || this.timer) return;
      const loop = () => {
        this.playStep();
        const fast = G.state === 'choosing';
        this.timer = setTimeout(loop, fast ? 165 : 250);
      };
      loop();
    },
    stopMusic() { clearTimeout(this.timer); this.timer = null; },
    playStep() {
      const s = this.step++;
      if (!settings.sound || !this.ctx) return;
      const prog = [[220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7], [164.8, 207.7, 246.9]];
      const chord = prog[Math.floor(s / 8) % 4];
      const order = [0, 1, 2, 1];
      this.tone(chord[order[s % 4]] * 2, 0.2, 'triangle', 0.045);
      if (s % 4 === 0) this.tone(chord[0] / 2, 0.45, 'sine', 0.09);
      if (G.state === 'choosing' && s % 2 === 0) this.noise(0.04, 0.05, 7000);
    },
  };

  /* ================= CANVAS ================= */
  const canvas = el.canvas;
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, DPR = 1, scale = 1, viewW = 0;

  function resize() {
    const r = el.stage.getBoundingClientRect();
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, r.width);
    H = Math.max(1, r.height);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    scale = H / VH;
    viewW = W / scale;
  }

  /* ================= GAME STATE ================= */
  const G = {
    state: 'menu', paused: false,
    levelIndex: 0, cfg: LEVELS[0],
    score: 0, levelStartScore: 0, runId: 0,
    blocks: [], current: -1, finishX: 0, worldW: 1000,
    levelTime: 0, levelTimeMax: 0, decisionLeft: 0,
    freeze: 0, shield: false, hintPending: false,
    streak: 0, attempts: 0, correct: 0,
    phaseT: 0, phaseDur: 0, fromX: 0, fromY: 0, toX: 0,
    jumpCorrect: false, jumpFast: false,
    reason: null, missed: null, endShown: false,
    t: 0, banner: null, flash: 0, flashColor: '#fff', shake: 0, lastTick: -1,
  };
  const hider = { x: 90, y: DOCK_TOP - HIDER_R, sx: 1, sy: 1, camo: null, alarm: false };
  const seeker = { x: -80, mode: 'patrol', face: 1, legT: 0, grabT: 0, aimX: 300, aimY: 300 };
  let camX = 0;
  const particles = [];
  const floats = [];

  /* ================= LEVEL BUILD ================= */
  function buildLevel(cfg) {
    const blocks = [];
    let prev = -1;
    for (let i = 0; i < cfg.blocks; i++) {
      let c;
      do { c = Math.floor(Math.random() * cfg.choices); } while (c === prev && cfg.choices > 1);
      prev = c;
      blocks.push({
        i, x: FIRST_X + i * SPACING,
        baseY: BLOCK_Y + Math.sin(i * 1.35) * 26,
        color: c, shape: pick(SHAPES),
        mist: 1, revealed: false, crossed: false,
        power: null, phase: Math.random() * 6,
      });
    }
    const candidates = blocks.slice(1, -1);
    candidates.forEach((b) => { if (Math.random() < 0.2) b.power = pick(Object.keys(POWERUPS)); });
    if (!blocks.some((b) => b.power) && candidates.length) pick(candidates).power = pick(Object.keys(POWERUPS));
    G.blocks = blocks;
    G.finishX = FIRST_X + (cfg.blocks - 1) * SPACING + 175;
    G.worldW = G.finishX + 240;
  }

  const blockY = (b) => b.baseY + Math.sin(G.t * 1.8 + b.phase) * 3.5;
  function standY(index) {
    if (index < 0) return DOCK_TOP - HIDER_R;
    if (index >= G.blocks.length) return FINISH_TOP - HIDER_R;
    return blockY(G.blocks[index]) - 2;
  }

  /* ================= FLOW ================= */
  function startRun() {
    settings.name = (el.playerName.value || '').trim().slice(0, 12);
    store.set('name', settings.name);
    G.runId = Date.now();
    G.score = 0;
    G.shield = false;
    startLevel(0);
  }

  function startLevel(idx) {
    G.levelIndex = idx;
    G.cfg = LEVELS[idx];
    buildLevel(G.cfg);
    G.levelStartScore = G.score;
    G.levelTimeMax = DIFFICULTY[settings.difficulty].time;
    G.levelTime = G.levelTimeMax;
    G.current = -1;
    G.freeze = 0; G.hintPending = false;
    G.streak = 0; G.attempts = 0; G.correct = 0;
    G.endShown = false; G.reason = null; G.missed = null; G.paused = false;
    G.flash = 0; G.shake = 0;
    hider.x = 90; hider.y = standY(-1); hider.camo = null; hider.alarm = false; hider.sx = hider.sy = 1;
    seeker.x = -60; seeker.mode = 'patrol'; seeker.grabT = 0;
    camX = -60;
    particles.length = 0; floats.length = 0;
    buildChoiceButtons();
    hidePopup();
    showScreen(null);
    el.hud.classList.remove('hidden');
    resize();
    G.state = 'intro';
    G.phaseT = 0;
    G.banner = { lines: [`Level ${idx + 1}`, 'Memorize each color before the mist rolls in!'], t: 0, dur: 1.9, color: '#ffffff' };
    Sound.init();
    Sound.startMusic();
  }

  function beginApproach() {
    const next = G.current + 1;
    G.fromX = hider.x;
    G.fromY = hider.y;
    if (next >= G.blocks.length) {
      G.state = 'finishing';
      G.phaseT = 0;
      G.phaseDur = 0.8;
      G.toX = G.finishX + 45;
      hider.sx = 0.8; hider.sy = 1.2;
      Sound.jump();
      return;
    }
    G.blocks[next].revealed = true;
    G.state = 'moving';
    G.phaseT = 0;
    G.phaseDur = G.cfg.reveal;
    G.toX = G.current < 0 ? 142 : G.blocks[G.current].x + 24;
  }

  function openChoice() {
    G.state = 'choosing';
    G.decisionLeft = G.cfg.decision;
    G.lastTick = Math.ceil(G.decisionLeft);
    const b = G.blocks[G.current + 1];
    b.revealed = false;
    showPopup(b);
    Sound.whoosh();
  }

  function choose(ci) {
    if (G.state !== 'choosing' || G.paused) return;
    if (ci < 0 || ci >= G.cfg.choices) return;
    const b = G.blocks[G.current + 1];
    const btns = el.choices.children;
    G.attempts++;
    Sound.click();
    if (ci === b.color) {
      G.correct++;
      G.streak++;
      G.jumpCorrect = true;
      G.jumpFast = G.decisionLeft >= G.cfg.decision * 0.5;
      btns[ci].classList.add('right');
      setTimeout(hidePopup, 160);
      startJump();
    } else if (G.shield) {
      G.shield = false;
      G.streak = 0;
      G.jumpCorrect = false;
      btns[ci].classList.add('wrong');
      btns[b.color].classList.add('right');
      addFloat('🛡️ Shield Saved You!', hider.x, hider.y - 50, '#c4b5fd', 20);
      showToast(`Shield broke! It was ${COLORS[b.color].name}.`);
      Sound.shield();
      setTimeout(hidePopup, 450);
      startJump();
    } else {
      btns[ci].classList.add('wrong');
      G.missed = b;
      caught('wrong');
    }
  }

  function startJump() {
    G.state = 'jumping';
    G.phaseT = 0;
    G.phaseDur = 0.5;
    G.fromX = hider.x;
    G.fromY = hider.y;
    hider.sx = 0.8; hider.sy = 1.25;
    Sound.jump();
  }

  function land() {
    G.current++;
    const b = G.blocks[G.current];
    const by = blockY(b);
    b.crossed = true;
    b.revealed = true;
    hider.x = b.x;
    hider.y = by - 2;
    hider.sx = 1.3; hider.sy = 0.72;
    hider.camo = { shape: b.shape, color: COLORS[b.color].hex };
    splash(b.x, by + 18, COLORS[b.color].hex);

    if (G.jumpCorrect) {
      let pts = 10;
      addFloat('Perfect Camouflage!', b.x, by - 70, '#ffffff', 22);
      addFloat('+10 Points', b.x, by - 46, '#fde047', 18, 0.12);
      if (G.jumpFast) {
        pts += 5;
        addFloat('+5 Fast Bonus!', b.x, by - 24, '#86efac', 16, 0.3);
      }
      if (G.streak > 0 && G.streak % 5 === 0) {
        pts += 25;
        addFloat(`🔥 Streak x${G.streak}! +25`, b.x, by - 96, '#fdba74', 20, 0.45);
        Sound.streak();
      }
      G.score += pts;
      Sound.correct();
      burst(b.x, by, [COLORS[b.color].hex, '#ffffff'], 14, { min: 60, max: 180, g: 120, life: 0.8 });
    } else {
      Sound.land();
    }

    if (b.power) collectPower(b);
    G.state = 'landed';
    G.phaseT = 0;
  }

  function collectPower(b) {
    const type = b.power;
    b.power = null;
    const p = POWERUPS[type];
    const by = blockY(b);
    if (type === 'freeze') G.freeze = 5;
    if (type === 'hint') G.hintPending = true;
    if (type === 'extra') G.levelTime += 15;
    if (type === 'shield') G.shield = true;
    addFloat(`${p.icon} ${p.name}!`, b.x, by - 120, p.color, 20, 0.6);
    showToast(p.msg);
    burst(b.x, by - 50, [p.color, '#ffffff'], 26, { min: 40, max: 200, g: 0, life: 0.9 });
    Sound.power();
  }

  function caught(reason) {
    if (!['moving', 'choosing', 'jumping', 'landed', 'finishing'].includes(G.state)) return;
    G.state = 'caught';
    G.reason = reason;
    G.phaseT = 0;
    if (reason !== 'wrong') G.missed = G.blocks[G.current + 1] || null;
    setTimeout(hidePopup, reason === 'wrong' ? 500 : 50);
    seeker.mode = 'chase';
    seeker.grabT = 0;
    hider.alarm = true;
    hider.camo = null; // camouflage blown
    G.flash = 0.5;
    G.flashColor = '#ef4444';
    G.shake = 0.35;
    const lines = {
      wrong: ['Seeker Detected You!'],
      slow: ['Too Slow!', 'The Seeker Found You!'],
      time: ['Time Up!', 'The Seeker Caught You!'],
    }[reason];
    G.banner = { lines, t: 0, dur: 999, color: '#fecaca' };
    Sound.alarm();
  }

  function showGameOver() {
    G.endShown = true;
    G.state = 'gameover';
    Sound.stopMusic();
    const isHigh = recordScore();
    const reasonText = {
      wrong: 'Wrong color - the Seeker spotted you!',
      slow: 'Too slow! The Seeker found you!',
      time: 'Time up! The Seeker caught you!',
    }[G.reason];
    const missed = G.missed ? ` The block was a <b style="color:${COLORS[G.missed.color].hex}">${COLORS[G.missed.color].name} ${SHAPE_NAMES[G.missed.shape]}</b>.` : '';
    el.overReason.innerHTML = esc(reasonText) + missed;
    const acc = G.attempts ? Math.round((G.correct / G.attempts) * 100) : 0;
    el.overStats.innerHTML =
      stat('Score', G.score) +
      stat('Level', `${G.levelIndex + 1} / ${LEVELS.length}`) +
      stat('Blocks Crossed', `${Math.max(0, G.current + 1)} / ${G.blocks.length}`) +
      stat('Accuracy', acc + '%');
    el.overHigh.classList.toggle('hidden', !isHigh);
    showScreen('over');
  }

  function win() {
    G.state = 'levelwon';
    G.phaseT = 0;
    const timeBonus = Math.floor(G.levelTime);
    G.score += 100 + timeBonus;
    G.lastTimeBonus = timeBonus;
    hider.camo = null;
    hider.sx = 1.3; hider.sy = 0.7;
    addFloat('+100 Finish!', hider.x, hider.y - 60, '#fde047', 22);
    addFloat(`+${timeBonus} Time Bonus`, hider.x, hider.y - 36, '#86efac', 18, 0.25);
    G.banner = { lines: ['You Escaped!'], t: 0, dur: 1.8, color: '#bbf7d0' };
    confetti(140);
    Sound.win();
  }

  function showWin() {
    G.endShown = true;
    G.state = 'levelresult';
    const isHigh = recordScore();
    const acc = G.attempts ? Math.round((G.correct / G.attempts) * 100) : 100;
    const ratio = G.levelTime / G.levelTimeMax;
    let stars = 1;
    if (acc === 100 && ratio >= 0.4) stars = 3;
    else if (acc >= 80 && ratio >= 0.2) stars = 2;
    el.winStars.innerHTML = [0, 1, 2].map((i) => `<span class="star ${i < stars ? 'on' : ''}">★</span>`).join('');
    el.winStats.innerHTML =
      stat('Score', G.score) +
      stat('Time Remaining', fmtTime(Math.floor(G.levelTime))) +
      stat('Accuracy', acc + '%') +
      stat('Stars Earned', `${stars} / 3`);
    const last = G.levelIndex >= LEVELS.length - 1;
    el.winExtra.textContent = last
      ? `All ${LEVELS.length} levels cleared! Includes +100 finish and +${G.lastTimeBonus} time bonus.`
      : `Level ${G.levelIndex + 1} complete! Includes +100 finish and +${G.lastTimeBonus} time bonus.`;
    el.nextBtn.classList.toggle('hidden', last);
    el.winHigh.classList.toggle('hidden', !isHigh);
    showScreen('win');
  }

  function goMenu() {
    if (G.state !== 'menu' && G.score > 0) recordScore();
    G.state = 'menu';
    G.paused = false;
    G.banner = null;
    Sound.stopMusic();
    hidePopup();
    el.hud.classList.add('hidden');
    resize();
    // ambient demo scene behind the menu
    buildLevel(LEVELS[1]);
    G.blocks.forEach((b) => { b.mist = 0; b.revealed = true; });
    G.current = -1;
    hider.x = 90; hider.y = standY(-1); hider.camo = null; hider.alarm = false;
    seeker.mode = 'patrol'; seeker.x = 300;
    particles.length = 0; floats.length = 0;
    refreshStartScreen();
    showScreen('start');
  }

  function togglePause(force) {
    const pausable = ['intro', 'moving', 'choosing', 'jumping', 'landed', 'finishing'];
    if (!pausable.includes(G.state)) return;
    G.paused = force !== undefined ? force : !G.paused;
    if (G.paused) {
      Sound.stopMusic();
      showScreen('pause');
    } else {
      showScreen(null);
      Sound.init();
      Sound.startMusic();
    }
  }

  /* ================= SCORES ================= */
  function recordScore() {
    if (G.score <= 0) return false;
    const list = store.get('leaderboard', []);
    const data = {
      id: G.runId,
      name: settings.name || 'Hider',
      score: G.score,
      level: G.levelIndex + 1,
      diff: settings.difficulty,
      date: Date.now(),
    };
    const existing = list.find((e) => e.id === G.runId);
    if (existing) { if (G.score > existing.score) Object.assign(existing, data); }
    else list.push(data);
    list.sort((a, b) => b.score - a.score);
    store.set('leaderboard', list.slice(0, 10));
    const prev = store.get('highScore', 0);
    if (G.score > prev) { store.set('highScore', G.score); return true; }
    return false;
  }

  /* ================= UI HELPERS ================= */
  const stat = (label, value) => `<div class="stat"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;

  function showScreen(name) {
    Object.entries(el.screens).forEach(([k, s]) => s.classList.toggle('hidden', k !== name));
  }

  function buildChoiceButtons() {
    el.choices.innerHTML = '';
    for (let i = 0; i < G.cfg.choices; i++) {
      const c = COLORS[i];
      const b = document.createElement('button');
      b.className = 'choice-btn' + (c.light ? ' light' : '');
      b.style.setProperty('--c', c.hex);
      b.setAttribute('aria-label', c.name);
      b.innerHTML = `<kbd>${i + 1}</kbd><span class="dot"></span>${c.name}`;
      b.addEventListener('click', () => choose(i));
      el.choices.appendChild(b);
    }
  }

  function showPopup(block) {
    [...el.choices.children].forEach((b) => b.classList.remove('right', 'wrong', 'hint', 'dim'));
    if (G.hintPending) {
      G.hintPending = false;
      [...el.choices.children].forEach((b, i) => b.classList.add(i === block.color ? 'hint' : 'dim'));
    }
    updateDecisionUI();
    el.popup.classList.remove('hidden');
  }
  function hidePopup() { el.popup.classList.add('hidden'); }

  function updateDecisionUI() {
    const left = Math.max(0, G.decisionLeft);
    const pct = (left / G.cfg.decision) * 100;
    el.decisionTime.textContent = Math.ceil(left);
    el.decisionBar.style.width = pct + '%';
    el.decisionBar.className = pct < 34 ? 'low' : pct < 60 ? 'mid' : '';
  }

  let toastTimer = null;
  function showToast(text) {
    el.toast.textContent = text;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2200);
  }

  const hudCache = {};
  function setText(node, key, val) {
    if (hudCache[key] !== val) { hudCache[key] = val; node.textContent = val; }
  }
  function updateHUD() {
    if (G.state === 'menu') return;
    setText(el.score, 'score', String(G.score));
    setText(el.level, 'level', `${G.levelIndex + 1}`);
    setText(el.blocks, 'blocks', String(Math.max(0, G.blocks.length - (G.current + 1))));
    setText(el.time, 'time', fmtTime(G.levelTime));
    el.timeBox.classList.toggle('danger', G.levelTime <= 10 && G.freeze <= 0 && G.state !== 'levelwon' && G.state !== 'levelresult');
    el.timeBox.classList.toggle('frozen', G.freeze > 0);
    const chips = [];
    if (G.shield) chips.push('<span class="chip shield">🛡️ Shield</span>');
    if (G.freeze > 0) chips.push(`<span class="chip freeze">❄️ ${Math.ceil(G.freeze)}s</span>`);
    if (G.hintPending) chips.push('<span class="chip hint">💡 Hint ready</span>');
    if (G.streak >= 2) chips.push(`<span class="chip streak">🔥 ${G.streak}</span>`);
    const html = chips.join('');
    if (hudCache.status !== html) { hudCache.status = html; el.status.innerHTML = html; }
  }

  function refreshStartScreen() {
    el.playerName.value = settings.name;
    [...el.difficultySeg.children].forEach((b) => b.classList.toggle('active', b.dataset.diff === settings.difficulty));
    [...el.skinSeg.children].forEach((b) => b.classList.toggle('active', b.dataset.skin === settings.skin));
    el.soundToggle.textContent = `${settings.sound ? '🔊' : '🔇'} Sound: ${settings.sound ? 'On' : 'Off'}`;
    el.soundToggle.setAttribute('aria-pressed', String(settings.sound));
    el.hudSoundBtn.textContent = settings.sound ? '🔊' : '🔇';
    el.darkToggle.textContent = `${settings.dark ? '☀️ Light Mode' : '🌙 Dark Mode'}`;
    el.darkToggle.setAttribute('aria-pressed', String(settings.dark));
    document.body.classList.toggle('dark', settings.dark);
    el.highScore.textContent = store.get('highScore', 0);
    const list = store.get('leaderboard', []);
    el.leaderboard.innerHTML = list.length
      ? list.slice(0, 5).map((e, i) => `<li><span class="rank">${i + 1}</span><span class="lb-name">${esc(e.name)}</span><span class="lb-meta">L${e.level} · ${esc((DIFFICULTY[e.diff] || {}).label || '')}</span><span class="lb-score">${e.score}</span></li>`).join('')
      : '<li class="empty">No escapes yet - be the first!</li>';
  }

  /* ================= EFFECTS ================= */
  function burst(x, y, colors, count, o = {}) {
    for (let i = 0; i < count; i++) {
      const a = o.angle !== undefined ? o.angle + rand(-o.spread, o.spread) : rand(0, Math.PI * 2);
      const sp = rand(o.min || 60, o.max || 200);
      particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0, max: rand(0.5, 1.1) * (o.life || 1),
        color: Array.isArray(colors) ? pick(colors) : colors,
        size: rand(o.smin || 2, o.smax || 5),
        g: o.g !== undefined ? o.g : 420,
        type: o.type || 'dot', rot: rand(0, 6), vr: rand(-8, 8),
      });
    }
  }
  function splash(x, y, color) {
    burst(x, y, ['#e0f2fe', '#ffffff', '#7dd3fc', color], 22, { angle: -Math.PI / 2, spread: 1.15, min: 90, max: 240, g: 520, life: 0.9 });
  }
  function confetti(n) {
    const cols = COLORS.map((c) => c.hex);
    for (let i = 0; i < n; i++) {
      particles.push({
        x: camX + rand(0, viewW), y: rand(-60, 0),
        vx: rand(-40, 40), vy: rand(40, 160),
        life: 0, max: rand(2.2, 3.4), color: pick(cols),
        size: rand(4, 8), g: 90, type: 'rect', rot: rand(0, 6), vr: rand(-6, 6),
      });
    }
  }
  function addFloat(text, x, y, color, size = 18, delay = 0) {
    floats.push({ text, x, y, color, size, life: -delay, max: 1.4 });
  }

  /* ================= UPDATE ================= */
  function update(dt) {
    G.t += dt;
    const timed = ['moving', 'choosing', 'jumping', 'landed', 'finishing'].includes(G.state);
    if (timed) {
      if (G.freeze > 0) {
        G.freeze = Math.max(0, G.freeze - dt);
        if (Math.random() < 0.3) burst(camX + rand(0, viewW), -5, ['#e0f2fe', '#ffffff'], 1, { angle: Math.PI / 2, spread: 0.3, min: 30, max: 70, g: 10, life: 3, smin: 1.5, smax: 3 });
      } else {
        G.levelTime -= dt;
        if (G.levelTime <= 0) { G.levelTime = 0; caught('time'); }
      }
    }

    // mist animation
    for (const b of G.blocks) {
      const target = b.revealed || b.crossed ? 0 : 1;
      const rate = target === 0 ? 9 : 3.5;
      b.mist += clamp(target - b.mist, -rate * dt, rate * dt);
    }

    switch (G.state) {
      case 'menu':
        hider.y = standY(-1) - Math.abs(Math.sin(G.t * 2)) * 4;
        break;

      case 'intro':
        G.phaseT += dt;
        hider.y = standY(-1);
        if (G.phaseT >= 1.9) beginApproach();
        break;

      case 'moving': {
        G.phaseT += dt;
        const k = Math.min(1, G.phaseT / G.phaseDur);
        hider.x = lerp(G.fromX, G.toX, easeInOut(k));
        hider.y = standY(G.current) - Math.abs(Math.sin(k * Math.PI * 3)) * 5;
        if (k >= 1) openChoice();
        break;
      }

      case 'choosing': {
        if (G.freeze <= 0) G.decisionLeft -= dt;
        hider.y = standY(G.current);
        const ceil = Math.ceil(Math.max(0, G.decisionLeft));
        if (ceil !== G.lastTick) {
          G.lastTick = ceil;
          if (ceil <= 3 && ceil > 0) Sound.tick();
        }
        updateDecisionUI();
        if (G.decisionLeft <= 0) caught('slow');
        break;
      }

      case 'jumping': {
        G.phaseT += dt;
        const k = Math.min(1, G.phaseT / G.phaseDur);
        const b = G.blocks[G.current + 1];
        hider.x = lerp(G.fromX, b.x, k);
        hider.y = lerp(G.fromY, blockY(b) - 2, k) - Math.sin(Math.PI * k) * 72;
        if (k >= 1) land();
        break;
      }

      case 'landed':
        G.phaseT += dt;
        hider.y = standY(G.current);
        if (G.phaseT >= 0.32) beginApproach();
        break;

      case 'finishing': {
        G.phaseT += dt;
        const k = Math.min(1, G.phaseT / G.phaseDur);
        hider.x = lerp(G.fromX, G.toX, k);
        hider.y = lerp(G.fromY, FINISH_TOP - HIDER_R, k) - Math.sin(Math.PI * k) * 90;
        if (k >= 1) { splash(hider.x, FINISH_TOP + 10, '#86efac'); win(); }
        break;
      }

      case 'caught':
        G.phaseT += dt;
        if (seeker.mode === 'grab' && seeker.grabT > 0.25) {
          // pulled toward the seeker's net
          hider.y = lerp(hider.y, SEEKER_Y - 60, Math.min(1, dt * 1.6));
          hider.x = lerp(hider.x, seeker.x + seeker.face * 10, Math.min(1, dt * 1.6));
        }
        if (!G.endShown && ((seeker.mode === 'grab' && seeker.grabT > 1.2) || G.phaseT > 5)) showGameOver();
        break;

      case 'levelwon':
        G.phaseT += dt;
        hider.y = FINISH_TOP - HIDER_R - Math.abs(Math.sin(G.t * 6)) * 14;
        if (Math.random() < 0.15) confetti(2);
        if (!G.endShown && G.phaseT > 2.0) showWin();
        break;

      case 'levelresult':
      case 'gameover':
        break;
    }

    // squash & stretch recovery
    hider.sx += (1 - hider.sx) * Math.min(1, dt * 10);
    hider.sy += (1 - hider.sy) * Math.min(1, dt * 10);

    updateSeeker(dt);
    updateCamera(dt);

    // particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.type === 'rect') p.vx += Math.sin(G.t * 3 + i) * 20 * dt;
      if (p.life >= p.max) particles.splice(i, 1);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life += dt;
      if (f.life > 0) f.y -= 26 * dt;
      if (f.life >= f.max) floats.splice(i, 1);
    }
    if (G.banner) {
      G.banner.t += dt;
      if (G.banner.t > G.banner.dur) G.banner = null;
    }
    G.flash = Math.max(0, G.flash - dt * 1.2);
    G.shake = Math.max(0, G.shake - dt);
  }

  function updateSeeker(dt) {
    const prevX = seeker.x;
    if (seeker.mode === 'patrol') {
      let target, maxSp = 130;
      if (G.state === 'menu') {
        target = camX + viewW * 0.5 + Math.sin(G.t * 0.45) * viewW * 0.32;
      } else if (G.state === 'choosing') {
        const p = 1 - G.decisionLeft / G.cfg.decision;
        target = hider.x - 160 * (1 - p) - 25; // creeps closer as time runs out
        maxSp = 95;
      } else if (G.state === 'levelwon' || G.state === 'levelresult') {
        target = Math.min(seeker.x, G.finishX - 120);
        maxSp = 60;
      } else {
        target = hider.x - 110 + Math.sin(G.t * 0.7) * 150;
      }
      seeker.x += clamp(target - seeker.x, -maxSp * dt, maxSp * dt);
    } else if (seeker.mode === 'chase') {
      const dx = hider.x - seeker.x;
      const step = 560 * dt;
      if (Math.abs(dx) <= step + 4) {
        seeker.x = hider.x;
        seeker.mode = 'grab';
        seeker.grabT = 0;
        G.shake = 0.6;
        G.flash = 0.7;
        G.flashColor = '#ef4444';
        Sound.caught();
        burst(hider.x, hider.y, ['#ef4444', '#fca5a5', '#ffffff'], 30, { min: 80, max: 260, g: 200 });
      } else {
        seeker.x += Math.sign(dx) * step;
      }
    } else if (seeker.mode === 'grab') {
      seeker.grabT += dt;
    }
    seeker.legT += Math.abs(seeker.x - prevX) * 0.12;
    if (Math.abs(hider.x - seeker.x) > 3) seeker.face = Math.sign(hider.x - seeker.x);

    // searchlight aim
    let tx, ty;
    if (G.state === 'caught' || G.state === 'gameover') {
      tx = hider.x; ty = hider.y;
    } else if (G.state === 'choosing') {
      const p = 1 - G.decisionLeft / G.cfg.decision;
      tx = lerp(seeker.x + Math.sin(G.t * 1.4) * 220, hider.x, 0.3 + 0.7 * p);
      ty = lerp(300, hider.y, p);
    } else {
      tx = seeker.x + seeker.face * 80 + Math.sin(G.t * 0.9) * 240;
      ty = 300 + Math.sin(G.t * 0.6) * 45;
    }
    const k = 1 - Math.exp(-dt * 4);
    seeker.aimX = lerp(seeker.aimX, tx, k);
    seeker.aimY = lerp(seeker.aimY, ty, k);
  }

  function updateCamera(dt) {
    let target;
    if (G.state === 'menu') target = (Math.sin(G.t * 0.07) * 0.5 + 0.5) * Math.max(0, G.worldW - viewW);
    else if (G.state === 'caught' || G.state === 'gameover') target = (hider.x + seeker.x) / 2 - viewW / 2;
    else target = hider.x - viewW * 0.38;
    const minC = -60;
    const maxC = Math.max(minC, G.worldW - viewW);
    target = clamp(target, minC, maxC);
    camX += (target - camX) * Math.min(1, dt * 3);
  }

  /* ================= RENDER ================= */
  function theme() {
    return settings.dark
      ? {
          sky: ['#070b1f', '#151f48', '#2a3870'], water: ['#16466e', '#0a2540'],
          wave: 'rgba(160,200,255,0.13)', sand: ['#4a3f2c', '#2e271b'], foam: 'rgba(200,220,255,0.45)',
          hill: '#0f1734', hill2: '#18234d', mist: '#64748b', mistPuff: 'rgba(148,163,184,0.85)',
          cone: '255,236,160', coneA: 0.24, dock: '#6b4423', dockDark: '#3f2814', grass: '#2f6b3b', cloud: 'rgba(255,255,255,0.08)',
          text: '#e2e8f0',
        }
      : {
          sky: ['#5fb8f5', '#a8dcff', '#e6f6ff'], water: ['#2ba6db', '#0c6699'],
          wave: 'rgba(255,255,255,0.22)', sand: ['#f6dea0', '#e6c075'], foam: 'rgba(255,255,255,0.8)',
          hill: '#4f9a5c', hill2: '#76c084', mist: '#b8c3d1', mistPuff: 'rgba(241,245,249,0.92)',
          cone: '255,245,170', coneA: 0.2, dock: '#9a6533', dockDark: '#5e3a17', grass: '#4caf50', cloud: 'rgba(255,255,255,0.85)',
          text: '#0f172a',
        };
  }

  function roundRectPath(c, x, y, w, h, r) {
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function shapePath(c, shape, x, y, r) {
    c.beginPath();
    switch (shape) {
      case 'circle':
        c.arc(x, y, r, 0, Math.PI * 2);
        break;
      case 'square':
        roundRectPath(c, x - r * 0.86, y - r * 0.86, r * 1.72, r * 1.72, r * 0.22);
        break;
      case 'triangle':
        c.moveTo(x, y - r * 1.05);
        c.lineTo(x + r * 1.02, y + r * 0.78);
        c.lineTo(x - r * 1.02, y + r * 0.78);
        c.closePath();
        break;
      case 'hexagon':
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
          if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.closePath();
        break;
      case 'star':
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (Math.PI / 5) * i;
          const rr = i % 2 === 0 ? r * 1.1 : r * 0.48;
          const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
          if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.closePath();
        break;
      case 'diamond':
        c.moveTo(x, y - r * 1.1);
        c.lineTo(x + r * 0.85, y);
        c.lineTo(x, y + r * 1.1);
        c.lineTo(x - r * 0.85, y);
        c.closePath();
        break;
    }
  }

  function drawSky(th) {
    const skyH = SKY_H * scale + 2;
    const g = ctx.createLinearGradient(0, 0, 0, skyH);
    g.addColorStop(0, th.sky[0]); g.addColorStop(0.6, th.sky[1]); g.addColorStop(1, th.sky[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, skyH);

    if (settings.dark) {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 50; i++) {
        const x = hash(i) * W, y = hash(i + 100) * skyH * 0.85;
        ctx.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(G.t * (0.5 + hash(i + 7)) + i));
        ctx.fillRect(x, y, 1.6, 1.6);
      }
      ctx.globalAlpha = 1;
      // moon
      const mx = W * 0.82, my = 52 * scale, mr = 22 * scale;
      ctx.fillStyle = '#f8fafc';
      ctx.shadowColor = 'rgba(248,250,252,0.6)'; ctx.shadowBlur = 24;
      ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = th.sky[1];
      ctx.beginPath(); ctx.arc(mx + mr * 0.45, my - mr * 0.2, mr * 0.85, 0, Math.PI * 2); ctx.fill();
    } else {
      const sx = W * 0.82, sy = 50 * scale, sr = 24 * scale;
      ctx.fillStyle = 'rgba(255,236,150,0.35)';
      ctx.beginPath(); ctx.arc(sx, sy, sr * 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
    }

    // clouds (parallax)
    ctx.fillStyle = th.cloud;
    const span = viewW + 300;
    for (let i = 0; i < 6; i++) {
      let cx = (hash(i + 30) * span - camX * 0.15 + G.t * (6 + i)) % span;
      if (cx < 0) cx += span;
      cx = (cx - 150) * scale;
      const cy = (25 + hash(i + 50) * 60) * scale;
      const s = (0.7 + hash(i + 70) * 0.6) * scale;
      ctx.beginPath();
      ctx.arc(cx, cy, 16 * s, 0, Math.PI * 2);
      ctx.arc(cx + 18 * s, cy - 8 * s, 20 * s, 0, Math.PI * 2);
      ctx.arc(cx + 40 * s, cy, 15 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // distant hills (parallax)
    drawHills(th.hill2, 0.18, 122, 0.011, 18);
    drawHills(th.hill, 0.3, 136, 0.017, 12);
  }

  function drawHills(color, par, base, freq, amp) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, SKY_H * scale + 2);
    for (let x = 0; x <= W + 10; x += 10) {
      const wx = x / scale + camX * par;
      const y = base + Math.sin(wx * freq) * amp + Math.sin(wx * freq * 2.7 + 1) * amp * 0.45;
      ctx.lineTo(x, y * scale);
    }
    ctx.lineTo(W, SKY_H * scale + 2);
    ctx.closePath();
    ctx.fill();
  }

  function drawWater(th) {
    const x0 = camX - 60, w = viewW + 120;
    const g = ctx.createLinearGradient(0, SKY_H, 0, SHORE_Y);
    g.addColorStop(0, th.water[0]); g.addColorStop(1, th.water[1]);
    ctx.fillStyle = g;
    ctx.fillRect(x0, SKY_H, w, SHORE_Y - SKY_H + 2);
    ctx.strokeStyle = th.wave;
    ctx.lineWidth = 2;
    for (let row = 0; row < 10; row++) {
      const yBase = SKY_H + 18 + row * 28;
      ctx.beginPath();
      for (let x = Math.floor(x0 / 20) * 20; x <= x0 + w; x += 20) {
        const y = yBase + Math.sin(x * 0.03 + G.t * 1.4 + row * 1.7) * 3;
        if (x === Math.floor(x0 / 20) * 20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  function drawBeach(th) {
    const x0 = camX - 60, w = viewW + 120;
    const g = ctx.createLinearGradient(0, SHORE_Y, 0, VH);
    g.addColorStop(0, th.sand[0]); g.addColorStop(1, th.sand[1]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x0, VH + 5);
    for (let x = Math.floor(x0 / 16) * 16; x <= x0 + w; x += 16) {
      ctx.lineTo(x, SHORE_Y + Math.sin(x * 0.045 + G.t * 1.8) * 3);
    }
    ctx.lineTo(x0 + w, VH + 5);
    ctx.closePath();
    ctx.fill();
    // foam
    ctx.strokeStyle = th.foam;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = Math.floor(x0 / 16) * 16; x <= x0 + w; x += 16) {
      const y = SHORE_Y + Math.sin(x * 0.045 + G.t * 1.8) * 3;
      if (x === Math.floor(x0 / 16) * 16) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // decorations: shells, pebbles, grass tufts
    const k0 = Math.floor(x0 / 70), k1 = Math.ceil((x0 + w) / 70);
    for (let k = k0; k <= k1; k++) {
      const h = hash(k);
      const x = k * 70 + hash(k + 9) * 40;
      const y = SHORE_Y + 30 + hash(k + 5) * 55;
      if (h < 0.25) {
        ctx.fillStyle = settings.dark ? '#8b7d6b' : '#fbcfe8';
        ctx.beginPath(); ctx.ellipse(x, y, 6, 4, 0, 0, Math.PI * 2); ctx.fill();
      } else if (h < 0.5) {
        ctx.strokeStyle = th.grass; ctx.lineWidth = 2;
        ctx.beginPath();
        for (let j = -1; j <= 1; j++) {
          ctx.moveTo(x + j * 4, y);
          ctx.quadraticCurveTo(x + j * 6, y - 8, x + j * 9 + Math.sin(G.t * 2 + k) * 2, y - 14);
        }
        ctx.stroke();
      } else if (h < 0.62) {
        ctx.fillStyle = settings.dark ? '#57534e' : '#a8a29e';
        ctx.beginPath(); ctx.ellipse(x, y, 5, 3.5, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawDock(th) {
    ctx.fillStyle = th.dockDark;
    [-50, 0, 50, 100, 140].forEach((px) => ctx.fillRect(px, DOCK_TOP + 10, 9, SHORE_Y - DOCK_TOP));
    ctx.fillStyle = th.dock;
    ctx.beginPath(); roundRectPath(ctx, -90, DOCK_TOP, 248, 16, 4); ctx.fill();
    ctx.strokeStyle = th.dockDark; ctx.lineWidth = 1.5;
    for (let x = -68; x < 158; x += 22) { ctx.beginPath(); ctx.moveTo(x, DOCK_TOP + 1); ctx.lineTo(x, DOCK_TOP + 15); ctx.stroke(); }
    // sign
    ctx.fillStyle = th.dockDark;
    ctx.fillRect(28, DOCK_TOP - 46, 6, 46);
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath(); roundRectPath(ctx, 2, DOCK_TOP - 70, 60, 26, 5); ctx.fill();
    ctx.strokeStyle = th.dockDark; ctx.stroke();
    ctx.fillStyle = '#7c2d12';
    ctx.font = '900 13px ' + getComputedStyle(document.body).fontFamily;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('START', 32, DOCK_TOP - 56);
  }

  function drawFinish(th) {
    const fx = G.finishX;
    if (fx < camX - 300 || fx > camX + viewW + 300) return;
    // island
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.ellipse(fx + 80, 330, 140, 22, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = th.sand[0];
    ctx.beginPath(); ctx.ellipse(fx + 80, 312, 125, 30, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = th.grass;
    ctx.beginPath(); ctx.ellipse(fx + 80, 298, 115, 14, 0, 0, Math.PI * 2); ctx.fill();
    // palm tree
    const px = fx + 170, py = 296;
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + 12, py - 50, px + 4, py - 95); ctx.stroke();
    ctx.fillStyle = '#16a34a';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.6 + Math.sin(G.t * 1.5 + i) * 0.05;
      ctx.save(); ctx.translate(px + 4, py - 95); ctx.rotate(a);
      ctx.beginPath(); ctx.ellipse(28, 0, 30, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // flag
    const fpx = fx + 110;
    ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(fpx, 298); ctx.lineTo(fpx, 190); ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(fpx, 192);
    for (let i = 0; i <= 10; i++) {
      const x = fpx + i * 5;
      ctx.lineTo(x, 192 + Math.sin(G.t * 6 - i * 0.6) * 3);
    }
    for (let i = 10; i >= 0; i--) {
      const x = fpx + i * 5;
      ctx.lineTo(x, 220 + Math.sin(G.t * 6 - i * 0.6) * 3);
    }
    ctx.closePath(); ctx.fill();
    ctx.font = '900 16px ' + getComputedStyle(document.body).fontFamily;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.strokeText('FINISH', fx + 60, 260);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('FINISH', fx + 60, 260);
  }

  function drawBlocks(th) {
    const fontFam = getComputedStyle(document.body).fontFamily;
    const nextIdx = G.current + 1;
    for (const b of G.blocks) {
      if (b.x < camX - 80 || b.x > camX + viewW + 80) continue;
      const y = blockY(b);
      // ripple
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath(); ctx.ellipse(b.x, y + BLOCK_R * 0.95, BLOCK_R * 1.25 + Math.sin(G.t * 2 + b.phase) * 3, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(b.x, y + BLOCK_R * 0.9, BLOCK_R * 0.95, 5, 0, 0, Math.PI * 2); ctx.fill();

      // next-block target ring
      if (b.i === nextIdx && (G.state === 'choosing' || G.state === 'moving')) {
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = -G.t * 30;
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(b.x, y, BLOCK_R + 12 + Math.sin(G.t * 6) * 2, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }

      // block body
      const col = COLORS[b.color].hex;
      shapePath(ctx, b.shape, b.x, y, BLOCK_R);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.stroke();
      // gloss
      ctx.save();
      shapePath(ctx, b.shape, b.x, y, BLOCK_R);
      ctx.clip();
      const gl = ctx.createLinearGradient(b.x, y - BLOCK_R, b.x, y + BLOCK_R);
      gl.addColorStop(0, 'rgba(255,255,255,0.35)');
      gl.addColorStop(0.5, 'rgba(255,255,255,0)');
      gl.addColorStop(1, 'rgba(0,0,0,0.15)');
      ctx.fillStyle = gl;
      ctx.fillRect(b.x - BLOCK_R * 1.2, y - BLOCK_R * 1.2, BLOCK_R * 2.4, BLOCK_R * 2.4);
      ctx.restore();

      // mist overlay
      if (b.mist > 0.01) {
        ctx.save();
        ctx.globalAlpha = b.mist;
        shapePath(ctx, b.shape, b.x, y, BLOCK_R);
        ctx.fillStyle = th.mist;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.stroke();
        ctx.fillStyle = th.mistPuff;
        for (let k = 0; k < 4; k++) {
          const a = G.t * 0.6 + k * 1.6 + b.phase;
          ctx.beginPath();
          ctx.arc(b.x + Math.cos(a) * 20, y + Math.sin(a * 1.3) * 10 + 6, 13 + Math.sin(a * 2) * 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = settings.dark ? '#e2e8f0' : '#475569';
        ctx.font = '900 22px ' + fontFam;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('?', b.x, y - 2);
        ctx.restore();
      }

      // power-up bubble
      if (b.power) {
        const p = POWERUPS[b.power];
        const py = y - BLOCK_R - 26 + Math.sin(G.t * 3 + b.phase) * 4;
        ctx.save();
        ctx.shadowColor = p.color; ctx.shadowBlur = 14;
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath(); ctx.arc(b.x, py, 15, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = p.color; ctx.lineWidth = 3; ctx.stroke();
        ctx.font = '17px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(p.icon, b.x, py + 1);
        ctx.restore();
      }
    }
  }

  function drawEyes(x, y, size, lookX, scared) {
    const ex = size * 0.32;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.2;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(x + s * ex, y, size * 0.24, size * (scared ? 0.3 : 0.27), 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#0f172a';
    const blink = Math.sin(G.t * 1.3) > 0.985 ? 0.2 : 1;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(x + s * ex + lookX * size * 0.08, y + 1, size * (scared ? 0.08 : 0.12), size * 0.13 * blink, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawHider() {
    const r = HIDER_R;
    ctx.save();
    let x = hider.x, y = hider.y;
    if (hider.alarm && G.state === 'caught') x += Math.sin(G.t * 60) * 2;
    ctx.translate(x, y);
    ctx.scale(hider.sx, hider.sy);
    const lookX = clamp((seeker.x - hider.x) / 150, -1, 1);

    if (hider.camo) {
      shapePath(ctx, hider.camo.shape, 0, 0, r * 0.95);
      ctx.fillStyle = hider.camo.color;
      ctx.fill();
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.stroke();
      ctx.setLineDash([]);
      drawEyes(0, -1, r, lookX, false);
    } else {
      const skin = SKINS[settings.skin];
      ctx.fillStyle = skin.color;
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 2;
      if (settings.skin === 'robot') {
        ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(0, -r - 10); ctx.stroke();
        ctx.fillStyle = Math.sin(G.t * 6) > 0 ? '#ef4444' : '#fca5a5';
        ctx.beginPath(); ctx.arc(0, -r - 12, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = skin.color;
        ctx.beginPath(); roundRectPath(ctx, -r, -r, r * 2, r * 2, 6); ctx.fill(); ctx.stroke();
      } else if (settings.skin === 'cat') {
        for (const s of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(s * r * 0.85, -r * 0.35); ctx.lineTo(s * r * 0.75, -r * 1.25); ctx.lineTo(s * r * 0.15, -r * 0.85); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
        for (const s of [-1, 1]) for (const k of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(s * r * 0.3, r * 0.35); ctx.lineTo(s * r * 1.1, r * 0.3 + k * 4); ctx.stroke();
        }
      } else {
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (settings.skin === 'ninja') {
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(-r, -r * 0.48, r * 2, r * 0.32);
          ctx.beginPath();
          ctx.moveTo(-r, -r * 0.35);
          ctx.lineTo(-r - 12, -r * 0.35 + Math.sin(G.t * 8) * 4 - 4);
          ctx.lineTo(-r - 10, -r * 0.1 + Math.sin(G.t * 8 + 1) * 4);
          ctx.closePath(); ctx.fill();
        }
      }
      drawEyes(0, settings.skin === 'ninja' ? r * 0.05 : -2, r, lookX, hider.alarm);
      if (!hider.alarm) {
        ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(0, r * 0.42, 4, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      } else {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath(); ctx.ellipse(0, r * 0.5, 3.5, 4.5, 0, 0, Math.PI * 2); ctx.fill();
      }
    }

    // shield bubble
    if (G.shield && G.state !== 'menu') {
      ctx.strokeStyle = `rgba(167,139,250,${0.55 + Math.sin(G.t * 5) * 0.25})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, r + 11, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(196,181,253,0.12)';
      ctx.fill();
    }
    ctx.restore();

    if (hider.alarm) {
      ctx.font = '900 30px ' + getComputedStyle(document.body).fontFamily;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 5; ctx.strokeStyle = '#ffffff';
      const ay = hider.y - r - 26 + Math.sin(G.t * 12) * 3;
      ctx.strokeText('!', hider.x, ay);
      ctx.fillStyle = '#ef4444';
      ctx.fillText('!', hider.x, ay);
    }
  }

  function drawSeekerLight(th) {
    const ox = seeker.x + seeker.face * 24, oy = SEEKER_Y - 14;
    const ax = seeker.aimX, ay = seeker.aimY;
    const dx = ax - ox, dy = ay - oy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const ex = ox + dx * 1.25, ey = oy + dy * 1.25;
    const spread = 0.3 * len;
    let rgb = th.cone, a = th.coneA;
    if (G.state === 'choosing') a += 0.22 * (1 - G.decisionLeft / G.cfg.decision);
    if (G.state === 'caught' || G.state === 'gameover') { rgb = '255,70,70'; a = 0.42; }
    const g = ctx.createLinearGradient(ox, oy, ex, ey);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(0.8, `rgba(${rgb},${a * 0.5})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.save();
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ex + nx * spread * 1.25, ey + ny * spread * 1.25);
    ctx.lineTo(ex - nx * spread * 1.25, ey - ny * spread * 1.25);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(${rgb},${a * 0.9})`;
    ctx.beginPath(); ctx.ellipse(ax, ay, spread * 0.55, spread * 0.32, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawSeeker() {
    const x = seeker.x, y = SEEKER_Y, f = seeker.face;
    const running = seeker.mode === 'chase';
    const swing = Math.sin(seeker.legT) * (running ? 11 : 6);
    const bob = Math.abs(Math.sin(seeker.legT)) * (running ? 4 : 2);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(x, y + 30, 24, 6, 0, 0, Math.PI * 2); ctx.fill();
    // legs
    ctx.strokeStyle = '#1e1b4b'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 7, y + 14 - bob); ctx.lineTo(x - 7 + swing, y + 28); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 7, y + 14 - bob); ctx.lineTo(x + 7 - swing, y + 28); ctx.stroke();
    // cloak
    const by = y - bob;
    const cg = ctx.createLinearGradient(x, by - 46, x, by + 20);
    cg.addColorStop(0, '#6d28d9'); cg.addColorStop(1, '#2e1065');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(x - 22, by + 20);
    ctx.quadraticCurveTo(x - 24, by - 20, x - f * 4, by - 48);
    ctx.quadraticCurveTo(x + 24, by - 20, x + 22, by + 20);
    ctx.closePath();
    ctx.fill();
    // hood opening
    ctx.fillStyle = '#0b0618';
    ctx.beginPath(); ctx.ellipse(x + f * 4, by - 20, 12, 10, 0, 0, Math.PI * 2); ctx.fill();
    // glowing eyes
    const alert = running || seeker.mode === 'grab' || G.state === 'choosing';
    ctx.save();
    ctx.fillStyle = running || seeker.mode === 'grab' ? '#ef4444' : '#fde047';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10;
    const eh = alert ? 3.2 : 2.4;
    ctx.beginPath(); ctx.ellipse(x + f * 4 - 4 + f * 2, by - 21, 2.6, eh, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + f * 4 + 4 + f * 2, by - 21, 2.6, eh, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // arm + flashlight
    ctx.strokeStyle = '#4c1d95'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x + f * 12, by - 4); ctx.lineTo(x + f * 22, by - 12); ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.save(); ctx.translate(x + f * 23, by - 13); ctx.rotate(Math.atan2(seeker.aimY - (by - 13), seeker.aimX - (x + f * 23)));
    ctx.fillRect(-3, -3.5, 10, 7);
    ctx.fillStyle = '#fef08a'; ctx.fillRect(6, -3.5, 3, 7);
    ctx.restore();

    if (running) {
      ctx.font = '900 26px ' + getComputedStyle(document.body).fontFamily;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 5; ctx.strokeStyle = '#ffffff';
      ctx.strokeText('!!', x, by - 66);
      ctx.fillStyle = '#ef4444';
      ctx.fillText('!!', x, by - 66);
    }

    // capture net beam
    if (seeker.mode === 'grab') {
      const hx = hider.x, hy = hider.y;
      ctx.save();
      ctx.strokeStyle = 'rgba(239,68,68,0.9)';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ef4444'; ctx.shadowBlur = 12;
      ctx.beginPath();
      const sx0 = x + f * 22, sy0 = by - 12;
      const steps = 12;
      ctx.moveTo(sx0, sy0);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const px = lerp(sx0, hx, t) + (i < steps ? Math.sin(G.t * 40 + i) * 6 : 0);
        const py = lerp(sy0, hy, t) + (i < steps ? Math.cos(G.t * 35 + i) * 6 : 0);
        ctx.lineTo(px, py);
      }
      ctx.stroke();
      // net
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(hx, hy, HIDER_R + 10, 0, Math.PI * 2); ctx.stroke();
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(hx + i * 8, hy - HIDER_R - 8); ctx.lineTo(hx + i * 8, hy + HIDER_R + 8); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(hx - HIDER_R - 8, hy + i * 8); ctx.lineTo(hx + HIDER_R + 8, hy + i * 8); ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of particles) {
      const a = 1 - p.life / p.max;
      ctx.globalAlpha = clamp(a * 1.4, 0, 1);
      ctx.fillStyle = p.color;
      if (p.type === 'rect') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawFloats() {
    const fam = getComputedStyle(document.body).fontFamily;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const f of floats) {
      if (f.life < 0) continue;
      const a = 1 - Math.max(0, (f.life - 0.9) / 0.5);
      const s = f.life < 0.15 ? 0.5 + (f.life / 0.15) * 0.5 : 1;
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.font = `900 ${Math.round(f.size * s)}px ${fam}`;
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(15,23,42,0.75)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawOverlays() {
    // tension vignette while choosing
    if (G.state === 'choosing' || G.state === 'caught') {
      const p = G.state === 'caught' ? 1 : 1 - G.decisionLeft / G.cfg.decision;
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(${G.state === 'caught' ? '120,0,0' : '0,0,0'},${0.15 + p * 0.35})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (G.freeze > 0 && G.state !== 'menu') {
      ctx.fillStyle = `rgba(125,211,252,${0.1 + Math.sin(G.t * 4) * 0.04})`;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(186,230,253,0.7)';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, W - 6, H - 6);
    }
    if (G.flash > 0) {
      ctx.globalAlpha = G.flash * 0.45;
      ctx.fillStyle = G.flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (G.banner) {
      const b = G.banner;
      const fam = getComputedStyle(document.body).fontFamily;
      const inK = Math.min(1, b.t / 0.25);
      const outK = b.dur < 100 ? Math.min(1, (b.dur - b.t) / 0.3) : 1;
      const s = 0.6 + 0.4 * (1 - Math.pow(1 - inK, 3));
      ctx.save();
      ctx.globalAlpha = clamp(outK, 0, 1);
      ctx.translate(W / 2, H * 0.6);
      ctx.scale(s, s);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const big = clamp(W * 0.085, 28, 58);
      const small = clamp(W * 0.04, 15, 26);
      let y = -((b.lines.length - 1) * (big * 0.55));
      b.lines.forEach((line, i) => {
        const size = i === 0 ? big : (b.lines.length === 2 && b.color !== '#ffffff' ? big * 0.7 : small);
        ctx.font = `900 ${size}px ${fam}`;
        ctx.lineWidth = Math.max(5, size * 0.16);
        ctx.strokeStyle = 'rgba(15,23,42,0.85)';
        ctx.strokeText(line, 0, y);
        ctx.fillStyle = b.color;
        ctx.fillText(line, 0, y);
        y += size * 1.15;
      });
      ctx.restore();
    }
  }

  function render() {
    const th = theme();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawSky(th);

    const shx = G.shake > 0 ? (Math.random() - 0.5) * G.shake * 18 : 0;
    const shy = G.shake > 0 ? (Math.random() - 0.5) * G.shake * 18 : 0;
    ctx.setTransform(DPR * scale, 0, 0, DPR * scale, (-camX * scale + shx) * DPR, shy * DPR);

    drawWater(th);
    drawBeach(th);
    drawDock(th);
    drawFinish(th);
    drawBlocks(th);
    drawSeekerLight(th);
    drawHider();
    drawSeeker();
    drawParticles();
    drawFloats();

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawOverlays();
  }

  /* ================= LOOP ================= */
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!G.paused) update(dt);
    updateHUD();
    render();
    requestAnimationFrame(frame);
  }

  /* ================= INPUT & WIRING ================= */
  const on = (sel, fn) => $(sel).addEventListener('click', (e) => { Sound.init(); Sound.click(); fn(e); });

  on('#playBtn', startRun);
  on('#instructionsBtn', () => showScreen('instructions'));
  on('#instructionsBack', () => showScreen('start'));
  on('#pauseBtn', () => togglePause());
  on('#resumeBtn', () => togglePause(false));
  on('#restartBtn', () => { G.score = G.levelStartScore; startLevel(G.levelIndex); });
  on('#pauseMenuBtn', goMenu);
  on('#retryBtn', () => { G.score = G.levelStartScore; startLevel(G.levelIndex); });
  on('#overMenuBtn', goMenu);
  on('#nextBtn', () => startLevel(Math.min(LEVELS.length - 1, G.levelIndex + 1)));
  on('#winRetryBtn', () => { G.score = G.levelStartScore; startLevel(G.levelIndex); });
  on('#winMenuBtn', goMenu);

  const toggleSound = () => {
    settings.sound = !settings.sound;
    store.set('sound', settings.sound);
    Sound.apply();
    if (settings.sound && G.state !== 'menu' && !G.paused) Sound.startMusic();
    refreshStartScreen();
  };
  on('#soundToggle', toggleSound);
  on('#hudSoundBtn', toggleSound);
  on('#darkToggle', () => {
    settings.dark = !settings.dark;
    store.set('dark', settings.dark);
    refreshStartScreen();
  });

  el.difficultySeg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    Sound.init(); Sound.click();
    settings.difficulty = b.dataset.diff;
    store.set('difficulty', settings.difficulty);
    refreshStartScreen();
  });
  el.skinSeg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    Sound.init(); Sound.click();
    settings.skin = b.dataset.skin;
    store.set('skin', settings.skin);
    hider.sx = 1.3; hider.sy = 0.7;
    refreshStartScreen();
  });
  el.playerName.addEventListener('input', () => {
    settings.name = el.playerName.value.trim().slice(0, 12);
    store.set('name', settings.name);
  });

  window.addEventListener('keydown', (e) => {
    if (e.target === el.playerName) {
      if (e.key === 'Enter') { el.playerName.blur(); startRun(); }
      return;
    }
    if (G.state === 'choosing' && !G.paused && /^[1-6]$/.test(e.key)) {
      choose(Number(e.key) - 1);
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { togglePause(); return; }
    if (e.key === 'Enter' && !el.screens.start.classList.contains('hidden')) { Sound.init(); startRun(); }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !G.paused) togglePause(true);
  });

  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(el.stage);
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 150));

  /* ================= BOOT ================= */
  resize();
  goMenu();
  requestAnimationFrame(frame);
})();
