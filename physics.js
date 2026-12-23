/**
 * physics.js
 * --------------------------------------------------
 * Pure game-physics helpers for AI PING PONG.
 * Handles ball resets, movement integration, wall
 * collisions, paddle collisions, and scoring checks.
 *
 * This file exposes a single global object: `Physics`
 * which is used by game.js.
 */

(function (global) {
  "use strict";

  /**
   * Clamp a number between min and max.
   */
  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  /**
   * Create a fresh ball object centered on the arena.
   */
  function createBall(canvasWidth, canvasHeight, settings) {
    return {
      x: canvasWidth / 2,
      y: canvasHeight / 2,
      radius: settings.ballRadius,
      speed: settings.ballServeSpeed,
      vx: 0,
      vy: 0,
    };
  }

  /**
   * Pick a random serve angle that is not too steep and not too flat.
   * Returns an angle in radians.
   */
  function randomServeAngle(direction) {
    // Limit the serve angle so it doesn't go straight vertical.
    const maxAngle = (Math.PI / 180) * 35; // 35 degrees
    const angle = (Math.random() * 2 - 1) * maxAngle;
    // direction: 1 => to the right, -1 => to the left
    return direction === 1 ? angle : Math.PI - angle;
  }

  /**
   * Reset the ball to the center and give it a serve velocity.
   * @param {object} ball
   * @param {number} canvasWidth
   * @param {number} canvasHeight
   * @param {number} direction - 1 serve toward AI (right), -1 toward human (left)
   * @param {object} settings
   */
  function resetBall(ball, canvasWidth, canvasHeight, direction, settings) {
    ball.x = canvasWidth / 2;
    ball.y = canvasHeight / 2;
    ball.radius = settings.ballRadius;
    ball.speed = settings.ballServeSpeed;

    const angle = randomServeAngle(direction);
    ball.vx = Math.cos(angle) * ball.speed;
    ball.vy = Math.sin(angle) * ball.speed;

    // Ensure the horizontal direction matches the requested serve direction.
    if (direction > 0 && ball.vx < 0) ball.vx = Math.abs(ball.vx);
    if (direction < 0 && ball.vx > 0) ball.vx = -Math.abs(ball.vx);

    // Avoid a serve that is too vertical (boring / unfair).
    const minHorizontal = ball.speed * 0.65;
    if (Math.abs(ball.vx) < minHorizontal) {
      ball.vx = direction * minHorizontal;
      const signY = ball.vy === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(ball.vy);
      ball.vy = signY * Math.sqrt(Math.max(0, ball.speed * ball.speed - ball.vx * ball.vx));
    }
  }

  /**
   * Keep a paddle within the arena bounds.
   */
  function clampPaddle(paddle, canvasHeight) {
    paddle.y = clamp(paddle.y, 0, canvasHeight - paddle.height);
  }

  /**
   * Move the ball by its velocity scaled by dt.
   * dt is in seconds.
   */
  function moveBall(ball, dt) {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
  }

  /**
   * Bounce the ball off the top and bottom walls.
   * Returns true if a bounce happened.
   */
  function bounceOffWalls(ball, canvasHeight) {
    let bounced = false;

    // Top wall
    if (ball.y - ball.radius <= 0) {
      ball.y = ball.radius;
      ball.vy = Math.abs(ball.vy);
      bounced = true;
    }

    // Bottom wall
    if (ball.y + ball.radius >= canvasHeight) {
      ball.y = canvasHeight - ball.radius;
      ball.vy = -Math.abs(ball.vy);
      bounced = true;
    }

    return bounced;
  }

  /**
   * Axis-aligned circle vs rectangle collision test.
   * Returns the closest point info when colliding, otherwise null.
   */
  function getCircleRectCollision(ball, paddle) {
    const closestX = clamp(ball.x, paddle.x, paddle.x + paddle.width);
    const closestY = clamp(ball.y, paddle.y, paddle.y + paddle.height);
    const dx = ball.x - closestX;
    const dy = ball.y - closestY;
    const distanceSq = dx * dx + dy * dy;
    const radiusSq = ball.radius * ball.radius;

    if (distanceSq > radiusSq) {
      return null;
    }

    const distance = Math.sqrt(distanceSq);
    return {
      closestX: closestX,
      closestY: closestY,
      dx: dx,
      dy: dy,
      distance: distance,
      overlap: ball.radius - distance,
    };
  }

  /**
   * Resolve a ball/paddle collision.
   * - Repositions the ball so it doesn't stick inside the paddle.
   * - Reflects velocity based on where the ball hit the paddle.
   * - Slightly increases speed for rising challenge.
   *
   * @param {object} ball
   * @param {object} paddle
   * @param {string} paddleSide - "left" or "right"
   * @param {object} settings
   * @returns {boolean} true if a collision was resolved
   */
  function resolvePaddleCollision(ball, paddle, paddleSide, settings) {
    const hit = getCircleRectCollision(ball, paddle);
    if (!hit) return false;

    // Determine a safe collision normal.
    let normalX = hit.dx;
    let normalY = hit.dy;
    let distance = hit.distance;

    // If the ball center is exactly on the closest point (rare), choose a sensible normal.
    if (distance === 0) {
      if (paddleSide === "left") {
        normalX = 1;
        normalY = 0;
      } else {
        normalX = -1;
        normalY = 0;
      }
      distance = 1;
    } else {
      normalX /= distance;
      normalY /= distance;
    }

    // Push the ball out of the paddle to prevent sticking/tunneling artifacts.
    const pushDistance = hit.overlap + 0.5;
    ball.x += normalX * pushDistance;
    ball.y += normalY * pushDistance;

    // Compute bounce angle based on impact point relative to paddle center.
    const paddleCenter = paddle.y + paddle.height / 2;
    const relativeIntersect = ball.y - paddleCenter;
    const normalizedIntersect = clamp(relativeIntersect / (paddle.height / 2), -1, 1);

    // Max bounce angle (in radians). 60 degrees gives energetic but controllable play.
    const maxBounceAngle = (Math.PI / 180) * 60;
    const bounceAngle = normalizedIntersect * maxBounceAngle;

    // Increase speed slightly on each paddle hit, capped at max speed.
    ball.speed = Math.min(ball.speed + settings.ballSpeedIncrease, settings.ballMaxSpeed);

    const direction = paddleSide === "left" ? 1 : -1; // left paddle sends ball to the right
    ball.vx = Math.cos(bounceAngle) * ball.speed * direction;
    ball.vy = Math.sin(bounceAngle) * ball.speed;

    // Safety: make sure the ball is moving away from the paddle it just hit.
    if (paddleSide === "left" && ball.vx < settings.ballMinHorizontalSpeed) {
      ball.vx = settings.ballMinHorizontalSpeed;
      ball.vy = Math.sign(ball.vy || 1) * Math.sqrt(Math.max(0, ball.speed * ball.speed - ball.vx * ball.vx));
    }
    if (paddleSide === "right" && ball.vx > -settings.ballMinHorizontalSpeed) {
      ball.vx = -settings.ballMinHorizontalSpeed;
      ball.vy = Math.sign(ball.vy || 1) * Math.sqrt(Math.max(0, ball.speed * ball.speed - ball.vx * ball.vx));
    }

    // Extra positional safety: place ball just outside the paddle face.
    if (paddleSide === "left") {
      ball.x = Math.max(ball.x, paddle.x + paddle.width + ball.radius);
    } else {
      ball.x = Math.min(ball.x, paddle.x - ball.radius);
    }

    return true;
  }

  /**
   * Check if a point was scored.
   * Returns:
   *  - "ai"    if the ball went past the left edge (AI scores)
   *  - "human" if the ball went past the right edge (Human scores)
   *  - null    if no one scored
   */
  function getScore(ball, canvasWidth) {
    if (ball.x + ball.radius < 0) {
      return "ai";
    }
    if (ball.x - ball.radius > canvasWidth) {
      return "human";
    }
    return null;
  }

  /**
   * Constrain a ball's velocity so it never becomes too slow horizontally
   * (which can cause long stalls) and never exceeds max speed.
   */
  function stabilizeBallVelocity(ball, settings) {
    const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    if (speed === 0) return;

    // Clamp overall speed.
    const clampedSpeed = clamp(speed, settings.ballServeSpeed * 0.6, settings.ballMaxSpeed);
    const scale = clampedSpeed / speed;
    ball.vx *= scale;
    ball.vy *= scale;
    ball.speed = clampedSpeed;

    // Prevent near-vertical stalls.
    const minHorizontal = settings.ballMinHorizontalSpeed;
    if (Math.abs(ball.vx) < minHorizontal) {
      const dir = ball.vx === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(ball.vx);
      ball.vx = dir * minHorizontal;
      const signY = ball.vy === 0 ? 1 : Math.sign(ball.vy);
      ball.vy = signY * Math.sqrt(Math.max(0, clampedSpeed * clampedSpeed - ball.vx * ball.vx));
    }
  }

  // Expose the API.
  global.Physics = {
    clamp: clamp,
    createBall: createBall,
    resetBall: resetBall,
    clampPaddle: clampPaddle,
    moveBall: moveBall,
    bounceOffWalls: bounceOffWalls,
    resolvePaddleCollision: resolvePaddleCollision,
    getScore: getScore,
    stabilizeBallVelocity: stabilizeBallVelocity,
  };
})(window);
