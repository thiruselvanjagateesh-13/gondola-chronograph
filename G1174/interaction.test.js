const assert = require("assert");

const W = 960;
const H = 540;

function wrapPhase(p) {
  return ((p % 1) + 1) % 1;
}

function phaseDistance(a, b) {
  const d = Math.abs(wrapPhase(a) - wrapPhase(b));
  return Math.min(d, 1 - d);
}

function getCanvasCoords(clientX, clientY, rect) {
  return {
    x: ((clientX - rect.left) / rect.width) * W,
    y: ((clientY - rect.top) / rect.height) * H,
  };
}

function createTestGame() {
  const state = {
    actionsCount: 0,
    gravityIndex: 0,
    cableSway: 0,
    cableSwayVel: 0,
    heldKeys: new Set(),
    sheaves: [
      { id: 0, x: 220, y: 210, radius: 38, phaseOffset: 0.875, state: "idle", unlocked: true },
      { id: 1, x: 480, y: 165, radius: 38, phaseOffset: 0.875, state: "idle", unlocked: false },
    ],
  };

  function registerAction() {
    state.actionsCount += 1;
    if (state.actionsCount % 5 === 0) {
      state.gravityIndex = (state.gravityIndex + 1) % 4;
      // Gravity rotation must NOT cause cable sway
    }
  }

  function splitSheaveHand(sheave) {
    if (!sheave.unlocked || sheave.state === "completed") return false;
    for (const s of state.sheaves) {
      if (s.state === "selected") s.state = "idle";
    }
    sheave.state = "selected";
    sheave.phaseOffset = wrapPhase(sheave.phaseOffset + 0.125);
    registerAction();

    if (phaseDistance(sheave.phaseOffset, 0) < 0.045) {
      sheave.state = "completed";
      const next = state.sheaves[sheave.id + 1];
      if (next && !next.unlocked) next.unlocked = true;
    }
    return true;
  }

  function handlePointerDown(clientX, clientY, rect) {
    const { x: mx, y: my } = getCanvasCoords(clientX, clientY, rect);
    for (const s of state.sheaves) {
      if (Math.hypot(mx - s.x, my - s.y) <= s.radius + 10) {
        return splitSheaveHand(s);
      }
    }
    return false;
  }

  function handleKeyDown(code, key) {
    if (state.heldKeys.has(code)) return false; // Prevent double credit for held inputs
    state.heldKeys.add(code);
    if (key >= "1" && key <= "5") {
      const target = state.sheaves[Number(key) - 1];
      if (target) return splitSheaveHand(target);
    }
    return false;
  }

  return { state, splitSheaveHand, handlePointerDown, handleKeyDown };
}

// 1. Test both stages of relay synchronization & zero-crossing circular distance
{
  const { state, handlePointerDown } = createTestGame();
  const rect = { left: 0, top: 0, width: 960, height: 540 };

  // Locked relay 2 cannot be activated before relay 1
  assert.strictEqual(handlePointerDown(480, 165, rect), false);
  assert.strictEqual(state.sheaves[1].unlocked, false);

  // Stage 1: Click Relay 1 -> phaseOffset wraps 0.875 + 0.125 = 0.0 (across 0) -> completed & unlocks Relay 2
  assert.strictEqual(handlePointerDown(220, 210, rect), true);
  assert.strictEqual(state.sheaves[0].state, "completed");
  assert.strictEqual(state.sheaves[1].unlocked, true);

  // Double-click on completed Relay 1 must not grant double credit
  assert.strictEqual(handlePointerDown(220, 210, rect), false);
  assert.strictEqual(state.actionsCount, 1);

  // Stage 2: Click Relay 2 -> completes stage 2
  assert.strictEqual(handlePointerDown(480, 165, rect), true);
  assert.strictEqual(state.sheaves[1].state, "completed");
  assert.strictEqual(state.cableSway, 0);
}

// 2. Test near misses outside sprite boundary
{
  const { state, handlePointerDown } = createTestGame();
  const rect = { left: 0, top: 0, width: 960, height: 540 };
  // Relay 1 is at (220, 210) with hit radius 38 + 10 = 48. Clicking at (220 + 49, 210) is a near miss.
  assert.strictEqual(handlePointerDown(269, 210, rect), false);
  assert.strictEqual(state.actionsCount, 0);
}

// 3. Test held inputs prevent double credit
{
  const { state, handleKeyDown } = createTestGame();
  assert.strictEqual(handleKeyDown("Digit1", "1"), true);
  assert.strictEqual(handleKeyDown("Digit1", "1"), false);
  assert.strictEqual(state.actionsCount, 1);
}

console.log("All G1174 interaction tests passed!");
