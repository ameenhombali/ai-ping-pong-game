/**
 * ai.js
 * --------------------------------------------------
 * AI opponent logic for AI PING PONG.
 * Controls the right paddle by observing the ball and
 * predicting its future position with difficulty-based
 * accuracy, reaction delay, and movement limits.
 *
 * Exposes a single global constructor: `AIController`
 */

(function (global) {
  "use strict";

  /**
   * Difficulty presets.
   * Each preset tunes how "human" or "perfect" the AI feels.
   *
   * maxSpeed:        max paddle speed (px/sec)
   * reaction:        how quickly the AI closes distance to its target (0..1)
   * predictionError: random error (px) applied to predicted intercept Y
   * aimJitter:       small continuous jitter so it isn't robotic
   * deadZone:        ignore tiny errors to avoid shaking
   * servePause:      ms to hesitate after a serve/reset
   * anticipate:      how much to use ball velocity for prediction (0..1)
   * missChance:      chance per prediction refresh to pick a lazy target
   * missRange:       how far off the lazy target can be (px)
   */
  var DIFFICULTY_PRESETS = {
    easy: {
      maxSpeed: 260,
      reaction: 0.055,
      predictionError: 95,
      aimJitter: 18,
      deadZone: 16,
      servePause: 320,
      anticipate: 0.55,
      missChance: 0.22,
      missRange: 140,
      label: "Easy",
    },
    medium: {
      maxSpeed: 360,
      reaction: 0.09,
      predictionError: 45,
      aimJitter: 10,
      deadZone: 10,
      servePause: 180,
      anticipate: 0.85,
      missChance: 0.08,
      missRange: 80,
      label: "Medium",
    },
    hard: {
      maxSpeed: 470,
      reaction: 0.14,
      predictionError: 18,
      aimJitter: 4,
      deadZone: 6,
      servePause: 90,
      anticipate: 1.0,
      missChance: 0.02,
      missRange: 40,
      label: "Hard",
    },
    impossible: {
      maxSpeed: 760,
      reaction: 0.28,
      predictionError: 0,
      aimJitter: 0,
      deadZone: 2,
      servePause: 0,
      anticipate: 1.0,
      missChance: 0,
      missRange: 0,
      label: "Impossible",
    },
  };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  /**
   * AIController
   * @param {object} options
   * @param {string} options.difficulty - easy|medium|hard|impossible
   */
  function AIController(options) {
    options = options || {};
    this.difficulty = this._normalizeDifficulty(options.difficulty || "medium");
    this.config = DIFFICULTY_PRESETS[this.difficulty];

    // Internal state
    this.targetY = 0; // desired paddle center Y
    this.lastPredictionTime = 0;
    this.predictionInterval = 90; // ms between prediction refreshes (saves jitter)
    this.serveCooldownUntil = 0;
    this._lastBallVXSign = 0;
    this._idleOffset = 0;
    this._idleOffsetTarget = 0;
    this._nextIdleShift = 0;
  }

  AIController.prototype._normalizeDifficulty = function (value) {
    var key = String(value || "medium").toLowerCase();
    if (!DIFFICULTY_PRESETS[key]) return "medium";
    return key;
  };

  /**
   * Change difficulty at runtime.
   */
  AIController.prototype.setDifficulty = function (difficulty) {
    this.difficulty = this._normalizeDifficulty(difficulty);
    this.config = DIFFICULTY_PRESETS[this.difficulty];
    // Reset some state so the new difficulty takes effect cleanly.
    this.serveCooldownUntil = 0;
  };

  AIController.prototype.getDifficulty = function () {
    return this.difficulty;
  };

  AIController.prototype.getDifficultyLabel = function () {
    return this.config.label;
  };

  /**
   * Call this when a point is scored or a serve happens to give the AI
   * a small, difficulty-based hesitation.
   */
  AIController.prototype.notifyServe = function () {
    var now = this._now();
    this.serveCooldownUntil = now + this.config.servePause;
  };

  /**
   * Reset internal tracking (used on full game restart).
   */
  AIController.prototype.reset = function () {
    this.targetY = 0;
    this.lastPredictionTime = 0;
    this.serveCooldownUntil = 0;
    this._lastBallVXSign = 0;
    this._idleOffset = 0;
    this._idleOffsetTarget = 0;
    this._nextIdleShift = 0;
  };

  AIController.prototype._now = function () {
    if (typeof performance !== "undefined" && performance.now) {
      return performance.now();
    }
    return Date.now();
  };

  /**
   * Predict where the ball will cross a given X coordinate.
   * Simulates vertical bounces off top/bottom walls.
   *
   * @param {object} ball
   * @param {number} targetX - x position to predict for (AI paddle face)
   * @param {number} canvasHeight
   * @returns {number} predicted Y position
   */
  AIController.prototype._predictBallYAtX = function (ball, targetX, canvasHeight) {
    var x = ball.x;
    var y = ball.y;
    var vx = ball.vx;
    var vy = ball.vy;
    var radius = ball.radius;

    // If the ball isn't moving toward the target, fall back to current ball Y.
    if (vx === 0) return y;

    var movingRight = vx > 0;
    var targetIsRight = targetX > x;
    if (movingRight !== targetIsRight) {
      return y;
    }

    var distanceX = targetX - x;
    var timeToTarget = distanceX / vx; // seconds (can be negative if directions mismatch)

    if (!isFinite(timeToTarget) || timeToTarget <= 0) {
      return y;
    }

    // Unbounded predicted Y (no walls), then fold it into the playable area.
    var rawY = y + vy * timeToTarget;
    var minY = radius;
    var maxY = canvasHeight - radius;
    var range = maxY - minY;

    if (range <= 0) return canvasHeight / 2;

    // Reflect (fold) the position within [minY, maxY] to simulate perfect wall bounces.
    // This maps a linear trajectory into a "ping-pong" reflection.
    var relative = rawY - minY;
    var period = range * 2;
    var m = relative % period;
    if (m < 0) m += period;

    var reflected;
    if (m <= range) {
      reflected = m;
    } else {
      reflected = period - m;
    }

    return minY + reflected;
  };

  /**
   * Decide the target Y (center of paddle) the AI should aim for.
   */
  AIController.prototype._updateTarget = function (ball, paddle, canvasWidth, canvasHeight) {
    var now = this._now();
    if (now - this.lastPredictionTime < this.predictionInterval) {
      return;
    }
    this.lastPredictionTime = now;

    var cfg = this.config;
    var paddleCenter = paddle.y + paddle.height / 2;
    var ballMovingTowardAI = ball.vx > 0;
    var targetY;

    if (ballMovingTowardAI) {
      // Predict where the ball will arrive at the AI paddle's front face.
      var targetX = paddle.x - ball.radius;
      var predictedY = this._predictBallYAtX(ball, targetX, canvasHeight);

      // Blend prediction with a simpler "track ball Y" behavior based on difficulty.
      var trackedY = ball.y;
      targetY = trackedY + (predictedY - trackedY) * cfg.anticipate;

      // Occasionally make an intentional mistake on lower difficulties.
      if (cfg.missChance > 0 && Math.random() < cfg.missChance) {
        targetY += (Math.random() * 2 - 1) * cfg.missRange;
      }

      // Add prediction error / jitter (scaled a bit by ball speed).
      var speedFactor = clamp(ball.speed / 900, 0.5, 1.4);
      var error = (Math.random() * 2 - 1) * cfg.predictionError * speedFactor;
      var jitter = (Math.random() * 2 - 1) * cfg.aimJitter;
      targetY += error + jitter;
    } else {
      // Ball is moving away: drift back toward center with a gentle idle offset.
      if (now >= this._nextIdleShift) {
        this._idleOffsetTarget = (Math.random() * 2 - 1) * (cfg.anticipate < 0.8 ? 70 : 24);
        this._nextIdleShift = now + 700 + Math.random() * 900;
      }
      // Ease the idle offset.
      this._idleOffset += (this._idleOffsetTarget - this._idleOffset) * 0.08;
      targetY = canvasHeight / 2 + this._idleOffset;

      // When the ball is far away, lower difficulties don't need to be perfect.
      var distanceFactor = clamp((canvasWidth - ball.x) / canvasWidth, 0, 1);
      if (cfg.predictionError > 0) {
        targetY += (Math.random() * 2 - 1) * (cfg.predictionError * 0.25 * distanceFactor);
      }
    }

    // Keep target within the playable area.
    var halfPaddle = paddle.height / 2;
    this.targetY = clamp(targetY, halfPaddle, canvasHeight - halfPaddle);
  };

  /**
   * Main update: moves the AI paddle toward the computed target.
   *
   * @param {object} params
   * @param {object} params.ball
   * @param {object} params.paddle - the AI paddle (right paddle)
   * @param {number} params.canvasWidth
   * @param {number} params.canvasHeight
   * @param {number} params.dt - delta time in seconds
   */
  AIController.prototype.update = function (params) {
    var ball = params.ball;
    var paddle = params.paddle;
    var canvasWidth = params.canvasWidth;
    var canvasHeight = params.canvasHeight;
    var dt = params.dt || 0;

    if (!ball || !paddle || dt <= 0) return;

    var now = this._now();
    var cfg = this.config;

    // Refresh target decision periodically.
    this._updateTarget(ball, paddle, canvasWidth, canvasHeight);

    // If we're in a post-serve pause, don't move aggressively.
    if (now < this.serveCooldownUntil) {
      return;
    }

    var paddleCenter = paddle.y + paddle.height / 2;
    var diff = this.targetY - paddleCenter;

    // Dead zone prevents twitching when close enough.
    if (Math.abs(diff) <= cfg.deadZone) {
      return;
    }

    // Determine movement step. Combine a reaction factor with a max speed cap.
    // Using dt makes the movement frame-rate independent.
    var desiredMove = diff * cfg.reaction;
    var maxStep = cfg.maxSpeed * dt;
    var move = clamp(desiredMove, -maxStep, maxStep);

    // Extra assurance: don't overshoot the target in a single frame.
    if (Math.abs(move) > Math.abs(diff)) {
      move = diff;
    }

    paddle.y += move;
    paddle.y = clamp(paddle.y, 0, canvasHeight - paddle.height);
  };

  /**
   * Utility for the game to describe the AI.
   */
  AIController.prototype.describe = function () {
    return {
      difficulty: this.difficulty,
      label: this.config.label,
      maxSpeed: this.config.maxSpeed,
    };
  };

  // Expose presets too (handy for UI or debugging).
  AIController.DIFFICULTY_PRESETS = DIFFICULTY_PRESETS;

  global.AIController = AIController;
})(window);
