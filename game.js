/**
 * game.js
 * --------------------------------------------------
 * Main game orchestrator for AI PING PONG (Human vs AI).
 * Wires together rendering, input, physics, AI, UI,
 * scoring, and the game loop.
 *
 * Depends on:
 *  - physics.js  (global: Physics)
 *  - ai.js       (global: AIController)
 */

(function () {
  "use strict";

  // --------------------------------------------------
  // DOM
  // --------------------------------------------------
  var canvas = document.getElementById("gameCanvas");
  var ctx = canvas.getContext("2d");
  var canvasWrap = document.getElementById("canvasWrap");

  var humanScoreEl = document.getElementById("humanScore");
  var aiScoreEl = document.getElementById("aiScore");
  var difficultyBadgeEl = document.getElementById("difficultyBadge");
  var aiHintEl = document.getElementById("aiHint");
  var humanControlHintEl = document.getElementById("humanControlHint");
  var touchHintEl = document.getElementById("touchHint");

  var overlayEl = document.getElementById("overlay");
  var overlayKickerEl = document.getElementById("overlayKicker");
  var overlayTitleEl = document.getElementById("overlayTitle");
  var overlayMessageEl = document.getElementById("overlayMessage");
  var overlayPrimaryBtn = document.getElementById("overlayPrimaryBtn");
  var overlaySecondaryBtn = document.getElementById("overlaySecondaryBtn");
  var overlayTipEl = document.getElementById("overlayTip");

  var statusPillEl = document.getElementById("statusPill");
  var statusTextEl = document.getElementById("statusText");

  var startBtn = document.getElementById("startBtn");
  var pauseBtn = document.getElementById("pauseBtn");
  var restartBtn = document.getElementById("restartBtn");
  var difficultySelect = document.getElementById("difficultySelect");

  // --------------------------------------------------
  // Config / constants
  // --------------------------------------------------
  var CONFIG = {
    winningScore: 5,
    paddleWidth: 14,
    paddleHeight: 100,
    paddleMargin: 28,
    paddleSpeed: 520, // px/sec for human paddle
    ballRadius: 9,
    ballServeSpeed: 420,
    ballSpeedIncrease: 28,
    ballMaxSpeed: 980,
    ballMinHorizontalSpeed: 180,
    serveDelayMs: 650,
  };

  var STATE = {
    READY: "ready",
    PLAYING: "playing",
    PAUSED: "paused",
    GAME_OVER: "game_over",
  };

  // --------------------------------------------------
  // Game state
  // --------------------------------------------------
  var state = STATE.READY;
  var lastTimestamp = 0;
  var serveTimeoutId = null;
  var serveDirection = 1; // 1 => toward AI, -1 => toward human

  var scores = {
    human: 0,
    ai: 0,
  };

  var keys = {
    up: false,
    down: false,
  };

  // Pointer/touch input state (for mobile & mouse drag on canvas)
  var pointerControl = {
    active: false,
    pointerId: null,
    targetY: null,
  };

  // Game objects
  var humanPaddle = {
    x: CONFIG.paddleMargin,
    y: canvas.height / 2 - CONFIG.paddleHeight / 2,
    width: CONFIG.paddleWidth,
    height: CONFIG.paddleHeight,
  };

  var aiPaddle = {
    x: canvas.width - CONFIG.paddleMargin - CONFIG.paddleWidth,
    y: canvas.height / 2 - CONFIG.paddleHeight / 2,
    width: CONFIG.paddleWidth,
    height: CONFIG.paddleHeight,
  };

  var ball = Physics.createBall(canvas.width, canvas.height, CONFIG);

  // AI controller
  var ai = new AIController({ difficulty: difficultySelect.value || "medium" });

  // --------------------------------------------------
  // Utility helpers
  // --------------------------------------------------
  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function clearServeTimeout() {
    if (serveTimeoutId !== null) {
      window.clearTimeout(serveTimeoutId);
      serveTimeoutId = null;
    }
  }

  function setStatus(text, mode) {
    statusTextEl.textContent = text;
    statusPillEl.classList.remove("is-ready", "is-live", "is-paused", "is-over");
    if (mode) {
      statusPillEl.classList.add(mode);
    }
  }

  function updateScoreboard() {
    humanScoreEl.textContent = String(scores.human);
    aiScoreEl.textContent = String(scores.ai);
  }

  function updateDifficultyUI() {
    var diff = ai.getDifficulty();
    var label = ai.getDifficultyLabel().toUpperCase();
    difficultyBadgeEl.textContent = label;
    difficultySelect.value = diff;

    var hints = {
      easy: "Learning the ropes",
      medium: "Adaptive opponent",
      hard: "Sharp and fast",
      impossible: "Near-perfect defense",
    };
    aiHintEl.textContent = hints[diff] || "Adaptive opponent";
  }

  function getDefaultTip() {
    if (isCoarsePointerDevice()) {
      return "Tip: Use the buttons below, or drag on the arena to move your paddle.";
    }
    return "Tip: You can also press <kbd>Space</kbd> to start or pause.";
  }

  function setOverlay(options) {
    var kicker = options.kicker || "";
    var title = options.title || "";
    var message = options.message || "";
    var primaryLabel = options.primaryLabel || "Start";
    var secondaryLabel = options.secondaryLabel || "Restart";
    var showSecondary = options.showSecondary !== false;
    var tip = options.tip || getDefaultTip();
    var titleClass = options.titleClass || "";

    overlayKickerEl.textContent = kicker;
    overlayTitleEl.textContent = title;
    overlayTitleEl.className = "overlay-title" + (titleClass ? " " + titleClass : "");
    overlayMessageEl.textContent = message;
    overlayPrimaryBtn.textContent = primaryLabel;
    overlaySecondaryBtn.textContent = secondaryLabel;
    overlaySecondaryBtn.style.display = showSecondary ? "" : "none";
    overlayTipEl.innerHTML = tip;

    overlayEl.classList.remove("hidden");
  }

  function hideOverlay() {
    overlayEl.classList.add("hidden");
  }

  function isMatchOver() {
    return scores.human >= CONFIG.winningScore || scores.ai >= CONFIG.winningScore;
  }

  function getWinner() {
    if (scores.human >= CONFIG.winningScore) return "human";
    if (scores.ai >= CONFIG.winningScore) return "ai";
    return null;
  }

  // --------------------------------------------------
  // Game setup / reset
  // --------------------------------------------------
  function centerPaddles() {
    humanPaddle.y = (canvas.height - humanPaddle.height) / 2;
    aiPaddle.y = (canvas.height - aiPaddle.height) / 2;
    pointerControl.targetY = humanPaddle.y;
  }

  function resetBallToCenter(direction) {
    Physics.resetBall(ball, canvas.width, canvas.height, direction, CONFIG);
  }

  function placeBallForServe(direction) {
    // Place ball centered but stationary while we wait for the serve delay.
    resetBallToCenter(direction);
    ball.vx = 0;
    ball.vy = 0;
    ball.speed = CONFIG.ballServeSpeed;
  }

  function scheduleServe(direction, delayMs) {
    clearServeTimeout();
    serveDirection = direction;
    placeBallForServe(direction);
    ai.notifyServe();

    var delay = typeof delayMs === "number" ? delayMs : CONFIG.serveDelayMs;
    serveTimeoutId = window.setTimeout(function () {
      serveTimeoutId = null;
      // Only serve if we're still in a playing state.
      if (state !== STATE.PLAYING) return;
      Physics.resetBall(ball, canvas.width, canvas.height, serveDirection, CONFIG);
      // Give the AI a tiny moment of context after the actual serve too.
      ai.notifyServe();
    }, delay);
  }

  function fullResetMatch() {
    clearServeTimeout();
    scores.human = 0;
    scores.ai = 0;
    updateScoreboard();
    centerPaddles();
    ai.reset();
    placeBallForServe(Math.random() < 0.5 ? -1 : 1);
    state = STATE.READY;
    setStatus("Ready", "is-ready");
    syncPauseButton();
    updateDifficultyUI();
    updateControlHints();
    setOverlay({
      kicker: "READY TO PLAY",
      title: "AI PING PONG",
      message: "Defeat the AI in a race to 5 points. Choose a difficulty, then press Start.",
      primaryLabel: "Start Game",
      secondaryLabel: "Restart",
      showSecondary: false,
      tip: getDefaultTip(),
      titleClass: "",
    });
  }

  function startMatch() {
    if (state === STATE.PLAYING || state === STATE.PAUSED) return;

    // If the match was over, reset scores and positions first.
    if (state === STATE.GAME_OVER) {
      scores.human = 0;
      scores.ai = 0;
      updateScoreboard();
      centerPaddles();
      ai.reset();
      pointerControl.targetY = humanPaddle.y;
    }

    state = STATE.PLAYING;
    hideOverlay();
    setStatus("Live", "is-live");
    syncPauseButton();
    updateControlHints();

    // Always start with a fresh serve when beginning a match.
    var dir = Math.random() < 0.5 ? -1 : 1;
    serveDirection = dir;
    scheduleServe(dir, 600);
  }

  function pauseMatch() {
    if (state !== STATE.PLAYING) return;
    state = STATE.PAUSED;
    clearServeTimeout();
    // Freeze ball in place (keep its velocity so we can resume? simpler to pause by not updating)
    setStatus("Paused", "is-paused");
    syncPauseButton();
    updateControlHints();
    setOverlay({
      kicker: "GAME PAUSED",
      title: "Paused",
      message: "Take a breather. Resume when you're ready to keep playing.",
      primaryLabel: "Resume",
      secondaryLabel: "Restart",
      showSecondary: true,
      tip: isCoarsePointerDevice()
        ? "Tip: Use Resume below, or press Restart to start over."
        : "Tip: Press <kbd>Space</kbd> to resume or <kbd>R</kbd> to restart.",
      titleClass: "",
    });
  }

  function resumeMatch() {
    if (state !== STATE.PAUSED) return;
    state = STATE.PLAYING;
    hideOverlay();
    setStatus("Live", "is-live");
    syncPauseButton();
    updateControlHints();

    // If the ball was waiting to be served when paused, re-schedule the serve.
    if (ball.vx === 0 && ball.vy === 0 && serveTimeoutId === null) {
      scheduleServe(serveDirection || 1, 450);
    }
  }

  function togglePause() {
    if (state === STATE.PLAYING) {
      pauseMatch();
    } else if (state === STATE.PAUSED) {
      resumeMatch();
    } else if (state === STATE.READY || state === STATE.GAME_OVER) {
      startMatch();
    }
  }

  function restartMatch() {
    clearServeTimeout();
    scores.human = 0;
    scores.ai = 0;
    updateScoreboard();
    centerPaddles();
    ai.reset();
    pointerControl.targetY = humanPaddle.y;
    state = STATE.PLAYING;
    hideOverlay();
    setStatus("Live", "is-live");
    syncPauseButton();
    updateDifficultyUI();
    updateControlHints();
    // Serve toward a random side on restart.
    scheduleServe(Math.random() < 0.5 ? -1 : 1, 600);
  }

  function endMatch(winner) {
    clearServeTimeout();
    state = STATE.GAME_OVER;
    syncPauseButton();
    updateControlHints();

    if (winner === "human") {
      setStatus("You Win", "is-over");
      setOverlay({
        kicker: "MATCH COMPLETE",
        title: "You Win!",
        message: "Great rally. You outplayed the AI " + scores.human + "–" + scores.ai + ". Want to go again?",
        primaryLabel: "Play Again",
        secondaryLabel: "Restart",
        showSecondary: false,
        tip: isCoarsePointerDevice()
          ? "Tip: Try a harder difficulty for a bigger challenge."
          : "Tip: Try a harder difficulty for a bigger challenge.",
        titleClass: "win-human",
      });
    } else {
      setStatus("AI Wins", "is-over");
      setOverlay({
        kicker: "MATCH COMPLETE",
        title: "AI Wins",
        message: "The AI took this one " + scores.ai + "–" + scores.human + ". Adjust the difficulty and try again.",
        primaryLabel: "Play Again",
        secondaryLabel: "Restart",
        showSecondary: false,
        tip: isCoarsePointerDevice()
          ? "Tip: Lower the difficulty or watch the ball to anticipate bounces."
          : "Tip: Lower the difficulty or watch the ball to anticipate bounces.",
        titleClass: "win-ai",
      });
    }
  }

  // --------------------------------------------------
  // Input
  // --------------------------------------------------
  function isEditableTarget(target) {
    if (!target) return false;
    var tag = (target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return true;
    if (target.isContentEditable) return true;
    return false;
  }

  function handleKeyDown(e) {
    if (isEditableTarget(e.target)) return;

    var key = e.key.toLowerCase();

    if (key === "w" || key === "arrowup") {
      keys.up = true;
      e.preventDefault();
      return;
    }

    if (key === "s" || key === "arrowdown") {
      keys.down = true;
      e.preventDefault();
      return;
    }

    // Space toggles start/pause/resume.
    if (key === " " || key === "spacebar") {
      e.preventDefault();
      // Avoid repeated toggles when holding space.
      if (e.repeat) return;
      togglePause();
      return;
    }

    // R restarts the match.
    if (key === "r") {
      e.preventDefault();
      if (e.repeat) return;
      restartMatch();
      return;
    }
  }

  function handleKeyUp(e) {
    var key = e.key.toLowerCase();
    if (key === "w" || key === "arrowup") {
      keys.up = false;
      e.preventDefault();
    }
    if (key === "s" || key === "arrowdown") {
      keys.down = false;
      e.preventDefault();
    }
  }

  function clearInput() {
    keys.up = false;
    keys.down = false;
  }

  function isCoarsePointerDevice() {
    return window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  }

  function updateControlHints() {
    var coarse = isCoarsePointerDevice();
    if (humanControlHintEl) {
      humanControlHintEl.textContent = coarse ? "Touch & drag" : "W / S or ↑ / ↓";
    }
    if (touchHintEl) {
      // Show during active play only (overlay covers the board in ready/paused/game-over states).
      touchHintEl.classList.toggle("visible", coarse && state === STATE.PLAYING);
    }
  }

  function getCanvasPointFromClient(clientX, clientY) {
    var rect = canvas.getBoundingClientRect();
    var scaleX = canvas.width / rect.width;
    var scaleY = canvas.height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }

  function setHumanPaddleCenterFromPointer(clientY) {
    var point = getCanvasPointFromClient(0, clientY);
    var nextY = point.y - humanPaddle.height / 2;
    humanPaddle.y = clamp(nextY, 0, canvas.height - humanPaddle.height);
    pointerControl.targetY = humanPaddle.y;
  }

  function handlePointerDown(e) {
    // Only primary button for mouse; touch/pen have button 0 as well.
    if (e.pointerType === "mouse" && e.button !== 0) return;

    pointerControl.active = true;
    pointerControl.pointerId = e.pointerId;
    setHumanPaddleCenterFromPointer(e.clientY);

    if (canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {
        // Ignore if pointer capture is not supported for this input.
      }
    }

    e.preventDefault();
  }

  function handlePointerMove(e) {
    if (!pointerControl.active) return;
    if (pointerControl.pointerId !== null && e.pointerId !== pointerControl.pointerId) return;
    setHumanPaddleCenterFromPointer(e.clientY);
    e.preventDefault();
  }

  function endPointerControl(e) {
    if (!pointerControl.active) return;
    if (pointerControl.pointerId !== null && e && e.pointerId !== pointerControl.pointerId) return;
    pointerControl.active = false;
    pointerControl.pointerId = null;
    // Keep targetY as-is so the paddle stays where the user left it.
  }

  function bindPointerControls() {
    if (!window.PointerEvent) {
      // Fallback for older browsers: basic touch support.
      canvas.addEventListener("touchstart", function (e) {
        if (!e.changedTouches || !e.changedTouches.length) return;
        pointerControl.active = true;
        pointerControl.pointerId = "touch";
        setHumanPaddleCenterFromPointer(e.changedTouches[0].clientY);
        e.preventDefault();
      }, { passive: false });

      canvas.addEventListener("touchmove", function (e) {
        if (!pointerControl.active || !e.changedTouches || !e.changedTouches.length) return;
        setHumanPaddleCenterFromPointer(e.changedTouches[0].clientY);
        e.preventDefault();
      }, { passive: false });

      canvas.addEventListener("touchend", function () { endPointerControl(null); }, { passive: false });
      canvas.addEventListener("touchcancel", function () { endPointerControl(null); }, { passive: false });
      return;
    }

    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerup", endPointerControl);
    canvas.addEventListener("pointercancel", endPointerControl);
    canvas.addEventListener("lostpointercapture", endPointerControl);
    canvas.addEventListener("pointerleave", function (e) {
      // For mouse, stop dragging when leaving canvas unless a capture is active.
      if (e.pointerType === "mouse" && e.pressure === 0) {
        endPointerControl(e);
      }
    });
  }

  // --------------------------------------------------
  // UI wiring
  // --------------------------------------------------
  function syncPauseButton() {
    if (state === STATE.PLAYING) {
      pauseBtn.disabled = false;
      pauseBtn.innerHTML = '<span class="btn-icon" aria-hidden="true">&#10074;&#10074;</span> Pause';
    } else if (state === STATE.PAUSED) {
      pauseBtn.disabled = false;
      pauseBtn.innerHTML = '<span class="btn-icon" aria-hidden="true">&#9654;</span> Resume';
    } else {
      // Ready or game over: pause doesn't make sense.
      pauseBtn.disabled = true;
      pauseBtn.innerHTML = '<span class="btn-icon" aria-hidden="true">&#10074;&#10074;</span> Pause';
    }
  }

  function bindUI() {
    bindPointerControls();

    startBtn.addEventListener("click", function () {
      // Start acts as "start or resume" depending on state.
      if (state === STATE.PAUSED) {
        resumeMatch();
      } else {
        startMatch();
      }
    });

    pauseBtn.addEventListener("click", function () {
      if (state === STATE.PLAYING) {
        pauseMatch();
      } else if (state === STATE.PAUSED) {
        resumeMatch();
      }
    });

    restartBtn.addEventListener("click", function () {
      restartMatch();
    });

    overlayPrimaryBtn.addEventListener("click", function () {
      if (state === STATE.PAUSED) {
        resumeMatch();
      } else {
        // READY or GAME_OVER
        startMatch();
      }
    });

    overlaySecondaryBtn.addEventListener("click", function () {
      restartMatch();
    });

    difficultySelect.addEventListener("change", function (e) {
      var next = e.target.value;
      ai.setDifficulty(next);
      updateDifficultyUI();

      // If we're in the middle of a live rally, give the AI a tiny recalibration moment
      // by notifying a serve-like pause only when the ball is not moving.
      if (state === STATE.PLAYING && ball.vx === 0 && ball.vy === 0) {
        ai.notifyServe();
      }
    });

    // Prevent arrow keys/space from scrolling the page.
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    // Clear input when the tab loses focus so paddles don't get stuck.
    window.addEventListener("blur", clearInput);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        clearInput();
        endPointerControl(null);
        // Auto-pause when the tab is hidden during play (nice UX).
        if (state === STATE.PLAYING) {
          pauseMatch();
          // Update the message to be context-aware.
          overlayMessageEl.textContent = "Game paused because the tab was hidden. Resume when you're ready.";
        }
      }
    });

    // Keep control hints in sync when device orientation/input mode changes.
    window.addEventListener("resize", function () {
      updateControlHints();
      // Refresh overlay tip text only for the default ready overlay state.
      if (state === STATE.READY) {
        overlayTipEl.innerHTML = getDefaultTip();
      }
    });

    window.addEventListener("orientationchange", function () {
      updateControlHints();
      if (state === STATE.READY) {
        overlayTipEl.innerHTML = getDefaultTip();
      }
    });
  }

  // --------------------------------------------------
  // Update
  // --------------------------------------------------
  function updateHumanPaddle(dt) {
    var move = 0;
    if (keys.up) move -= 1;
    if (keys.down) move += 1;

    // Keyboard input takes precedence; otherwise ease toward pointer/touch target.
    if (move !== 0) {
      humanPaddle.y += move * CONFIG.paddleSpeed * dt;
      humanPaddle.y = clamp(humanPaddle.y, 0, canvas.height - humanPaddle.height);
      // Keep pointer target synced so switching back to touch feels natural.
      pointerControl.targetY = humanPaddle.y;
      return;
    }

    if (pointerControl.targetY !== null) {
      var diff = pointerControl.targetY - humanPaddle.y;
      if (Math.abs(diff) < 0.5) {
        humanPaddle.y = pointerControl.targetY;
      } else {
        // Smooth follow for both drag and tap-to-position.
        var maxStep = CONFIG.paddleSpeed * dt * 1.4;
        humanPaddle.y += clamp(diff, -maxStep, maxStep);
      }
      humanPaddle.y = clamp(humanPaddle.y, 0, canvas.height - humanPaddle.height);
    }
  }

  function updateAI(dt) {
    ai.update({
      ball: ball,
      paddle: aiPaddle,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
      dt: dt,
    });
    // Ensure AI paddle stays within bounds.
    aiPaddle.y = clamp(aiPaddle.y, 0, canvas.height - aiPaddle.height);
  }

  function handleScoring() {
    var scorer = Physics.getScore(ball, canvas.width);
    if (!scorer) return;

    if (scorer === "human") {
      scores.human += 1;
    } else if (scorer === "ai") {
      scores.ai += 1;
    }

    updateScoreboard();

    // Check for win.
    if (isMatchOver()) {
      endMatch(getWinner());
      return;
    }

    // Otherwise serve toward the player who conceded the point.
    var nextDirection = scorer === "human" ? -1 : 1; // send ball toward the player who was scored on
    scheduleServe(nextDirection, CONFIG.serveDelayMs);
  }

  function update(dt) {
    if (state !== STATE.PLAYING) return;

    updateHumanPaddle(dt);
    updateAI(dt);

    // Don't move the ball while waiting for a scheduled serve.
    if (serveTimeoutId !== null) {
      return;
    }

    // If ball is stationary for any reason, don't integrate physics.
    if (ball.vx === 0 && ball.vy === 0) {
      return;
    }

    Physics.moveBall(ball, dt);
    Physics.bounceOffWalls(ball, canvas.height);

    // Paddle collisions. Only resolve when ball is moving toward the paddle.
    if (ball.vx < 0) {
      Physics.resolvePaddleCollision(ball, humanPaddle, "left", CONFIG);
    } else if (ball.vx > 0) {
      Physics.resolvePaddleCollision(ball, aiPaddle, "right", CONFIG);
    }

    // Safety: keep velocity sane.
    Physics.stabilizeBallVelocity(ball, CONFIG);

    handleScoring();
  }

  // --------------------------------------------------
  // Rendering
  // --------------------------------------------------
  function clearCanvas() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function drawBackground() {
    // Base gradient
    var grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, "#0a1224");
    grad.addColorStop(0.5, "#07101f");
    grad.addColorStop(1, "#060b18");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle center glow
    var centerGlow = ctx.createRadialGradient(
      canvas.width / 2,
      canvas.height / 2,
      10,
      canvas.width / 2,
      canvas.height / 2,
      canvas.width * 0.45
    );
    centerGlow.addColorStop(0, "rgba(53, 240, 255, 0.06)");
    centerGlow.addColorStop(0.5, "rgba(120, 100, 255, 0.03)");
    centerGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = centerGlow;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Vignette
    var vignette = ctx.createRadialGradient(
      canvas.width / 2,
      canvas.height / 2,
      canvas.height * 0.2,
      canvas.width / 2,
      canvas.height / 2,
      canvas.width * 0.75
    );
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(0,0,0,0.45)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function drawCenterLine() {
    ctx.save();
    ctx.strokeStyle = "rgba(170, 200, 255, 0.28)";
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 14]);
    ctx.beginPath();
    ctx.moveTo(canvas.width / 2, 16);
    ctx.lineTo(canvas.width / 2, canvas.height - 16);
    ctx.stroke();
    ctx.restore();

    // Center ring
    ctx.save();
    ctx.strokeStyle = "rgba(170, 200, 255, 0.14)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, 54, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, 6, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(170, 200, 255, 0.25)";
    ctx.fill();
    ctx.restore();
  }

  function drawBoundaryLines() {
    ctx.save();
    ctx.strokeStyle = "rgba(120, 160, 255, 0.18)";
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
    ctx.restore();
  }

  function roundRect(ctx2d, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx2d.beginPath();
    ctx2d.moveTo(x + radius, y);
    ctx2d.arcTo(x + w, y, x + w, y + h, radius);
    ctx2d.arcTo(x + w, y + h, x, y + h, radius);
    ctx2d.arcTo(x, y + h, x, y, radius);
    ctx2d.arcTo(x, y, x + w, y, radius);
    ctx2d.closePath();
  }

  function drawPaddle(paddle, color, glowColor) {
    ctx.save();
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 22;
    ctx.fillStyle = color;

    roundRect(ctx, paddle.x, paddle.y, paddle.width, paddle.height, 7);
    ctx.fill();

    // Inner highlight for a polished look
    ctx.shadowBlur = 0;
    var innerGrad = ctx.createLinearGradient(paddle.x, paddle.y, paddle.x + paddle.width, paddle.y);
    innerGrad.addColorStop(0, "rgba(255,255,255,0.28)");
    innerGrad.addColorStop(0.5, "rgba(255,255,255,0.05)");
    innerGrad.addColorStop(1, "rgba(255,255,255,0.18)");
    ctx.fillStyle = innerGrad;
    roundRect(ctx, paddle.x + 2, paddle.y + 3, paddle.width - 4, paddle.height - 6, 5);
    ctx.fill();

    ctx.restore();
  }

  function drawBall() {
    ctx.save();

    // Outer glow
    ctx.shadowColor = "rgba(255, 255, 255, 0.9)";
    ctx.shadowBlur = 24;

    var gradient = ctx.createRadialGradient(
      ball.x - ball.radius * 0.35,
      ball.y - ball.radius * 0.35,
      ball.radius * 0.2,
      ball.x,
      ball.y,
      ball.radius
    );
    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.35, "#dffcff");
    gradient.addColorStop(1, "#7fefff");

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fill();

    // Small specular highlight
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.beginPath();
    ctx.arc(ball.x - ball.radius * 0.3, ball.y - ball.radius * 0.3, ball.radius * 0.28, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawServeHint() {
    // Show a subtle hint when ball is stationary during play (serve delay)
    if (state !== STATE.PLAYING) return;
    if (!(ball.vx === 0 && ball.vy === 0)) return;

    ctx.save();
    ctx.font = "600 14px Inter, system-ui, sans-serif";
    ctx.fillStyle = "rgba(220, 235, 255, 0.55)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Get ready...", canvas.width / 2, canvas.height * 0.28);
    ctx.restore();
  }

  function drawScoreWatermark() {
    // Optional subtle big score on the arena background
    ctx.save();
    ctx.font = "900 120px Orbitron, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255, 255, 255, 0.025)";

    ctx.fillText(String(scores.human), canvas.width * 0.25, canvas.height * 0.52);
    ctx.fillText(String(scores.ai), canvas.width * 0.75, canvas.height * 0.52);
    ctx.restore();
  }

  function render() {
    clearCanvas();
    drawBackground();
    drawScoreWatermark();
    drawCenterLine();
    drawBoundaryLines();
    drawPaddle(humanPaddle, "#39f3ff", "rgba(53, 240, 255, 0.75)");
    drawPaddle(aiPaddle, "#ff63de", "rgba(255, 79, 216, 0.75)");
    drawBall();
    drawServeHint();
  }

  // --------------------------------------------------
  // Game loop
  // --------------------------------------------------
  function loop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    var deltaMs = timestamp - lastTimestamp;
    lastTimestamp = timestamp;

    // Cap delta to avoid huge jumps after tab switches.
    var dt = Math.min(deltaMs / 1000, 0.033); // ~30fps max step

    update(dt);
    render();

    window.requestAnimationFrame(loop);
  }

  // --------------------------------------------------
  // Init
  // --------------------------------------------------
  function init() {
    // Ensure canvas matches our config (in case markup changes)
    canvas.width = 960;
    canvas.height = 540;

    // Place objects consistently.
    humanPaddle.width = CONFIG.paddleWidth;
    humanPaddle.height = CONFIG.paddleHeight;
    humanPaddle.x = CONFIG.paddleMargin;

    aiPaddle.width = CONFIG.paddleWidth;
    aiPaddle.height = CONFIG.paddleHeight;
    aiPaddle.x = canvas.width - CONFIG.paddleMargin - CONFIG.paddleWidth;

    bindUI();
    fullResetMatch();
    render();
    window.requestAnimationFrame(loop);
  }

  // Start when DOM is ready (script is at end of body, but be safe).
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
