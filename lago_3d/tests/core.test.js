import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WATER_LEVEL,
  DOCK_CONFIG,
  BOAT_CONFIG,
  CABIN_CONFIG,
  ISLET_CONFIG,
  WATERFALL_CONFIG,
  CAMERA_PRESETS,
  getDockBasis,
} from '../src/core/config.js';
import { createRng, fbm2D, ridgedFbm2D, periodicFbm2D } from '../src/core/noise.js';
import {
  getTerrainHeight,
  getWaterDepth,
  getTerrainNormal,
  getLakeSignedDistance,
  bakeLakeHeightFieldData,
} from '../src/core/terrainField.js';
import { sampleWaveHeight, sampleWaveNormal } from '../src/core/waveField.js';

test('noise utilities are deterministic and bounded', () => {
  const a = createRng(42);
  const b = createRng(42);
  for (let i = 0; i < 10; i++) {
    assert.equal(a(), b());
  }
  const n = fbm2D(3.14, -2.71, 5);
  assert.ok(n >= -1.05 && n <= 1.05, `fbm out of bounds: ${n}`);
  const r = ridgedFbm2D(1.2, 4.5, 4);
  assert.ok(r >= 0 && r <= 1.25, `ridged out of bounds: ${r}`);
  const p0 = periodicFbm2D(0, 0.25, 4, 3);
  const p1 = periodicFbm2D(1, 0.25, 4, 3);
  assert.ok(Math.abs(p0 - p1) < 1e-6, 'periodic noise must tile seamlessly across u=0..1');
});

test('terrain heightfield invariants for lake, islet, dock, boat, cabin and peaks', () => {
  // Centro do lago bem submerso
  const centerDepth = getWaterDepth(0, -4);
  assert.ok(centerDepth > 4.5 && centerDepth < 10, `expected deep basin, got ${centerDepth}`);
  assert.ok(getLakeSignedDistance(0, -4) < -10);

  // Ilhota acima da água
  assert.ok(getTerrainHeight(ISLET_CONFIG.x, ISLET_CONFIG.z) > WATER_LEVEL + 1.2);

  // Píer começa em praia seca e avança sobre água clara/profunda
  const basis = getDockBasis();
  const anchorH = getTerrainHeight(DOCK_CONFIG.anchorX, DOCK_CONFIG.anchorZ);
  const tipX = DOCK_CONFIG.anchorX + basis.fx * DOCK_CONFIG.length;
  const tipZ = DOCK_CONFIG.anchorZ + basis.fz * DOCK_CONFIG.length;
  const tipDepth = getWaterDepth(tipX, tipZ);
  assert.ok(anchorH > 0.1 && anchorH < DOCK_CONFIG.deckY + 0.2, `dock anchor height invalid: ${anchorH}`);
  assert.ok(tipDepth > 2.5, `dock tip must sit in deep water, got depth ${tipDepth}`);

  // Barco em água suficiente para flutuar sem encalhar
  assert.ok(getWaterDepth(BOAT_CONFIG.x, BOAT_CONFIG.z) > 2.0);

  // Cabana assentada em platô estável acima da água
  const cabinH = getTerrainHeight(CABIN_CONFIG.x, CABIN_CONFIG.z);
  assert.ok(cabinH > 1.5 && cabinH < 3.5, `cabin height invalid: ${cabinH}`);

  // Cachoeira desce de cima para a enseada
  assert.ok(getTerrainHeight(WATERFALL_CONFIG.top.x, WATERFALL_CONFIG.top.z) > 10);
  assert.ok(getWaterDepth(WATERFALL_CONFIG.plunge.x, WATERFALL_CONFIG.plunge.z) > 1.5);

  // Picos ao norte altos o bastante para refletir no lago, com selas baixas que revelam o céu
  assert.ok(getTerrainHeight(4, -196) > 65);
  assert.ok(getTerrainHeight(46, -156) > 55);
  assert.ok(getTerrainHeight(0, -148) < 42, 'sky saddle between spires should stay low');

  // Normal unitária
  const norm = getTerrainNormal(12, 22);
  const len = Math.hypot(norm.x, norm.y, norm.z);
  assert.ok(Math.abs(len - 1) < 1e-4);
  assert.ok(norm.y > 0);
});

test('camera presets are well-positioned and above lakebed', () => {
  for (const preset of CAMERA_PRESETS) {
    const [x, y, z] = preset.position;
    const h = getTerrainHeight(x, z);
    assert.ok(y > h + 0.3, `camera ${preset.id} clips terrain: y=${y}, h=${h}`);
  }
});

test('baked lake heightfield has expected size and range', () => {
  const field = bakeLakeHeightFieldData(32, 180);
  assert.equal(field.data.length, 32 * 32 * 4);
  assert.ok(field.minH < -4);
  assert.ok(field.maxH > 10);
});

test('wave field is finite and continuous', () => {
  const y0 = sampleWaveHeight(0, 0, 1.0, 0.5);
  const y1 = sampleWaveHeight(0.05, 0, 1.0, 0.5);
  assert.ok(Number.isFinite(y0) && Math.abs(y0) < 0.5);
  assert.ok(Math.abs(y1 - y0) < 0.05);
  const n = sampleWaveNormal(2, 3, 2.5, 0.7);
  assert.ok(Math.abs(Math.hypot(n.x, n.y, n.z) - 1) < 1e-4);
});
