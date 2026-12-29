(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const startOverlay = document.getElementById("start-overlay");
  const winOverlay = document.getElementById("win-overlay");
  const failOverlay = document.getElementById("fail-overlay");
  const startBtn = document.getElementById("start-btn");
  const nextBtn = document.getElementById("next-btn");
  const retryBtn = document.getElementById("retry-btn");
  const muteBtn = document.getElementById("mute-btn");
  const failRetryBtn = document.getElementById("fail-retry-btn");
  const failReason = document.getElementById("fail-reason");

  const hudLevel = document.getElementById("hud-level");
  const hudSync = document.getElementById("hud-sync");
  const hudScore = document.getElementById("hud-score");
  const hudTime = document.getElementById("hud-time");
  const hudGravity = document.getElementById("hud-gravity");
  const hudWind = document.getElementById("hud-wind");
  const winStats = document.getElementById("win-stats");

  const W = canvas.width;
  const H = canvas.height;
  const TAU = Math.PI * 2;
  const BEAT_PERIOD = 2.4; // seconds per full revolution

  const GRAVITY_VECTORS = [
    { x: 0, y: 1, label: "DOWN (0°)" },
    { x: -1, y: 0, label: "LEFT (90°)" },
    { x: 0, y: -1, label: "UP (180°)" },
    { x: 1, y: 0, label: "RIGHT (270°)" },
  ];

  const LEVELS = [
    {
      sheaves: [
        { x: 220, y: 210, phaseOffset: 0.25 },
        { x: 480, y: 165, phaseOffset: 0.5 },
        { x: 740, y: 230, phaseOffset: 0.75 },
      ],
      windStrength: 0.55,
      rules: {
        windFrequency: 1.15,
        swayThreshold: 0.85,
        swayFailTime: 4.0,
        swayDetuneRate: 0.015,
      },
    },
    {
      sheaves: [
        { x: 190, y: 250, phaseOffset: 0.125 },
        { x: 385, y: 155, phaseOffset: 0.375 },
        { x: 585, y: 195, phaseOffset: 0.625 },
        { x: 775, y: 145, phaseOffset: 0.875 },
      ],
      windStrength: 0.95,
      rules: {
        windFrequency: 1.85,
        swayThreshold: 0.65,
        swayFailTime: 2.8,
        swayDetuneRate: 0.03,
        maxActions: 24,
      },
    },
    {
      sheaves: [
        { x: 170, y: 185, phaseOffset: 0.25 },
        { x: 330, y: 270, phaseOffset: 0.5 },
        { x: 495, y: 155, phaseOffset: 0.125 },
        { x: 660, y: 255, phaseOffset: 0.75 },
        { x: 805, y: 175, phaseOffset: 0.375 },
      ],
      windStrength: 1.1,
      rules: {
        windFrequency: 2.0,
        swayThreshold: 0.6,
        swayFailTime: 2.2,
        swayDetuneRate: 0.035,
      },
    },
  ];

  let state = {
    running: false,
    won: false,
    failed: false,
    swayDangerTimer: 0,
    levelIndex: 0,
    masterTime: 0,
    elapsedTime: 0,
    score: 0,
    actionsCount: 0,
    gravityIndex: 0,
    windPhase: 0,
    windForce: 0,
    cableSway: 0,
    cableSwayVel: 0,
    gondolaPos: 0.5,
    gondolaVel: 0,
    sheaves: [],
    pulses: [],
    particles: [],
    syncHoldTimer: 0,
    feedback: null,
    hazard: null,
  };

  function wrapPhase(p) {
    return ((p % 1) + 1) % 1;
  }

  function phaseDistance(a, b) {
    const d = Math.abs(wrapPhase(a) - wrapPhase(b));
    return Math.min(d, 1 - d);
  }

  function loadLevel(idx) {
    const lvl = LEVELS[idx % LEVELS.length];
    state.levelIndex = idx;
    state.won = false;
    state.failed = false;
    state.swayDangerTimer = 0;
    state.elapsedTime = 0;
    state.score = 0;
    state.actionsCount = 0;
    state.gravityIndex = 0;
    state.cableSway = 0;
    state.cableSwayVel = 0;
    state.gondolaPos = 0.5;
    state.gondolaVel = 0;
    state.pulses = [];
    state.particles = [];
    state.syncHoldTimer = 0;

    state.sheaves = lvl.sheaves.map((s, i) => ({
      id: i,
      type: "sheave",
      x: s.x,
      y: s.y,
      shape: "circle",
      radius: 38,
      phaseOffset: s.phaseOffset,
      state: "idle", // "idle" | "selected" | "completed"
      unlocked: i === 0,
      splitFlash: 0,
      splitHandAngle: 0,
      resetValue: {
        x: s.x,
        y: s.y,
        phaseOffset: s.phaseOffset,
        state: "idle",
        unlocked: i === 0,
      },
    }));
    state.masterBeat = {
      type: "masterBeat",
      x: 86,
      y: 84,
      shape: "circle",
      radius: 40,
      state: "idle",
      unlocked: true,
      resetValue: { x: 86, y: 84, state: "idle", unlocked: true },
    };
    state.selectedSheaveId = null;
    state.feedback = null;
    heldKeys.clear();
    state.masterTime = 0;
    state.hazard = idx >= 1 ? { phase: "recovery", timer: 2.5 } : null;
    state.hintDismissed = false;

    winOverlay.classList.add("hidden");
    failOverlay.classList.add("hidden");
    updateHud();
  }

  function updateHud() {
    hudLevel.textContent = String(state.levelIndex + 1);
    const synced = state.sheaves.filter((s) => s.state === "completed" || (s.unlocked && phaseDistance(s.phaseOffset, 0) < 0.045)).length;
    hudSync.textContent = `${synced} / ${state.sheaves.length}`;
    hudScore.textContent = String(state.score);
    hudTime.textContent = `${state.elapsedTime.toFixed(1)}s`;
    const remaining = 5 - (state.actionsCount % 5);
    hudGravity.textContent = `${remaining} action${remaining === 1 ? "" : "s"}`;

    const absWind = Math.abs(state.windForce);
    if (absWind < 0.3) hudWind.textContent = "CALM";
    else if (absWind < 0.75) hudWind.textContent = "GUSTY";
    else hudWind.textContent = "CROSSWIND!";
  }

  let audioCtx = null;
  let muted = false;

  function playTone(freq, duration = 0.08, type = "sine") {
    if (muted) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  }

  muteBtn.addEventListener("click", () => {
    muted = !muted;
    muteBtn.textContent = muted ? "AUDIO: OFF" : "AUDIO: ON";
  });

  const prefersReducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function spawnParticles(x, y, color, count = 12) {
    if (prefersReducedMotion) return;
    for (let i = 0; i < count; i++) {
      const ang = (TAU * i) / count + Math.random() * 0.4;
      const spd = 40 + Math.random() * 90;
      state.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.55 + Math.random() * 0.25,
        maxLife: 0.8,
        color,
      });
    }
  }

  function showFeedback(text, color = "#f3b552") {
    state.feedback = { text, color, life: 1.4, maxLife: 1.4 };
  }

  function registerAction() {
    state.actionsCount += 1;
    const lvl = LEVELS[state.levelIndex % LEVELS.length];
    if (lvl.rules && lvl.rules.maxActions && state.actionsCount > lvl.rules.maxActions && !state.won) {
      state.failed = true;
      failReason.textContent = `Action limit (${lvl.rules.maxActions}) exceeded!`;
      failOverlay.classList.remove("hidden");
      updateHud();
      return;
    }
    if (state.actionsCount % 5 === 0) {
      state.gravityIndex = (state.gravityIndex + 1) % 4;
      spawnParticles(W / 2, H / 2, "#63b3ed", 18);
      showFeedback(`GRAVITY SHIFTED: ${GRAVITY_VECTORS[state.gravityIndex].label}`, "#63b3ed");
    }
    updateHud();
  }

  function splitSheaveHand(sheave) {
    if (!sheave.unlocked) {
      showFeedback("LOCKED RELAY — SYNC PREVIOUS FIRST", "#fc8181");
      playTone(180, 0.12, "sawtooth");
      spawnParticles(sheave.x, sheave.y, "#fc8181", 6);
      return;
    }
    if (sheave.state === "completed") {
      showFeedback("RELAY ALREADY SYNCED", "#68d391");
      return;
    }
    for (const s of state.sheaves) {
      if (s.state === "selected") s.state = "idle";
    }
    sheave.state = "selected";
    state.selectedSheaveId = sheave.id;
    sheave.phaseOffset = wrapPhase(sheave.phaseOffset + 0.125);
    sheave.splitFlash = 1;
    sheave.splitHandAngle = wrapPhase(state.masterTime / BEAT_PERIOD + sheave.phaseOffset) * TAU;
    playTone(440, 0.06, "triangle");
    spawnParticles(sheave.x, sheave.y, "#f3b552", 10);

    // Send a split-hand pulse along the cable to the next sheave
    const next = state.sheaves[(sheave.id + 1) % state.sheaves.length];
    if (next && next !== sheave) {
      state.pulses.push({
        fromX: sheave.x,
        fromY: sheave.y,
        toX: next.x,
        toY: next.y,
        t: 0,
        targetId: next.id,
      });
    }
    registerAction();
  }

  function getGondolaScreenPos() {
    if (state.sheaves.length < 2) return { x: W / 2, y: H / 2 };
    const totalSegs = state.sheaves.length - 1;
    const scaled = state.gondolaPos * totalSegs;
    const seg = Math.min(totalSegs - 1, Math.max(0, Math.floor(scaled)));
    const localT = scaled - seg;
    const a = state.sheaves[seg];
    const b = state.sheaves[seg + 1];
    const swayOffset = Math.sin(localT * Math.PI) * state.cableSway * 26;
    return {
      x: a.x + (b.x - a.x) * localT,
      y: a.y + (b.y - a.y) * localT + 26 + swayOffset,
    };
  }

  function getCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches && e.touches.length > 0 ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches && e.touches.length > 0 ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H,
    };
  }

  const heldKeys = new Set();

  function dampenGondola() {
    const gPos = getGondolaScreenPos();
    state.cableSwayVel *= 0.2;
    state.cableSway *= 0.25;
    spawnParticles(gPos.x, gPos.y, "#68d391", 12);
    registerAction();
  }

  function retryLevel() {
    if (!state.running) return;
    loadLevel(state.levelIndex);
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (!state.running || state.won) return;
    const { x: mx, y: my } = getCanvasCoords(e);

    // Check gondola click to dampen crosswind sway
    const gPos = getGondolaScreenPos();
    if (Math.hypot(mx - gPos.x, my - gPos.y) <= 34) {
      dampenGondola();
      return;
    }

    // Check sheave click to split lap hand (illegal move on locked relay shows failure feedback)
    for (const s of state.sheaves) {
      if (Math.hypot(mx - s.x, my - s.y) <= s.radius + 10) {
        splitSheaveHand(s);
        return;
      }
    }
  });

  window.addEventListener("keydown", (e) => {
    if (!state.running || state.won) return;
    if (heldKeys.has(e.code)) return;
    heldKeys.add(e.code);

    if (e.key >= "1" && e.key <= "5") {
      const idx = Number(e.key) - 1;
      const target = state.sheaves[idx];
      if (target) splitSheaveHand(target);
    } else if (e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      const idx = state.selectedSheaveId !== null ? state.selectedSheaveId : 0;
      const target = state.sheaves[idx];
      if (target) splitSheaveHand(target);
    } else if (e.key === "g" || e.key === "G") {
      dampenGondola();
    } else if (e.key === "r" || e.key === "R") {
      retryLevel();
    }
  });

  window.addEventListener("keyup", (e) => {
    heldKeys.delete(e.code);
  });

  window.addEventListener("blur", () => {
    heldKeys.clear();
  });

  startBtn.addEventListener("click", () => {
    startOverlay.classList.add("hidden");
    state.running = true;
    loadLevel(0);
  });

  nextBtn.addEventListener("click", () => {
    loadLevel(state.levelIndex + 1);
  });

  retryBtn.addEventListener("click", retryLevel);
  failRetryBtn.addEventListener("click", retryLevel);

  function update(dt) {
    if (!state.running || state.won || state.failed) return;

    state.masterTime += dt;
    state.elapsedTime += dt;
    const lvl = LEVELS[state.levelIndex % LEVELS.length];

    // Crosswind simulation using level-specific rules
    const rules = lvl.rules;
    state.windPhase += dt * rules.windFrequency;
    state.windForce = Math.sin(state.windPhase) * lvl.windStrength;

    // Level 2+ visible hazard cycle: warning -> active -> recovery
    let hazardWindBoost = 0;
    if (state.hazard) {
      state.hazard.timer -= dt;
      if (state.hazard.phase === "recovery" && state.hazard.timer <= 0) {
        state.hazard.phase = "warning";
        state.hazard.timer = 1.8;
      } else if (state.hazard.phase === "warning" && state.hazard.timer <= 0) {
        state.hazard.phase = "active";
        state.hazard.timer = 2.0;
      } else if (state.hazard.phase === "active") {
        hazardWindBoost = 14;
        if (state.hazard.timer <= 0) {
          state.hazard.phase = "recovery";
          state.hazard.timer = 3.0;
        }
      }
    }

    const grav = GRAVITY_VECTORS[state.gravityIndex];
    // Cable sway spring-damper driven by crosswind only (gravity rotation does not cause sway)
    const springK = 14;
    const damping = 2.4;
    const windAccel = state.windForce * 18 + hazardWindBoost;
    state.cableSwayVel += (windAccel - springK * state.cableSway - damping * state.cableSwayVel) * dt;
    state.cableSway += state.cableSwayVel * dt;

    // Gondola slides along cable under rotated gravity
    state.gondolaVel += (grav.x * 0.35 - state.gondolaVel * 1.8) * dt;
    state.gondolaPos = Math.min(0.95, Math.max(0.05, state.gondolaPos + state.gondolaVel * dt));

    // Excessive sway nudges relay phases slightly unless stabilized; sustained overload fails level
    if (Math.abs(state.cableSway) > rules.swayThreshold) {
      for (const s of state.sheaves) {
        s.phaseOffset = wrapPhase(s.phaseOffset + state.cableSway * rules.swayDetuneRate * dt);
      }
      state.swayDangerTimer += dt;
      if (state.swayDangerTimer >= rules.swayFailTime) {
        state.failed = true;
        failReason.textContent = "Crosswind cable sway exceeded safe limits! Click the gondola or press G to stabilize.";
        failOverlay.classList.remove("hidden");
        updateHud();
        return;
      }
    } else {
      state.swayDangerTimer = Math.max(0, state.swayDangerTimer - dt * 1.5);
    }

    // Update split-hand pulses
    for (let i = state.pulses.length - 1; i >= 0; i--) {
      const p = state.pulses[i];
      p.t += dt * 2.4;
      if (p.t >= 1) {
        const target = state.sheaves[p.targetId];
        if (target) {
          target.phaseOffset = wrapPhase(target.phaseOffset + 0.0625);
          target.splitFlash = 0.7;
        }
        state.pulses.splice(i, 1);
      }
    }

    // Decay flashes & particles
    for (const s of state.sheaves) {
      s.splitFlash = Math.max(0, s.splitFlash - dt * 2.5);
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    // Unlock next relay once current relay is synced; update states & hide first-relay hint on success
    for (let i = 0; i < state.sheaves.length; i++) {
      const s = state.sheaves[i];
      if (s.unlocked && s.state !== "completed" && phaseDistance(s.phaseOffset, 0) < 0.045) {
        s.state = "completed";
        state.score += 100;
        showFeedback(`RELAY ${i + 1} SYNCHRONIZED!`, "#68d391");
        if (i === 0) state.hintDismissed = true;
        if (i + 1 < state.sheaves.length && !state.sheaves[i + 1].unlocked) {
          state.sheaves[i + 1].unlocked = true;
          spawnParticles(state.sheaves[i + 1].x, state.sheaves[i + 1].y, "#68d391", 14);
        }
      }
    }

    if (state.feedback) {
      state.feedback.life -= dt;
      if (state.feedback.life <= 0) state.feedback = null;
    }

    // Check win condition: all sheaves synced with Master Beat
    const allSynced = state.sheaves.every((s) => phaseDistance(s.phaseOffset, 0) < 0.045);
    if (allSynced) {
      state.syncHoldTimer += dt;
      if (state.syncHoldTimer >= 0.45) {
        state.won = true;
        winStats.textContent = `Score: ${state.score} • Time: ${state.elapsedTime.toFixed(1)}s • ${state.actionsCount} actions`;
        winOverlay.classList.remove("hidden");
        updateHud();
      }
    } else {
      state.syncHoldTimer = 0;
    }

    updateHud();
  }

  function drawMountains() {
    // Muted, low-contrast alpine background so interactive foreground objects pop
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#09111c");
    sky.addColorStop(0.55, "#112033");
    sky.addColorStop(1, "#182c42");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Distant snow-capped peaks (low contrast)
    ctx.fillStyle = "#122336";
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, 370);
    ctx.lineTo(155, 210);
    ctx.lineTo(305, 330);
    ctx.lineTo(485, 175);
    ctx.lineTo(665, 320);
    ctx.lineTo(835, 200);
    ctx.lineTo(W, 300);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Subtle atmospheric mist band
    const mist = ctx.createLinearGradient(0, 290, 0, 440);
    mist.addColorStop(0, "rgba(24, 44, 66, 0)");
    mist.addColorStop(0.5, "rgba(28, 52, 78, 0.35)");
    mist.addColorStop(1, "rgba(12, 22, 34, 0.7)");
    ctx.fillStyle = mist;
    ctx.fillRect(0, 290, W, 160);

    // Foreground ridge
    ctx.fillStyle = "#0a131f";
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, 455);
    ctx.lineTo(230, 385);
    ctx.lineTo(460, 445);
    ctx.lineTo(720, 365);
    ctx.lineTo(W, 440);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }

  function drawMasterBeatDial() {
    const cx = 86;
    const cy = 84;
    const r = 40;
    const masterPhase = wrapPhase(state.masterTime / BEAT_PERIOD);
    const angle = masterPhase * TAU - Math.PI / 2;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, TAU);
    ctx.fillStyle = "rgba(14, 24, 36, 0.85)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#f3b552";
    ctx.stroke();

    // Beat pulse ring
    if (masterPhase < 0.15) {
      ctx.beginPath();
      ctx.arc(cx, cy, r + 10 + masterPhase * 45, 0, TAU);
      ctx.strokeStyle = `rgba(243, 181, 82, ${1 - masterPhase / 0.15})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Master hand
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(angle) * (r - 6), cy + Math.sin(angle) * (r - 6));
    ctx.strokeStyle = "#f3b552";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#f3b552";
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("MASTER BEAT", cx, cy + r + 22);
    ctx.restore();
  }

  function drawGravityCompass() {
    const cx = W - 82;
    const cy = 84;
    const grav = GRAVITY_VECTORS[state.gravityIndex];

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, TAU);
    ctx.fillStyle = "rgba(14, 24, 36, 0.85)";
    ctx.fill();
    ctx.strokeStyle = "#63b3ed";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Arrow
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + grav.x * 22, cy + grav.y * 22);
    ctx.strokeStyle = "#63b3ed";
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.fillStyle = "#90cdf4";
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("GRAVITY", cx, cy + 50);
    ctx.restore();
  }

  function drawTramwayCables() {
    if (state.sheaves.length < 2) return;
    ctx.save();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#6e88a6";
    for (let i = 0; i < state.sheaves.length - 1; i++) {
      const a = state.sheaves[i];
      const b = state.sheaves[i + 1];
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2 + 24 + state.cableSway * 26;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(midX, midY, b.x, b.y);
      ctx.stroke();
    }

    // Draw pulses
    for (const p of state.pulses) {
      const px = p.fromX + (p.toX - p.fromX) * p.t;
      const py = p.fromY + (p.toY - p.fromY) * p.t;
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, TAU);
      ctx.fillStyle = "#f6e05e";
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSheaves() {
    const masterPhase = wrapPhase(state.masterTime / BEAT_PERIOD);

    for (const s of state.sheaves) {
      // Support tower
      ctx.strokeStyle = "#2b425c";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(s.x - 16, H);
      ctx.lineTo(s.x, s.y);
      ctx.lineTo(s.x + 16, H);
      ctx.stroke();

      const synced = s.state === "completed" || (s.unlocked && phaseDistance(s.phaseOffset, 0) < 0.045);
      const isSelected = s.state === "selected";
      const phase = wrapPhase(masterPhase + s.phaseOffset);
      const angle = phase * TAU - Math.PI / 2;
      const masterAngle = masterPhase * TAU - Math.PI / 2;

      // Highlight first relay with pulsing ring & short hint until synced
      if (s.id === 0 && !state.hintDismissed && state.running) {
        const pulse = 0.5 + 0.5 * Math.sin(state.masterTime * 4);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius + 8 + pulse * 6, 0, TAU);
        ctx.strokeStyle = `rgba(243, 181, 82, ${0.45 + pulse * 0.45})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = "#f6e05e";
        ctx.font = "bold 12px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Click Relay 1 to sync!", s.x, s.y - s.radius - 16);
      }

      // Sheave dial (inactive relays are dimmed)
      ctx.save();
      if (!s.unlocked) ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, TAU);
      ctx.fillStyle = synced ? "rgba(34, 84, 61, 0.94)" : "rgba(18, 30, 46, 0.95)";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = !s.unlocked
        ? "#4a5568"
        : synced
        ? "#68d391"
        : isSelected
        ? "#63b3ed"
        : s.splitFlash > 0
        ? "#f6e05e"
        : "#cbd5e0";
      ctx.stroke();

      // Ghost master beat hand
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x + Math.cos(masterAngle) * (s.radius - 8), s.y + Math.sin(masterAngle) * (s.radius - 8));
      ctx.strokeStyle = "rgba(243, 181, 82, 0.35)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Active lap hand
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x + Math.cos(angle) * (s.radius - 6), s.y + Math.sin(angle) * (s.radius - 6));
      ctx.strokeStyle = synced ? "#9ae6b4" : "#f3b552";
      ctx.lineWidth = 3.5;
      ctx.stroke();

      // Center hub / relay point
      ctx.beginPath();
      ctx.arc(s.x, s.y, 5, 0, TAU);
      ctx.fillStyle = s.unlocked ? "#ffffff" : "#718096";
      ctx.fill();
      ctx.restore();
    }
  }

  function drawGondola() {
    const g = getGondolaScreenPos();
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(state.cableSway * 0.18);

    // Hanger
    ctx.strokeStyle = "#a0aec0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(0, -8);
    ctx.stroke();

    // Cabin
    ctx.fillStyle = "#e53e3e";
    ctx.strokeStyle = "#feb2b2";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-18, -8, 36, 24, 5);
    ctx.fill();
    ctx.stroke();

    // Window
    ctx.fillStyle = "#bee3f8";
    ctx.fillRect(-11, -3, 22, 10);
    ctx.restore();
  }

  function drawParticles() {
    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawFeedback() {
    if (!state.feedback) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.feedback.life / 0.4);
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = state.feedback.color;
    ctx.fillText(state.feedback.text, W / 2, 42);
    ctx.restore();
  }

  function drawHazard() {
    if (!state.hazard || state.hazard.phase === "recovery") return;
    ctx.save();
    if (state.hazard.phase === "warning") {
      ctx.fillStyle = "rgba(246, 224, 94, 0.14)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#f6e05e";
      ctx.font = "bold 13px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`HAZARD WARNING: CROSSWIND SURGE (${state.hazard.timer.toFixed(1)}s)`, W / 2, 68);
    } else if (state.hazard.phase === "active") {
      ctx.fillStyle = "rgba(245, 101, 101, 0.18)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#fc8181";
      ctx.font = "bold 13px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ACTIVE HAZARD: CROSSWIND SURGE — STABILIZE GONDOLA!", W / 2, 68);
    }
    ctx.restore();
  }

  function render() {
    drawMountains();
    drawHazard();
    drawTramwayCables();
    drawSheaves();
    drawGondola();
    drawMasterBeatDial();
    drawGravityCompass();
    drawParticles();
    drawFeedback();
  }

  let lastTime = performance.now();
  function gameLoop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  loadLevel(0);
  requestAnimationFrame(gameLoop);
})();
