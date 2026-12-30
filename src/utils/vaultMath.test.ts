import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScreenProjection,
  computeSavingsPercent,
  formatBytes,
  formatTimecode,
  isNearTerminalDesk,
  isValidPinFormat,
  resolvePlayerMovement,
  SPAWN_POSE,
  summarizeCompression,
  TERMINAL_DESK_POS,
  verifyPin,
} from './vaultMath';

test('computeScreenProjection letterboxes ultrawide media cleanly in contain mode', () => {
  const layout = computeScreenProjection(2560, 1080, 10.8, 6.075, 'contain');
  assert.equal(layout.quadScaleX, 1);
  assert.ok(layout.quadScaleY > 0.74 && layout.quadScaleY < 0.76);
  assert.equal(layout.uvRepeatX, 1);
  assert.equal(layout.uvRepeatY, 1);
});

test('computeScreenProjection pillarboxes vertical portrait media cleanly in contain mode', () => {
  const layout = computeScreenProjection(1080, 1920, 10.8, 6.075, 'contain');
  assert.equal(layout.quadScaleY, 1);
  assert.ok(layout.quadScaleX > 0.31 && layout.quadScaleX < 0.32);
  assert.equal(layout.uvRepeatX, 1);
});

test('computeScreenProjection crops cleanly without stretching in cover mode', () => {
  const wide = computeScreenProjection(3200, 1000, 16, 9, 'cover');
  assert.equal(wide.quadScaleX, 1);
  assert.equal(wide.quadScaleY, 1);
  assert.ok(wide.uvRepeatX > 0.55 && wide.uvRepeatX < 0.56);
  assert.ok(Math.abs(wide.uvOffsetX - (1 - wide.uvRepeatX) / 2) < 1e-6);

  const tall = computeScreenProjection(900, 1600, 16, 9, 'cover');
  assert.equal(tall.quadScaleX, 1);
  assert.equal(tall.quadScaleY, 1);
  assert.ok(tall.uvRepeatY > 0.31 && tall.uvRepeatY < 0.32);
  assert.ok(Math.abs(tall.uvOffsetY - (1 - tall.uvRepeatY) / 2) < 1e-6);
});

test('resolvePlayerMovement keeps spawn open and clamps against walls and racks', () => {
  const spawn = resolvePlayerMovement(SPAWN_POSE.position.x, SPAWN_POSE.position.z);
  assert.equal(spawn.x, SPAWN_POSE.position.x);
  assert.equal(spawn.z, SPAWN_POSE.position.z);

  // Pushing into left server rack wall gets clamped outward
  const pushedLeft = resolvePlayerMovement(-8.0, 0);
  assert.ok(pushedLeft.x >= -6.01, `Expected x >= -6.01, got ${pushedLeft.x}`);

  // Pushing past front cinema screen stage gets clamped
  const pushedFront = resolvePlayerMovement(0, -11.5);
  assert.ok(pushedFront.z >= -9.06, `Expected z >= -9.06, got ${pushedFront.z}`);
});

test('isNearTerminalDesk detects proximity accurately', () => {
  assert.equal(isNearTerminalDesk(TERMINAL_DESK_POS.x + 1.5, TERMINAL_DESK_POS.z), true);
  assert.equal(isNearTerminalDesk(4.0, -5.0), false);
});

test('compression calculations and formatting behave accurately', () => {
  assert.equal(computeSavingsPercent(1_000_000, 250_000), 75);
  assert.equal(computeSavingsPercent(0, 0), 0);
  assert.equal(computeSavingsPercent(100, 150), 0);

  const summary = summarizeCompression([
    { originalSize: 2_000_000, compressedSize: 500_000 },
    { originalSize: 1_000_000, compressedSize: 400_000 },
  ]);
  assert.equal(summary.totalOriginalBytes, 3_000_000);
  assert.equal(summary.totalCompressedBytes, 900_000);
  assert.equal(summary.totalSavedBytes, 2_100_000);
  assert.equal(summary.overallSavingsPercent, 70);

  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(1_572_864), '1.50 MB');
  assert.equal(formatTimecode(125), '02:05');
});

test('PIN validation and verification enforce strict 4-digit codes', () => {
  assert.equal(isValidPinFormat('0000'), true);
  assert.equal(isValidPinFormat('4829'), true);
  assert.equal(isValidPinFormat('123'), false);
  assert.equal(isValidPinFormat('12a4'), false);
  assert.equal(verifyPin('0000', '0000'), true);
  assert.equal(verifyPin('1234', '0000'), false);
});
