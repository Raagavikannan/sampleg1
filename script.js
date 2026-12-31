(() => {
  'use strict';

  /* =========================================================================
   * 1. Configuration & Constants
   * ========================================================================= */

  const WORLD = {
    width: 1280,
    height: 720,
    padding: 40,
    gridSize: 40,
    maxDeltaSeconds: 0.05,
  };

  // Tunable simplified gyroscope physics model (easy to balance without breaking gameplay)
  const GYRO_PHYSICS = {
    flywheelInertia: 1.25,       // Simplified moment of inertia (I)
    ringGain: 1.45,              // Torque gain from gimbal tilt/pitch adjustments
    backupTorqueMax: 42,         // Max automatic backup stabilizer torque
    torqueSpikeThreshold: 58,    // Visual warning threshold for torque spikes
    torqueSpikeClamp: 95,        // Hard safety clamp to prevent runaway spin/tilt
    platformResponseRate: 4.5,   // How quickly platforms respond to net stabilization
    maxPlatformTiltDeg: 10,      // Visual/playable tilt clamp for floating platforms
  };

  const GAME_MODES = {
    TITLE: 'title',
    PLAYING: 'playing',
    PAUSED: 'paused',
    LEVEL_WIN: 'levelWin',
    LEVEL_LOSE: 'levelLose',
    GAME_OVER: 'gameOver',
  };

  const COLORS = {
    backdropOuter: '#050910',
    arenaFill: '#0a121f',
    arenaBorder: 'rgba(56, 189, 248, 0.28)',
    gridMinor: 'rgba(148, 163, 184, 0.04)',
    gridMajor: 'rgba(148, 163, 184, 0.08)',
    // Hydroelectric industrial environment palette
    wallBase: '#111a28',
    wallRecess: '#0c131f',
    wallHighlight: '#1e2c40',
    machineryFar: '#0f1826',
    machineryMid: '#162233',
    steelDark: '#1c293a',
    steelMid: '#2b3b52',
    steelLight: '#475569',
    pipeMain: '#233245',
    pipeShade: '#15202e',
    pipeBand: '#7c5329',
    waterDeep: '#062636',
    waterMid: '#0b3e54',
    waterSurface: 'rgba(56, 189, 248, 0.34)',
    waterFoam: 'rgba(186, 230, 253, 0.22)',
    hazardStripe: '#d97706',
    beaconAmber: '#f59e0b',
    beaconRed: '#f43f5e',
    steamColor: 'rgba(203, 213, 225, 0.14)',
    // Gameplay entities (high contrast against pit background)
    playerBody: '#22d3ee',
    playerCore: '#e0f2fe',
    playerSuit: '#0e7490',
    playerSuitDark: '#164e63',
    tokenOuter: '#34d399',
    tokenInner: '#d1fae5',
    tokenGlow: 'rgba(52, 211, 153, 0.28)',
    hitboxPlayer: 'rgba(34, 211, 238, 0.55)',
    hitboxToken: 'rgba(52, 211, 153, 0.55)',
    hitboxHazard: 'rgba(244, 63, 94, 0.5)',
    gyroBrass: '#f59e0b',
    gyroCopper: '#d97706',
    gyroGlow: 'rgba(34, 211, 238, 0.25)',
    platformFill: '#1e293b',
    platformTop: '#38bdf8',
    platformEdge: '#64748b',
    hazardCore: '#f43f5e',
    hazardGlow: 'rgba(244, 63, 94, 0.24)',
    hudBg: 'rgba(9, 15, 29, 0.84)',
    hudBorder: 'rgba(148, 163, 184, 0.28)',
    textPrimary: '#f1f5f9',
    textMuted: '#94a3b8',
    accentCyan: '#22d3ee',
    accentAmber: '#f59e0b',
  };

  const TRACKED_KEYS = new Set([
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Space',
  ]);

  /* =========================================================================
   * 2. DOM & Canvas Context References
   * ========================================================================= */

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const ui = {
    overlay: document.getElementById('ui-overlay'),
    panelTitle: document.getElementById('panel-title'),
    panelHowto: document.getElementById('panel-howto'),
    panelPaused: document.getElementById('panel-paused'),
    panelResult: document.getElementById('panel-result'),
    resultEyebrow: document.getElementById('result-eyebrow'),
    resultTitle: document.getElementById('result-title'),
    resultScore: document.getElementById('result-score'),
    resultAccuracy: document.getElementById('result-accuracy'),
    btnResultRestart: document.getElementById('btn-result-restart'),
    btnResultMenu: document.getElementById('btn-result-menu'),
    btnResultNext: document.getElementById('btn-result-next'),
    btnMenuPause: document.getElementById('btn-menu-pause'),
    btnStart: document.getElementById('btn-start'),
    btnHowto: document.getElementById('btn-howto'),
    btnHowtoBack: document.getElementById('btn-howto-back'),
    btnSound: document.getElementById('btn-sound'),
    btnSoundTitle: document.getElementById('btn-sound-title'),
    btnResume: document.getElementById('btn-resume'),
    btnRestartPause: document.getElementById('btn-restart-pause'),
    btnTogglePause: document.getElementById('btn-toggle-pause'),
    btnReset: document.getElementById('btn-reset'),
    levelButtons: Array.from(document.querySelectorAll('.level-btn')),
  };

  /* Lightweight Web Audio synth (no external audio files required) */
  let soundEnabled = true;
  let audioCtx = null;

  function playTone(freq, duration = 0.1, type = 'sine', gainPeak = 0.08) {
    if (!soundEnabled) return;
    try {
      if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        audioCtx = new AudioContextClass();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(gainPeak, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch {
      // Ignore audio errors on restricted devices/browsers
    }
  }

  function syncSoundButtons() {
    const label = soundEnabled ? 'Sound: On' : 'Sound: Off';
    if (ui.btnSound) {
      ui.btnSound.textContent = label;
      ui.btnSound.setAttribute('aria-pressed', String(soundEnabled));
    }
    if (ui.btnSoundTitle) {
      ui.btnSoundTitle.textContent = label;
      ui.btnSoundTitle.setAttribute('aria-pressed', String(soundEnabled));
    }
  }

  function toggleSound() {
    soundEnabled = !soundEnabled;
    syncSoundButtons();
    if (soundEnabled) playTone(520, 0.08, 'triangle', 0.06);
  }

  let selectedStartLevel = 1;
  let showingHowto = false;

  /* =========================================================================
   * 3. Viewport Metrics & Coordinate Mapping
   * ========================================================================= */

  const viewport = {
    cssWidth: WORLD.width,
    cssHeight: WORLD.height,
    dpr: 1,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
  };

  /**
   * Resize the canvas to match the container with devicePixelRatio scaling
   * while fitting the logical 1280x720 arena cleanly inside the viewport.
   */
  function resizeCanvas() {
    const parent = canvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    viewport.cssWidth = Math.max(1, width);
    viewport.cssHeight = Math.max(1, height);
    viewport.dpr = dpr;

    canvas.width = Math.round(viewport.cssWidth * dpr);
    canvas.height = Math.round(viewport.cssHeight * dpr);

    const scaleX = viewport.cssWidth / WORLD.width;
    const scaleY = viewport.cssHeight / WORLD.height;
    viewport.scale = Math.min(scaleX, scaleY);

    viewport.offsetX = (viewport.cssWidth - WORLD.width * viewport.scale) * 0.5;
    viewport.offsetY = (viewport.cssHeight - WORLD.height * viewport.scale) * 0.5;
  }

  /**
   * Convert client (CSS) pointer coordinates into logical world coordinates.
   */
  function clientToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

    return {
      x: (localX - viewport.offsetX) / viewport.scale,
      y: (localY - viewport.offsetY) / viewport.scale,
    };
  }

  /* =========================================================================
   * 4. Central Input State & Handlers
   * ========================================================================= */

  const inputState = {
    keysDown: new Set(),
    keysPressed: new Set(),
    mouse: {
      x: WORLD.width * 0.5,
      y: WORLD.height * 0.5,
      inside: false,
      leftDown: false,
      rightDown: false,
      clicked: false,
      wheelDelta: 0,
    },
  };

  function isKeyHeld(...codes) {
    return codes.some((code) => inputState.keysDown.has(code));
  }

  function clearTransientInputs() {
    inputState.keysPressed.clear();
    inputState.mouse.clicked = false;
    inputState.mouse.wheelDelta = 0;
  }

  function clearAllInputs() {
    inputState.keysDown.clear();
    inputState.mouse.leftDown = false;
    inputState.mouse.rightDown = false;
    clearTransientInputs();
  }

  function handleKeyDown(event) {
    const { code } = event;

    if (TRACKED_KEYS.has(code)) {
      event.preventDefault();
    }

    if (!inputState.keysDown.has(code)) {
      inputState.keysPressed.add(code);
    }
    inputState.keysDown.add(code);

    if (code === 'KeyP' || code === 'Escape') {
      togglePause();
    } else if (code === 'KeyR') {
      resetGameState({ keepMode: true });
    } else if (code === 'KeyB') {
      gameState.showHitboxes = !gameState.showHitboxes;
    } else if (code === 'Enter' && gameState.mode === GAME_MODES.TITLE) {
      setGameMode(GAME_MODES.PLAYING);
    }
  }

  function handleKeyUp(event) {
    inputState.keysDown.delete(event.code);
  }

  function handleMouseMove(event) {
    const worldPos = clientToWorld(event.clientX, event.clientY);
    inputState.mouse.x = worldPos.x;
    inputState.mouse.y = worldPos.y;
    inputState.mouse.inside = true;
  }

  function handleMouseDown(event) {
    const worldPos = clientToWorld(event.clientX, event.clientY);
    inputState.mouse.x = worldPos.x;
    inputState.mouse.y = worldPos.y;

    if (event.button === 0) {
      inputState.mouse.leftDown = true;
      inputState.mouse.clicked = true;
    } else if (event.button === 2) {
      inputState.mouse.rightDown = true;
    }
  }

  function handleMouseUp(event) {
    if (event.button === 0) {
      inputState.mouse.leftDown = false;
    } else if (event.button === 2) {
      inputState.mouse.rightDown = false;
    }
  }

  function handleMouseLeave() {
    inputState.mouse.inside = false;
  }

  function handleWheel(event) {
    inputState.mouse.wheelDelta += Math.sign(event.deltaY);
  }

  function setupInputListeners() {
    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', clearAllInputs);

    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mouseup', handleMouseUp);
    canvas.addEventListener('mouseleave', handleMouseLeave);
    canvas.addEventListener('wheel', handleWheel, { passive: true });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    ui.btnStart.addEventListener('click', () => {
      showingHowto = false;
      loadLevel(selectedStartLevel);
      setGameMode(GAME_MODES.PLAYING);
      playTone(440, 0.12, 'triangle', 0.07);
    });
    if (ui.btnHowto) {
      ui.btnHowto.addEventListener('click', () => {
        showingHowto = true;
        syncOverlayUI();
      });
    }
    if (ui.btnHowtoBack) {
      ui.btnHowtoBack.addEventListener('click', () => {
        showingHowto = false;
        syncOverlayUI();
      });
    }
    if (ui.btnSound) ui.btnSound.addEventListener('click', toggleSound);
    if (ui.btnSoundTitle) ui.btnSoundTitle.addEventListener('click', toggleSound);

    for (const btn of ui.levelButtons) {
      btn.addEventListener('click', () => {
        selectedStartLevel = Number(btn.dataset.level) || 1;
        loadLevel(selectedStartLevel);
        for (const other of ui.levelButtons) {
          other.classList.toggle('is-active', other === btn);
        }
        playTone(340 + selectedStartLevel * 60, 0.07, 'sine', 0.05);
      });
    }

    ui.btnResume.addEventListener('click', () => setGameMode(GAME_MODES.PLAYING));
    if (ui.btnResultRestart) {
      ui.btnResultRestart.addEventListener('click', () => {
        const currentLvl = gameState.level;
        gameState.score = 0;
        loadLevel(currentLvl);
        setGameMode(GAME_MODES.PLAYING);
      });
    }
    if (ui.btnResultNext) {
      ui.btnResultNext.addEventListener('click', () => {
        loadLevel(gameState.level + 1);
        setGameMode(GAME_MODES.PLAYING);
      });
    }
    const goToTitleMenu = () => {
      showingHowto = false;
      setGameMode(GAME_MODES.TITLE);
    };
    if (ui.btnResultMenu) ui.btnResultMenu.addEventListener('click', goToTitleMenu);
    if (ui.btnMenuPause) ui.btnMenuPause.addEventListener('click', goToTitleMenu);
    ui.btnRestartPause.addEventListener('click', () => {
      resetGameState();
      setGameMode(GAME_MODES.PLAYING);
    });
    ui.btnTogglePause.addEventListener('click', togglePause);
    ui.btnReset.addEventListener('click', () => resetGameState({ keepMode: true }));
  }

  /* =========================================================================
   * 5. Entity & Central Game State Factories
   * ========================================================================= */

  function createPlayer() {
    return {
      x: 240,
      y: 472,
      // Explicit rectangular collision bounds (center-anchored)
      width: 28,
      height: 44,
      radius: 20, // Kept for backward compatibility
      previewSpeed: 240, // Lightweight controllable speed (full physics TBD)
      moveX: 0,
      moveY: 0,
      facing: 1, // 1 = right, -1 = left
      facingAngle: 0,
      animState: 'idle', // 'idle' | 'run'
      animTime: 0,
      pulseTimer: 0,
      health: 3,
      maxHealth: 3,
    };
  }

  function createEnergyTokens() {
    return [
      { id: 'tok-1', x: 260, y: 458, baseY: 458, radius: 13, value: 10, phase: 0.0, collected: false, respawnTimer: 0 },
      { id: 'tok-2', x: 342, y: 232, baseY: 232, radius: 13, value: 15, phase: 1.1, collected: false, respawnTimer: 0 },
      { id: 'tok-3', x: 640, y: 548, baseY: 548, radius: 13, value: 10, phase: 2.2, collected: false, respawnTimer: 0 },
      { id: 'tok-4', x: 938, y: 232, baseY: 232, radius: 13, value: 15, phase: 3.3, collected: false, respawnTimer: 0 },
      { id: 'tok-5', x: 1020, y: 458, baseY: 458, radius: 13, value: 10, phase: 4.4, collected: false, respawnTimer: 0 },
    ];
  }

  function createGyroscope() {
    return {
      x: WORLD.width * 0.5,
      y: WORLD.height * 0.46,
      outerRadius: 98,
      innerRadius: 70,
      flywheelRadius: 42,
      // Independent animation angles
      outerAngle: 0,
      innerAngle: Math.PI * 0.2,
      flywheelAngle: 0,
      // Assembly telemetry & precession control values
      rpm: 90,
      tiltDeg: 0,
      targetTiltDeg: 0,
      tiltVel: 0,
      innerPitchDeg: 0,
      targetInnerPitchDeg: 0,
      innerPitchVel: 0,
      controlDir: 0, // -1 left, 0 neutral, 1 right
      pitchDir: 0, // -1 up, 0 neutral, 1 down
      fineAdjustActive: false,
      atTiltLimit: false,
      atPitchLimit: false,
      // Simplified angular momentum & backup torque state
      angularMomentum: 11.8,
      appliedTorque: 0,
      backupTorque: 0,
      totalTorque: 0,
      torqueSpikeActive: false,
      torqueSpikeTimer: 0,
      stability: 86,
      charge: 0.45,
      targetTilt: 0,
    };
  }

  function createPlatforms() {
    return [
      { id: 'plat-base', x: 140, y: 585, width: 1000, height: 28, bobAmp: 0, bobPhase: 0, baseY: 585, tiltDeg: 0, stabilization: 1 },
      { id: 'plat-west', x: 150, y: 496, width: 220, height: 20, bobAmp: 0, bobPhase: 0.4, baseY: 496, tiltDeg: 0, stabilization: 1 },
      { id: 'plat-east', x: 910, y: 496, width: 220, height: 20, bobAmp: 0, bobPhase: 1.8, baseY: 496, tiltDeg: 0, stabilization: 1 },
      { id: 'plat-high-l', x: 250, y: 270, width: 185, height: 18, bobAmp: 5, bobPhase: 0.0, baseY: 270, tiltDeg: 0, stabilization: 0.85 },
      { id: 'plat-high-r', x: 845, y: 270, width: 185, height: 18, bobAmp: 5, bobPhase: 3.1, baseY: 270, tiltDeg: 0, stabilization: 0.85 },
    ];
  }

  function createHazards() {
    return [
      { id: 'haz-nw', x: 430, y: 175, radius: 18, phase: 0.0, active: true, label: 'ARC-1' },
      { id: 'haz-ne', x: 850, y: 175, radius: 18, phase: 1.6, active: true, label: 'ARC-2' },
      { id: 'haz-sw', x: 425, y: 545, radius: 16, phase: 2.8, active: false, label: 'COIL-A' },
      { id: 'haz-se', x: 855, y: 545, radius: 16, phase: 4.1, active: false, label: 'COIL-B' },
    ];
  }

  function createHudState() {
    return {
      fps: 0,
      frameDeltaMs: 0,
      lastInputLabel: 'Idle',
      statusBanner: 'PROTOTYPE — PHYSICS STUBBED',
    };
  }

  function createHeatSources(level = 1) {
    if (level === 1) {
      // Level 1 learning chamber: 2 hidden heat sources with simple, clear shot paths
      return [
        { id: 'hs-1', nodeId: 'B1', x: 255, y: 215, radius: 20, mapped: false, revealTimer: 0, strength: 0.95 },
        { id: 'hs-2', nodeId: 'B2', x: 1025, y: 215, radius: 20, mapped: false, revealTimer: 0, strength: 0.95 },
      ];
    }
    if (level === 2) {
      // Level 2 complex chamber: 4 hidden heat sources requiring indirect rebound paths
      return [
        { id: 'hs-1', nodeId: 'B1', x: 195, y: 175, radius: 18, mapped: false, revealTimer: 0, strength: 0.92 },
        { id: 'hs-2', nodeId: 'B2', x: 520, y: 145, radius: 18, mapped: false, revealTimer: 0, strength: 0.95 },
        { id: 'hs-3', nodeId: 'B3', x: 760, y: 145, radius: 18, mapped: false, revealTimer: 0, strength: 0.95 },
        { id: 'hs-4', nodeId: 'B4', x: 1085, y: 175, radius: 18, mapped: false, revealTimer: 0, strength: 0.90 },
      ];
    }
    return [
      { id: 'hs-1', nodeId: 'B1', x: 205, y: 195, radius: 18, mapped: false, revealTimer: 0, strength: 0.92 },
      { id: 'hs-2', nodeId: 'B2', x: 640, y: 155, radius: 20, mapped: false, revealTimer: 0, strength: 1.0 },
      { id: 'hs-3', nodeId: 'B3', x: 1075, y: 195, radius: 18, mapped: false, revealTimer: 0, strength: 0.85 },
    ];
  }

  function createBolometerNodes(level = 1) {
    if (level === 1) {
      return [
        { id: 'B1', label: 'BOL-1', mapped: false, flashTimer: 0 },
        { id: 'B2', label: 'BOL-2', mapped: false, flashTimer: 0 },
      ];
    }
    if (level === 2) {
      return [
        { id: 'B1', label: 'BOL-1', mapped: false, flashTimer: 0 },
        { id: 'B2', label: 'BOL-2', mapped: false, flashTimer: 0 },
        { id: 'B3', label: 'BOL-3', mapped: false, flashTimer: 0 },
        { id: 'B4', label: 'BOL-4', mapped: false, flashTimer: 0 },
      ];
    }
    return [
      { id: 'B1', label: 'BOL-1', mapped: false, flashTimer: 0 },
      { id: 'B2', label: 'BOL-2', mapped: false, flashTimer: 0 },
      { id: 'B3', label: 'BOL-3', mapped: false, flashTimer: 0 },
    ];
  }

  function createBumpers(level = 1) {
    if (level === 1) {
      // Small set of angled reflector bumpers for learning indirect rebounds
      return [
        { id: 'bmp-l', x: 350, y: 365, length: 92, angleDeg: -32, hitFlash: 0 },
        { id: 'bmp-r', x: 930, y: 365, length: 92, angleDeg: 32, hitFlash: 0 },
      ];
    }
    if (level === 2) {
      // Complex chamber with 5 angled bumper walls for multi-path indirect rebounds
      return [
        { id: 'bmp-w1', x: 265, y: 385, length: 90, angleDeg: -38, hitFlash: 0 },
        { id: 'bmp-w2', x: 435, y: 235, length: 82, angleDeg: 28, hitFlash: 0 },
        { id: 'bmp-m', x: 640, y: 225, length: 96, angleDeg: 0, hitFlash: 0 },
        { id: 'bmp-e2', x: 845, y: 235, length: 82, angleDeg: -28, hitFlash: 0 },
        { id: 'bmp-e1', x: 1015, y: 385, length: 90, angleDeg: 38, hitFlash: 0 },
      ];
    }
    return [
      { id: 'bmp-l', x: 330, y: 355, length: 84, angleDeg: -36, hitFlash: 0 },
      { id: 'bmp-m', x: 640, y: 215, length: 76, angleDeg: 0, hitFlash: 0 },
      { id: 'bmp-r', x: 950, y: 355, length: 84, angleDeg: 36, hitFlash: 0 },
    ];
  }

  function createWarpThreads() {
    return [
      { id: 'wt-1', x1: 185, y1: 288, x2: 335, y2: 365, baseY1: 288, baseY2: 365, moveAmp: 22, moveSpeed: 0.9, phase: 0.0, active: false, state: 'safe', sag: 18, hitFlash: 0 },
      { id: 'wt-2', x1: 495, y1: 150, x2: 605, y2: 245, baseY1: 150, baseY2: 245, moveAmp: 18, moveSpeed: 1.1, phase: 1.4, active: false, state: 'safe', sag: -14, hitFlash: 0 },
      { id: 'wt-3', x1: 675, y1: 245, x2: 785, y2: 150, baseY1: 245, baseY2: 150, moveAmp: 18, moveSpeed: 1.1, phase: 2.9, active: false, state: 'safe', sag: 16, hitFlash: 0 },
      { id: 'wt-4', x1: 945, y1: 365, x2: 1095, y2: 288, baseY1: 365, baseY2: 288, moveAmp: 22, moveSpeed: 0.9, phase: 4.2, active: false, state: 'safe', sag: -16, hitFlash: 0 },
    ];
  }

  function createSteamParticle(index) {
    const vents = [
      { x: 112, y: 616 },
      { x: 350, y: 626 },
      { x: 640, y: 632 },
      { x: 930, y: 626 },
      { x: 1168, y: 616 },
      { x: 185, y: 315 },
      { x: 1095, y: 315 },
    ];
    const vent = vents[index % vents.length];
    const seed = (index * 37.3) % 1;
    return {
      x: vent.x + (seed - 0.5) * 28,
      y: vent.y - (index % 5) * 18,
      originX: vent.x,
      originY: vent.y,
      radius: 8 + (index % 4) * 5,
      riseSpeed: 18 + (index % 5) * 5,
      driftAmp: 6 + (index % 3) * 4,
      phase: index * 1.17,
      alpha: 0.08 + (index % 3) * 0.035,
      life: (index * 0.21) % 1,
      lifeRate: 0.14 + (index % 4) * 0.03,
    };
  }

  function createEnvironment() {
    const steamParticles = [];
    for (let i = 0; i < 24; i += 1) {
      steamParticles.push(createSteamParticle(i));
    }

    return {
      waterPhase: 0,
      bgTurbines: [
        { x: WORLD.width * 0.5, y: WORLD.height * 0.48, radius: 196, blades: 10, angle: 0, speed: 0.24 },
        { x: 255, y: 375, radius: 82, blades: 8, angle: 0.6, speed: -0.36 },
        { x: 1025, y: 375, radius: 82, blades: 8, angle: 1.2, speed: 0.36 },
      ],
      warningLights: [
        { x: 92, y: 120, color: COLORS.beaconAmber, phase: 0.0, speed: 2.3 },
        { x: 1188, y: 120, color: COLORS.beaconAmber, phase: 1.4, speed: 2.6 },
        { x: 520, y: 66, color: COLORS.beaconRed, phase: 0.8, speed: 3.1 },
        { x: 760, y: 66, color: COLORS.beaconRed, phase: 2.2, speed: 2.9 },
        { x: 92, y: 468, color: COLORS.beaconRed, phase: 3.7, speed: 3.4 },
        { x: 1188, y: 468, color: COLORS.beaconRed, phase: 4.5, speed: 3.0 },
      ],
      steamParticles,
    };
  }

  function createInitialState(level = 1) {
    return {
      mode: GAME_MODES.TITLE,
      elapsedTime: 0,
      level,
      score: 0,
      energy: 45,
      maxEnergy: 100,
      pulsesRemaining: 10,
      maxPulses: 10,
      levelTimer: 0, // 0 = no timer on Level 1 learning chamber
      scoreMultiplier: 1,
      shotsFired: 0,
      shotsHit: 0,
      indirectRebounds: 0,
      wastedShots: 0,
      objectiveNoticeTimer: 0,
      objectiveNoticeText: '',
      objectiveNoticeColor: '#34d399',
      tokensCollected: 0,
      showHitboxes: true,
      player: createPlayer(),
      gyroscope: createGyroscope(),
      platforms: createPlatforms(),
      bumpers: createBumpers(level),
      hazards: createHazards(),
      tokens: createEnergyTokens(),
      heatSources: createHeatSources(level),
      bolometerNodes: createBolometerNodes(level),
      warpThreads: createWarpThreads(),
      warpPenaltyTimer: 0,
      warpNoticeTimer: 0,
      activePulses: [],
      impactParticles: [],
      hud: createHudState(),
      environment: createEnvironment(),
      tutorial: {
        active: level === 1,
        aimed: false,
        fired: false,
        bumperRebound: false,
        completed: false,
        missHint: '',
        missHintTimer: 0,
      },
    };
  }

  let gameState = createInitialState(1);

  function loadLevel(level) {
    gameState.level = level;
    gameState.maxPulses = level >= 2 ? 12 : 10;
    gameState.pulsesRemaining = gameState.maxPulses;
    gameState.levelTimer = level === 1 ? 0 : Math.max(55, 85 - (level - 1) * 10);
    gameState.scoreMultiplier = 1;
    gameState.shotsFired = 0;
    gameState.shotsHit = 0;
    gameState.bumpers = createBumpers(level);
    gameState.heatSources = createHeatSources(level);
    gameState.bolometerNodes = createBolometerNodes(level);
    gameState.activePulses = [];
    for (const thread of gameState.warpThreads) {
      thread.active = level > 1;
    }
    if (gameState.tutorial) {
      gameState.tutorial.active = level === 1;
      if (level === 1) {
        gameState.tutorial.aimed = false;
        gameState.tutorial.fired = false;
        gameState.tutorial.bumperRebound = false;
        gameState.tutorial.completed = false;
        gameState.tutorial.missHint = '';
        gameState.tutorial.missHintTimer = 0;
      }
    }
  }

  function resetGameState(options = {}) {
    const previousMode = gameState.mode;
    gameState = createInitialState(selectedStartLevel);
    if (options.keepMode) {
      gameState.mode = previousMode === GAME_MODES.PAUSED ? GAME_MODES.PLAYING : previousMode;
    }
    syncOverlayUI();
  }

  function setGameMode(nextMode) {
    gameState.mode = nextMode;
    syncOverlayUI();
  }

  function togglePause() {
    if (gameState.mode === GAME_MODES.PLAYING) {
      setGameMode(GAME_MODES.PAUSED);
    } else if (gameState.mode === GAME_MODES.PAUSED) {
      setGameMode(GAME_MODES.PLAYING);
    }
  }

  function syncOverlayUI() {
    const isTitle = gameState.mode === GAME_MODES.TITLE;
    const isPaused = gameState.mode === GAME_MODES.PAUSED;
    const isWin = gameState.mode === GAME_MODES.LEVEL_WIN;
    const isLose = gameState.mode === GAME_MODES.LEVEL_LOSE;
    const isResult = isWin || isLose;

    ui.overlay.classList.toggle('is-visible', isTitle || isPaused || isResult);
    ui.panelTitle.classList.toggle('is-hidden', !isTitle || showingHowto);
    if (ui.panelHowto) {
      ui.panelHowto.classList.toggle('is-hidden', !isTitle || !showingHowto);
    }
    ui.panelPaused.classList.toggle('is-hidden', !isPaused);
    if (ui.panelResult) {
      ui.panelResult.classList.toggle('is-hidden', !isResult);
      if (isResult) {
        const acc = gameState.shotsFired > 0
          ? Math.round((gameState.shotsHit / gameState.shotsFired) * 100)
          : 0;
        ui.resultEyebrow.textContent = isWin ? `Level ${gameState.level} Cleared` : `Level ${gameState.level} Failed`;
        ui.resultTitle.textContent = isWin
          ? (gameState.level === 1 ? 'Tutorial Complete!' : 'Level Complete!')
          : (gameState.level >= 2 && gameState.levelTimer <= 0 ? 'Time Expired' : 'Out of Pulses');
        ui.resultScore.textContent = String(gameState.score);
        ui.resultAccuracy.textContent = `${acc}%`;
        if (ui.btnResultNext) {
          ui.btnResultNext.style.display = isWin ? 'inline-block' : 'none';
        }
      }
    }

    ui.btnTogglePause.textContent = isPaused ? 'Resume' : 'Pause';
    ui.btnTogglePause.disabled = isTitle || isResult;
    syncSoundButtons();
  }

  /* =========================================================================
   * 6. Utility Helpers
   * ========================================================================= */

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function buildInputSummary() {
    const actions = [];
    if (isKeyHeld('KeyW', 'ArrowUp')) actions.push('UP');
    if (isKeyHeld('KeyS', 'ArrowDown')) actions.push('DOWN');
    if (isKeyHeld('KeyA', 'ArrowLeft')) actions.push('LEFT');
    if (isKeyHeld('KeyD', 'ArrowRight')) actions.push('RIGHT');
    if (isKeyHeld('KeyQ')) actions.push('SPIN-');
    if (isKeyHeld('KeyE')) actions.push('SPIN+');
    if (isKeyHeld('Space')) actions.push('PULSE');
    if (inputState.mouse.leftDown) actions.push('CLICK');
    return actions.length > 0 ? actions.join(' · ') : 'Idle';
  }

  /* =========================================================================
   * 7. Placeholder Update Systems (NO full physics implemented yet)
   * ========================================================================= */

  /**
   * Placeholder player update.
   * TODO: Replace direct positional nudge with velocity, gravity, ground checks,
   *       platform collision resolution, dash/pulse impulse, and coyote time.
   */
  function updatePlayerPlaceholder(dt) {
    const player = gameState.player;
    const moveX = (isKeyHeld('KeyD', 'ArrowRight') ? 1 : 0) - (isKeyHeld('KeyA', 'ArrowLeft') ? 1 : 0);
    const moveY = (isKeyHeld('KeyS', 'ArrowDown') ? 1 : 0) - (isKeyHeld('KeyW', 'ArrowUp') ? 1 : 0);

    player.moveX = moveX;
    player.moveY = moveY;

    // Normalize diagonal speed so movement feels consistent in all directions.
    const length = Math.hypot(moveX, moveY);
    const nx = length > 0 ? moveX / length : 0;
    const ny = length > 0 ? moveY / length : 0;

    const halfW = player.width * 0.5;
    const halfH = player.height * 0.5;
    // Hold Shift for rapid repositioning through safe warp thread openings
    const speedMult = isKeyHeld('ShiftLeft', 'ShiftRight') ? 1.65 : 1;
    player.x = clamp(player.x + nx * player.previewSpeed * speedMult * dt, WORLD.padding + halfW, WORLD.width - WORLD.padding - halfW);
    player.y = clamp(player.y + ny * player.previewSpeed * speedMult * dt, WORLD.padding + halfH, WORLD.height - WORLD.padding - halfH);

    // Track facing direction and idle/run animation state
    if (moveX !== 0) {
      player.facing = moveX > 0 ? 1 : -1;
    }
    player.animState = length > 0 ? 'run' : 'idle';
    player.animTime += dt * (player.animState === 'run' ? 11.5 : 3.2);

    // Face aim indicator toward the mouse cursor when it is inside the viewport.
    if (inputState.mouse.inside) {
      player.facingAngle = Math.atan2(inputState.mouse.y - player.y, inputState.mouse.x - player.x);
      if (gameState.tutorial && gameState.tutorial.active && (Math.abs(moveX) > 0 || Math.abs(moveY) > 0 || inputState.mouse.inside)) {
        gameState.tutorial.aimed = true;
      }
    }

    if ((inputState.keysPressed.has('Space') || inputState.mouse.clicked) && gameState.pulsesRemaining > 0) {
      player.pulseTimer = 0.4;
      gameState.pulsesRemaining -= 1;
      gameState.shotsFired += 1;
      if (gameState.tutorial && gameState.tutorial.active) {
        gameState.tutorial.fired = true;
      }
      playTone(620, 0.11, 'sine', 0.06);
      gameState.activePulses.push({
        x: player.x,
        y: player.y,
        radius: player.radius,
        maxRadius: 340,
        speed: 420,
        rebounded: false,
        mappedAny: false,
        hitIds: new Set(),
      });
    } else if (player.pulseTimer > 0) {
      player.pulseTimer = Math.max(0, player.pulseTimer - dt);
    }
  }

  /**
   * Check whether a straight segment from (x1, y1) to (x2, y2) intersects any
   * solid platform AABB. Used so pulses only map hidden heat sources via a valid path.
   */
  function segmentIntersectsRect(x1, y1, x2, y2, rx, ry, rw, rh) {
    const steps = 16;
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      const sx = x1 + (x2 - x1) * t;
      const sy = y1 + (y2 - y1) * t;
      if (sx >= rx && sx <= rx + rw && sy >= ry && sy <= ry + rh) {
        return true;
      }
    }
    return false;
  }

  function pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function segmentsIntersect(x1, y1, x2, y2, x3, y3, x4, y4) {
    const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
    if (Math.abs(denom) < 0.0001) return false;
    const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
    const ub = ((x2 - x1) * (y1 - y3) - (y2 - y1) * (x1 - x3)) / denom;
    return ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1;
  }

  function hasClearPulsePath(x1, y1, x2, y2) {
    for (const plat of gameState.platforms) {
      if (segmentIntersectsRect(x1, y1, x2, y2, plat.x, plat.y, plat.width, plat.height)) {
        return false;
      }
    }
    // Active tangled warp threads block pulse paths to hidden heat sources
    for (const thread of gameState.warpThreads) {
      if (thread.active && segmentsIntersect(x1, y1, x2, y2, thread.x1, thread.y1, thread.x2, thread.y2)) {
        thread.hitFlash = 0.45;
        return false;
      }
    }
    return true;
  }

  /**
   * Toggle tangled warp threads between safe/dormant and active hazard states.
   * Player contact with an active thread applies a recoverable penalty with cooldown.
   */
  function updateWarpThreads(dt) {
    if (gameState.warpPenaltyTimer > 0) {
      gameState.warpPenaltyTimer = Math.max(0, gameState.warpPenaltyTimer - dt);
    }
    if (gameState.warpNoticeTimer > 0) {
      gameState.warpNoticeTimer = Math.max(0, gameState.warpNoticeTimer - dt);
    }

    const player = gameState.player;
    const hitRadius = Math.min(player.width, player.height) * 0.45;

    for (const thread of gameState.warpThreads) {
      // Level 1 keeps all warp threads inactive for clear learning shot paths
      if (gameState.level === 1) {
        thread.active = false;
        thread.state = 'safe';
        thread.y1 = thread.baseY1;
        thread.y2 = thread.baseY2;
      } else {
        // Level 2+: gently move thread sections and cycle safe -> warning -> active
        const sway = Math.sin(gameState.elapsedTime * thread.moveSpeed + thread.phase) * thread.moveAmp;
        thread.y1 = thread.baseY1 + sway;
        thread.y2 = thread.baseY2 - sway * 0.65;

        const cycle = Math.sin(gameState.elapsedTime * 0.85 + thread.phase);
        if (cycle > 0.15) {
          thread.state = 'active';
          thread.active = true;
        } else if (cycle > -0.25) {
          thread.state = 'warning';
          thread.active = false;
        } else {
          thread.state = 'safe';
          thread.active = false;
        }
      }
      if (thread.hitFlash > 0) {
        thread.hitFlash = Math.max(0, thread.hitFlash - dt);
      }

      if (!thread.active || gameState.mode !== GAME_MODES.PLAYING || gameState.warpPenaltyTimer > 0) {
        continue;
      }

      const dist = pointToSegmentDist(player.x, player.y, thread.x1, thread.y1, thread.x2, thread.y2);
      if (dist <= hitRadius) {
        thread.hitFlash = 0.65;
        gameState.warpPenaltyTimer = 1.1;
        gameState.warpNoticeTimer = 1.6;
        gameState.score = Math.max(0, gameState.score - 10);
        gameState.scoreMultiplier = 1;
        gameState.energy = Math.max(0, gameState.energy - 15);
        player.health = Math.max(1, player.health - 1);
        gameState.objectiveNoticeText = 'THREAD COLLISION (-10 SCORE / -15 ENERGY)';
        gameState.objectiveNoticeColor = '#fb7185';
        gameState.objectiveNoticeTimer = 1.8;
        spawnImpactBurst(player.x, player.y, '#f43f5e', 14);
        playTone(140, 0.22, 'sawtooth', 0.07);
      }
    }
  }

  /**
   * Advance active pulses, check valid paths to hidden heat sources, update
   * corresponding bolometer nodes, and fade brief thermal signatures.
   */
  function spawnImpactBurst(x, y, color, count = 10) {
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 65 + Math.random() * 110;
      gameState.impactParticles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color,
        radius: 2 + Math.random() * 2.5,
      });
    }
  }

  function updateImpactParticles(dt) {
    for (let i = gameState.impactParticles.length - 1; i >= 0; i -= 1) {
      const p = gameState.impactParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) {
        gameState.impactParticles.splice(i, 1);
      }
    }
  }

  function drawImpactParticles() {
    ctx.save();
    for (const p of gameState.impactParticles) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function updatePulsesAndBolometers(dt) {
    if (gameState.objectiveNoticeTimer > 0) {
      gameState.objectiveNoticeTimer = Math.max(0, gameState.objectiveNoticeTimer - dt);
    }

    for (const source of gameState.heatSources) {
      if (source.revealTimer > 0) {
        source.revealTimer = Math.max(0, source.revealTimer - dt);
      }
    }

    for (const node of gameState.bolometerNodes) {
      if (node.flashTimer > 0) {
        node.flashTimer = Math.max(0, node.flashTimer - dt);
      }
    }

    for (let i = gameState.activePulses.length - 1; i >= 0; i -= 1) {
      const pulse = gameState.activePulses[i];
      const prevRadius = pulse.radius;
      pulse.radius += pulse.speed * dt;

      // Mark pulse as an indirect rebound when hitting an arena wall or angled bumper
      for (const bumper of gameState.bumpers) {
        if (bumper.hitFlash > 0) {
          bumper.hitFlash = Math.max(0, bumper.hitFlash - dt);
        }
        const distB = Math.hypot(bumper.x - pulse.x, bumper.y - pulse.y);
        if (distB <= pulse.radius + bumper.length * 0.35 && distB >= prevRadius - bumper.length * 0.35) {
          if (bumper.hitFlash <= 0.1) {
            playTone(880, 0.06, 'sine', 0.04);
            spawnImpactBurst(bumper.x, bumper.y, '#67e8f9', 8);
          }
          pulse.rebounded = true;
          bumper.hitFlash = 0.35;
          if (gameState.tutorial && gameState.tutorial.active) {
            gameState.tutorial.bumperRebound = true;
          }
        }
      }

      if (
        !pulse.rebounded &&
        (pulse.x - pulse.radius <= WORLD.padding + 8 ||
          pulse.x + pulse.radius >= WORLD.width - WORLD.padding - 8 ||
          pulse.y - pulse.radius <= WORLD.padding + 8 ||
          pulse.y + pulse.radius >= WORLD.height - WORLD.padding - 8)
      ) {
        pulse.rebounded = true;
      }

      for (const source of gameState.heatSources) {
        if (pulse.hitIds.has(source.id)) {
          continue;
        }
        const dist = Math.hypot(source.x - pulse.x, source.y - pulse.y);
        if (dist <= pulse.radius + source.radius && dist >= prevRadius - source.radius) {
          pulse.hitIds.add(source.id);
          if (hasClearPulsePath(pulse.x, pulse.y, source.x, source.y)) {
            const firstMap = !source.mapped;
            source.mapped = true;
            source.revealTimer = 2.6; // Brief heat signature reveal
            pulse.mappedAny = true;

            const node = gameState.bolometerNodes.find((n) => n.id === source.nodeId);
            if (node) {
              node.mapped = true;
              node.flashTimer = 1.2;
            }
            if (firstMap) {
              gameState.shotsHit += 1;
              spawnImpactBurst(source.x, source.y, '#34d399', 16);
              const mult = gameState.scoreMultiplier;
              const basePts = pulse.rebounded ? 45 : 25;
              const earned = Math.round(basePts * mult);
              gameState.score += earned;
              if (pulse.rebounded) {
                gameState.indirectRebounds += 1;
                gameState.objectiveNoticeText = `REBOUND BONUS (+${earned} @ ${mult.toFixed(1)}x)`;
                gameState.objectiveNoticeColor = '#34d399';
                playTone(780, 0.16, 'triangle', 0.08);
              } else {
                gameState.objectiveNoticeText = `HEAT SOURCE MAPPED (+${earned} @ ${mult.toFixed(1)}x)`;
                gameState.objectiveNoticeColor = '#22d3ee';
                playTone(540, 0.12, 'triangle', 0.07);
              }
              gameState.scoreMultiplier = Math.min(3, gameState.scoreMultiplier + 0.5);
              gameState.objectiveNoticeTimer = 1.8;
            }
          }
        }
      }

      if (pulse.radius >= pulse.maxRadius) {
        if (!pulse.mappedAny) {
          gameState.wastedShots += 1;
          gameState.scoreMultiplier = 1;
          gameState.score = Math.max(0, gameState.score - 5);
          gameState.objectiveNoticeText = 'WASTED PULSE (-5 SCORE)';
          gameState.objectiveNoticeColor = '#f59e0b';
          gameState.objectiveNoticeTimer = 1.4;

          if (gameState.tutorial && gameState.tutorial.active && !gameState.tutorial.completed) {
            gameState.tutorial.missHint = !gameState.tutorial.bumperRebound
              ? 'HINT: Fire near a cyan angled bumper for a rebound!'
              : 'HINT: Move closer to the upper-left or upper-right corner and pulse.';
            gameState.tutorial.missHintTimer = 3.2;
          }
        }
        gameState.activePulses.splice(i, 1);
      }
    }

    if (gameState.tutorial && gameState.tutorial.missHintTimer > 0) {
      gameState.tutorial.missHintTimer = Math.max(0, gameState.tutorial.missHintTimer - dt);
    }

    // Countdown timer on Level 2+
    if (gameState.mode === GAME_MODES.PLAYING && gameState.level >= 2 && gameState.levelTimer > 0) {
      gameState.levelTimer = Math.max(0, gameState.levelTimer - dt);
    }

    // Level Win / Lose rules
    const allMapped = gameState.heatSources.every((s) => s.mapped);
    if (gameState.mode === GAME_MODES.PLAYING) {
      if (allMapped) {
        if (gameState.level === 1 && gameState.tutorial) {
          gameState.tutorial.completed = true;
          gameState.tutorial.active = false;
        }
        gameState.score += 50;
        playTone(660, 0.22, 'triangle', 0.08);
        setGameMode(GAME_MODES.LEVEL_WIN);
      } else if (
        (gameState.level >= 2 && gameState.levelTimer <= 0) ||
        (gameState.pulsesRemaining === 0 && gameState.activePulses.length === 0)
      ) {
        playTone(150, 0.28, 'sawtooth', 0.08);
        setGameMode(GAME_MODES.LEVEL_LOSE);
      }
    }
  }

  /**
   * Lightweight energy token bobbing, respawn, and simple AABB-vs-circle pickup.
   */
  function updateEnergyTokens(dt) {
    const player = gameState.player;
    const halfW = player.width * 0.5;
    const halfH = player.height * 0.5;

    for (const token of gameState.tokens) {
      if (token.collected) {
        token.respawnTimer -= dt;
        if (token.respawnTimer <= 0) {
          token.collected = false;
        }
        continue;
      }

      token.y = token.baseY + Math.sin(gameState.elapsedTime * 3.1 + token.phase) * 6;

      if (gameState.mode !== GAME_MODES.PLAYING) {
        continue;
      }

      // Closest point on player collision box to token circle center
      const closestX = clamp(token.x, player.x - halfW, player.x + halfW);
      const closestY = clamp(token.y, player.y - halfH, player.y + halfH);
      const distSq = (token.x - closestX) ** 2 + (token.y - closestY) ** 2;

      if (distSq <= token.radius ** 2) {
        token.collected = true;
        token.respawnTimer = 4.5;
        gameState.tokensCollected += 1;
        gameState.score += token.value;
        gameState.energy = clamp(gameState.energy + 8, 0, gameState.maxEnergy);
      }
    }
  }

  /**
   * Placeholder gyroscope update.
   * TODO: Implement angular momentum, torque, dynamo charge generation,
   *       precession drift, and energy discharge mechanics.
   */
  function updateGyroscopePlaceholder(dt) {
    const gyro = gameState.gyroscope;
    const MAX_TILT_DEG = 42;
    const MAX_PITCH_DEG = 35;

    // Keyboard ring rotation / precession controls (Arrow keys or WASD)
    const ringX = (isKeyHeld('KeyD', 'ArrowRight') ? 1 : 0) - (isKeyHeld('KeyA', 'ArrowLeft') ? 1 : 0);
    const ringY = (isKeyHeld('KeyS', 'ArrowDown') ? 1 : 0) - (isKeyHeld('KeyW', 'ArrowUp') ? 1 : 0);
    const spinInput = (isKeyHeld('KeyE') ? 1 : 0) - (isKeyHeld('KeyQ') ? 1 : 0);

    gyro.controlDir = ringX;
    gyro.pitchDir = ringY;
    gyro.fineAdjustActive = inputState.mouse.leftDown || inputState.mouse.rightDown;

    // Apply keyboard precession to outer & inner gimbal targets
    const outerRate = 68; // deg/s
    const innerRate = 58; // deg/s
    gyro.targetTiltDeg += ringX * outerRate * dt;
    gyro.targetInnerPitchDeg += ringY * innerRate * dt;

    // Optional mouse button fine adjustment:
    // Left button = fine aim toward pointer offset; Right button = gently re-center
    if (inputState.mouse.leftDown && inputState.mouse.inside) {
      const fineX = clamp((inputState.mouse.x - gyro.x) / (WORLD.width * 0.35), -1, 1);
      const fineY = clamp((inputState.mouse.y - gyro.y) / (WORLD.height * 0.35), -1, 1);
      gyro.targetTiltDeg += (fineX * MAX_TILT_DEG - gyro.targetTiltDeg) * Math.min(1, dt * 3.0);
      gyro.targetInnerPitchDeg += (fineY * MAX_PITCH_DEG - gyro.targetInnerPitchDeg) * Math.min(1, dt * 3.0);
      gyro.controlDir = Math.abs(fineX) > 0.05 ? Math.sign(fineX) : gyro.controlDir;
    } else if (inputState.mouse.rightDown) {
      gyro.targetTiltDeg += (0 - gyro.targetTiltDeg) * Math.min(1, dt * 3.5);
      gyro.targetInnerPitchDeg += (0 - gyro.targetInnerPitchDeg) * Math.min(1, dt * 3.5);
    }

    // Clamp targets to safe mechanical limits and flag stops
    gyro.atTiltLimit = gyro.targetTiltDeg <= -MAX_TILT_DEG || gyro.targetTiltDeg >= MAX_TILT_DEG;
    gyro.atPitchLimit = gyro.targetInnerPitchDeg <= -MAX_PITCH_DEG || gyro.targetInnerPitchDeg >= MAX_PITCH_DEG;
    gyro.targetTiltDeg = clamp(gyro.targetTiltDeg, -MAX_TILT_DEG, MAX_TILT_DEG);
    gyro.targetInnerPitchDeg = clamp(gyro.targetInnerPitchDeg, -MAX_PITCH_DEG, MAX_PITCH_DEG);

    // Smooth critically-damped spring interpolation for silky gimbal motion
    const stiffness = 14;
    const damping = 7.2;
    gyro.tiltVel += ((gyro.targetTiltDeg - gyro.tiltDeg) * stiffness - gyro.tiltVel * damping) * dt;
    gyro.tiltDeg = clamp(gyro.tiltDeg + gyro.tiltVel * dt, -MAX_TILT_DEG, MAX_TILT_DEG);

    gyro.innerPitchVel += ((gyro.targetInnerPitchDeg - gyro.innerPitchDeg) * stiffness - gyro.innerPitchVel * damping) * dt;
    gyro.innerPitchDeg = clamp(gyro.innerPitchDeg + gyro.innerPitchVel * dt, -MAX_PITCH_DEG, MAX_PITCH_DEG);

    // Spin RPM control (Q/E or mouse wheel)
    gyro.rpm = clamp(gyro.rpm + spinInput * 90 * dt - inputState.mouse.wheelDelta * 12, 15, 240);

    // Independent angular speeds for outer gimbal, inner gimbal, and central flywheel
    const spinFactor = gyro.rpm / 60;
    gyro.outerAngle += (0.28 + spinFactor * 0.24 + (gyro.tiltVel * 0.015)) * dt;
    gyro.innerAngle -= (0.52 + spinFactor * 0.48 + (gyro.innerPitchVel * 0.02)) * dt;
    gyro.flywheelAngle += (1.9 + spinFactor * 2.4) * dt;

    if (inputState.mouse.inside) {
      gyro.targetTilt = Math.atan2(inputState.mouse.y - gyro.y, inputState.mouse.x - gyro.x);
    }

    // Derived stability: higher RPM stabilizes, extreme tilt/pitch lowers stability
    const rpmBonus = clamp(gyro.rpm / 220, 0, 1) * 72;
    const tiltPenalty = (Math.abs(gyro.tiltDeg) / MAX_TILT_DEG) * 24 + (Math.abs(gyro.innerPitchDeg) / MAX_PITCH_DEG) * 14;
    gyro.stability = Math.round(clamp(55 + rpmBonus * 0.62 - tiltPenalty, 10, 100));

    // Simplified flywheel angular momentum: L = I * omega (rad/s)
    const omega = (gyro.rpm / 60) * Math.PI * 2;
    gyro.angularMomentum = GYRO_PHYSICS.flywheelInertia * omega;

    // Torque from gimbal ring adjustments (proportional to velocity + offset)
    const rawRingTorque =
      (Math.abs(gyro.tiltVel) + Math.abs(gyro.innerPitchVel)) * 0.65 * GYRO_PHYSICS.ringGain +
      (Math.abs(gyro.tiltDeg) + Math.abs(gyro.innerPitchDeg)) * 0.25;
    gyro.appliedTorque = rawRingTorque;

    // Automatic backup torque engages when stability drops below 75% to prevent broken gameplay
    const instabilityRatio = clamp((75 - gyro.stability) / 65, 0, 1);
    gyro.backupTorque = instabilityRatio * GYRO_PHYSICS.backupTorqueMax;

    // Total torque with hard safety clamp & spike detection
    const unclampedTotal = gyro.appliedTorque + gyro.backupTorque;
    gyro.totalTorque = clamp(unclampedTotal, 0, GYRO_PHYSICS.torqueSpikeClamp);

    if (unclampedTotal >= GYRO_PHYSICS.torqueSpikeThreshold) {
      gyro.torqueSpikeActive = true;
      gyro.torqueSpikeTimer = 0.35;
    } else if (gyro.torqueSpikeTimer > 0) {
      gyro.torqueSpikeTimer = Math.max(0, gyro.torqueSpikeTimer - dt);
      if (gyro.torqueSpikeTimer === 0) {
        gyro.torqueSpikeActive = false;
      }
    }

    gyro.charge = clamp(gyro.rpm / 240, 0.08, 1);
    gameState.energy = Math.round(gyro.charge * gameState.maxEnergy);
  }

  /**
   * Platform stabilization driven by the gyroscope's tunable physics model.
   * Ring tilt gently nudges floating platforms; higher angular momentum & backup torque
   * keep sway damped and readable.
   */
  function updatePlatformsPlaceholder(dt = 0.016) {
    const t = gameState.elapsedTime;
    const gyro = gameState.gyroscope;
    const momentumFactor = clamp(gyro.angularMomentum / 28, 0.25, 1);
    const netStabilization = clamp((gyro.stability / 100) * 0.75 + momentumFactor * 0.25, 0.15, 1);

    for (const platform of gameState.platforms) {
      platform.stabilization = netStabilization;
      if (platform.bobAmp > 0) {
        // Better stabilization visibly reduces vertical bobbing amplitude
        const dampedAmp = platform.bobAmp * (1.25 - netStabilization * 0.75);
        platform.y = platform.baseY + Math.sin(t * 1.2 + platform.bobPhase) * dampedAmp;

        // Subtle platform tilt influenced by outer gimbal tilt & damped by momentum
        const targetTilt = clamp(
          (gyro.tiltDeg / 42) * (1 - netStabilization * 0.45) * GYRO_PHYSICS.maxPlatformTiltDeg,
          -GYRO_PHYSICS.maxPlatformTiltDeg,
          GYRO_PHYSICS.maxPlatformTiltDeg
        );
        platform.tiltDeg += (targetTilt - platform.tiltDeg) * Math.min(1, dt * GYRO_PHYSICS.platformResponseRate);
      }
    }
  }

  /**
   * Placeholder hazards update.
   * TODO: Implement arc timing cycles, telegraph warnings, hitbox detection,
   *       knockback impulses, and player damage/invulnerability frames.
   */
  function updateHazardsPlaceholder() {
    const t = gameState.elapsedTime;
    for (const hazard of gameState.hazards) {
      hazard.active = Math.sin(t * 1.6 + hazard.phase) > 0;
    }
  }

  /**
   * Ambient environment animation (water flow, distant turbine silhouettes,
   * steam/spray particles). Kept purely visual and low-contrast so it never
   * obscures playable platforms or future collision boundaries.
   */
  function updateEnvironment(dt) {
    const env = gameState.environment;
    env.waterPhase += dt * 1.45;

    for (const turbine of env.bgTurbines) {
      turbine.angle += turbine.speed * dt;
    }

    for (const p of env.steamParticles) {
      p.life += p.lifeRate * dt;
      p.y -= p.riseSpeed * dt;
      p.x = p.originX + Math.sin(gameState.elapsedTime * 1.2 + p.phase) * p.driftAmp;

      if (p.life >= 1 || p.y < 140) {
        p.life = 0;
        p.x = p.originX;
        p.y = p.originY;
      }
    }
  }

  /**
   * Placeholder HUD update.
   * TODO: Connect live score multipliers, combo decay, wave counter,
   *       and damage/charge feedback animations.
   */
  function updateHudPlaceholder(dt) {
    const hud = gameState.hud;
    hud.frameDeltaMs = dt * 1000;
    hud.fps = dt > 0 ? Math.round(1 / dt) : 0;
    hud.lastInputLabel = buildInputSummary();
  }

  /* =========================================================================
   * 8. Rendering Functions
   * ========================================================================= */

  function drawDistantMachinery() {
    // Deep turbine hall arches & recessed concrete bays
    ctx.fillStyle = COLORS.machineryFar;
    for (let x = 160; x <= 1040; x += 220) {
      ctx.beginPath();
      ctx.roundRect(x, 110, 140, 490, [70, 70, 0, 0]);
      ctx.fill();
    }

    // Overhead gantry crane beam (kept subtle above play area)
    ctx.fillStyle = COLORS.machineryMid;
    ctx.fillRect(WORLD.padding, 74, WORLD.width - WORLD.padding * 2, 18);
    ctx.fillStyle = '#243449';
    ctx.fillRect(WORLD.padding, 92, WORLD.width - WORLD.padding * 2, 4);

    // Gantry truss diagonals
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = WORLD.padding; x < WORLD.width - WORLD.padding; x += 48) {
      ctx.moveTo(x, 74);
      ctx.lineTo(x + 24, 92);
      ctx.lineTo(x + 48, 74);
    }
    ctx.stroke();

    // Distant horizontal service walkway behind the turbine pit
    ctx.fillStyle = '#182436';
    ctx.fillRect(WORLD.padding, 368, WORLD.width - WORLD.padding * 2, 10);
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(WORLD.padding, 348);
    ctx.lineTo(WORLD.width - WORLD.padding, 348);
    for (let x = WORLD.padding; x <= WORLD.width - WORLD.padding; x += 36) {
      ctx.moveTo(x, 348);
      ctx.lineTo(x, 368);
    }
    ctx.stroke();
  }

  function drawRotatingTurbineSilhouettes() {
    for (const turbine of gameState.environment.bgTurbines) {
      ctx.save();
      ctx.translate(turbine.x, turbine.y);

      // Turbine housing outer ring
      ctx.fillStyle = '#0c1524';
      ctx.beginPath();
      ctx.arc(0, 0, turbine.radius + 18, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#1f3047';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(0, 0, turbine.radius + 10, 0, Math.PI * 2);
      ctx.stroke();

      // Rivet bolts around stator housing
      ctx.fillStyle = '#334155';
      const rivets = 16;
      for (let i = 0; i < rivets; i += 1) {
        const a = (i / rivets) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(
          Math.cos(a) * (turbine.radius + 10),
          Math.sin(a) * (turbine.radius + 10),
          2.2,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }

      // Rotating impeller silhouette blades
      ctx.save();
      ctx.rotate(turbine.angle);
      ctx.fillStyle = '#142033';
      for (let i = 0; i < turbine.blades; i += 1) {
        ctx.save();
        ctx.rotate((i / turbine.blades) * Math.PI * 2);
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(turbine.radius * 0.96, -turbine.radius * 0.14);
        ctx.lineTo(turbine.radius * 0.92, turbine.radius * 0.08);
        ctx.lineTo(0, 10);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // Inner hub shadow
      ctx.fillStyle = '#0b1220';
      ctx.beginPath();
      ctx.arc(0, 0, turbine.radius * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#25354c';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.restore();
    }
  }

  function drawPipe(x, y, w, h, vertical) {
    ctx.fillStyle = COLORS.pipeMain;
    ctx.fillRect(x, y, w, h);

    // Subtle metallic highlight & shadow band
    if (vertical) {
      ctx.fillStyle = COLORS.pipeShade;
      ctx.fillRect(x + w * 0.65, y, w * 0.35, h);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.fillRect(x + w * 0.16, y, Math.max(2, w * 0.14), h);

      // Flanged collars
      ctx.fillStyle = COLORS.pipeBand;
      for (let fy = y + 60; fy < y + h - 20; fy += 110) {
        ctx.fillRect(x - 4, fy, w + 8, 8);
      }
    } else {
      ctx.fillStyle = COLORS.pipeShade;
      ctx.fillRect(x, y + h * 0.62, w, h * 0.38);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.fillRect(x, y + h * 0.15, w, Math.max(2, h * 0.16));

      ctx.fillStyle = COLORS.pipeBand;
      for (let fx = x + 70; fx < x + w - 20; fx += 140) {
        ctx.fillRect(fx, y - 4, 8, h + 8);
      }
    }
  }

  function drawIndustrialWallsAndPipes() {
    // Left and right concrete retaining walls
    ctx.fillStyle = COLORS.wallBase;
    ctx.fillRect(WORLD.padding, WORLD.padding, 74, WORLD.height - WORLD.padding * 2);
    ctx.fillRect(WORLD.width - WORLD.padding - 74, WORLD.padding, 74, WORLD.height - WORLD.padding * 2);

    // Recessed wall panels
    ctx.fillStyle = COLORS.wallRecess;
    for (let y = 160; y <= 520; y += 130) {
      ctx.fillRect(WORLD.padding + 10, y, 48, 92);
      ctx.fillRect(WORLD.width - WORLD.padding - 58, y, 48, 92);
    }

    // Inner wall bevel highlights
    ctx.fillStyle = COLORS.wallHighlight;
    ctx.fillRect(WORLD.padding + 70, WORLD.padding, 4, WORLD.height - WORLD.padding * 2);
    ctx.fillRect(WORLD.width - WORLD.padding - 74, WORLD.padding, 4, WORLD.height - WORLD.padding * 2);

    // Large penstock pressure pipes running down both walls
    drawPipe(118, WORLD.padding, 28, WORLD.height - WORLD.padding * 2, true);
    drawPipe(WORLD.width - 146, WORLD.padding, 28, WORLD.height - WORLD.padding * 2, true);

    // Upper horizontal intake conduit
    drawPipe(146, 150, 90, 20, false);
    drawPipe(WORLD.width - 236, 150, 90, 20, false);

    // Hazard stripe warning trims along pit wall ledges
    const stripeW = 14;
    ctx.save();
    ctx.fillStyle = COLORS.hazardStripe;
    ctx.globalAlpha = 0.55;
    for (let x = WORLD.padding; x < WORLD.width - WORLD.padding; x += stripeW * 2) {
      ctx.fillRect(x, 608, stripeW, 5);
    }
    ctx.restore();
  }

  function drawWaterChannels() {
    const env = gameState.environment;
    const channelTop = 613;
    const channelBottom = WORLD.height - WORLD.padding;
    const channelHeight = channelBottom - channelTop;

    // Lower turbine pit tailrace water gradient
    const waterGrad = ctx.createLinearGradient(0, channelTop, 0, channelBottom);
    waterGrad.addColorStop(0, COLORS.waterMid);
    waterGrad.addColorStop(1, COLORS.waterDeep);
    ctx.fillStyle = waterGrad;
    ctx.fillRect(WORLD.padding, channelTop, WORLD.width - WORLD.padding * 2, channelHeight);

    // Animated water surface ripple line
    ctx.save();
    ctx.strokeStyle = COLORS.waterSurface;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = WORLD.padding; x <= WORLD.width - WORLD.padding; x += 16) {
      const waveY = channelTop + 3 + Math.sin(x * 0.03 + env.waterPhase * 2.2) * 2.4;
      if (x === WORLD.padding) ctx.moveTo(x, waveY);
      else ctx.lineTo(x, waveY);
    }
    ctx.stroke();

    // Flowing horizontal current sheen streaks
    ctx.strokeStyle = COLORS.waterFoam;
    ctx.lineWidth = 1.5;
    for (let row = 0; row < 3; row += 1) {
      const ry = channelTop + 16 + row * 18;
      const offset = ((env.waterPhase * (42 + row * 16)) % 180);
      for (let x = WORLD.padding - 180 + offset; x < WORLD.width - WORLD.padding; x += 180) {
        const startX = Math.max(WORLD.padding, x);
        const endX = Math.min(WORLD.width - WORLD.padding, x + 76);
        if (endX > startX) {
          ctx.beginPath();
          ctx.moveTo(startX, ry);
          ctx.lineTo(endX, ry);
          ctx.stroke();
        }
      }
    }

    // Subtle vertical sluice spillways down inner side edges
    ctx.fillStyle = 'rgba(14, 116, 144, 0.22)';
    ctx.fillRect(148, 170, 12, channelTop - 170);
    ctx.fillRect(WORLD.width - 160, 170, 12, channelTop - 170);
    ctx.restore();
  }

  function drawSteamParticles() {
    ctx.save();
    for (const p of gameState.environment.steamParticles) {
      const fade = Math.sin(p.life * Math.PI);
      const radius = p.radius * (0.7 + p.life * 0.9);
      ctx.fillStyle = `rgba(203, 213, 225, ${(p.alpha * fade).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawWarningLights() {
    const t = gameState.elapsedTime;
    ctx.save();
    for (const light of gameState.environment.warningLights) {
      // Gentle deterministic flicker (readable, never strobing harshly)
      const wave = 0.6 + 0.4 * Math.sin(t * light.speed + light.phase);
      const microFlicker = Math.sin(t * 23 + light.phase * 5) > 0.92 ? 0.55 : 1;
      const intensity = wave * microFlicker;

      // Soft ambient halo
      const halo = ctx.createRadialGradient(light.x, light.y, 2, light.x, light.y, 34);
      halo.addColorStop(
        0,
        light.color === COLORS.beaconAmber
          ? `rgba(245, 158, 11, ${(0.32 * intensity).toFixed(3)})`
          : `rgba(244, 63, 94, ${(0.32 * intensity).toFixed(3)})`
      );
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(light.x, light.y, 34, 0, Math.PI * 2);
      ctx.fill();

      // Lamp housing & bulb
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(light.x - 7, light.y - 7, 14, 14);
      ctx.fillStyle = light.color;
      ctx.globalAlpha = 0.45 + 0.55 * intensity;
      ctx.beginPath();
      ctx.arc(light.x, light.y, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function drawPlatformSupports() {
    ctx.save();
    ctx.strokeStyle = COLORS.steelMid;
    ctx.fillStyle = COLORS.steelDark;

    for (const plat of gameState.platforms) {
      if (plat.id === 'plat-base') {
        // Vertical concrete/steel piers going down into the tailrace water
        for (let px = plat.x + 60; px < plat.x + plat.width - 40; px += 220) {
          ctx.fillRect(px, plat.y + plat.height, 26, 680 - (plat.y + plat.height));
          ctx.strokeStyle = COLORS.steelLight;
          ctx.lineWidth = 1;
          ctx.strokeRect(px, plat.y + plat.height, 26, 680 - (plat.y + plat.height));
        }
      } else if (plat.y > 400) {
        // Side deck diagonal brace struts anchoring to base platform
        const leftAnchorX = plat.x + 26;
        const rightAnchorX = plat.x + plat.width - 26;
        ctx.lineWidth = 6;
        ctx.strokeStyle = COLORS.steelDark;
        ctx.beginPath();
        ctx.moveTo(leftAnchorX, plat.y + plat.height);
        ctx.lineTo(leftAnchorX, 585);
        ctx.moveTo(rightAnchorX, plat.y + plat.height);
        ctx.lineTo(rightAnchorX, 585);
        ctx.stroke();

        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
        ctx.beginPath();
        ctx.moveTo(leftAnchorX, plat.y + plat.height);
        ctx.lineTo(rightAnchorX, 585);
        ctx.moveTo(rightAnchorX, plat.y + plat.height);
        ctx.lineTo(leftAnchorX, 585);
        ctx.stroke();
      } else {
        // Upper hanging platforms suspended from overhead gantry cables
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.52)';
        ctx.beginPath();
        ctx.moveTo(plat.x + 24, 92);
        ctx.lineTo(plat.x + 24, plat.y);
        ctx.moveTo(plat.x + plat.width - 24, 92);
        ctx.lineTo(plat.x + plat.width - 24, plat.y);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function drawArenaBackground() {
    // Full-viewport outer backdrop
    ctx.save();
    ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
    ctx.fillStyle = COLORS.backdropOuter;
    ctx.fillRect(0, 0, viewport.cssWidth, viewport.cssHeight);
    ctx.restore();

    // Arena base gradient inside logical coordinate transform
    const pitGrad = ctx.createLinearGradient(0, WORLD.padding, 0, WORLD.height - WORLD.padding);
    pitGrad.addColorStop(0, '#0d1727');
    pitGrad.addColorStop(0.6, COLORS.arenaFill);
    pitGrad.addColorStop(1, '#07101c');
    ctx.fillStyle = pitGrad;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    // Subtle engineering grid in deep background
    ctx.lineWidth = 1;
    for (let x = WORLD.padding; x <= WORLD.width - WORLD.padding; x += WORLD.gridSize) {
      ctx.strokeStyle = x % (WORLD.gridSize * 4) === 0 ? COLORS.gridMajor : COLORS.gridMinor;
      ctx.beginPath();
      ctx.moveTo(x, WORLD.padding);
      ctx.lineTo(x, WORLD.height - WORLD.padding);
      ctx.stroke();
    }
    for (let y = WORLD.padding; y <= WORLD.height - WORLD.padding; y += WORLD.gridSize) {
      ctx.strokeStyle = y % (WORLD.gridSize * 4) === 0 ? COLORS.gridMajor : COLORS.gridMinor;
      ctx.beginPath();
      ctx.moveTo(WORLD.padding, y);
      ctx.lineTo(WORLD.width - WORLD.padding, y);
      ctx.stroke();
    }

    // Layered hydroelectric turbine pit environment
    drawDistantMachinery();
    drawRotatingTurbineSilhouettes();
    drawIndustrialWallsAndPipes();
    drawWaterChannels();
    drawSteamParticles();
    drawWarningLights();
    drawPlatformSupports();

    // Playfield frame border
    ctx.strokeStyle = COLORS.arenaBorder;
    ctx.lineWidth = 2;
    ctx.strokeRect(
      WORLD.padding,
      WORLD.padding,
      WORLD.width - WORLD.padding * 2,
      WORLD.height - WORLD.padding * 2
    );
  }

  function drawPlatforms() {
    for (const plat of gameState.platforms) {
      ctx.save();
      const cx = plat.x + plat.width * 0.5;
      const cy = plat.y + plat.height * 0.5;
      ctx.translate(cx, cy);
      if (plat.tiltDeg) {
        ctx.rotate((plat.tiltDeg * Math.PI) / 180);
      }

      ctx.fillStyle = COLORS.platformFill;
      ctx.strokeStyle = COLORS.platformEdge;
      ctx.lineWidth = 1.5;

      ctx.beginPath();
      ctx.roundRect(-plat.width * 0.5, -plat.height * 0.5, plat.width, plat.height, 6);
      ctx.fill();
      ctx.stroke();

      // Lit top rail (emerald tint when highly stabilized, amber when swaying)
      ctx.fillStyle = plat.bobAmp > 0 && plat.stabilization < 0.65 ? COLORS.accentAmber : COLORS.platformTop;
      ctx.fillRect(-plat.width * 0.5 + 8, -plat.height * 0.5 + 1, plat.width - 16, 3);
      ctx.restore();
    }
  }

  function drawGyroscope() {
    const gyro = gameState.gyroscope;
    const { x, y, outerRadius, innerRadius, flywheelRadius } = gyro;
    const tiltRad = (gyro.tiltDeg * Math.PI) / 180;

    ctx.save();
    ctx.translate(x, y);

    // Subtle dynamo energy halo
    const halo = ctx.createRadialGradient(0, 0, flywheelRadius * 0.4, 0, 0, outerRadius * 1.45);
    halo.addColorStop(0, `rgba(34, 211, 238, ${0.14 + gyro.charge * 0.22})`);
    halo.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, outerRadius * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Subtle assembly tilt axis line
    ctx.save();
    ctx.rotate(tiltRad);
    ctx.strokeStyle = gyro.atTiltLimit ? 'rgba(244, 63, 94, 0.65)' : 'rgba(245, 158, 11, 0.28)';
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = gyro.atTiltLimit ? 2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -outerRadius - 22);
    ctx.lineTo(0, outerRadius + 16);
    ctx.stroke();
    ctx.setLineDash([]);

    // Visible directional precession arcs around the outer gimbal
    if (gyro.controlDir !== 0 || gyro.fineAdjustActive) {
      const dir = gyro.controlDir || 1;
      const arcRadius = outerRadius + 18;
      const arcColor = gyro.atTiltLimit
        ? 'rgba(244, 63, 94, 0.85)'
        : gyro.fineAdjustActive
          ? 'rgba(52, 211, 153, 0.85)'
          : 'rgba(34, 211, 238, 0.85)';

      ctx.strokeStyle = arcColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const startA = -Math.PI * 0.5 - 0.35;
      const endA = -Math.PI * 0.5 + 0.35;
      ctx.arc(0, 0, arcRadius, startA, endA);
      ctx.stroke();

      // Arrowhead showing CW vs CCW command direction
      const tipA = dir > 0 ? endA : startA;
      const tx = Math.cos(tipA) * arcRadius;
      const ty = Math.sin(tipA) * arcRadius;
      ctx.fillStyle = arcColor;
      ctx.beginPath();
      ctx.arc(tx, ty, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // --- 1. Outer Gimbal Ring (Brass + Coil Blocks) ---
    ctx.save();
    ctx.rotate(gyro.outerAngle);
    ctx.strokeStyle = COLORS.gyroBrass;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(0, 0, outerRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Four machined copper coil mounts on the outer gimbal
    for (let i = 0; i < 4; i += 1) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = COLORS.gyroCopper;
      ctx.lineWidth = 2;
      ctx.fillRect(outerRadius - 8, -11, 16, 22);
      ctx.strokeRect(outerRadius - 8, -11, 16, 22);
      // Coil winding ticks
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(outerRadius - 5, -5);
      ctx.lineTo(outerRadius + 5, -5);
      ctx.moveTo(outerRadius - 5, 0);
      ctx.lineTo(outerRadius + 5, 0);
      ctx.moveTo(outerRadius - 5, 5);
      ctx.lineTo(outerRadius + 5, 5);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // --- 2. Inner Gimbal Ring (Cyan Induction Ring + Pivot Pins) ---
    ctx.save();
    const innerScaleY = clamp(0.72 + (gyro.innerPitchDeg / 35) * 0.22, 0.42, 0.96);
    ctx.rotate(gyro.innerAngle);
    ctx.strokeStyle = gyro.atPitchLimit ? '#fb7185' : COLORS.accentCyan;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(0, 0, innerRadius, innerRadius * innerScaleY, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Pivot pins linking inner gimbal to outer housing
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(-innerRadius, 0, 4.5, 0, Math.PI * 2);
    ctx.arc(innerRadius, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // --- 3. Central Flywheel (Independent High-Speed Rotor) ---
    ctx.save();
    ctx.rotate(gyro.flywheelAngle);

    // Weighted outer flywheel rim
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, flywheelRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Copper coil ring inlay
    ctx.strokeStyle = COLORS.gyroCopper;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, flywheelRadius - 9, 0, Math.PI * 2);
    ctx.stroke();

    // Radial spokes for unmistakably visible rotation
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 11, Math.sin(a) * 11);
      ctx.lineTo(Math.cos(a) * (flywheelRadius - 4), Math.sin(a) * (flywheelRadius - 4));
      ctx.stroke();
    }

    // Center axle hub & glowing dynamo core
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = COLORS.accentCyan;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLORS.accentAmber;
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore(); // end tilt transform

    // --- Telemetry Readout: Tilt, Spin, Stability ---
    const panelW = 292;
    const panelH = 34;
    const panelY = outerRadius + 18;
    ctx.fillStyle = COLORS.hudBg;
    ctx.strokeStyle = COLORS.hudBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-panelW * 0.5, panelY, panelW, panelH, 8);
    ctx.fill();
    ctx.stroke();

    const tiltText = `${gyro.tiltDeg >= 0 ? '+' : ''}${gyro.tiltDeg.toFixed(1)}°`;
    const spinText = `${Math.round(gyro.rpm)} RPM`;
    const stabText = `${gyro.stability}%`;
    const stabColor = gyro.stability >= 75 ? '#34d399' : gyro.stability >= 45 ? '#f59e0b' : '#f43f5e';

    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.textMuted;
    ctx.fillText('TILT ', -panelW * 0.5 + 12, panelY + 21);
    ctx.fillStyle = COLORS.textPrimary;
    ctx.fillText(tiltText, -panelW * 0.5 + 48, panelY + 21);

    ctx.fillStyle = COLORS.textMuted;
    ctx.fillText('SPIN ', -panelW * 0.5 + 106, panelY + 21);
    ctx.fillStyle = COLORS.accentCyan;
    ctx.fillText(spinText, -panelW * 0.5 + 142, panelY + 21);

    ctx.fillStyle = COLORS.textMuted;
    ctx.fillText('STAB ', -panelW * 0.5 + 212, panelY + 21);
    ctx.fillStyle = stabColor;
    ctx.fillText(stabText, -panelW * 0.5 + 248, panelY + 21);

    // Subtle direction / limit pill badge under the telemetry card
    // Compact Angular Momentum & Torque Spike bar
    const tBarY = panelY + panelH + 6;
    const tBarW = panelW;
    const tBarH = 22;
    ctx.fillStyle = COLORS.hudBg;
    ctx.strokeStyle = gyro.torqueSpikeActive ? '#f43f5e' : COLORS.hudBorder;
    ctx.lineWidth = gyro.torqueSpikeActive ? 1.5 : 1;
    ctx.beginPath();
    ctx.roundRect(-tBarW * 0.5, tBarY, tBarW, tBarH, 6);
    ctx.fill();
    ctx.stroke();

    const meterLeft = -tBarW * 0.5 + 116;
    const meterRight = tBarW * 0.5 - 12;
    const meterW = meterRight - meterLeft;
    const normTorque = clamp(gyro.totalTorque / GYRO_PHYSICS.torqueSpikeClamp, 0, 1);
    const threshX = meterLeft + (GYRO_PHYSICS.torqueSpikeThreshold / GYRO_PHYSICS.torqueSpikeClamp) * meterW;

    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.textMuted;
    ctx.fillText(`L:${gyro.angularMomentum.toFixed(1)}`, -tBarW * 0.5 + 10, tBarY + 14);
    ctx.fillStyle = gyro.backupTorque > 1 ? COLORS.accentAmber : COLORS.textMuted;
    ctx.fillText(`BK:${Math.round(gyro.backupTorque)}`, -tBarW * 0.5 + 64, tBarY + 14);

    // Torque bar track & fill
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(meterLeft, tBarY + 7, meterW, 8);
    ctx.fillStyle = gyro.torqueSpikeActive ? '#f43f5e' : gyro.totalTorque > 38 ? '#f59e0b' : '#22d3ee';
    ctx.fillRect(meterLeft, tBarY + 7, meterW * normTorque, 8);

    // Safety threshold marker
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(threshX, tBarY + 4);
    ctx.lineTo(threshX, tBarY + 18);
    ctx.stroke();

    // Status pill badge below torque bar
    const badgeY = tBarY + tBarH + 14;
    if (gyro.torqueSpikeActive) {
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fb7185';
      ctx.fillText('TORQUE SPIKE — CLAMPED', 0, badgeY);
    } else if (gyro.atTiltLimit || gyro.atPitchLimit) {
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fb7185';
      ctx.fillText('GIMBAL LIMIT REACHED', 0, badgeY);
    } else if (gyro.fineAdjustActive) {
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#34d399';
      ctx.fillText(inputState.mouse.rightDown ? 'FINE RE-CENTER' : 'FINE ADJUST ACTIVE', 0, badgeY);
    }

    ctx.restore();
  }

  function drawHazards() {
    for (const hazard of gameState.hazards) {
      ctx.save();
      ctx.translate(hazard.x, hazard.y);

      const pulseScale = hazard.active
        ? 1 + Math.sin(gameState.elapsedTime * 8 + hazard.phase) * 0.14
        : 0.9;

      if (hazard.active) {
        ctx.fillStyle = COLORS.hazardGlow;
        ctx.beginPath();
        ctx.arc(0, 0, hazard.radius * 1.7 * pulseScale, 0, Math.PI * 2);
        ctx.fill();
      }

      // Diamond hazard emitter frame
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = hazard.active ? 'rgba(244, 63, 94, 0.28)' : 'rgba(51, 65, 85, 0.45)';
      ctx.strokeStyle = hazard.active ? COLORS.hazardCore : '#64748b';
      ctx.lineWidth = 2;
      const size = hazard.radius * 1.25;
      ctx.fillRect(-size * 0.5, -size * 0.5, size, size);
      ctx.strokeRect(-size * 0.5, -size * 0.5, size, size);

      ctx.rotate(-Math.PI * 0.25);
      ctx.fillStyle = hazard.active ? '#fecdd3' : COLORS.textMuted;
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = hazard.active ? '#fda4af' : COLORS.textMuted;
      ctx.fillText(hazard.label, 0, hazard.radius + 16);

      if (gameState.showHitboxes) {
        ctx.strokeStyle = COLORS.hitboxHazard;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, hazard.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();
    }
  }

  function drawEnergyTokens() {
    for (const token of gameState.tokens) {
      if (token.collected) {
        // Subtle dashed ghost outline showing respawn spot
        ctx.save();
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(token.x, token.baseY, token.radius * 0.75, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      ctx.save();
      ctx.translate(token.x, token.y);

      // Soft emerald halo (distinct from red hazards and amber dynamo)
      ctx.fillStyle = COLORS.tokenGlow;
      ctx.beginPath();
      ctx.arc(0, 0, token.radius * 1.65, 0, Math.PI * 2);
      ctx.fill();

      // Rotating hexagonal energy crystal
      ctx.save();
      ctx.rotate(gameState.elapsedTime * 1.6 + token.phase);
      ctx.fillStyle = COLORS.tokenOuter;
      ctx.strokeStyle = COLORS.tokenInner;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const angle = (i / 6) * Math.PI * 2;
        const px = Math.cos(angle) * (token.radius * 0.92);
        const py = Math.sin(angle) * (token.radius * 0.92);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bright core diamond
      ctx.fillStyle = COLORS.tokenInner;
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Clear circular collision bound
      if (gameState.showHitboxes) {
        ctx.strokeStyle = COLORS.hitboxToken;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, token.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();
    }
  }

  function drawPlayer() {
    const player = gameState.player;
    const isRunning = player.animState === 'run';
    const stride = isRunning ? Math.sin(player.animTime) : 0;
    const bob = isRunning
      ? Math.abs(Math.sin(player.animTime)) * -3
      : Math.sin(player.animTime) * 1.8;
    const lean = isRunning ? 0.12 : 0;

    ctx.save();
    ctx.translate(player.x, player.y);

    // Pulse ring triggered by Space or Click
    if (player.pulseTimer > 0) {
      const progress = 1 - player.pulseTimer / 0.4;
      const ringRadius = player.radius + progress * 48;
      ctx.strokeStyle = `rgba(34, 211, 238, ${1 - progress})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle ground contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.beginPath();
    ctx.ellipse(0, player.height * 0.5 - 2, 12, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Articulated character sprite (flipped by facing direction)
    ctx.save();
    ctx.scale(player.facing, 1);
    ctx.translate(0, bob);
    ctx.rotate(lean);

    // Back leg
    ctx.strokeStyle = COLORS.playerSuitDark;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-2, 6);
    ctx.lineTo(-2 - stride * 9, 19);
    ctx.stroke();

    // Dynamo backpack cell
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = COLORS.playerBody;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-13, -7, 8, 16, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = COLORS.tokenOuter;
    ctx.fillRect(-11, -3, 4, 8);

    // Torso
    ctx.fillStyle = COLORS.playerSuit;
    ctx.beginPath();
    ctx.roundRect(-7, -9, 14, 19, 4);
    ctx.fill();

    // Chest energy core
    ctx.fillStyle = COLORS.playerCore;
    ctx.beginPath();
    ctx.arc(1, -1, 3, 0, Math.PI * 2);
    ctx.fill();

    // Front leg
    ctx.strokeStyle = COLORS.playerBody;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(2, 6);
    ctx.lineTo(2 + stride * 9, 19);
    ctx.stroke();

    // Front arm
    ctx.strokeStyle = COLORS.playerCore;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(2, -4);
    ctx.lineTo(7 - stride * 7, 5);
    ctx.stroke();

    // Head / helmet
    ctx.fillStyle = COLORS.playerCore;
    ctx.beginPath();
    ctx.arc(1, -15, 7.5, 0, Math.PI * 2);
    ctx.fill();

    // Visor
    ctx.fillStyle = COLORS.accentAmber;
    ctx.beginPath();
    ctx.roundRect(1, -18, 7.5, 4.5, 2);
    ctx.fill();

    ctx.restore();

    // Aim direction tick (subtle amber caret)
    ctx.save();
    ctx.rotate(player.facingAngle);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.85)';
    ctx.beginPath();
    ctx.moveTo(player.width * 0.5 + 11, 0);
    ctx.lineTo(player.width * 0.5 + 3, -4);
    ctx.lineTo(player.width * 0.5 + 3, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Clear rectangular collision bound (toggle with B)
    if (gameState.showHitboxes) {
      ctx.strokeStyle = COLORS.hitboxPlayer;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(-player.width * 0.5, -player.height * 0.5, player.width, player.height);
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  function drawBumpers() {
    for (const bumper of gameState.bumpers) {
      ctx.save();
      ctx.translate(bumper.x, bumper.y);
      ctx.rotate((bumper.angleDeg * Math.PI) / 180);

      const hw = bumper.length * 0.5;
      const flashing = bumper.hitFlash > 0;

      // Subtle bounce halo on pulse contact
      if (flashing) {
        ctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
        ctx.beginPath();
        ctx.roundRect(-hw - 6, -12, bumper.length + 12, 24, 8);
        ctx.fill();
      }

      // Metallic angled bumper body
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = flashing ? '#fef08a' : '#22d3ee';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-hw, -6, bumper.length, 12, 5);
      ctx.fill();
      ctx.stroke();

      // Bright reflective strip on top face
      ctx.fillStyle = flashing ? '#fef08a' : '#67e8f9';
      ctx.fillRect(-hw + 8, -3, bumper.length - 16, 2.5);

      ctx.restore();
    }
  }

  function drawWarpThreads() {
    const t = gameState.elapsedTime;
    for (const thread of gameState.warpThreads) {
      const mx = (thread.x1 + thread.x2) * 0.5;
      const my = (thread.y1 + thread.y2) * 0.5;

      ctx.save();
      if (thread.state === 'warning') {
        // WARNING CUE: pulsing amber pre-energize telegraph before locking route
        const pulseA = 0.45 + 0.45 * Math.sin(t * 16 + thread.phase);
        ctx.strokeStyle = `rgba(245, 158, 11, ${pulseA.toFixed(2)})`;
        ctx.lineWidth = 3.2;
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.moveTo(thread.x1, thread.y1);
        ctx.quadraticCurveTo(mx, my + thread.sag * 0.6, thread.x2, thread.y2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(thread.x1, thread.y1, 4.5, 0, Math.PI * 2);
        ctx.arc(thread.x2, thread.y2, 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fef08a';
        ctx.fillText('! CHARGING', mx, my - 8);
      } else if (!thread.active) {
        // SAFE THREAD: calm, thin, low-contrast slate-teal line
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.52)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(thread.x1, thread.y1);
        ctx.quadraticCurveTo(mx, my + thread.sag * 0.5, thread.x2, thread.y2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(thread.x1, thread.y1, 3.5, 0, Math.PI * 2);
        ctx.arc(thread.x2, thread.y2, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // ACTIVE HAZARD THREAD: tangled crackling magenta/crimson double-strand
        const jitter = Math.sin(t * 22 + thread.phase) * 5;
        ctx.strokeStyle = thread.hitFlash > 0 ? 'rgba(254, 240, 138, 0.85)' : 'rgba(244, 63, 94, 0.28)';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(thread.x1, thread.y1);
        ctx.quadraticCurveTo(mx, my + thread.sag + jitter, thread.x2, thread.y2);
        ctx.stroke();

        ctx.strokeStyle = thread.hitFlash > 0 ? '#fef08a' : '#e879f9';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(thread.x1, thread.y1);
        ctx.quadraticCurveTo(mx, my + thread.sag + jitter, thread.x2, thread.y2);
        ctx.stroke();

        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(thread.x1, thread.y1);
        ctx.quadraticCurveTo(mx, my - thread.sag * 0.65 - jitter, thread.x2, thread.y2);
        ctx.stroke();

        // Glowing hazard anchor caps
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(thread.x1, thread.y1, 5, 0, Math.PI * 2);
        ctx.arc(thread.x2, thread.y2, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function reflectVector(dx, dy, nx, ny) {
    const dot = dx * nx + dy * ny;
    return { dx: dx - 2 * dot * nx, dy: dy - 2 * dot * ny };
  }

  /**
   * Trace a consistent multi-bounce aim ray from the player along facingAngle,
   * reflecting off inner arena walls and angled bumper plates.
   * Stops on active warp threads without revealing hidden heat sources.
   */
  function traceAimRay(startX, startY, angle, maxBounces) {
    const segments = [];
    let ox = startX;
    let oy = startY;
    let dx = Math.cos(angle);
    let dy = Math.sin(angle);
    let remainingLen = 460;

    const minX = WORLD.padding;
    const maxX = WORLD.width - WORLD.padding;
    const minY = WORLD.padding;
    const maxY = WORLD.height - WORLD.padding;

    for (let b = 0; b <= maxBounces && remainingLen > 8; b += 1) {
      let bestT = remainingLen;
      let hitNormal = null;

      // Arena wall intersections
      if (dx < -0.0001) {
        const t = (minX - ox) / dx;
        if (t > 2 && t < bestT) { bestT = t; hitNormal = { x: 1, y: 0 }; }
      } else if (dx > 0.0001) {
        const t = (maxX - ox) / dx;
        if (t > 2 && t < bestT) { bestT = t; hitNormal = { x: -1, y: 0 }; }
      }
      if (dy < -0.0001) {
        const t = (minY - oy) / dy;
        if (t > 2 && t < bestT) { bestT = t; hitNormal = { x: 0, y: 1 }; }
      } else if (dy > 0.0001) {
        const t = (maxY - oy) / dy;
        if (t > 2 && t < bestT) { bestT = t; hitNormal = { x: 0, y: -1 }; }
      }

      // Angled bumper segment intersections
      for (const bumper of gameState.bumpers) {
        const rad = (bumper.angleDeg * Math.PI) / 180;
        const hw = bumper.length * 0.5;
        const bx1 = bumper.x - Math.cos(rad) * hw;
        const by1 = bumper.y - Math.sin(rad) * hw;
        const bx2 = bumper.x + Math.cos(rad) * hw;
        const by2 = bumper.y + Math.sin(rad) * hw;

        const sx = bx2 - bx1;
        const sy = by2 - by1;
        const denom = dx * sy - dy * sx;
        if (Math.abs(denom) < 0.0001) continue;
        const t = ((bx1 - ox) * sy - (by1 - oy) * sx) / denom;
        const u = ((bx1 - ox) * dy - (by1 - oy) * dx) / denom;
        if (t > 2 && t < bestT && u >= 0 && u <= 1) {
          bestT = t;
          let nx = -sy / bumper.length;
          let ny = sx / bumper.length;
          if (dx * nx + dy * ny > 0) {
            nx = -nx;
            ny = -ny;
          }
          hitNormal = { x: nx, y: ny };
        }
      }

      const ex = ox + dx * bestT;
      const ey = oy + dy * bestT;
      segments.push({ x1: ox, y1: oy, x2: ex, y2: ey, bounce: b });
      remainingLen -= bestT;

      if (!hitNormal) break;
      const reflected = reflectVector(dx, dy, hitNormal.x, hitNormal.y);
      dx = reflected.dx;
      dy = reflected.dy;
      ox = ex + hitNormal.x * 1.5;
      oy = ey + hitNormal.y * 1.5;
    }

    return segments;
  }

  function drawAimPreview() {
    if (gameState.mode !== GAME_MODES.PLAYING || !inputState.mouse.inside) {
      return;
    }
    const maxBounces = gameState.level === 1 ? 2 : gameState.level === 2 ? 1 : 0;
    const segments = traceAimRay(
      gameState.player.x,
      gameState.player.y,
      gameState.player.facingAngle,
      maxBounces
    );

    ctx.save();
    ctx.setLineDash([5, 6]);
    for (const seg of segments) {
      const alpha = gameState.level === 1 ? 0.55 - seg.bounce * 0.14 : gameState.level === 2 ? 0.34 - seg.bounce * 0.12 : 0.22;
      ctx.strokeStyle = seg.bounce === 0
        ? `rgba(34, 211, 238, ${Math.max(0.1, alpha).toFixed(2)})`
        : `rgba(245, 158, 11, ${Math.max(0.1, alpha).toFixed(2)})`;
      ctx.lineWidth = seg.bounce === 0 ? 1.8 : 1.5;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawActivePulses() {
    ctx.save();
    for (const pulse of gameState.activePulses) {
      const alpha = clamp(1 - pulse.radius / pulse.maxRadius, 0, 1);
      ctx.strokeStyle = `rgba(34, 211, 238, ${(alpha * 0.65).toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, pulse.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Draw heat signatures ONLY during a brief post-hit reveal window.
   * Hidden sources are never rendered before a successful pulse hit.
   */
  function drawHeatSignatures() {
    for (const source of gameState.heatSources) {
      if (source.revealTimer <= 0) {
        continue;
      }

      const fade = clamp(source.revealTimer / 0.8, 0, 1);
      ctx.save();
      ctx.translate(source.x, source.y);
      ctx.globalAlpha = fade;

      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, source.radius * 2.1);
      grad.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
      grad.addColorStop(0.45, 'rgba(249, 115, 22, 0.48)');
      grad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, source.radius * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#fdba74';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, source.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText(`${source.nodeId} HEAT SIG`, 0, -source.radius - 8);

      ctx.restore();
    }
  }

  function drawTutorialGuide() {
    const tut = gameState.tutorial;
    if (!tut || !tut.active || gameState.mode !== GAME_MODES.PLAYING) {
      return;
    }

    const mappedCount = gameState.heatSources.filter((s) => s.mapped).length;
    const total = gameState.heatSources.length;
    const steps = [
      { done: tut.aimed, label: 'Aim sensor' },
      { done: tut.fired, label: 'Fire a pulse' },
      { done: tut.bumperRebound, label: 'Hit 1 angled bumper' },
      { done: mappedCount >= total, label: `Map both sources (${mappedCount}/${total})` },
    ];

    const cardW = 360;
    const cardH = tut.missHintTimer > 0 ? 78 : 58;
    const cardX = (WORLD.width - cardW) * 0.5;
    const cardY = 56;

    ctx.save();
    ctx.fillStyle = COLORS.hudBg;
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 10px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.accentAmber;
    ctx.fillText('LEVEL 1 TUTORIAL', cardX + 12, cardY + 17);

    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    steps.forEach((step, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const sx = cardX + 12 + col * 176;
      const sy = cardY + 34 + row * 15;
      ctx.fillStyle = step.done ? '#34d399' : '#94a3b8';
      ctx.fillText(`${step.done ? '[x]' : '[ ]'} ${step.label}`, sx, sy);
    });

    if (tut.missHintTimer > 0 && tut.missHint) {
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText(tut.missHint, cardX + cardW * 0.5, cardY + 69);
    }

    ctx.restore();
  }

  function drawHud() {
    const hud = gameState.hud;
    const barX = 56;
    const barY = 56;

    // Top-left status card
    ctx.save();
    ctx.fillStyle = COLORS.hudBg;
    ctx.strokeStyle = COLORS.hudBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(barX, barY, 310, 88, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 13px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillStyle = COLORS.textPrimary;
    ctx.fillText('DYNAMO GYROSCOPE', barX + 14, barY + 24);

    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = COLORS.accentAmber;
    ctx.fillText(`MODE: ${gameState.mode.toUpperCase()}`, barX + 184, barY + 24);

    // Energy / Dynamo charge bar
    ctx.fillStyle = COLORS.textMuted;
    ctx.fillText(`CHARGE ${gameState.energy}%`, barX + 14, barY + 48);

    const meterX = barX + 106;
    const meterY = barY + 38;
    const meterW = 186;
    const meterH = 12;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(meterX, meterY, meterW, meterH, 6);
    ctx.fill();

    const fillW = meterW * clamp(gameState.energy / gameState.maxEnergy, 0, 1);
    const barGrad = ctx.createLinearGradient(meterX, 0, meterX + meterW, 0);
    barGrad.addColorStop(0, '#0891b2');
    barGrad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.roundRect(meterX, meterY, fillW, meterH, 6);
    ctx.fill();

    // Score, level, pulses, timer & multiplier summary
    ctx.fillStyle = COLORS.textPrimary;
    const timerStr = gameState.level >= 2 ? `  T:${Math.ceil(gameState.levelTimer)}s` : '';
    ctx.fillText(
      `SCORE:${String(gameState.score).padStart(4, '0')}  LVL:${gameState.level}  P:${gameState.pulsesRemaining}/${gameState.maxPulses}  x${gameState.scoreMultiplier.toFixed(1)}${timerStr}`,
      barX + 14,
      barY + 72
    );

    // Top-right Bolometer Array & Objective Progress panel
    const mappedCount = gameState.heatSources.filter((s) => s.mapped).length;
    const totalSources = gameState.heatSources.length;
    const objPct = totalSources > 0 ? mappedCount / totalSources : 0;

    const bolW = 224;
    const bolH = 58 + gameState.bolometerNodes.length * 18;
    const bolX = WORLD.width - 56 - bolW;
    const bolY = 56;
    ctx.fillStyle = COLORS.hudBg;
    ctx.strokeStyle = COLORS.hudBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bolX, bolY, bolW, bolH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '700 11px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillStyle = COLORS.textPrimary;
    ctx.fillText('BOLOMETER & OBJECTIVE', bolX + 12, bolY + 20);

    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = mappedCount > 0 ? '#34d399' : COLORS.textMuted;
    ctx.fillText(`MAPPED ${mappedCount}/${totalSources}`, bolX + bolW - 12, bolY + 20);
    ctx.textAlign = 'left';

    gameState.bolometerNodes.forEach((node, idx) => {
      const ny = bolY + 40 + idx * 18;
      const isFlashing = node.flashTimer > 0;
      ctx.fillStyle = node.mapped ? (isFlashing ? '#fef08a' : '#34d399') : '#475569';
      ctx.beginPath();
      ctx.arc(bolX + 18, ny - 3, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = COLORS.textPrimary;
      ctx.fillText(node.label, bolX + 30, ny);

      ctx.textAlign = 'right';
      ctx.fillStyle = node.mapped ? '#34d399' : COLORS.textMuted;
      ctx.fillText(node.mapped ? 'ACTIVE' : 'UNMAPPED', bolX + bolW - 12, ny);
      ctx.textAlign = 'left';
    });

    // Objective progress bar
    const progX = bolX + 12;
    const progY = bolY + bolH - 20;
    const progW = bolW - 24;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(progX, progY, progW, 8);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(progX, progY, progW * objPct, 8);

    // Bottom status strip
    const footerY = WORLD.height - 62;
    ctx.fillStyle = COLORS.hudBg;
    ctx.strokeStyle = COLORS.hudBorder;
    ctx.beginPath();
    ctx.roundRect(56, footerY - 14, WORLD.width - 112, 30, 8);
    ctx.fill();
    ctx.stroke();

    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = COLORS.accentCyan;
    ctx.fillText(`INPUT: ${hud.lastInputLabel}`, 72, footerY + 5);

    ctx.textAlign = 'center';
    if (gameState.objectiveNoticeTimer > 0) {
      ctx.fillStyle = gameState.objectiveNoticeColor;
      ctx.fillText(gameState.objectiveNoticeText, WORLD.width * 0.5, footerY + 5);
    } else if (gameState.warpNoticeTimer > 0) {
      ctx.fillStyle = '#fb7185';
      ctx.fillText('WARP THREAD PENALTY (-10 SCORE / -15 ENERGY)', WORLD.width * 0.5, footerY + 5);
    } else {
      ctx.fillStyle = COLORS.textMuted;
      ctx.fillText(hud.statusBanner, WORLD.width * 0.5, footerY + 5);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = COLORS.textMuted;
    const mx = Math.round(inputState.mouse.x);
    const my = Math.round(inputState.mouse.y);
    ctx.fillText(`CURSOR: ${mx}, ${my}`, WORLD.width - 72, footerY + 5);

    ctx.restore();
  }

  function render() {
    drawArenaBackground();

    ctx.save();
    ctx.setTransform(
      viewport.scale * viewport.dpr,
      0,
      0,
      viewport.scale * viewport.dpr,
      viewport.offsetX * viewport.dpr,
      viewport.offsetY * viewport.dpr
    );

    drawPlatforms();
    drawBumpers();
    drawGyroscope();
    drawWarpThreads();
    drawHazards();
    drawEnergyTokens();
    drawAimPreview();
    drawActivePulses();
    drawImpactParticles();
    drawHeatSignatures();
    drawPlayer();
    drawTutorialGuide();
    drawHud();

    ctx.restore();
  }

  /* =========================================================================
   * 9. Main Update & requestAnimationFrame Game Loop
   * ========================================================================= */

  function update(dt) {
    if (gameState.mode === GAME_MODES.PAUSED) {
      return;
    }

    gameState.elapsedTime += dt;

    // Gentle idle animation on title screen; full input-driven stubs while playing.
    if (gameState.mode === GAME_MODES.PLAYING) {
      updatePlayerPlaceholder(dt);
      updateGyroscopePlaceholder(dt);
    } else {
      gameState.gyroscope.outerAngle += 0.24 * dt;
      gameState.gyroscope.innerAngle -= 0.42 * dt;
      gameState.gyroscope.flywheelAngle += 1.4 * dt;
    }

    updatePlatformsPlaceholder(dt);
    updateHazardsPlaceholder();
    updateWarpThreads(dt);
    updateEnergyTokens(dt);
    updatePulsesAndBolometers(dt);
    updateImpactParticles(dt);
    updateEnvironment(dt);
    updateHudPlaceholder(dt);
  }

  let rafId = null;
  let lastTimestamp = 0;

  function gameLoop(timestamp) {
    if (lastTimestamp === 0) {
      lastTimestamp = timestamp;
    }

    const rawDelta = (timestamp - lastTimestamp) / 1000;
    const dt = clamp(rawDelta, 0, WORLD.maxDeltaSeconds);
    lastTimestamp = timestamp;

    update(dt);
    render();
    clearTransientInputs();

    rafId = window.requestAnimationFrame(gameLoop);
  }

  function init() {
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    setupInputListeners();
    syncOverlayUI();
    render();

    if (rafId === null) {
      rafId = window.requestAnimationFrame(gameLoop);
    }
  }

  init();
})();
