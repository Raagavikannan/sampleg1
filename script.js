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

  const GAME_MODES = {
    TITLE: 'title',
    PLAYING: 'playing',
    PAUSED: 'paused',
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
    panelPaused: document.getElementById('panel-paused'),
    btnStart: document.getElementById('btn-start'),
    btnResume: document.getElementById('btn-resume'),
    btnRestartPause: document.getElementById('btn-restart-pause'),
    btnTogglePause: document.getElementById('btn-toggle-pause'),
    btnReset: document.getElementById('btn-reset'),
  };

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

    ui.btnStart.addEventListener('click', () => setGameMode(GAME_MODES.PLAYING));
    ui.btnResume.addEventListener('click', () => setGameMode(GAME_MODES.PLAYING));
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
      y: 476,
      radius: 20,
      previewSpeed: 220, // Placeholder direct movement speed (no physics yet).
      facingAngle: 0,
      pulseTimer: 0,
      health: 3,
      maxHealth: 3,
    };
  }

  function createGyroscope() {
    return {
      x: WORLD.width * 0.5,
      y: WORLD.height * 0.48,
      outerRadius: 96,
      midRadius: 68,
      innerRadius: 38,
      outerAngle: 0,
      midAngle: Math.PI * 0.25,
      innerAngle: 0,
      rpm: 60, // Placeholder spin indicator (no angular momentum/torque yet).
      charge: 0.45,
      targetTilt: 0,
    };
  }

  function createPlatforms() {
    return [
      { id: 'plat-base', x: 140, y: 585, width: 1000, height: 28, bobAmp: 0, bobPhase: 0, baseY: 585 },
      { id: 'plat-west', x: 150, y: 496, width: 220, height: 20, bobAmp: 0, bobPhase: 0.4, baseY: 496 },
      { id: 'plat-east', x: 910, y: 496, width: 220, height: 20, bobAmp: 0, bobPhase: 1.8, baseY: 496 },
      { id: 'plat-high-l', x: 250, y: 270, width: 185, height: 18, bobAmp: 5, bobPhase: 0.0, baseY: 270 },
      { id: 'plat-high-r', x: 845, y: 270, width: 185, height: 18, bobAmp: 5, bobPhase: 3.1, baseY: 270 },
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

  function createInitialState() {
    return {
      mode: GAME_MODES.TITLE,
      elapsedTime: 0,
      score: 0,
      energy: 45,
      maxEnergy: 100,
      player: createPlayer(),
      gyroscope: createGyroscope(),
      platforms: createPlatforms(),
      hazards: createHazards(),
      hud: createHudState(),
      environment: createEnvironment(),
    };
  }

  let gameState = createInitialState();

  function resetGameState(options = {}) {
    const previousMode = gameState.mode;
    gameState = createInitialState();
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

    ui.overlay.classList.toggle('is-visible', isTitle || isPaused);
    ui.panelTitle.classList.toggle('is-hidden', !isTitle);
    ui.panelPaused.classList.toggle('is-hidden', !isPaused);

    ui.btnTogglePause.textContent = isPaused ? 'Resume' : 'Pause';
    ui.btnTogglePause.disabled = isTitle;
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

    // Simple visual-only displacement for testing input responsiveness.
    player.x = clamp(player.x + moveX * player.previewSpeed * dt, WORLD.padding + player.radius, WORLD.width - WORLD.padding - player.radius);
    player.y = clamp(player.y + moveY * player.previewSpeed * dt, WORLD.padding + player.radius, WORLD.height - WORLD.padding - player.radius);

    // Face toward the mouse cursor when it is inside the viewport.
    if (inputState.mouse.inside) {
      player.facingAngle = Math.atan2(inputState.mouse.y - player.y, inputState.mouse.x - player.x);
    }

    if (inputState.keysPressed.has('Space') || inputState.mouse.clicked) {
      player.pulseTimer = 0.4;
    } else if (player.pulseTimer > 0) {
      player.pulseTimer = Math.max(0, player.pulseTimer - dt);
    }
  }

  /**
   * Placeholder gyroscope update.
   * TODO: Implement angular momentum, torque, dynamo charge generation,
   *       precession drift, and energy discharge mechanics.
   */
  function updateGyroscopePlaceholder(dt) {
    const gyro = gameState.gyroscope;
    const spinInput = (isKeyHeld('KeyE') ? 1 : 0) - (isKeyHeld('KeyQ') ? 1 : 0);

    gyro.rpm = clamp(gyro.rpm + spinInput * 80 * dt - inputState.mouse.wheelDelta * 12, 15, 240);

    const spinRate = (gyro.rpm / 60) * 1.4;
    gyro.outerAngle += spinRate * 0.65 * dt;
    gyro.midAngle -= spinRate * 1.05 * dt;
    gyro.innerAngle += spinRate * 1.6 * dt;

    if (inputState.mouse.inside) {
      gyro.targetTilt = Math.atan2(inputState.mouse.y - gyro.y, inputState.mouse.x - gyro.x);
    }

    gyro.charge = clamp(gyro.rpm / 240, 0.08, 1);
    gameState.energy = Math.round(gyro.charge * gameState.maxEnergy);
  }

  /**
   * Placeholder platforms update.
   * TODO: Add moving platform paths, surface friction, one-way jump-through,
   *       and solid AABB/circle collision hooks.
   */
  function updatePlatformsPlaceholder() {
    const t = gameState.elapsedTime;
    for (const platform of gameState.platforms) {
      if (platform.bobAmp > 0) {
        platform.y = platform.baseY + Math.sin(t * 1.2 + platform.bobPhase) * platform.bobAmp;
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
      ctx.fillStyle = COLORS.platformFill;
      ctx.strokeStyle = COLORS.platformEdge;
      ctx.lineWidth = 1.5;

      ctx.beginPath();
      ctx.roundRect(plat.x, plat.y, plat.width, plat.height, 6);
      ctx.fill();
      ctx.stroke();

      // Lit top rail
      ctx.fillStyle = COLORS.platformTop;
      ctx.fillRect(plat.x + 8, plat.y + 1, plat.width - 16, 3);
      ctx.restore();
    }
  }

  function drawGyroscope() {
    const gyro = gameState.gyroscope;
    const { x, y, outerRadius, midRadius, innerRadius } = gyro;

    ctx.save();
    ctx.translate(x, y);

    // Subtle dynamo energy halo
    const halo = ctx.createRadialGradient(0, 0, innerRadius * 0.4, 0, 0, outerRadius * 1.45);
    halo.addColorStop(0, `rgba(34, 211, 238, ${0.14 + gyro.charge * 0.22})`);
    halo.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, outerRadius * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Tilt aim vector indicator (mouse direction preview)
    ctx.save();
    ctx.rotate(gyro.targetTilt);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(innerRadius + 6, 0);
    ctx.lineTo(outerRadius + 28, 0);
    ctx.stroke();
    ctx.restore();

    // Outer brass gimbal ring
    ctx.save();
    ctx.rotate(gyro.outerAngle);
    ctx.strokeStyle = COLORS.gyroBrass;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, outerRadius, 0.15, Math.PI - 0.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, outerRadius, Math.PI + 0.15, Math.PI * 2 - 0.15);
    ctx.stroke();
    ctx.restore();

    // Middle cyan induction ring
    ctx.save();
    ctx.rotate(gyro.midAngle);
    ctx.strokeStyle = COLORS.accentCyan;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, midRadius, midRadius * 0.72, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Inner copper rotor ring
    ctx.save();
    ctx.rotate(gyro.innerAngle);
    ctx.strokeStyle = COLORS.gyroCopper;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, innerRadius, innerRadius * 0.56, Math.PI * 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Dynamo core node
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = COLORS.accentCyan;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLORS.accentAmber;
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();

    // Center placeholder caption
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.textMuted;
    ctx.fillText(`GYRO · ${Math.round(gyro.rpm)} RPM`, 0, outerRadius + 24);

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

      ctx.restore();
    }
  }

  function drawPlayer() {
    const player = gameState.player;

    ctx.save();
    ctx.translate(player.x, player.y);

    // Placeholder pulse ring triggered by Space or Click
    if (player.pulseTimer > 0) {
      const progress = 1 - player.pulseTimer / 0.4;
      const ringRadius = player.radius + progress * 48;
      ctx.strokeStyle = `rgba(34, 211, 238, ${1 - progress})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player body
    ctx.fillStyle = COLORS.playerBody;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
    ctx.fill();

    // Inner core
    ctx.fillStyle = COLORS.playerCore;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius * 0.45, 0, Math.PI * 2);
    ctx.fill();

    // Aim direction tick
    ctx.rotate(player.facingAngle);
    ctx.fillStyle = COLORS.accentAmber;
    ctx.beginPath();
    ctx.moveTo(player.radius + 10, 0);
    ctx.lineTo(player.radius - 2, -6);
    ctx.lineTo(player.radius - 2, 6);
    ctx.closePath();
    ctx.fill();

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

    // Score & health summary
    ctx.fillStyle = COLORS.textPrimary;
    ctx.fillText(
      `SCORE: ${String(gameState.score).padStart(4, '0')}   HP: ${gameState.player.health}/${gameState.player.maxHealth}   FPS: ${hud.fps}`,
      barX + 14,
      barY + 72
    );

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
    ctx.fillStyle = COLORS.textMuted;
    ctx.fillText(hud.statusBanner, WORLD.width * 0.5, footerY + 5);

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
    drawGyroscope();
    drawHazards();
    drawPlayer();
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
      gameState.gyroscope.outerAngle += 0.35 * dt;
      gameState.gyroscope.midAngle -= 0.55 * dt;
      gameState.gyroscope.innerAngle += 0.85 * dt;
    }

    updatePlatformsPlaceholder();
    updateHazardsPlaceholder();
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
